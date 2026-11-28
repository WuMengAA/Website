/**
 * 开放 API 限频：进程内滑动窗口，按令牌 id 计数。
 *
 * 选滑动窗口而不是固定窗口：固定窗口在边界处允许两倍配额的突发流量；
 * 这里只是站点只读 API，内存实现足够，重启后计数清零属可接受边界。
 * 时钟与窗口长度可注入，便于单测在不等待真实时间的前提下验证滚动恢复。
 */

export interface RateLimitResult {
	allowed: boolean;
	limit: number;
	remaining: number;
	/** 当前窗口最早一次记录过期的 epoch 毫秒；拒绝时即 Retry-After 的依据。 */
	resetAt: number;
}

export interface RateLimiterOptions {
	/** 窗口长度毫秒，默认 1 分钟。 */
	windowMs?: number;
	/** 可注入时钟；默认 Date.now。 */
	now?: () => number;
}

export class SlidingWindowRateLimiter {
	private readonly hits = new Map<string, number[]>();
	private readonly windowMs: number;
	private readonly now: () => number;

	constructor(opts: RateLimiterOptions = {}) {
		this.windowMs = opts.windowMs ?? 60 * 1000;
		this.now = opts.now ?? (() => Date.now());
	}

	/**
	 * 记一次访问并判定是否放行。
	 * @param key 计数键（令牌 id）
	 * @param limit 本窗口内允许次数；可按调用方覆写全局默认。
	 */
	check(key: string, limit: number): RateLimitResult {
		const now = this.now();
		const windowStart = now - this.windowMs;
		const arr = (this.hits.get(key) ?? []).filter((t) => t > windowStart);

		if (arr.length < limit) {
			arr.push(now);
			this.hits.set(key, arr);
			const resetAt = arr[0] + this.windowMs;
			return { allowed: true, limit, remaining: Math.max(limit - arr.length, 0), resetAt };
		}

		const resetAt = arr[0] + this.windowMs;
		return { allowed: false, limit, remaining: 0, resetAt };
	}
}
