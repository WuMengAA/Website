/** GET /api/open/v1/site —— 站点概况（名称 / 地址 / 版本 / 内容计数）。 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { getSettings, getSiteUrl, listItems } from "$lib/server/content-store.js";
import { authenticateOpenApi, rateLimitHeaders } from "$lib/server/open-api.js";
import { SITE_VERSION } from "virtual:stelarith-version";

const published = (section: "posts" | "projects" | "docs") =>
	listItems(section).filter((i) => i.status === "published").length;

export async function GET(event: RequestEvent) {
	const auth = authenticateOpenApi(event.request);
	if (!auth.ok) return auth.response;

	const settings = getSettings();
	return json(
		{
			name: settings.siteName || settings.title,
			url: getSiteUrl(),
			version: SITE_VERSION,
			counts: {
				posts: published("posts"),
				projects: published("projects"),
				docs: published("docs")
			}
		},
		{ headers: rateLimitHeaders(auth.rate) }
	);
}
