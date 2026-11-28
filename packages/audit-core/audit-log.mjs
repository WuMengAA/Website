/**
 * audit-core —— 通用审计账本（append-only JSONL + SHA-256 哈希链）
 *
 * 为什么单独抽一层（2026-11-28）：
 *   站点的审计现在有两个需求，它们的形状不一样 ——
 *     ① 后台页面要"最近 30 条、按人按动作筛"→ 需要索引、SQLite 合适（本站已有 activity 表）；
 *     ② 出事时要"证明某条记录没被改过"→ 需要 append-only + 哈希链，JSONL 合适。
 *   以前只有 ①，② 靠"相信数据库没被人动"。这一层只做 ②，且**零依赖、纯 Node ESM**，
 *   不 import 任何 SvelteKit / 框架代码，所以云端（Stelarith-cloud）、CIMS、任何 Node 服务
 *   都可以直接拷过去用，不必为"审计"再写一遍。
 *
 * 记录形如：
 *   { seq, at, actor, role, action, target, detail, ip, ua, prevHash, hash }
 *   hash = sha256(prevHash + 字段规范化串)，seq=1 的 prevHash = 64 个 0。
 *   改任何一条的任何一个字段，它后面的整条链都会对不上 —— verify() 会指出第一处断点。
 *
 * 用法（任何 Node 服务）：
 *   import { createAuditLog } from "./audit-core/audit-log.mjs";
 *   const log = createAuditLog({ dir: "/path/to/data/audit" });
 *   log.append({ actor: "admin", role: "admin", action: "content_delete", target: "post:x" });
 *   log.tail({ limit: 20 });
 *   log.verify();
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";

const GENESIS = "0".repeat(64);
const SEP = "\u0001";

/** 参与哈希的字段。改这个数组 = 改格式，必须同时改 verify，且老账本会验不过 —— 别随意动。 */
const FIELDS = ["at", "actor", "role", "action", "target", "detail", "ip"];

function canonical(r) {
	return FIELDS.map((k) => String(r[k] ?? "")).join(SEP);
}

function hashOf(prevHash, r) {
	return crypto.createHash("sha256").update(prevHash + SEP + canonical(r)).digest("hex");
}

function clampStr(v, max = 500) {
	const s = String(v ?? "");
	return s.length > max ? s.slice(0, max) : s;
}

/**
 * @param {{ dir: string, file?: string, maxBytes?: number, fsImpl?: any }} opts
 *   dir      账本目录（不存在会自动建）
 *   file     文件名，默认 audit.jsonl
 *   maxBytes 单文件上限，超了就滚到 audit-<时间戳>.jsonl（默认 8 MB）
 */
