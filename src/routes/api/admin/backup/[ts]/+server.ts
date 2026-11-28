/** DELETE /api/admin/backup/[ts] —— 删除单个快照（manageSettings）。 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { deleteSnapshot, listSnapshots } from "$lib/server/backups.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function DELETE(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!userCan(user, "manageSettings")) return json({ error: "仅站长可删除快照" }, { status: 403 });

	const ts = String(event.params.ts ?? "");
	const existing = await listSnapshots();
	if (!existing.some((s) => s.ts === ts)) return json({ error: "快照不存在" }, { status: 404 });

	try {
		await deleteSnapshot(ts);
	} catch (e) {
		return json({ error: `删除失败：${e instanceof Error ? e.message : "未知错误"}` }, { status: 500 });
	}

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "other",
		target: `backup-delete:${ts}`,
		detail: `删除快照 ${ts}`,
		ip: clientIp(event.request)
	});

	return json({ ok: true });
}
