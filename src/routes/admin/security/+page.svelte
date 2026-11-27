<script lang="ts">
	import { onMount } from "svelte";
	import { Button } from "$lib/components/ui/button/index.js";
	import { ShieldCheck, Save, RefreshCw, Lock, TriangleAlert } from "@lucide/svelte";
	import { toast } from "svelte-sonner";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	function num(v: unknown, d: number): number {
		const n = Number(v);
		return Number.isFinite(n) ? n : d;
	}

	const D = data.defaults as any;
	let cfg = $state({
		maxFails: num(data.config.maxFails, 5),
		lockBaseMin: num(data.config.lockBaseMin, 15),
		lockCapMin: num(data.config.lockCapMin, 480),
		sessionTtlDays: num(data.config.sessionTtlDays, 30)
	});
	let locks = $state<any[]>([]);
	let loadingLocks = $state(true);
	let saving = $state(false);

	async function loadLocks() {
		loadingLocks = true;
		try {
			const res = await fetch("/api/admin/security");
			if (res.ok) {
				const d = await res.json();
				locks = d.locks || [];
			}
		} catch (e) {
			console.error(e);
		}
		loadingLocks = false;
	}

	async function save() {
		saving = true;
		try {
			const res = await fetch("/api/admin/security", {
				method: "PUT",
				headers: { "content-type": "application/json" },
				body: JSON.stringify(cfg)
			});
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				toast.success("安全策略已保存，下一次登录判定立即生效");
				if (d.config) cfg = { ...d.config };
			} else {
				toast.error(d.error || "保存失败");
			}
		} catch (e) {
			console.error(e);
			toast.error("保存失败：网络错误");
		}
		saving = false;
	}

	function resetDefaults() {
		cfg = {
			maxFails: num(D?.maxFails, 5),
			lockBaseMin: num(D?.lockBaseMin, 15),
			lockCapMin: num(D?.lockCapMin, 480),
			sessionTtlDays: num(D?.sessionTtlDays, 30)
		};
	}

	function fmt(t: string): string {
		try {
			return new Date(t).toLocaleString("zh-CN");
		} catch {
			return t;
		}
	}

	const ACTION_LABEL: Record<string, string> = {
		login: "登录",
		logout: "登出",
		security: "安全策略",
		user_create: "新建用户",
		user_update: "修改用户",
		user_delete: "删除用户",
		password_change: "改密码",
		profile_update: "改资料",
		session_revoke: "踢下线",
		content_create: "发内容",
		content_update: "改内容",
		content_delete: "删内容",
		other: "其他"
	};
	const label = (a: string) => ACTION_LABEL[a] || a;

	onMount(loadLocks);
</script>

<div class="mb-6 flex items-start justify-between gap-4">
	<div>
		<h1 class="flex items-center gap-2 text-2xl font-heading font-semibold">
			<ShieldCheck class="h-6 w-6 text-primary" /> 安全中心
		</h1>
		<p class="mt-1 text-sm text-muted-foreground">
			登录防爆破的阈值、会话时长、当前锁定名单，以及最近 30 条审计记录 —— 一处看全。
		</p>
	</div>
	<div class="flex gap-2">
		<Button variant="outline" onclick={resetDefaults}>恢复默认</Button>
		<Button onclick={save} disabled={saving}>
			<Save class="h-4 w-4 mr-2" />{saving ? "保存中..." : "保存策略"}
		</Button>
	</div>
</div>

