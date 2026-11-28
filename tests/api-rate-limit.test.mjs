/**
 * 开放 API 限频器（src/lib/server/api-rate-limit.ts）单测。
 * 时钟注入：不等待真实时间，直接推进虚拟时钟验证窗口滚动恢复。
 */
import assert from "node:assert/strict";
import test from "node:test";
import { SlidingWindowRateLimiter } from "../src/lib/server/api-rate-limit.ts";

test("窗口内 60 次放行，第 61 次拒绝并给出剩余与重置时间", () => {
	let t = 1_000_000;
	const limiter = new SlidingWindowRateLimiter({ now: () => t, windowMs: 60_000 });

	let last;
	for (let i = 0; i < 60; i++) {
		last = limiter.check("tok-1", 60);
		assert.equal(last.allowed, true, `第 ${i + 1} 次应放行`);
		assert.equal(last.limit, 60);
	}
	assert.equal(last.remaining, 0);

	const blocked = limiter.check("tok-1", 60);
	assert.equal(blocked.allowed, false);
	assert.equal(blocked.remaining, 0);
	assert.ok(blocked.resetAt > t);
});

test("窗口滚动后配额恢复", () => {
	let t = 1_000_000;
	const limiter = new SlidingWindowRateLimiter({ now: () => t, windowMs: 60_000 });

	for (let i = 0; i < 60; i++) limiter.check("tok-1", 60);
	assert.equal(limiter.check("tok-1", 60).allowed, false);

	// 推进到窗口外：最早一批记录全部过期，配额恢复。
	t += 60_001;
	const after = limiter.check("tok-1", 60);
	assert.equal(after.allowed, true);
	assert.equal(after.remaining, 59);
});

test("不同令牌各自独立计数", () => {
	let t = 2_000_000;
	const limiter = new SlidingWindowRateLimiter({ now: () => t, windowMs: 60_000 });

	for (let i = 0; i < 60; i++) limiter.check("tok-A", 60);
	assert.equal(limiter.check("tok-A", 60).allowed, false);
	assert.equal(limiter.check("tok-B", 60).allowed, true, "B 不受 A 配额影响");
});

test("按令牌覆写配额上限", () => {
	let t = 3_000_000;
	const limiter = new SlidingWindowRateLimiter({ now: () => t, windowMs: 60_000 });

	assert.equal(limiter.check("tok-C", 5).allowed, true);
	for (let i = 0; i < 4; i++) limiter.check("tok-C", 5);
	assert.equal(limiter.check("tok-C", 5).allowed, false, "覆写为 5 次后第 6 次拒绝");
});
