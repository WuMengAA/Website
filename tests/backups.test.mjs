/**
 * 备份快照模块单测：临时数据根下造 content / uploads / sqlite 库，跑完整闭环 ——
 * 建快照 → 校验通过 → 改坏一件 → 校验报坏 → tar.gz 产物校验 → 恢复回滚生效。
 *
 * 不依赖运行中的站点，也不碰生产数据根；所有路径经函数参数注入。
 */
import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { DatabaseSync } from "node:sqlite";
import {
	createSnapshot,
	listSnapshots,
	verifySnapshot,
	restoreSnapshot,
	buildTarGz,
	deleteSnapshot
} from "../src/lib/server/backups.ts";

async function setupLive() {
	const root = await fsp.mkdtemp(path.join(os.tmpdir(), "stelarith-backup-test-"));
	const env = {
		contentDir: path.join(root, "content"),
		uploadsDir: path.join(root, "uploads"),
		dbFile: path.join(root, "content", "stelarith.db")
	};
	await fsp.mkdir(env.contentDir, { recursive: true });
	await fsp.mkdir(env.uploadsDir, { recursive: true });

	const db = new DatabaseSync(env.dbFile);
	db.exec("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT)");
	db.exec("CREATE TABLE sessions (id INTEGER PRIMARY KEY)");
	db.exec("CREATE TABLE attachments (id INTEGER PRIMARY KEY)");
	db.exec("CREATE TABLE activities (id INTEGER PRIMARY KEY)");
	db.prepare("INSERT INTO users (username) VALUES (?)").run("alice");
	db.prepare("INSERT INTO users (username) VALUES (?)").run("bob");
	db.close();

	await fsp.writeFile(path.join(env.contentDir, "nav.json"), JSON.stringify({ v: 1 }));
	await fsp.writeFile(path.join(env.uploadsDir, "a.gif"), Buffer.from("GIF89a-fake-bytes"));
	return { root, env };
}

function countUsers(dbFile) {
	const db = new DatabaseSync(dbFile);
	try {
		return Number(db.prepare("SELECT COUNT(*) AS n FROM users").get().n ?? 0);
	} finally {
		db.close();
	}
}

test("建快照：db / content / uploads 三件齐全，行数记录进 manifest", async () => {
	const { env } = await setupLive();
	const snap = await createSnapshot("state-A", env);

	assert.ok(/^\d{8}T\d{6}\.\d{3}Z$/.test(snap.ts));
	assert.ok(snap.items.some((i) => i.path.startsWith("db/")));
	assert.ok(snap.items.some((i) => i.path.startsWith("content/")));
	assert.ok(snap.items.some((i) => i.path.startsWith("uploads/")));
	assert.equal(snap.counts.users, 2);
	assert.equal(snap.counts.sessions, 0);
	assert.equal(snap.counts.attachments, 0);
	assert.equal(snap.counts.activities, 0);
	for (const item of snap.items) {
		assert.ok(item.sha256 && item.sha256.length === 64);
		assert.ok(item.bytes > 0);
	}
	await deleteSnapshot(snap.ts, env);
});

test("校验：健康快照 verify ok；改坏一件后 verify 报坏且恢复被拦", async () => {
	const { env } = await setupLive();
	const snap = await createSnapshot("state-A", env);

	const good = await verifySnapshot(snap.ts, env);
	assert.equal(good.ok, true);
	assert.equal(good.bad.length, 0);
	assert.equal(good.checked, snap.items.length);

	const target = snap.items.find((i) => i.path.startsWith("content/"));
	assert.ok(target, "清单里应有 content 文件");
	const abs = path.join(env.contentDir, "backups", "app", snap.ts, target.path);
	await fsp.writeFile(abs, "corrupted-bytes");

	const bad = await verifySnapshot(snap.ts, env);
	assert.equal(bad.ok, false);
	assert.equal(bad.bad.length, 1);
	assert.equal(bad.bad[0].path, target.path);

	// 坏快照不允许进入恢复流程。
	await assert.rejects(
		() => restoreSnapshot(snap.ts, { confirm: true }, env),
		/校验未通过/
	);
	await deleteSnapshot(snap.ts, env);
});

test("tar.gz：gzip 魔数正确；系统有 tar 时逐件核对归档路径", async () => {
	const { env } = await setupLive();
	const snap = await createSnapshot("state-A", env);
	const gz = await buildTarGz(snap.ts, env);

	assert.equal(gz[0], 0x1f);
	assert.equal(gz[1], 0x8b);
	assert.ok(gz.length > 20);

	const tmpGz = path.join(env.contentDir, "snap.tar.gz");
	await fsp.writeFile(tmpGz, gz);
	const r = spawnSync("tar", ["-tzf", tmpGz], { encoding: "utf8" });
	if (r.status === 0) {
		const names = r.stdout.split(/\r?\n/).filter(Boolean);
		for (const item of snap.items) {
			assert.ok(names.includes(item.path), `归档内应含 ${item.path}`);
		}
		assert.ok(names.includes("manifest.json"), "归档内应含 manifest.json");
	} else {
		// 本机没有 tar 命令：退化为魔数 + 长度断言。
		assert.ok(gz.length > 100);
	}
	await fsp.rm(tmpGz, { force: true });
	await deleteSnapshot(snap.ts, env);
});

test("恢复：覆盖前自动建 pre-restore 快照，活数据回滚到快照状态", async () => {
	const { env } = await setupLive();
	const snapA = await createSnapshot("state-A", env);

	// 活数据演进到状态 B：改 content、加用户、加上传件。
	await fsp.writeFile(path.join(env.contentDir, "nav.json"), JSON.stringify({ v: 2 }));
	let db = new DatabaseSync(env.dbFile);
	db.prepare("INSERT INTO users (username) VALUES (?)").run("carol");
	db.close();
	await fsp.writeFile(path.join(env.uploadsDir, "b.png"), Buffer.from("png-fake"));
	const snapB = await createSnapshot("state-B", env);

	// 活数据再演进到状态 C。
	await fsp.writeFile(path.join(env.contentDir, "nav.json"), JSON.stringify({ v: 3 }));
	db = new DatabaseSync(env.dbFile);
	db.prepare("INSERT INTO users (username) VALUES (?)").run("dave");
	db.close();

	// 缺 confirm 必须被拒。
	await assert.rejects(
		() => restoreSnapshot(snapB.ts, { confirm: false }, env),
		/confirm: true/
	);

	const result = await restoreSnapshot(snapB.ts, { confirm: true }, env);
	assert.equal(result.ok, true);
	assert.equal(result.restored, snapB.items.length);
	assert.ok(result.preRestore, "应返回 pre-restore 快照 ts");

	// 回滚生效：content 回到 v=2，库回到 3 个用户；快照外多出来的 b.png 保留不删。
	const nav = JSON.parse(await fsp.readFile(path.join(env.contentDir, "nav.json"), "utf8"));
	assert.equal(nav.v, 2);
	assert.equal(countUsers(env.dbFile), 3);
	assert.ok(fs.existsSync(path.join(env.uploadsDir, "a.gif")));
	assert.ok(fs.existsSync(path.join(env.uploadsDir, "b.png")));

	// pre-restore 快照已落盘并记进列表。
	const all = await listSnapshots(env);
	const pre = all.find((s) => s.ts === result.preRestore);
	assert.ok(pre, "pre-restore 快照应在列表中");
	assert.equal(pre.reason, `pre-restore:${snapB.ts}`);

	await deleteSnapshot(snapA.ts, env);
	await deleteSnapshot(snapB.ts, env);
	await deleteSnapshot(result.preRestore, env);
});
