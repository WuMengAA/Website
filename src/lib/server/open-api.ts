/**
 * 对外开放 API（/api/open/v1/**）统一鉴权与限频入口。
 *
 * 三个只读端点共用这里的判定，避免各自抄一遍 Bearer 解析 / 401 / 429 分支：
 *   ① 解析 Authorization: Bearer；
 *   ② 校验令牌存在、未吊销、未过期；
 *   ③ 滑动窗口限频；放行后刷新 lastUsedAt。
 * 鉴权失败一律 401，限频拒绝 429 并带 Retry-After 与 X-RateLimit-* 头。
 */
import { json } from "@sveltejs/kit";
import {
	verifyTokenValue,
	touchToken,
	getTokenSettings,
	type ApiToken
} from "./api-tokens.js";
import { SlidingWindowRateLimiter, type RateLimitResult } from "./api-rate-limit.js";

// 单进程长驻：模块级复用同一窗口 Map，跨请求累计。
const limiter = new SlidingWindowRateLimiter();

function bearerToken(request: Request): string | null {
	const h = request.headers.get("authorization") ?? "";
	const m = /^Bearer\s+(.+)$/i.exec(h);
	return m ? m[1].trim() : null;
}

export interface OpenAuthSuccess {
	ok: true;
	token: ApiToken;
	rate: RateLimitResult;
}

export type OpenAuthResult = OpenAuthSuccess | { ok: false; response: Response };

/** 限频响应头（成功与拒绝都下发，方便调用方观测配额）。 */
export function rateLimitHeaders(rate: RateLimitResult): Record<string, string> {
	return {
		"X-RateLimit-Limit": String(rate.limit),
		"X-RateLimit-Remaining": String(rate.remaining),
		"X-RateLimit-Reset": String(Math.ceil(rate.resetAt / 1000))
	};
}

export function authenticateOpenApi(request: Request): OpenAuthResult {
	const settings = getTokenSettings();

	const value = bearerToken(request);
	if (!value) {
		return { ok: false, response: json({ error: "缺少 Authorization: Bearer 令牌" }, { status: 401 }) };
	}

	const token = verifyTokenValue(value);
	if (!token) {
		return { ok: false, response: json({ error: "令牌无效、已吊销或已过期" }, { status: 401 }) };
	}

	const rate = limiter.check(token.id, settings.limitPerMinute);
	if (!rate.allowed) {
		const retryAfter = Math.max(1, Math.ceil((rate.resetAt - Date.now()) / 1000));
		return {
			ok: false,
			response: json(
				{ error: "请求过于频繁，请稍后再试" },
				{ status: 429, headers: { ...rateLimitHeaders(rate), "Retry-After": String(retryAfter) } }
			)
		};
	}

	touchToken(token.id);
	return { ok: true, token, rate };
}
