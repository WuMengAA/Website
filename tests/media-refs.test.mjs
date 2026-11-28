// 媒体库引用检查 / 孤儿判定单测：temp 目录造数，不碰真实 content/uploads。
// 运行：node --test --experimental-strip-types --import ./tests/_register-mocks.mjs tests/media-refs.test.mjs
import { test, beforeEach, afterEach } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const { findReferences, listOrphans, removeOrphans } = await import(
	"../src/lib/server/media-refs.ts"
);

let root;
let contentDir;
let uploadsDir;

beforeEach(() => {
	root = fs.mkdtempSync(path.join(os.tmpdir(), "media-refs-"));
	contentDir = path.join(root, "content");
	uploadsDir = path.join(root, "uploads");
	fs.mkdirSync(path.join(contentDir, "posts"), { recursive: true });
	fs.mkdirSync(path.join(contentDir, "backups"), { recursive: true });
	fs.mkdirSync(uploadsDir, { recursive: true });

	const old = Date.now() - 48 * 3600_000;
	const touchOld = (name) => fs.utimesSync(path.join(uploadsDir, name), new Date(old), new Date(old));

	// 1) 被引用件：正文 posts/a.md 引用
	fs.writeFileSync(path.join(uploadsDir, "used.png"), Buffer.alloc(100));
	fs.writeFileSync(path.join(contentDir, "posts", "a.md"), "![](/uploads/used.png)");

	// 2) 未引用且旧（48h 前）→ 应进孤儿清单
	fs.writeFileSync(path.join(uploadsDir, "old-orphan.png"), Buffer.alloc(200));
	touchOld("old-orphan.png");

	// 3) 未引用但刚传 → grace 期内，不进孤儿清单
	fs.writeFileSync(path.join(uploadsDir, "fresh-orphan.png"), Buffer.alloc(300));

	// 4) 仅在 backups/ 里被引用 → 排除目录不算现行引用（旧件，应判孤儿）
	fs.writeFileSync(path.join(uploadsDir, "backup-only.png"), Buffer.alloc(400));
	touchOld("backup-only.png");
	fs.writeFileSync(
		path.join(contentDir, "backups", "snap.json"),
		JSON.stringify({ img: "/uploads/backup-only.png" })
	);
});

afterEach(() => fs.rmSync(root, { recursive: true, force: true }));

test("findReferences 命中现行正文，排除 backups 目录", () => {
	const refs = findReferences("used.png", { contentDir, uploadsDir });
	assert.equal(refs.length, 1);
	assert.equal(refs[0].source, "posts/a.md");
	assert.ok(refs[0].count >= 1);

	assert.equal(findReferences("old-orphan.png", { contentDir, uploadsDir }).length, 0);
	// backups 内的历史副本不计为现行引用
	assert.equal(findReferences("backup-only.png", { contentDir, uploadsDir }).length, 0);
});

test("listOrphans 只收未引用且超过宽限期的件", () => {
	const res = listOrphans({ contentDir, uploadsDir, graceHours: 24 });
	const names = res.orphans.map((o) => o.filename).sort();
	assert.deepEqual(names, ["backup-only.png", "old-orphan.png"]);
	assert.ok(!names.includes("fresh-orphan.png"), "grace 期内刚传的件不进孤儿清单");
	assert.ok(!names.includes("used.png"), "被引用的件不进孤儿清单");

	assert.equal(res.totalFiles, 4);
	assert.equal(res.totalBytes, 100 + 200 + 300 + 400);
	assert.equal(res.orphanBytes, 200 + 400);
});

test("removeOrphans fail-closed：清单生成后被引用，整批拒绝不删", () => {
	const before = listOrphans({ contentDir, uploadsDir, graceHours: 24 });
	const targets = before.orphans.map((o) => o.filename);

	// 期间正文挂上 old-orphan.png 的链接 —— 复核时它已不再是孤儿
	fs.writeFileSync(path.join(contentDir, "posts", "b.md"), "![](/uploads/old-orphan.png)");

	const res = removeOrphans(targets, { confirm: true, contentDir, uploadsDir });
	assert.deepEqual(res.removed, []);
	assert.ok(res.blocked.includes("old-orphan.png"));
	assert.ok(fs.existsSync(path.join(uploadsDir, "old-orphan.png")), "被拒文件不得删除");
});

test("removeOrphans 复核仍为孤儿才删除并汇总字节", () => {
	const res = removeOrphans(["old-orphan.png"], { confirm: true, contentDir, uploadsDir });
	assert.deepEqual(res.removed, ["old-orphan.png"]);
	assert.equal(res.bytes, 200);
	assert.ok(!fs.existsSync(path.join(uploadsDir, "old-orphan.png")));
});
