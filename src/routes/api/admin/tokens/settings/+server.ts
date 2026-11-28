/**
 * 开放 API 限频配置：默认每分钟每令牌请求次数。
 * GET 读取（viewAdmin 即可看），PUT 保存需 manageSettings。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { can } from "$lib/permissions.js";
import { sessionUser } from "$lib/server/session.js";
import { getTokenSettings, saveTokenSettings, DEFAULT_TOKEN_SETTINGS } from "$lib/server/api-tokens.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function GET(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "viewAdmin")) return json({ error: "无后台权限" }, { status: 403 });
	return json({ settings: getTokenSettings(), defaults: DEFAULT_TOKEN_SETTINGS });
}

export async function PUT(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageSettings")) return json({ error: "仅站长可修改限频配置" }, { status: 403 });

	const body = (await event.request.json().catch(() => ({}))) as { limitPerMinute?: unknown };
	const next = saveTokenSettings({ limitPerMinute: body.limitPerMinute });

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "security",
		target: "open-api-rate-limit",
		detail: `开放 API 限频调整为每分钟 ${next.limitPerMinute} 次`,
		ip: clientIp(event.request)
	});

	return json({ ok: true, settings: next });
}
