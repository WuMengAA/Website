/** GET /api/open/v1/health —— 存活探针。 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { authenticateOpenApi, rateLimitHeaders } from "$lib/server/open-api.js";

export async function GET(event: RequestEvent) {
	const auth = authenticateOpenApi(event.request);
	if (!auth.ok) return auth.response;

	return json({ ok: true, ts: new Date().toISOString() }, { headers: rateLimitHeaders(auth.rate) });
}
