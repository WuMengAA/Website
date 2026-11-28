/**
 * 开放 API 令牌管理（manageSettings，站长级）。
 *
 * GET  掩码列表：只回前 8 位前缀，不带摘要。
 * POST 创建：明文令牌仅在本次响应出现一次；落盘只存 SHA-256 摘要。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { can } from "$lib/permissions.js";
import { sessionUser } from "$lib/server/session.js";
import { createToken, listTokens } from "$lib/server/api-tokens.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function GET(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageSettings")) return json({ error: "仅站长可管理开放 API 令牌" }, { status: 403 });

	return json({ tokens: listTokens() });
}

export async function POST(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageSettings")) return json({ error: "仅站长可管理开放 API 令牌" }, { status: 403 });

	const body = (await event.request.json().catch(() => ({}))) as {
		name?: string;
		scopes?: unknown;
		expiresAt?: string;
	};
	const name = String(body.name || "").trim();
	if (!name) return json({ error: "请填写令牌名称" }, { status: 400 });

	let expiresAt: string | undefined;
	if (body.expiresAt) {
		const t = Date.parse(String(body.expiresAt));
		if (!Number.isFinite(t)) return json({ error: "过期时间格式不正确" }, { status: 400 });
		expiresAt = new Date(t).toISOString();
	}

	const scopes = Array.isArray(body.scopes)
		? [...new Set(body.scopes.map((s) => String(s)).filter(Boolean))]
		: ["read"];

	const { token, record } = createToken({
		name,
		scopes,
		createdBy: user.username,
		expiresAt
	});

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "security",
		target: `open-token:${record.id}`,
		detail: `创建开放 API 令牌「${record.name}」（前缀 ${record.prefix}…）`,
		ip: clientIp(event.request)
	});

	// 明文只在这一次响应里出现；后续任何读取都只返回掩码记录。
	const { hash: _hash, ...masked } = record;
	return json({ ok: true, token, record: masked });
}
