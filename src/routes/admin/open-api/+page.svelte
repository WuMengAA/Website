<script lang="ts">
	import { Button } from "$lib/components/ui/button/index.js";
	import { Input } from "$lib/components/ui/input/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import { toast } from "svelte-sonner";
	import { invalidateAll } from "$app/navigation";
	import { KeyRound, Save, Plus, Trash2, TriangleAlert } from "@lucide/svelte";
	import { confirmDelete } from "$lib/components/admin/confirm.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	const num = (v: unknown, d: number) => {
		const n = Number(v);
		return Number.isFinite(n) ? n : d;
	};

	let tokens = $state<any[]>(data.tokens || []);
	let settings = $state({ limitPerMinute: num(data.settings.limitPerMinute, 60) });

	let name = $state("");
	let expiresAt = $state("");
	let newToken = $state("");
	let creating = $state(false);
	let saving = $state(false);
	let revokingId = $state("");

	function fmt(t?: string): string {
		if (!t) return "—";
		try {
			return new Date(t).toLocaleString("zh-CN");
		} catch {
			return t;
		}
	}

	function statusOf(t: any): { label: string; tone: "secondary" | "destructive" | "outline" } {
		if (t.revokedAt) return { label: "已吊销", tone: "destructive" };
		if (t.expiresAt && Date.parse(t.expiresAt) <= Date.now()) return { label: "已过期", tone: "outline" };
		return { label: "正常", tone: "secondary" };
	}

	async function create() {
		if (!data.canWrite) return;
		if (!name.trim()) {
			toast.error("请填写令牌名称");
			return;
		}
		creating = true;
		try {
			const body: Record<string, unknown> = { name: name.trim() };
			if (expiresAt) body.expiresAt = new Date(expiresAt + "T23:59:59").toISOString();
			const res = await fetch("/api/admin/tokens", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(body)
			});
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				newToken = d.token || "";
				name = "";
				expiresAt = "";
				toast.success("令牌已创建");
				await invalidateAll();
			} else {
				toast.error(d.error || "创建失败");
			}
		} catch {
			toast.error("创建失败：网络错误");
		}
		creating = false;
	}

	async function revoke(id: string) {
		if (!data.canWrite) return;
		const hit = tokens.find((t) => t.id === id);
		if (!(await confirmDelete(`吊销令牌「${hit?.name || id}」`, "吊销后该令牌立即无法调用开放 API，此操作不可恢复。"))) return;
		revokingId = id;
		try {
			const res = await fetch(`/api/admin/tokens/${id}`, { method: "DELETE" });
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				toast.success("令牌已吊销");
				await invalidateAll();
			} else {
				toast.error(d.error || "吊销失败");
			}
		} catch {
			toast.error("吊销失败：网络错误");
		}
		revokingId = "";
	}

	async function saveSettings() {
		if (!data.canWrite) return;
		saving = true;
		try {
			const res = await fetch("/api/admin/tokens/settings", {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ limitPerMinute: settings.limitPerMinute })
			});
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				settings = { ...d.settings };
				toast.success("限频配置已保存");
			} else {
				toast.error(d.error || "保存失败");
			}
		} catch {
			toast.error("保存失败：网络错误");
		}
		saving = false;
	}
</script>

<div class="mb-6 flex items-start justify-between gap-4">
	<div>
		<h1 class="flex items-center gap-2 text-2xl font-heading font-semibold">
			<KeyRound class="h-6 w-6 text-primary" /> 开放 API
		</h1>
		<p class="mt-1 text-sm text-muted-foreground">
			管理对外开放接口的访问令牌与限频配额。令牌明文只在创建时显示一次，落盘仅保存摘要。
		</p>
	</div>
</div>

