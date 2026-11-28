/**
 * 站点级备份 API（manageSettings，站长级）。
 *
 *   GET  /api/admin/backup            —— 快照列表（含逐件校验结果）
 *   POST /api/admin/backup            —— 一键备份（body { reason? }）
 *
 * 注意：这是整站备份（库 + content + uploads），与 /api/backup（普通用户导出自己的内容）无关。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { listSnapshots, verifySnapshot, createSnapshot } from "$lib/server/backups.js";
import { recordActivity } from "$lib/server/activity.js";

function clientIp(request: Request): string {
	const h = request.headers;
	const fwd = h.get("x-forwarded-for") || h.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

function errMsg(e: unknown, fallback: string): string {
	return e instanceof Error ? e.message : fallback;
}

export async function GET(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!userCan(user, "manageSettings")) return json({ error: "仅站长可查看备份" }, { status: 403 });

	const snapshots = await listSnapshots();
	const rows = [];
	for (const s of snapshots) {
		const v = await verifySnapshot(s.ts);
		rows.push({
			ts: s.ts,
			createdAt: s.createdAt,
			reason: s.reason,
			bytes: s.bytes,
			items: s.items.length,
			counts: s.counts,
			integrity: v.ok ? "ok" : "bad",
			bad: v.bad
		});
	}
	return json({ snapshots: rows });
}

export async function POST(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!userCan(user, "manageSettings")) return json({ error: "仅站长可执行备份" }, { status: 403 });

	const body = (await event.request.json().catch(() => ({}))) as { reason?: unknown };
	const reason = String(body.reason ?? "").trim().slice(0, 200);

	let manifest;
	try {
		manifest = await createSnapshot(reason);
	} catch (e) {
		return json({ error: `备份失败：${errMsg(e, "未知错误")}` }, { status: 500 });
	}

	await recordActivity({
		userId: user.id,
		username: user.username,
		role: user.role,
		action: "other",
		target: `backup:${manifest.ts}`,
		detail: `一键备份：${manifest.items.length} 件 / ${manifest.bytes} 字节${reason ? `（${reason}）` : ""}`,
		ip: clientIp(event.request)
	});

	return json({
		ok: true,
		snapshot: {
			ts: manifest.ts,
			createdAt: manifest.createdAt,
			reason: manifest.reason,
			bytes: manifest.bytes,
			items: manifest.items.length,
			counts: manifest.counts
		}
	});
}
