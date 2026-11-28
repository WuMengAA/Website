import type { PageServerLoad } from "./$types";
import { sessionUser } from "$lib/server/session.js";
import { can } from "$lib/permissions.js";
import { listTokens, getTokenSettings, DEFAULT_TOKEN_SETTINGS } from "$lib/server/api-tokens.js";

/**
 * 开放 API 管理首屏：令牌掩码列表 + 限频默认值。
 * /admin/* 的登录与 viewAdmin 由 hooks 统一守卫；这里只判 manageSettings 决定可写性。
 * 令牌摘要不下发，明文只在创建成功后的一次性响应里出现。
 */
export const load: PageServerLoad = async (event) => {
	const user = await sessionUser(event);
	return {
		tokens: listTokens(),
		settings: getTokenSettings(),
		defaults: DEFAULT_TOKEN_SETTINGS,
		canWrite: !!user && can(user.role, "manageSettings")
	};
};
