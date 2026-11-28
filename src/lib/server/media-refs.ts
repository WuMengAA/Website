/**
 * 媒体库引用检查与孤儿文件识别。
 *
 * 为什么独立成模块：附件库删除单件是「点哪个删哪个」，但后台需要回答
 * 「哪些上传件已经没人用了」——这要反过来扫 content/ 正文与 JSON 配置，
 * 与上传/删除的写入路径正交，故单独收口在此，便于脱库单测。
 *
 * 目录可注入：默认取 paths.ts 的 CONTENT_DIR / UPLOADS_DIR，测试时传 temp 目录。
 */
import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR, UPLOADS_DIR } from "$lib/server/paths.js";

export interface RefHit {
	/** 相对 content 根的路径（正斜杠）。 */
	source: string;
	/** 在该文件内出现的次数。 */
	count: number;
}

export interface OrphanItem {
	filename: string;
	size: number;
	date: string;
	url: string;
	/** 距上次修改的小时数（grace 期判定用）。 */
	ageHours: number;
}

export interface OrphanListResult {
	orphans: OrphanItem[];
	orphanBytes: number;
	totalFiles: number;
	totalBytes: number;
}

export interface RemoveResult {
	removed: string[];
	bytes: number;
	/** 整批被拒时：这些文件已不再是孤儿（或已不存在），一个都没删。 */
	blocked: string[];
}

interface DirOpts {
	contentDir?: string;
	uploadsDir?: string;
}

/** 备份 / 审计账本 / 缓存目录是历史副本或运行时产物，不算现行引用。 */
const EXCLUDED_TOP = new Set(["backups", "audit", "cache"]);
const SCAN_EXTS = new Set([".md", ".json"]);

function resolveDirs(opts?: DirOpts): Required<DirOpts> {
	return {
		contentDir: opts?.contentDir || CONTENT_DIR,
		uploadsDir: opts?.uploadsDir || UPLOADS_DIR
	};
}

/** 递归列出 content 下待扫描的 .md/.json 文件，跳过顶层排除目录。 */
function walkContent(contentDir: string): string[] {
	const out: string[] = [];
	if (!fs.existsSync(contentDir)) return out;
	const stack = [contentDir];
	while (stack.length) {
		const dir = stack.pop()!;
		let entries: fs.Dirent[];
		try {
			entries = fs.readdirSync(dir, { withFileTypes: true });
		} catch {
			continue;
		}
		for (const ent of entries) {
			const full = path.join(dir, ent.name);
			if (ent.isDirectory()) {
				if (dir === contentDir && EXCLUDED_TOP.has(ent.name)) continue;
				stack.push(full);
			} else if (ent.isFile() && SCAN_EXTS.has(path.extname(ent.name).toLowerCase())) {
				out.push(full);
			}
		}
	}
	return out;
}

/** 文件名转义后拼引用正则：兼容 `/uploads/x.png` 与带绝对域名前缀的写法。 */
function refPattern(filename: string): RegExp {
	const esc = filename.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
	return new RegExp(`(?:https?:\\/\\/[^/]+)?\\/uploads\\/${esc}`, "g");
}

/**
 * 统计单个上传件被哪些内容文件引用。
 * 返回 [{source, count}]；无引用时为空数组。
 */
export function findReferences(filename: string, opts?: DirOpts): RefHit[] {
	const { contentDir } = resolveDirs(opts);
	const clean = path.basename(String(filename || ""));
	if (!clean || clean === "..") return [];
	const re = refPattern(clean);
	const hits: RefHit[] = [];
	for (const file of walkContent(contentDir)) {
		let text: string;
		try {
			text = fs.readFileSync(file, "utf-8");
		} catch {
			continue;
		}
		re.lastIndex = 0;
		let count = 0;
		while (re.exec(text)) count++;
		if (count > 0) {
			hits.push({
				source: path.relative(contentDir, file).split(path.sep).join("/"),
				count
			});
		}
	}
	return hits;
}

