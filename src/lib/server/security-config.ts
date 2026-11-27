/**
 * 安全策略配置（2026-11-28）：把写死在代码里的几项安全参数搬到 content/security.json，
 * 后台 /admin/security 可改、改完下一次判定就生效（读文件，不重启）。
 *
 * 默认值与 2026-09-27 那版硬编码逐字一致（5 次失败 / 15 分钟起锁 / 8 小时封顶 / 30 天会话）——
 * 不建这个文件时，行为与改之前完全相同，属于"缺省态不写出来"的延续。
 *
 * 路径走 paths.ts（全工程唯一允许出现 content 字面量的地方）。
 */
import fs from "node:fs";
import path from "node:path";
import { CONTENT_DIR } from "./paths.js";

export interface SecurityConfig {
	/** 同一个账号或同一 IP 累计失败几次开始锁 */
	maxFails: number;
	/** 首次锁定时长（分钟），之后每多一组失败翻倍 */
	lockBaseMin: number;
	/** 指数退避上限（分钟） */
	lockCapMin: number;
	/** 登录会话天数（对新登录生效，已发的 token 不变） */
	sessionTtlDays: number;
}

export const DEFAULT_SECURITY: SecurityConfig = {
	maxFails: 5,
	lockBaseMin: 15,
	lockCapMin: 480,
	sessionTtlDays: 30
};

/** 文件位置（每次现算，测试改 STELARITH_DATA_ROOT 也能跟着走） */
export const securityFile = () => path.join(CONTENT_DIR, "security.json");

function clamp(v: unknown, lo: number, hi: number, dflt: number): number {
	const n = Number(v);
	if (!Number.isFinite(n)) return dflt;
	return Math.min(Math.max(Math.round(n), lo), hi);
}

// 缓存 3 秒：登录路径每条请求都读它（失败计数判定），但后台改完要尽快生效。
let cache: { at: number; cfg: SecurityConfig } | null = null;

export function getSecurityConfig(): SecurityConfig {
	if (cache && Date.now() - cache.at < 3000) return cache.cfg;
	let raw: Partial<SecurityConfig> = {};
	try {
		const f = securityFile();
		if (fs.existsSync(f)) raw = JSON.parse(fs.readFileSync(f, "utf-8")) ?? {};
	} catch {
		raw = {}; // 文件坏了就用默认值，不能因为配置读不出来把人锁在门外
	}
	const cfg: SecurityConfig = {
		maxFails: clamp(raw.maxFails, 1, 20, DEFAULT_SECURITY.maxFails),
		lockBaseMin: clamp(raw.lockBaseMin, 1, 1440, DEFAULT_SECURITY.lockBaseMin),
		lockCapMin: clamp(raw.lockCapMin, 1, 10080, DEFAULT_SECURITY.lockCapMin),
		sessionTtlDays: clamp(raw.sessionTtlDays, 1, 365, DEFAULT_SECURITY.sessionTtlDays)
	};
	cache = { at: Date.now(), cfg };
	return cfg;
}

export function saveSecurityConfig(input: Partial<SecurityConfig>): SecurityConfig {
	const cur = getSecurityConfig();
	const next: SecurityConfig = {
		maxFails: clamp(input.maxFails ?? cur.maxFails, 1, 20, cur.maxFails),
		lockBaseMin: clamp(input.lockBaseMin ?? cur.lockBaseMin, 1, 1440, cur.lockBaseMin),
		lockCapMin: clamp(input.lockCapMin ?? cur.lockCapMin, 1, 10080, cur.lockCapMin),
		sessionTtlDays: clamp(input.sessionTtlDays ?? cur.sessionTtlDays, 1, 365, cur.sessionTtlDays)
	};
	fs.mkdirSync(CONTENT_DIR, { recursive: true });
	fs.writeFileSync(securityFile(), JSON.stringify(next, null, 2), "utf-8");
	cache = { at: Date.now(), cfg: next };
	return next;
}
