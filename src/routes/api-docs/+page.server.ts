import type { PageServerLoad } from "./$types";
import { getSiteUrl } from "$lib/server/content-store.js";

/**
 * 开放 API 文档（公开可达，不走后台守卫）。
 * baseUrl 在服务端算好下发：页面里不读 process.env，避免客户端产物把 env 替换成空对象。
 */
export const load: PageServerLoad = async (event) => {
	return { baseUrl: getSiteUrl(event.url.origin) };
};
