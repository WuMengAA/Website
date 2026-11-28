/** GET /api/admin/backup/[ts]/download —— 把整份快照打成 .tar.gz 下载（manageSettings）。 */
import type { RequestEvent } from "@sveltejs/kit";
import { json } from "@sveltejs/kit";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { buildTarGz } from "$lib/server/backups.js";

export async function GET(event: RequestEvent) {
	const user = await sessionUser(event);
	if (!user) return json({ error: "未登录" }, { status: 401 });
	if (!userCan(user, "manageSettings")) return json({ error: "仅站长可下载备份" }, { status: 403 });

	const ts = String(event.params.ts ?? "");
	let buf: Buffer;
	try {
		buf = await buildTarGz(ts);
	} catch (e) {
		return json({ error: `打包失败：${e instanceof Error ? e.message : "未知错误"}` }, { status: 404 });
	}

	return new Response(new Uint8Array(buf), {
		headers: {
			"content-type": "application/gzip",
			"content-disposition": `attachment; filename="${ts}.tar.gz"`,
			"content-length": String(buf.length)
		}
	});
}
