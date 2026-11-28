// audit-core 单测（2026-11-28）：钉住哈希链的六个语义。
// 跑法：node packages/audit-core/audit-log.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createAuditLog } from "./audit-log.mjs";

const dir = path.join(os.tmpdir(), "audit-core-test-" + Date.now());
let pass = 0;
function ok(name, fn) {
	fn();
	pass++;
	console.log("  ok", name);
}

const log = createAuditLog({ dir });

// 1. 追加三条，seq 连续、chain 接得上
const a = log.append({ actor: "admin", role: "admin", action: "login", detail: "密码登录", ip: "1.2.3.4" });
const b = log.append({ actor: "admin", role: "admin", action: "content_delete", target: "post:hello", ip: "1.2.3.4" });
const c = log.append({ actor: "editor", role: "editor", action: "content_update", target: "doc:x" });
ok("seq 连续", () => {
	assert.equal(a.seq, 1);
	assert.equal(b.seq, 2);
	assert.equal(c.seq, 3);
});
ok("第一条 prevHash 是创世", () => assert.equal(a.prevHash, "0".repeat(64)));
ok("链相接", () => {
	assert.equal(b.prevHash, a.hash);
	assert.equal(c.prevHash, b.hash);
});

// 2. 整文件自洽
ok("verify ok", () => {
	const v = log.verify();
	assert.equal(v.ok, true);
	assert.equal(v.count, 3);
});

// 3. 篡改中间一条的 detail → 第一处断点必须在第 2 条
ok("篡改能被发现", () => {
	const file = path.join(dir, "audit.jsonl");
	const lines = fs.readFileSync(file, "utf-8").split("\n").filter(Boolean);
	const row = JSON.parse(lines[1]);
	row.detail = "偷偷改一下";
	lines[1] = JSON.stringify(row);
	fs.writeFileSync(file, lines.join("\n") + "\n", "utf-8");
	const v = log.verify();
	assert.equal(v.ok, false);
	assert.equal(v.brokenAt, 2);
	assert.equal(v.reason, "hash_mismatch");
	// 复原，别污染后面的用例
	lines[1] = JSON.stringify(b);
	fs.writeFileSync(file, lines.join("\n") + "\n", "utf-8");
});

// 4. tail 新的在前
ok("tail 顺序", () => {
	const t = log.tail({ limit: 2 });
	assert.equal(t.length, 2);
	assert.equal(t[0].seq, 3);
	assert.equal(t[1].seq, 2);
});

// 5. 新实例接着原链接（进程重启不破链）
ok("重启续链", () => {
	const log2 = createAuditLog({ dir });
	assert.deepEqual(log2.head(), { seq: 3, hash: c.hash });
	const d = log2.append({ actor: "admin", role: "admin", action: "security", detail: "策略更新" });
	assert.equal(d.seq, 4);
	assert.equal(d.prevHash, c.hash);
	const v = log2.verify();
	assert.equal(v.ok, true);
	assert.equal(v.count, 4);
});

// 6. 滚动：超上限就换文件，新文件从创世开始
ok("滚动", () => {
	const rdir = path.join(dir, "roll");
	const rlog = createAuditLog({ dir: rdir, maxBytes: 200 });
	rlog.append({ actor: "a", action: "x", detail: "1".repeat(60) });
	rlog.append({ actor: "a", action: "x", detail: "2".repeat(60) });
	const before = fs.readdirSync(rdir).filter((f) => f.endsWith(".jsonl")).length;
	rlog.append({ actor: "a", action: "x", detail: "3".repeat(60) });
	const after = fs.readdirSync(rdir).filter((f) => f.endsWith(".jsonl")).length;
	assert.ok(after > before, "应滚动出新文件");
	assert.equal(rlog.head().seq, 1, "滚动后 seq 从 1 重新算");
});

// 7. 空目录 / 没有文件时 verify 不炸
ok("空账本 verify", () => {
	const elog = createAuditLog({ dir: path.join(dir, "empty") });
	const v = elog.verify();
	assert.equal(v.ok, true);
	assert.equal(v.count, 0);
});

console.log(`\n${pass} 项全绿  (${dir})`);
