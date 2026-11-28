/** GET /api/open/v1/posts?limit&offset —— 已发布文章摘要列表（不含正文）。 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { listItems, toSummary } from "$lib/server/content-store.js";
import { authenticateOpenApi, rateLimitHeaders } from "$lib/server/open-api.js";

function clampInt(v: string | null, dflt: number, lo: number, hi: number): number {
	const n = Number(v);
	if (!Number.isFinite(n)) return dflt;
	return Math.min(Math.max(Math.round(n), lo), hi);
}

export async function GET(event: RequestEvent) {
	const auth = authenticateOpenApi(event.request);
	if (!auth.ok) return auth.response;

	const limit = clampInt(event.url.searchParams.get("limit"), 20, 1, 50);
	const offset = clampInt(event.url.searchParams.get("offset"), 0, 0, 100000);

	const all = listItems("posts").filter((i) => i.status === "published");
	const items = all.slice(offset, offset + limit).map(toSummary);

	return json(
		{ items, total: all.length, limit, offset },
		{ headers: rateLimitHeaders(auth.rate) }
	);
}
