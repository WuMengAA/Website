import type { PageServerLoad } from "./$types";
import { getSecurityConfig, DEFAULT_SECURITY } from "$lib/server/security-config.js";
import { listActivities, activitySummary } from "$lib/server/activity.js";

/**
 * 安全中心首屏：策略 + 审计流（服务端直出）。
 * 权限由 hooks.server.ts 统一守卫（/admin/* 需 viewAdmin），本页自动满足。
 * 当前锁定名单要查库（表在首次登录时才建），交给页面 onMount 打 /api/admin/security 取。
 */
export const load: PageServerLoad = async () => {
	const { items } = await listActivities({ limit: 30 });
	return {
		config: getSecurityConfig(),
		defaults: DEFAULT_SECURITY,
		summary: await activitySummary(),
		activities: items
	};
};
