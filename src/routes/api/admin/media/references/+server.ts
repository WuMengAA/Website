/**
 * 单个上传件的引用明细：供后台「存储体检」按文件名反查它被哪些正文/配置引用。
 * 只读，门控与附件库一致（manageFiles）。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { getApiUser } from "$lib/server/api-auth.js";
import { can } from "$lib/permissions.js";
import { findReferences } from "$lib/server/media-refs.js";

export async function GET({ request, url }: RequestEvent) {
	const user = await getApiUser(request);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageFiles")) return json({ error: "无权管理附件库" }, { status: 403 });

	const file = (url.searchParams.get("file") || "").trim();
	if (!file) return json({ error: "缺少文件名" }, { status: 400 });

	const references = findReferences(file);
	return json({ file, references, orphan: references.length === 0 });
}
