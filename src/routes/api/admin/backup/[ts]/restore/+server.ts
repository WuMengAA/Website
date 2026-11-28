/**
 * POST /api/admin/backup/[ts]/restore —— 恢复快照（manageSettings）。
 *
 * body 必须 { confirm: true }；服务端会先校验快照、再自动建 pre-restore 快照，然后覆盖回
 * content / uploads / 主库。中途失败即中止，pre-restore 快照保留作回滚点。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { restoreSnapshot } from "$lib/server/backups.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function POST(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!userCan(user, "manageSettings")) return json({ error: "仅站长可恢复备份" }, { status: 403 });

	const ts = String(event.params.ts ?? "");
	const body = (await event.request.json().catch(() => ({}))) as { confirm?: unknown };
	if (body.confirm !== true) return json({ error: "需显式确认恢复（confirm: true）" }, { status: 400 });

	let result: { ok: true; restored: number; preRestore: string };
	try {
		result = await restoreSnapshot(ts, { confirm: true });
	} catch (e) {
		return json({ error: `恢复失败：${e instanceof Error ? e.message : "未知错误"}` }, { status: 400 });
	}

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "other",
		target: `restore:${ts}`,
		detail: `恢复快照 ${ts}（${result.restored} 件），前置快照 ${result.preRestore}`,
		ip: clientIp(event.request)
	});

	return json({ ok: true, ...result });
}