/**
 * 全量引用索引：被 /uploads/<name> 引用过的文件名 → 累计次数。
 * 一次扫盘建索引，listOrphans 逐个查 Map，避免每个上传件都重扫一遍 content。
 */
function buildReferenceIndex(contentDir: string): Map<string, number> {
	const index = new Map<string, number>();
	const re = /(?:https?:\/\/[^/]+)?\/uploads\/([^\s"'()\]<>\]]+)/g;
	for (const file of walkContent(contentDir)) {
		let text: string;
		try {
			text = fs.readFileSync(file, "utf-8");
		} catch {
			continue;
		}
		let m: RegExpExecArray | null;
		while ((m = re.exec(text))) {
			const raw = m[1].replace(/[).]+$/, "").trim();
			let name = raw;
			try {
				name = decodeURIComponent(raw);
			} catch {
				/* 非编码字符，原样保留 */
			}
			if (name) index.set(name, (index.get(name) || 0) + 1);
		}
	}
	return index;
}

/**
 * 列出孤儿上传件：未被任何现行内容文件引用，且 mtime 早于 graceHours
 * （默认 24h）。宽限期是为了避免误删「刚上传、正文还没插入链接」的图。
 */
export function listOrphans(opts?: DirOpts & { graceHours?: number; now?: number }): OrphanListResult {
	const { contentDir, uploadsDir } = resolveDirs(opts);
	const graceHours = Number.isFinite(opts?.graceHours) ? Number(opts?.graceHours) : 24;
	const now = opts?.now ?? Date.now();
	const index = buildReferenceIndex(contentDir);

	const orphans: OrphanItem[] = [];
	let orphanBytes = 0;
	let totalFiles = 0;
	let totalBytes = 0;
	if (!fs.existsSync(uploadsDir)) return { orphans, orphanBytes, totalFiles, totalBytes };

	for (const name of fs.readdirSync(uploadsDir)) {
		if (name.startsWith(".")) continue;
		const full = path.join(uploadsDir, name);
		let st: fs.Stats;
		try {
			st = fs.statSync(full);
		} catch {
			continue;
		}
		if (!st.isFile()) continue;
		totalFiles++;
		totalBytes += st.size;
		if (index.has(name)) continue;
		const ageHours = (now - st.mtimeMs) / 3_600_000;
		if (ageHours < graceHours) continue;
		orphans.push({
			filename: name,
			size: st.size,
			date: st.mtime.toISOString().slice(0, 10),
			url: "/uploads/" + name,
			ageHours: Math.round(ageHours * 10) / 10
		});
		orphanBytes += st.size;
	}
	return { orphans, orphanBytes, totalFiles, totalBytes };
}

/**
 * 批量删除孤儿文件（fail-closed）：
 * 删除前对每个文件名重新扫一遍引用——只要有一个已被引用、或已不存在，
 * 整批拒绝、一个都不删，避免「清单是几秒前算的，期间正文刚挂上链接」造成误删。
 */
export function removeOrphans(
	filenames: string[],
	opts: DirOpts & { confirm: boolean }
): RemoveResult {
	const { contentDir, uploadsDir } = resolveDirs(opts);
	const clean = [...new Set(filenames.map((f) => path.basename(String(f || ""))).filter((n) => n && n !== ".."))];

	const blocked: string[] = [];
	for (const name of clean) {
		const stillReferenced = findReferences(name, { contentDir }).length > 0;
		const missing = !fs.existsSync(path.join(uploadsDir, name));
		if (stillReferenced || missing) blocked.push(name);
	}
	if (blocked.length > 0) return { removed: [], bytes: 0, blocked };

	let bytes = 0;
	const removed: string[] = [];
	for (const name of clean) {
		const full = path.join(uploadsDir, name);
		const st = fs.statSync(full);
		fs.unlinkSync(full);
		removed.push(name);
		bytes += st.size;
	}
	return { removed, bytes, blocked: [] };
}
