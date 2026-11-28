import type { PageServerLoad } from "./$types";
import { sessionUser } from "$lib/server/session.js";
import { userCan } from "$lib/permissions.js";
import { listSnapshots, verifySnapshot } from "$lib/server/backups.js";

/**
 * 备份中心首屏：快照列表 + 逐件完整性校验结果（服务端直出）。
 * 页面登录由 hooks.server.ts 守卫；能否写再看 manageSettings。
 */
export const load: PageServerLoad = async (event) => {
	const user = await sessionUser(event);
	const canWrite = !!user && userCan(user, "manageSettings");

	const snapshots = [];
	if (user) {
		const all = await listSnapshots();
		for (const s of all) {
			const v = await verifySnapshot(s.ts);
			snapshots.push({
				ts: s.ts,
				createdAt: s.createdAt,
				reason: s.reason,
				bytes: s.bytes,
				items: s.items.length,
				counts: s.counts,
				integrity: v.ok ? ("ok" as const) : ("bad" as const),
				bad: v.bad
			});
		}
	}

	return { snapshots, canWrite };
};
