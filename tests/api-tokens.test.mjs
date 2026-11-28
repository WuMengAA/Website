/**
 * 开放 API 令牌（src/lib/server/api-tokens.ts）单测。
 *
 * 覆盖：创建 → 列表掩码 → 校验通过 → 吊销后校验失败；
 * 过期令牌拒绝；落盘只存摘要、不落明文；设置读写往返。
 * 存储路径指向临时目录，不碰运行时 content/。
 */
import assert from "node:assert/strict";
import test, { beforeEach, afterEach } from "node:test";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import {
	createToken,
	listTokens,
	revokeToken,
	verifyTokenValue,
	touchToken,
	getTokenSettings,
	saveTokenSettings
} from "../src/lib/server/api-tokens.ts";

let tmpDir;
let filePath;

beforeEach(() => {
	tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "stelarith-tokens-"));
	filePath = path.join(tmpDir, "api-tokens.json");
});

afterEach(() => {
	fs.rmSync(tmpDir, { recursive: true, force: true });
});

test("创建令牌：明文只在返回值出现，落盘只存 SHA-256 摘要", () => {
	const { token, record } = createToken({ name: "备份脚本", createdBy: "owner", filePath });

	assert.match(token, /^[A-Za-z0-9_-]+$/);
	assert.equal(token.length, 43, "32 字节 base64url 应为 43 字符");
	assert.equal(record.prefix, token.slice(0, 8));
	assert.match(record.hash, /^[0-9a-f]{64}$/, "hash 为 sha256 hex");
	assert.equal(record.name, "备份脚本");
	assert.deepEqual(record.scopes, ["read"]);

	const onDisk = JSON.parse(fs.readFileSync(filePath, "utf-8"));
	assert.equal(onDisk.items[0].hash, record.hash);
	assert.ok(!JSON.stringify(onDisk).includes(token), "落盘内容不得包含明文");
});

test("列表掩码：不回传 hash 字段", () => {
	createToken({ name: "A", createdBy: "owner", filePath });
	const list = listTokens(filePath);
	assert.equal(list.length, 1);
	assert.equal(list[0].hash, undefined);
	assert.equal(list[0].prefix?.length, 8);
});

test("校验：明文通过；错误值 / 空串拒绝", () => {
	const { token } = createToken({ name: "B", createdBy: "owner", filePath });
	assert.ok(verifyTokenValue(token, filePath), "正确明文应通过");
	assert.equal(verifyTokenValue(token + "x", filePath), null);
	assert.equal(verifyTokenValue("wrong", filePath), null);
	assert.equal(verifyTokenValue("", filePath), null);
	assert.equal(verifyTokenValue(null, filePath), null);
});

test("吊销后校验失败，重复吊销返回 false", () => {
	const { token, record } = createToken({ name: "C", createdBy: "owner", filePath });
	assert.ok(verifyTokenValue(token, filePath));
	assert.equal(revokeToken(record.id, filePath), true);
	assert.equal(verifyTokenValue(token, filePath), null);
	assert.equal(revokeToken(record.id, filePath), false, "已吊销不可重复吊销");
});

test("过期令牌校验失败", () => {
	const past = new Date(Date.now() - 1000).toISOString();
	const { token } = createToken({ name: "D", createdBy: "owner", expiresAt: past, filePath });
	assert.equal(verifyTokenValue(token, filePath), null);
});

test("touchToken 刷新 lastUsedAt", () => {
	const { record } = createToken({ name: "E", createdBy: "owner", filePath });
	assert.equal(record.lastUsedAt, undefined);
	touchToken(record.id, filePath);
	const hit = listTokens(filePath).find((t) => t.id === record.id);
	assert.ok(hit.lastUsedAt);
});

test("限频设置读写往返并夹紧范围", () => {
	assert.equal(getTokenSettings(filePath).limitPerMinute, 60);
	const saved = saveTokenSettings({ limitPerMinute: 120 }, filePath);
	assert.equal(saved.limitPerMinute, 120);
	assert.equal(getTokenSettings(filePath).limitPerMinute, 120);

	const clamped = saveTokenSettings({ limitPerMinute: 999999 }, filePath);
	assert.ok(clamped.limitPerMinute <= 10000);
	const bad = saveTokenSettings({ limitPerMinute: "abc" }, filePath);
	assert.equal(bad.limitPerMinute, 10000, "非法值回退到当前值（上一步夹紧后的 10000）");
});
