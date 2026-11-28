/**
 * 审计记账 role 覆盖校验（2026-11-28）
 *
 * 账本要能回答「谁以什么权限干的」：每个 recordActivity 调用块都必须带上 role
 * （权限键，如 admin / editor，不是中文展示名）。本测试机械扫描 src 下的 .ts /
 * .svelte 调用点，漏传 role 即红，防止后续新增审计点时把 role 忘了。
 *
 * 纯 node:fs + node:test，不依赖 SvelteKit 运行时。
 */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SRC = path.join(ROOT, "src");

// 排除项：
// - activity.ts：recordActivity 的定义处，不是调用点。
// - hooks.server.ts：他线在改的文件；其中 action="view" 是浏览记录，本就不进账本。
// - admin/login/+page.server.ts：该文件另有他线未提交改动（登录分流），按协作铁律
//   不同开同一文件；两处记账待那条线提交后再补 role，补完从本表移除。
const EXCLUDE_FILES = new Set([
	"src/hooks.server.ts",
	"src/lib/server/activity.ts",
	"src/routes/admin/login/+page.server.ts"
]);

function walk(dir, out = []) {
	for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
		const full = path.join(dir, entry.name);
		if (entry.isDirectory()) walk(full, out);
		else if (/\.(ts|svelte)$/.test(entry.name)) out.push(full);
	}
	return out;
}

/** 提取每个 recordActivity({ ... }) 实参对象的文本（括号配平，跳过字符串内的括号）。 */
function extractActivityBlocks(src) {
	const blocks = [];
	const re = /recordActivity\s*\(/g;
	let m;
	while ((m = re.exec(src))) {
		let i = m.index + m[0].length;
		while (i < src.length && /\s/.test(src[i])) i++;
		if (src[i] !== "{") continue;
		let depth = 0;
		let inStr = null;
		let esc = false;
		const start = i;
		for (; i < src.length; i++) {
			const ch = src[i];
			if (inStr) {
				if (esc) esc = false;
				else if (ch === "\\") esc = true;
				else if (ch === inStr) inStr = null;
				continue;
			}
			if (ch === '"' || ch === "'" || ch === "`") { inStr = ch; continue; }
			if (ch === "{") depth++;
			else if (ch === "}") {
				depth--;
				if (depth === 0) {
					blocks.push(src.slice(start, i + 1));
					break;
				}
			}
		}
	}
	return blocks;
}

const files = walk(SRC).map((f) => path.relative(ROOT, f).replace(/\\/g, "/"));

test("扫描范围内每个 recordActivity 块都带 role", () => {
	const missing = [];
	let total = 0;
	for (const rel of files) {
		if (EXCLUDE_FILES.has(rel)) continue;
		const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
		for (const block of extractActivityBlocks(src)) {
			total++;
			if (!/\brole\s*:/.test(block)) missing.push(rel);
		}
	}
	assert.equal(missing.length, 0, `以下 recordActivity 块缺 role：${missing.join("、")}`);
	assert.ok(total > 0, "应扫到至少一个调用点，否则扫描路径可能失效");
});

test("role 取值不得是中文展示名（只允许权限键或变量引用）", () => {
	const chineseLabel = /role\s*:\s*["'](站长|编辑|审核员|老师|班主任|学生|电教委员|游客)["']/;
	const bad = [];
	for (const rel of files) {
		if (EXCLUDE_FILES.has(rel)) continue;
		const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
		for (const block of extractActivityBlocks(src)) {
			if (chineseLabel.test(block)) bad.push(rel);
		}
	}
	assert.equal(bad.length, 0, `role 落了中文展示名而非权限键：${bad.join("、")}`);
});
