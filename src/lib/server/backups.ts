/**
 * 站点级备份快照：一致性快照 → 清单校验 → 可下载归档 → 可回滚恢复。
 *
 * 与 `src/routes/api/backup/+server.ts`（普通用户导出自己的 posts/projects/docs）是两回事：
 * 本模块备的是整站数据 —— SQLite 主库 + content 文件型数据 + uploads 上传件，三者缺一就会
 * 恢复出一个残站（见 scripts/backup-db.mjs 头注）。
 *
 * 目录结构（落在 CONTENT_DIR/backups/app/<ts>/，运行时产物，不进 git）：
 *   <ts>/manifest.json        每件相对路径 + sha256 + bytes + 关键表行数
 *   <ts>/db/<ts>.db            VACUUM INTO 出来的自洽副本（WAL 下不能 cp 主库）
 *   <ts>/content/**            相对 contentDir 的文件（排除 backups/、cache/、wal/shm）
 *   <ts>/uploads/**            相对 uploadsDir 的文件
 *
 * 路径一律由调用方注入（默认取 paths.js 的 CONTENT_DIR / UPLOADS_DIR / DB_FILE），
 * 单测才能在临时数据根下跑全链路而不碰生产数据。
 */
import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { DatabaseSync } from "node:sqlite";
import { CONTENT_DIR, UPLOADS_DIR, DB_FILE } from "$lib/server/paths.js";

/** 可注入的数据路径；缺省即生产布局。 */
export interface BackupEnv {
	contentDir: string;
	uploadsDir: string;
	dbFile: string;
}

/** 清单内一件文件的记录。path 相对快照根。 */
export interface BackupItem {
	path: string;
	sha256: string;
	bytes: number;
}

/** 快照清单（manifest.json 的结构）。 */
export interface BackupManifest {
	ts: string;
	createdAt: string;
	reason: string;
	bytes: number;
	items: BackupItem[];
	counts: Record<string, number | null>;
}

export interface VerifyResult {
	ok: boolean;
	checked: number;
	bad: Array<{ path: string; reason: string }>;
}

/** 快照目录名时间戳：20261128T143000.123Z。毫秒精度 —— 恢复时会在同秒内再建一份 pre-restore 快照，秒级戳会撞目录。 */
const TS_RE = /^\d{8}T\d{6}\.\d{3}Z$/;

/** 快照内要统计行数的表；表不存在或查询失败记 null。 */
const COUNT_TABLES = ["users", "sessions", "attachments", "activities"];

/** content 下整目录跳过的名字（备份自己 / 可重生成缓存）。 */
const SKIP_DIRS = new Set(["backups", "cache"]);

function resolveEnv(env?: Partial<BackupEnv>): BackupEnv {
	return {
		contentDir: env?.contentDir ?? CONTENT_DIR,
		uploadsDir: env?.uploadsDir ?? UPLOADS_DIR,
		dbFile: env?.dbFile ?? DB_FILE
	};
}

function rootOf(env: BackupEnv): string {
	return path.join(env.contentDir, "backups", "app");
}

function snapDir(env: BackupEnv, ts: string): string {
	return path.join(rootOf(env), ts);
}

function manifestPath(env: BackupEnv, ts: string): string {
	return path.join(snapDir(env, ts), "manifest.json");
}

function assertTs(ts: string): void {
	if (!TS_RE.test(ts)) throw new Error(`非法快照时间戳：${ts}`);
}

function genTs(): string {
	return new Date().toISOString().replace(/[-:]/g, "");
}

async function hashFile(abs: string): Promise<{ sha256: string; bytes: number }> {
	const buf = await fsp.readFile(abs);
	return { sha256: crypto.createHash("sha256").update(buf).digest("hex"), bytes: buf.length };
}

/** 递归收集目录下文件；prefix 用于在清单里标注归属（content/ 或 uploads/）。 */
function walkFiles(root: string, prefix: string, out: Array<{ rel: string; abs: string }>): void {
	let entries: fs.Dirent[];
	try {
		entries = fs.readdirSync(root, { withFileTypes: true });
	} catch {
		return;
	}
	for (const e of entries) {
		const rel = prefix ? `${prefix}/${e.name}` : e.name;
		const abs = path.join(root, e.name);
		if (e.isDirectory()) {
			if (!SKIP_DIRS.has(e.name)) walkFiles(abs, rel, out);
		} else {
			out.push({ rel, abs });
		}
	}
}