<div class="mb-8 grid gap-4 md:grid-cols-2">
	<div class="rounded-lg border bg-card p-5">
		<div class="mb-4 flex items-center gap-2 text-sm font-medium"><TriangleAlert class="h-4 w-4 text-amber-500" /> 登录失败锁定</div>
		<div class="grid gap-4 sm:grid-cols-3">
			<label class="block text-sm">
				<span class="text-muted-foreground">失败次数上限</span>
				<input type="number" min="1" max="20" bind:value={cfg.maxFails} class="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
				<span class="text-xs text-muted-foreground">默认 5 次</span>
			</label>
			<label class="block text-sm">
				<span class="text-muted-foreground">首次锁定（分钟）</span>
				<input type="number" min="1" max="1440" bind:value={cfg.lockBaseMin} class="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
				<span class="text-xs text-muted-foreground">默认 15</span>
			</label>
			<label class="block text-sm">
				<span class="text-muted-foreground">锁定上限（分钟）</span>
				<input type="number" min="1" max="10080" bind:value={cfg.lockCapMin} class="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
				<span class="text-xs text-muted-foreground">默认 480（8 小时）</span>
			</label>
		</div>
		<p class="mt-3 text-xs text-muted-foreground">
			账号与 IP 两个维度各自计数；达到上限后按 15 → 30 → 60… 指数退避，封顶为上限值。
		</p>
	</div>

	<div class="rounded-lg border bg-card p-5">
		<div class="mb-4 flex items-center gap-2 text-sm font-medium"><Lock class="h-4 w-4 text-primary" /> 登录会话</div>
		<label class="block max-w-[16rem] text-sm">
			<span class="text-muted-foreground">会话天数</span>
			<input type="number" min="1" max="365" bind:value={cfg.sessionTtlDays} class="mt-1 w-full rounded-md border bg-background px-2 py-1.5 text-sm" />
			<span class="text-xs text-muted-foreground">默认 30 天，只对新登录生效</span>
		</label>
		<p class="mt-3 text-xs text-muted-foreground">
			已登录的会话不会被缩短；把值改小后，老会话仍按签发时的天数走完，到期需重新登录。
		</p>
	</div>
</div>

<div class="mb-3 flex items-center justify-between">
	<h2 class="text-lg font-heading font-semibold">当前锁定名单</h2>
	<Button variant="outline" size="sm" onclick={loadLocks} disabled={loadingLocks}>
		<RefreshCw class="h-3.5 w-3.5 mr-1.5 {loadingLocks ? 'animate-spin' : ''}" />刷新
	</Button>
</div>

<div class="mb-8 overflow-x-auto rounded-lg border">
	<div class="grid min-w-[560px] grid-cols-[2fr_1fr_1.6fr_1fr] gap-2 border-b px-4 py-2 text-xs font-medium text-muted-foreground">
		<span>账号 / IP</span><span>失败次数</span><span>锁定到期</span><span>剩余</span>
	</div>
	{#if locks.length === 0}
		<div class="px-4 py-6 text-center text-sm text-muted-foreground">
			{loadingLocks ? "读取中..." : "当前没有被锁定的账号或 IP"}
		</div>
	{:else}
		{#each locks as l (l.key)}
			<div class="grid min-w-[560px] grid-cols-[2fr_1fr_1.6fr_1fr] items-center gap-2 border-b px-4 py-2.5 text-sm last:border-b-0">
				<span class="truncate font-mono text-xs">{l.key}</span>
				<span>{l.failCount}</span>
				<span class="text-muted-foreground">{fmt(l.lockedUntil)}</span>
				<span class="text-amber-500">{l.remainMin} 分钟</span>
			</div>
		{/each}
	{/if}
</div>

<h2 class="mb-3 text-lg font-heading font-semibold">最近审计（30 条）</h2>
<div class="mb-4 text-xs text-muted-foreground">
	累计 {data.summary?.total ?? 0} 条 · 今日 {data.summary?.today ?? 0} 条 · 24 小时活跃 {data.summary?.activeUsers24h ?? 0} 人
</div>
<div class="overflow-x-auto rounded-lg border">
	<div class="grid min-w-[720px] grid-cols-[1.5fr_1fr_1fr_2.4fr_1.4fr] gap-2 border-b px-4 py-2 text-xs font-medium text-muted-foreground">
		<span>时间</span><span>用户</span><span>动作</span><span>详情</span><span>IP</span>
	</div>
	{#each data.activities as a (a.id)}
		<div class="grid min-w-[720px] grid-cols-[1.5fr_1fr_1fr_2.4fr_1.4fr] items-center gap-2 border-b px-4 py-2 text-sm last:border-b-0">
			<span class="text-xs text-muted-foreground">{fmt(a.created_at)}</span>
			<span class="truncate">{a.username || "-"}</span>
			<span class="truncate text-xs">{label(a.action)}</span>
			<span class="truncate text-xs text-muted-foreground" title={a.detail}>{a.detail || "-"}</span>
			<span class="truncate font-mono text-xs text-muted-foreground">{a.ip || "-"}</span>
		</div>
	{/each}
</div>