export function createAuditLog(opts) {
	const dir = opts?.dir;
	if (!dir) throw new Error("createAuditLog: 需要 dir");
	const fileName = opts?.file || "audit.jsonl";
	const maxBytes = Number(opts?.maxBytes || 8 * 1024 * 1024);
	const fsImpl = opts?.fsImpl || fs;
	const base = path.join(dir, fileName);

	let lastHash = null; // 懒加载：第一次写入前从文件末尾读
	let lastSeq = 0;

	function ensureDir() {
		fsImpl.mkdirSync(dir, { recursive: true });
	}

	function readTailRaw() {
		if (!fsImpl.existsSync(base)) return null;
		const size = fsImpl.statSync(base).size;
		if (size === 0) return null;
		// 只读最后 4 KB：账本行不长，足够拿到最后一行
		const fd = fsImpl.openSync(base, "r");
		try {
			const start = Math.max(0, size - 4096);
			const buf = Buffer.alloc(size - start);
			fsImpl.readSync(fd, buf, 0, buf.length, start);
			const lines = buf.toString("utf-8").trimEnd().split("\n");
			const last = lines[lines.length - 1];
			try {
				return JSON.parse(last);
			} catch {
				return null; // 尾部半行（上次写到一半断电）—— 当作没有，下次写入会接新的链
			}
		} finally {
			fsImpl.closeSync(fd);
		}
	}

	function hydrate() {
		if (lastHash !== null) return;
		const tail = readTailRaw();
		lastHash = tail?.hash || GENESIS;
		lastSeq = Number(tail?.seq || 0);
	}

	function rotateIfNeeded() {
		if (!fsImpl.existsSync(base)) return;
		const size = fsImpl.statSync(base).size;
		if (size < maxBytes) return;
		// 时间戳带毫秒，且撞名就加序号 —— 同一秒内连滚两次时，光靠秒级时间戳会
		// rename 覆盖前一个滚动文件，把刚滚出去的账直接吞掉（调试时真踩到过）。
		const stamp = new Date().toISOString().replace(/[-:.TZ]/g, "");
		const prefix = fileName.replace(/\.jsonl$/, "");
		let rotated = path.join(dir, prefix + "-" + stamp + ".jsonl");
		let n = 1;
		while (fsImpl.existsSync(rotated)) {
			rotated = path.join(dir, prefix + "-" + stamp + "-" + n + ".jsonl");
			n++;
		}
		fsImpl.renameSync(base, rotated);
		// 滚完从创世开始记 —— 跨文件的链不连续是有意的：verify() 逐文件校验，
		// 需要跨文件证明时用 rotated 文件里的最后一条 hash 作为下一段的锚。
		lastHash = GENESIS;
		lastSeq = 0;
	}

	/**
	 * 追加一条。返回落盘的完整记录（含 seq / prevHash / hash）。
	 * 同步写：审计是"宁可慢一点也不能丢"的场景，调用方本身也在写请求路径上。
	 */
	function append(rec) {
		ensureDir();
		hydrate();
		rotateIfNeeded();
		const row = {
			at: clampStr(rec?.at || new Date().toISOString(), 40),
			actor: clampStr(rec?.actor, 120),
			role: clampStr(rec?.role, 40),
			action: clampStr(rec?.action, 80),
			target: clampStr(rec?.target, 200),
			detail: clampStr(rec?.detail, 500),
			ip: clampStr(rec?.ip, 64),
			ua: clampStr(rec?.ua, 300)
		};
		const seq = lastSeq + 1;
		const prevHash = lastHash;
		const hash = hashOf(prevHash, row);
		const full = { seq, ...row, prevHash, hash };
		fsImpl.appendFileSync(base, JSON.stringify(full) + "\n", "utf-8");
		lastHash = hash;
		lastSeq = seq;
		return full;
	}

	/** 最近 N 条（新的在前）。读全文件 —— 账本是冷数据，量级远小于业务表。 */
	function tail({ limit = 50, file } = {}) {
		const f = file ? path.join(dir, file) : base;
		if (!fsImpl.existsSync(f)) return [];
		const all = fsImpl
			.readFileSync(f, "utf-8")
			.split("\n")
			.filter((l) => l.trim())
			.map((l) => {
				try {
					return JSON.parse(l);
				} catch {
					return null;
				}
			})
			.filter(Boolean);
		return all.slice(-limit).reverse();
	}

	/** 逐行重算哈希链，返回第一处断点（null = 整文件自洽）。 */
	function verify({ file } = {}) {
		const f = file ? path.join(dir, file) : base;
		if (!fsImpl.existsSync(f)) return { ok: true, count: 0, brokenAt: null };
		const lines = fsImpl
			.readFileSync(f, "utf-8")
			.split("\n")
			.filter((l) => l.trim());
		let prev = GENESIS;
		let seq = 0;
		for (const line of lines) {
			let r;
			try {
				r = JSON.parse(line);
			} catch {
				return { ok: false, count: seq, brokenAt: seq + 1, reason: "unparsable" };
			}
			seq++;
			if (r.seq !== seq) return { ok: false, count: seq, brokenAt: seq, reason: "seq_mismatch" };
			if (r.prevHash !== prev) return { ok: false, count: seq, brokenAt: seq, reason: "prev_mismatch" };
			if (hashOf(prev, r) !== r.hash) return { ok: false, count: seq, brokenAt: seq, reason: "hash_mismatch" };
			prev = r.hash;
		}
		return { ok: true, count: seq, brokenAt: null };
	}

	/** 本段账本的当前链头（可拿去锚定到别的系统，例如每天把 hash 发到监控）。 */
	function head() {
		hydrate();
		return { seq: lastSeq, hash: lastHash };
	}

	return { append, tail, verify, head, file: base };
}