/** 主库本体与 WAL/SHM 侧车文件不进文件清单 —— 库由 VACUUM INTO 单独出一份自洽副本。 */
function skipContentFile(name: string, dbFile: string): boolean {
	if (name === path.basename(dbFile)) return true;
	if (/\.(db-wal|db-shm)$/.test(name)) return true;
	return false;
}

/**
 * VACUUM INTO 一致性快照。WAL 模式下直接 cp 主库会拿到缺最近事务的残缺副本
 * （语义同 scripts/backup-db.mjs）；这里用可写连接打开，SQLite 自己导出完整副本。
 */
function vacuumInto(src: string, target: string): void {
	if (fs.existsSync(target)) fs.rmSync(target);
	const db = new DatabaseSync(src);
	try {
		db.exec("PRAGMA busy_timeout=5000");
		db.exec(`VACUUM INTO '${target.replace(/'/g, "''")}'`);
	} finally {
		db.close();
	}
}

/** 从快照库里读关键表行数；表不存在 / 查询失败记 null，不让统计拖垮备份。 */
function countRows(dbPath: string): Record<string, number | null> {
	const out: Record<string, number | null> = {};
	for (const t of COUNT_TABLES) out[t] = null;
	let db: DatabaseSync | null = null;
	try {
		db = new DatabaseSync(dbPath);
		const tables = new Set(
			db
				.prepare("SELECT name FROM sqlite_master WHERE type='table'")
				.all()
				.map((r) => Object.values(r as Record<string, unknown>)[0])
		);
		for (const t of COUNT_TABLES) {
			if (!tables.has(t)) continue;
			try {
				out[t] = Number(db.prepare(`SELECT COUNT(*) AS n FROM "${t}"`).get()?.n ?? 0);
			} catch {
				out[t] = null;
			}
		}
	} catch {
		/* 库打不开就全部留 null */
	} finally {
		db?.close();
	}
	return out;
}

async function readManifest(env: BackupEnv, ts: string): Promise<BackupManifest> {
	let manifest: BackupManifest;
	try {
		manifest = JSON.parse(await fsp.readFile(manifestPath(env, ts), "utf8")) as BackupManifest;
	} catch {
		throw new Error(`快照不存在或 manifest 损坏：${ts}`);
	}
	return manifest;
}

/**
 * 建一份整站快照。reason 记进清单（如「一键备份」「pre-restore:<ts>」），便于事后追溯。
 * 不依赖任何外部凭证：只写本机 content/backups/app/ 下。
 */
