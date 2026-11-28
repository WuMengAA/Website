/** DELETE /api/admin/tokens/[id] —— 吊销令牌（软删除，记录保留备查）。 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { can } from "$lib/permissions.js";
import { sessionUser } from "$lib/server/session.js";
import { revokeToken, listTokens } from "$lib/server/api-tokens.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function DELETE(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageSettings")) return json({ error: "仅站长可管理开放 API 令牌" }, { status: 403 });

	const id = String(event.params.id || "");
	const before = listTokens().find((t) => t.id === id);
	const ok = revokeToken(id);
	if (!ok) return json({ error: "令牌不存在或已吊销" }, { status: 404 });

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "security",
		target: `open-token:${id}`,
		detail: `吊销开放 API 令牌「${before?.name || id}」`,
		ip: clientIp(event.request)
	});

	return json({ ok: true });
}
