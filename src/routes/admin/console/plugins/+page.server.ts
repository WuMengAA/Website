import { fail, redirect } from "@sveltejs/kit";
import { verifyToken } from "$lib/server/auth.js";
import { userCan } from "$lib/permissions.js";
import { cloudHttpBase, cloudViewerToken } from "$lib/server/broadcast.js";
import type { Actions, PageServerLoad } from "./$types";

// P2 插件中心管理页（2026-12-09）。
// 数据真源在云端 /api/admin/plugins 与 /api/admin/plugin-policy；
// 本站只做平台身份守卫 + 服务端代理，不把云端长期令牌下发到浏览器。
type Plugin = Record<string, unknown> & {
	id?: string;
	name?: string;
	version?: string;
	kind?: string;
	status?: string;
	enabled?: boolean;
	installs?: number;
};

type Policy = { mode?: string; allowed?: string[]; blocked?: string[] };

async function guard(cookies: import("@sveltejs/kit").Cookies) {
	const u = await verifyToken(cookies.get("admin_token") ?? "");
	if (!u || !userCan(u, "manageSettings")) throw redirect(303, "/admin/login");
	return u;
}

async function cloudCall(path: string, init: RequestInit = {}) {
	const base = cloudHttpBase();
	const token = cloudViewerToken();
	if (!base || !token) throw new Error("云端管理令牌未配置（CLOUD_VIEWER_TOKEN）");
	const response = await fetch(base + path, {
		...init,
		headers: {
			Authorization: `Bearer ${token}`,
			accept: "application/json",
			...(init.body ? { "content-type": "application/json" } : {}),
			...(init.headers ?? {})
		},
		signal: AbortSignal.timeout(8000)
	});
	const text = await response.text();
	let json: unknown = null;
	try {
		json = JSON.parse(text);
	} catch {
		json = { error: text.slice(0, 200) };
	}
	if (!response.ok) {
		const error =
			json && typeof json === "object" && "error" in json
				? String((json as { error?: unknown }).error ?? "")
				: `HTTP ${response.status}`;
		throw new Error(error || `HTTP ${response.status}`);
	}
	return json as { plugins?: Plugin[]; policy?: Policy };
}

export const load: PageServerLoad = async ({ cookies, url }) => {
	const u = await guard(cookies);
	let plugins: Plugin[] = [];
	let policy: Policy = { mode: "all", allowed: [], blocked: [] };
	let cloudError = "";
	try {
		const data = await cloudCall("/api/admin/plugins");
		plugins = Array.isArray(data.plugins) ? data.plugins : [];
		policy = data.policy ?? policy;
	} catch (e) {
		cloudError = (e as Error)?.message || "云端不可达";
	}
	const editId = (url.searchParams.get("edit") ?? "").trim();
	const editing = editId ? plugins.find((p) => p.id === editId) ?? null : null;
	return {
		user: u.displayName || u.username,
		plugins,
		policy,
		editing,
		cloudError
	};
};

function jsonBody(plugin: Plugin) {
	return JSON.stringify({ plugin });
}

export const actions: Actions = {
	save: async ({ request, cookies }) => {
		await guard(cookies);
		const form = await request.formData();
		const str = (key: string) => String(form.get(key) ?? "").trim();
		const plugin: Plugin = {
			id: str("id"),
			name: str("name"),
			version: str("version"),
			minAgentVersion: str("minAgentVersion"),
			author: str("author"),
			description: str("description"),
			kind: str("kind"),
			status: str("status") || "published",
			permissions: str("permissions")
				.split(",")
				.map((v) => v.trim())
				.filter(Boolean),
			package: str("package"),
			downloadUrl: str("downloadUrl"),
			sha256: str("sha256"),
			size: Number(form.get("size") ?? 0) || 0
		};
		try {
			await cloudCall("/api/admin/plugins", { method: "PUT", body: jsonBody(plugin) });
			return { ok: true };
		} catch (e) {
			return fail(400, { error: (e as Error)?.message || "保存失败" });
		}
	},

	toggle: async ({ request, cookies }) => {
		await guard(cookies);
		const form = await request.formData();
		const id = String(form.get("id") ?? "").trim();
		const next = String(form.get("next") ?? "").trim();
		try {
			const list = await cloudCall("/api/admin/plugins");
			const current = (list.plugins ?? []).find((p) => p.id === id);
			if (!current) return fail(404, { error: "插件不存在" });
			await cloudCall("/api/admin/plugins", {
				method: "PUT",
				body: jsonBody({ ...current, status: next })
			});
			return { ok: true };
		} catch (e) {
			return fail(400, { error: (e as Error)?.message || "启停失败" });
		}
	},

	delete: async ({ request, cookies }) => {
		await guard(cookies);
		const form = await request.formData();
		const id = String(form.get("id") ?? "").trim();
		try {
			await cloudCall(`/api/admin/plugins?id=${encodeURIComponent(id)}`, { method: "DELETE" });
			return { ok: true };
		} catch (e) {
			return fail(400, { error: (e as Error)?.message || "删除失败" });
		}
	},

	policy: async ({ request, cookies }) => {
		await guard(cookies);
		const form = await request.formData();
		const mode = String(form.get("mode") ?? "all") === "allowlist" ? "allowlist" : "all";
		const allowed = form.getAll("allowed").map((v) => String(v));
		const blocked = form.getAll("blocked").map((v) => String(v));
		try {
			await cloudCall("/api/admin/plugin-policy", {
				method: "PUT",
				body: JSON.stringify({ mode, allowed, blocked })
			});
			return { ok: true };
		} catch (e) {
			return fail(400, { error: (e as Error)?.message || "制度保存失败" });
		}
	}
};
