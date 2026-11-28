/**
 * /admin/media 首屏 SSR：附件库总量 + 孤儿清单直出。
 * 页面登录与 viewAdmin 由 hooks.server.ts 统一守卫；这里只细分「能否清理孤儿」。
 */
import type { PageServerLoad } from "./$types";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { listOrphans } from "$lib/server/media-refs.js";

export const load: PageServerLoad = async ({ cookies }) => {
	const user = await sessionUser({ cookies });
	const canPurge = !!user && userCan(user, "manageStorage");
	const { orphans, orphanBytes, totalFiles, totalBytes } = listOrphans();
	return { orphans, orphanBytes, totalFiles, totalBytes, canPurge };
};
