/**
 * 安全中心 API（2026-11-28）
 *
 * GET  /api/admin/security —— 安全策略 + 当前被锁定的账号/IP + 最近审计流（需 viewAdmin）
 * PUT  /api/admin/security —— 保存安全策略（需 manageSettings，站长级）
 *
 * 为什么单独开这个路由而不是塞进 /api/settings：
 * 站点设置是"文案与展示"，改错了顶多难看；安全策略改错了会把人锁在门外，
 * 两者权限同级但也该分开记账（审计流里看得到"谁动了安全策略"）。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { getApiUser } from "$lib/server/api-auth.js";
import { can } from "$lib/permissions.js";
import { getSecurityConfig, saveSecurityConfig, DEFAULT_SECURITY } from "$lib/server/security-config.js";
import { listActivities, activitySummary, recordActivity } from "$lib/server/activity.js";
import { getDb } from "$lib/server/db.js";

/** 当前仍在锁定期内的账号/IP。表由 login-guard 首次登录时才建，所以查不到就返回空。 */
async function lockedRows() {
	try {
		const db = getDb();
		const now = new Date().toISOString();
		const rows = (await db
			.prepare(
				"SELECT key, fail_count, locked_until FROM login_attempts WHERE locked_until <> '' AND locked_until > ? ORDER BY locked_until ASC LIMIT 50"
			)
			.all(now)) as any[];
		return rows.map((r) => ({
			key: String(r?.key || "").replace(/^login:/, ""),
			failCount: Number(r?.fail_count || 0),
			lockedUntil: String(r?.locked_until || ""),
			remainMin: Math.max(0, Math.ceil((Date.parse(String(r?.locked_until || "")) - Date.now()) / 60000))
		}));
	} catch {
		return [];
	}
}

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function GET({ request }: RequestEvent) {
	const user = await getApiUser(request);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "viewAdmin")) return json({ error: "无后台权限" }, { status: 403 });

	const { items } = await listActivities({ limit: 20 });
	return json({
		config: getSecurityConfig(),
		defaults: DEFAULT_SECURITY,
		locks: await lockedRows(),
		summary: await activitySummary(),
		activities: items
	});
}

export async function PUT({ request }: RequestEvent) {
	const user = await getApiUser(request);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	// 写动作必须是站长级：安全策略能让全站登录不可用，等同于拿钥匙关门。
	if (!can(user.role, "manageSettings")) return json({ error: "仅站长可修改安全策略" }, { status: 403 });

	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const next = saveSecurityConfig(body as any);

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "security",
		detail: `安全策略更新：失败 ${next.maxFails} 次锁 ${next.lockBaseMin} 分钟（上限 ${next.lockCapMin} 分钟）、会话 ${next.sessionTtlDays} 天`,
		ip: clientIp(request)
	});

	return json({ ok: true, config: next });
}