{#if newToken}
	<div class="mb-6 rounded-lg border border-amber-500/50 bg-amber-500/10 p-4">
		<div class="mb-2 flex items-center gap-2 text-sm font-medium text-amber-600">
			<TriangleAlert class="h-4 w-4" /> 令牌只显示这一次
		</div>
		<p class="mb-2 text-xs text-muted-foreground">
			请立即复制并妥善保存；关闭或刷新页面后无法再次查看，遗失只能重新签发。
		</p>
		<div class="flex items-center gap-2">
			<code class="flex-1 break-all rounded-md bg-background px-3 py-2 font-mono text-sm">{newToken}</code>
			<Button variant="outline" size="sm" onclick={() => { newToken = ""; }}>收起</Button>
		</div>
	</div>
{/if}

<div class="mb-8 grid gap-4 md:grid-cols-2">
	<div class="rounded-lg border bg-card p-5">
		<div class="mb-4 text-sm font-medium">创建令牌</div>
		{#if data.canWrite}
			<div class="grid gap-3">
				<label class="block text-sm">
					<span class="text-muted-foreground">名称</span>
					<Input type="text" bind:value={name} maxlength="60" placeholder="例如：博客备份脚本" class="mt-1" />
				</label>
				<label class="block text-sm">
					<span class="text-muted-foreground">过期时间（可选）</span>
					<Input type="date" bind:value={expiresAt} class="mt-1" />
				</label>
				<div>
					<Button onclick={create} disabled={creating}>
						<Plus class="h-4 w-4 mr-2" />{creating ? "创建中..." : "创建令牌"}
					</Button>
				</div>
			</div>
		{:else}
			<p class="text-sm text-muted-foreground">当前账号仅有查看权限，无法创建或吊销令牌。</p>
		{/if}
	</div>

	<div class="rounded-lg border bg-card p-5">
		<div class="mb-4 text-sm font-medium">限频配置</div>
		<label class="block max-w-[16rem] text-sm">
			<span class="text-muted-foreground">每令牌每分钟请求次数</span>
			<Input
				type="number"
				min="1"
				max="10000"
				bind:value={settings.limitPerMinute}
				class="mt-1"
				disabled={!data.canWrite}
			/>
			<span class="text-xs text-muted-foreground">默认 {data.defaults.limitPerMinute} 次</span>
		</label>
		{#if data.canWrite}
			<div class="mt-4">
				<Button onclick={saveSettings} disabled={saving}>
					<Save class="h-4 w-4 mr-2" />{saving ? "保存中..." : "保存配置"}
				</Button>
			</div>
		{/if}
	</div>
</div>

<h2 class="mb-3 text-lg font-heading font-semibold">令牌列表</h2>
<div class="overflow-x-auto rounded-lg border">
	<div class="grid min-w-[760px] grid-cols-[1.6fr_1fr_0.8fr_1.2fr_1fr_1.2fr_1fr_0.8fr] gap-2 border-b px-4 py-2 text-xs font-medium text-muted-foreground">
		<span>名称</span><span>前缀</span><span>权限</span><span>创建时间</span><span>创建者</span><span>最近使用</span><span>状态</span><span>操作</span>
	</div>
	{#if tokens.length === 0}
		<div class="px-4 py-6 text-center text-sm text-muted-foreground">暂无令牌</div>
	{:else}
		{#each tokens as t (t.id)}
			<div class="grid min-w-[760px] grid-cols-[1.6fr_1fr_0.8fr_1.2fr_1fr_1.2fr_1fr_0.8fr] items-center gap-2 border-b px-4 py-2.5 text-sm last:border-b-0">
				<span class="truncate">{t.name}</span>
				<span class="font-mono text-xs text-muted-foreground">{t.prefix}…</span>
				<span class="text-xs text-muted-foreground">{(t.scopes || []).join(", ")}</span>
				<span class="text-xs text-muted-foreground">{fmt(t.createdAt)}</span>
				<span class="truncate text-xs text-muted-foreground">{t.createdBy || "—"}</span>
				<span class="text-xs text-muted-foreground">{fmt(t.lastUsedAt)}</span>
				<span><Badge variant={statusOf(t).tone}>{statusOf(t).label}</Badge></span>
				<span>
					{#if data.canWrite && !t.revokedAt}
						<Button
							variant="ghost"
							size="sm"
							onclick={() => revoke(t.id)}
							disabled={revokingId === t.id}
						>
							<Trash2 class="h-3.5 w-3.5 mr-1" />吊销
						</Button>
					{:else}
						<span class="text-xs text-muted-foreground">—</span>
					{/if}
				</span>
			</div>
		{/each}
	{/if}
</div>