export async function createSnapshot(reason = "", env?: Partial<BackupEnv>): Promise<BackupManifest> {
	const e = resolveEnv(env);
	const ts = genTs();
	const dir = snapDir(e, ts);
	await fsp.mkdir(path.join(dir, "db"), { recursive: true });

	const items: BackupItem[] = [];
	let bytes = 0;
	let counts: Record<string, number | null> = {};
	for (const t of COUNT_TABLES) counts[t] = null;

	// ① 数据库一致性副本
	if (fs.existsSync(e.dbFile)) {
		const dbTarget = path.join(dir, "db", `${ts}.db`);
		vacuumInto(e.dbFile, dbTarget);
		const h = await hashFile(dbTarget);
		items.push({ path: `db/${ts}.db`, ...h });
		bytes += h.bytes;
		counts = countRows(dbTarget);
	}

	// ② content 文件型数据
	const contentFiles: Array<{ rel: string; abs: string }> = [];
	walkFiles(e.contentDir, "content", contentFiles);
	for (const f of contentFiles) {
		if (skipContentFile(path.basename(f.abs), e.dbFile)) continue;
		const h = await hashFile(f.abs);
		const dst = path.join(dir, f.rel);
		await fsp.mkdir(path.dirname(dst), { recursive: true });
		await fsp.copyFile(f.abs, dst);
		items.push({ path: f.rel, ...h });
		bytes += h.bytes;
	}

	// ③ uploads 上传件（与 content 平级，极易被漏掉）
	const uploadFiles: Array<{ rel: string; abs: string }> = [];
	walkFiles(e.uploadsDir, "uploads", uploadFiles);
	for (const f of uploadFiles) {
		const h = await hashFile(f.abs);
		const dst = path.join(dir, f.rel);
		await fsp.mkdir(path.dirname(dst), { recursive: true });
		await fsp.copyFile(f.abs, dst);
		items.push({ path: f.rel, ...h });
		bytes += h.bytes;
	}

	const manifest: BackupManifest = {
		ts,
		createdAt: new Date().toISOString(),
		reason,
		bytes,
		items,
		counts
	};
	await fsp.writeFile(path.join(dir, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");
	return manifest;
}

/** 列出全部快照（新的在前）；manifest 读不出来的坏目录跳过。 */
export async function listSnapshots(env?: Partial<BackupEnv>): Promise<BackupManifest[]> {
	const e = resolveEnv(env);
	let dirs: fs.Dirent[] = [];
	try {
		dirs = await fsp.readdir(rootOf(e), { withFileTypes: true });
	} catch {
		return [];
	}
	const out: BackupManifest[] = [];
	for (const d of dirs) {
		if (!d.isDirectory() || !TS_RE.test(d.name)) continue;
		try {
			out.push(await readManifest(e, d.name));
		} catch {
			/* 坏目录留给人工处理，列表不炸 */
		}
	}
	return out.sort((a, b) => b.ts.localeCompare(a.ts));
}

/** 逐件比对 sha256 与字节数；返回坏件清单，不修改任何文件。 */
export async function verifySnapshot(ts: string, env?: Partial<BackupEnv>): Promise<VerifyResult> {
	assertTs(ts);
	const e = resolveEnv(env);
	const manifest = await readManifest(e, ts);
	const bad: VerifyResult["bad"] = [];
	for (const item of manifest.items) {
		const abs = path.join(snapDir(e, ts), item.path);
		let size: number;
		try {
			size = (await fsp.stat(abs)).size;
		} catch {
			bad.push({ path: item.path, reason: "文件缺失" });
			continue;
		}
		if (size !== item.bytes) {
			bad.push({ path: item.path, reason: `大小不符（期望 ${item.bytes}，实得 ${size}）` });
			continue;
		}
		const h = await hashFile(abs);
		if (h.sha256 !== item.sha256) bad.push({ path: item.path, reason: "校验和不符" });
	}
	return { ok: bad.length === 0, checked: manifest.items.length, bad };
}

/** 只保留最新 keep 份，删除更老的快照；返回被删的 ts 列表。 */
export async function pruneSnapshots(keep: number, env?: Partial<BackupEnv>): Promise<string[]> {
	const all = await listSnapshots(env);
	const n = Math.max(0, Math.floor(keep));
	const removed: string[] = [];
	const e = resolveEnv(env);
	for (const m of all.slice(n)) {
		await fsp.rm(snapDir(e, m.ts), { recursive: true, force: true });
		removed.push(m.ts);
	}
	return removed;
}

/** 删除单个快照。 */
export async function deleteSnapshot(ts: string, env?: Partial<BackupEnv>): Promise<void> {
	assertTs(ts);
	const e = resolveEnv(env);
	await fsp.rm(snapDir(e, ts), { recursive: true, force: true });
}

/**
 * 恢复快照。三道闸：
 *   ① 先 verify，快照本身坏了直接中止，不碰活数据；
 *   ② 覆盖前自动建一份 pre-restore 快照，当前状态可回滚；
 *   ③ 调用方必须显式 confirm: true。
 * 中途失败即中止并如实报错；pre-restore 快照保留作为回滚点。不重启、不杀任何进程。
 */
export async function restoreSnapshot(
	ts: string,
	opts: { confirm?: boolean },
	env?: Partial<BackupEnv>
): Promise<{ ok: true; restored: number; preRestore: string }> {
	assertTs(ts);
	if (opts.confirm !== true) throw new Error("恢复必须显式传入 confirm: true");
	const e = resolveEnv(env);
	await readManifest(e, ts);

	const v = await verifySnapshot(ts, e);
	if (!v.ok) {
		throw new Error(`快照校验未通过，中止恢复：${v.bad.map((b) => b.path).join(", ")}`);
	}

	// 第一道回滚点：覆盖活数据之前，先把当前状态留一份快照。
	const pre = await createSnapshot(`pre-restore:${ts}`, e);

	let restored = 0;
	try {
		const manifest = await readManifest(e, ts);
		for (const item of manifest.items) {
			const abs = path.join(snapDir(e, ts), item.path);
			let dest: string;
			if (item.path.startsWith("content/")) {
				dest = path.join(e.contentDir, path.relative("content", item.path));
			} else if (item.path.startsWith("uploads/")) {
				dest = path.join(e.uploadsDir, path.relative("uploads", item.path));
			} else if (item.path.startsWith("db/")) {
				dest = e.dbFile;
			} else {
				continue; // manifest 自身等不回写
			}
			await fsp.mkdir(path.dirname(dest), { recursive: true });
			await fsp.copyFile(abs, dest);
			restored++;
		}
		// 库已整体替换：清掉残留 WAL/SHM，避免旧事务叠加到恢复出来的库上。
		for (const suffix of ["-wal", "-shm"]) {
			const sidecar = e.dbFile + suffix;
			if (fs.existsSync(sidecar)) await fsp.rm(sidecar, { force: true });
		}
	} catch (err) {
		const msg = err instanceof Error ? err.message : String(err);
		throw new Error(`恢复中途失败，已保留 pre-restore 快照 ${pre.ts}：${msg}`);
	}
	return { ok: true, restored, preRestore: pre.ts };
}

// ── tar.gz 归档（手写 ustar 头 + node:zlib，不引第三方打包包）─────────────────────

function octalField(n: number, len: number): string {
	return n.toString(8).padStart(len - 1, "0") + "\0";
}

function tarHeader(name: string, data: Buffer): Buffer {
	const h = Buffer.alloc(512);
	let prefix = "";
	let nameField = name;
	// ustar 名段 100 字节；超长时把目录部分拆到 prefix 段（155 字节）。
	if (name.length > 100) {
		const idx = name.lastIndexOf("/", name.length - 100);
		if (idx > 0) {
			prefix = name.slice(0, idx);
			nameField = name.slice(idx + 1);
		}
	}
	h.write(nameField, 0, 100, "utf8");
	h.write("0000644", 100, 8, "ascii");
	h.write("0000000", 108, 8, "ascii");
	h.write("0000000", 116, 8, "ascii");
	h.write(octalField(data.length, 12), 124, 12, "ascii");
	h.write(octalField(Math.floor(Date.now() / 1000), 12), 136, 12, "ascii");
	// 校验和段先填空格，求和后再回填。
	h.write("        ", 148, 8, "ascii");
	h.write("0", 156, 1, "ascii"); // typeflag：普通文件
	h.write("ustar\0", 257, 6, "ascii");
	h.write("00", 263, 2, "ascii");
	h.write("backup", 265, 32, "utf8");
	h.write("backup", 297, 32, "utf8");
	h.write("0000000", 329, 8, "ascii");
	h.write("0000000", 337, 8, "ascii");
	h.write(prefix, 345, 155, "utf8");

	let sum = 0;
	for (let i = 0; i < 512; i++) sum += h[i];
	h.write(sum.toString(8).padStart(6, "0") + "\0 ", 148, 8, "ascii");
	return h;
}

/** 把整份快照打成 .tar.gz Buffer；归档内路径与清单一致（content/、uploads/、db/）。 */
export async function buildTarGz(ts: string, env?: Partial<BackupEnv>): Promise<Buffer> {
	assertTs(ts);
	const e = resolveEnv(env);
	const manifest = await readManifest(e, ts);
	const blocks: Buffer[] = [];
	for (const item of manifest.items) {
		const abs = path.join(snapDir(e, ts), item.path);
		const data = await fsp.readFile(abs);
		blocks.push(tarHeader(item.path, data), data);
		const pad = (512 - (data.length % 512)) % 512;
		if (pad) blocks.push(Buffer.alloc(pad));
	}
	// 清单本身也打进归档，压缩包脱离本机目录仍可逐件核对。
	const manifestBuf = Buffer.from(JSON.stringify(manifest, null, 2) + "\n", "utf8");
	blocks.push(tarHeader("manifest.json", manifestBuf), manifestBuf);
	const mpad = (512 - (manifestBuf.length % 512)) % 512;
	if (mpad) blocks.push(Buffer.alloc(mpad));
	// tar 结尾：两个全零块。
	blocks.push(Buffer.alloc(512), Buffer.alloc(512));
	return zlib.gzipSync(Buffer.concat(blocks));
}
