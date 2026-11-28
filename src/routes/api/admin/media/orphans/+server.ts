/**
 * 附件库孤儿文件：清单（GET）与批量清理（POST）。
 *
 * 与 /api/media 单文件删除分开：单件删除是编辑器日常操作（manageFiles），
 * 孤儿清理是跨账号的强制存储回收，按规范用更窄的 manageStorage 门控并记审计。
 */
import { json } from "@sveltejs/kit";
import type { RequestEvent } from "@sveltejs/kit";
import { getApiUser } from "$lib/server/api-auth.js";
import { can } from "$lib/permissions.js";
import { recordActivity } from "$lib/server/activity.js";
import { listOrphans, removeOrphans } from "$lib/server/media-refs.js";

function clientIp(request: Request): string {
	const fwd = request.headers.get("x-forwarded-for") || request.headers.get("x-real-ip") || "";
	return (fwd.split(",")[0] || "").trim().slice(0, 64);
}

export async function GET({ request }: RequestEvent) {
	const user = await getApiUser(request);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!can(user.role, "manageFiles")) return json({ error: "无权管理附件库" }, { status: 403 });
	return json(listOrphans());
}

export async function POST({ request }: RequestEvent) {
	const user = await getApiUser(request);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	// 强制清理孤儿属于存储治理，仅站长级（manageStorage）可执行。
	if (!can(user.role, "manageStorage")) return json({ error: "仅站长可清理孤儿文件" }, { status: 403 });

	const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
	const filenames = Array.isArray(body.filenames) ? body.filenames.map(String) : [];
	if (body.confirm !== true) return json({ error: "缺少二次确认标记" }, { status: 400 });
	if (filenames.length === 0) return json({ error: "未选择文件" }, { status: 400 });

	const result = removeOrphans(filenames, { confirm: true });
	// fail-closed：任一文件已被引用或已不存在，整批被拒，不做部分删除。
	if (result.blocked.length > 0) {
		return json(
			{ error: "部分文件已被引用或已不存在，整批已取消", blocked: result.blocked },
			{ status: 409 }
		);
	}

	await recordActivity({
		username: user.username,
		role: user.role,
		action: "media_delete",
		target: `孤儿清理 ×${result.removed.length}`,
		detail: `删除孤儿文件 ${result.removed.length} 个，共 ${result.bytes} 字节`,
		ip: clientIp(request)
	});

	return json({ ok: true, removed: result.removed, bytes: result.bytes });
}
