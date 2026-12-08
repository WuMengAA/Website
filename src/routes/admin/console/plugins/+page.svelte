<script lang="ts">
import type { PageData } from "./$types";

// P2 插件中心（2026-12-09 · 管理网页第一版）
// 数据来自云端 /api/admin/plugins；所有写操作走 +page.server.ts 代理。
let { data, form }: { data: PageData; form: any } = $props();

const plugins = $derived(data.plugins as Array<Record<string, any>>);
const editing = $derived(data.editing as Record<string, any> | null);
const policy = $derived(data.policy as { mode?: string; allowed?: string[]; blocked?: string[] });
const downloadPlugins = $derived(plugins.filter((p) => p.kind === "download"));
const total = $derived(plugins.length);
const builtin = $derived(plugins.filter((p) => p.kind === "builtin").length);
const enabled = $derived(plugins.filter((p) => p.enabled).length);

function v(key: string): string {
	return String((editing?.[key] as unknown) ?? "");
}

function checked(values: string[] | undefined, id: unknown): boolean {
	return (values ?? []).includes(String(id ?? ""));
}
</script>

<div class="mx-auto max-w-6xl space-y-6 p-6">
	<div class="flex flex-wrap items-end justify-between gap-3">
		<div>
			<p class="text-xs font-medium uppercase tracking-wider text-zinc-400">P2 · 生态中台</p>
			<h1 class="mt-1 text-2xl font-semibold tracking-tight text-zinc-900">插件中心</h1>
			<p class="mt-2 max-w-2xl text-sm leading-6 text-zinc-500">
				管理可安装插件的注册表与设备侧制度。公开商店仍走 <code>/api/plugins</code>，这里只决定“谁能看见、谁能安装”。
			</p>
		</div>
		<div class="flex gap-2">
			<a class="rounded-lg bg-zinc-900 px-3 py-2 text-sm font-medium text-white" href="/admin/console">返回集控</a>
			<a class="rounded-lg bg-white px-3 py-2 text-sm font-medium text-zinc-700 shadow-sm" href="?edit=">新增插件</a>
		</div>
	</div>

	{#if data.cloudError}
		<div class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">
			云端插件中心不可达：{data.cloudError}
		</div>
	{/if}
	{#if form?.error}
		<div class="rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700">{form.error}</div>
	{/if}
	{#if form?.ok}
		<div class="rounded-xl bg-emerald-50 px-4 py-3 text-sm text-emerald-700">已保存。</div>
	{/if}

	<div class="grid gap-3 sm:grid-cols-3">
		<div class="rounded-2xl bg-white p-5 shadow-sm">
			<div class="text-xs text-zinc-400">注册条目</div>
			<div class="mt-1 text-3xl font-semibold text-zinc-900">{total}</div>
			<div class="mt-1 text-xs text-zinc-500">内置 {builtin} · 可安装 {downloadPlugins.length}</div>
		</div>
		<div class="rounded-2xl bg-white p-5 shadow-sm">
			<div class="text-xs text-zinc-400">当前可见</div>
			<div class="mt-1 text-3xl font-semibold text-zinc-900">{enabled}</div>
			<div class="mt-1 text-xs text-zinc-500">按当前制度生效</div>
		</div>
		<div class="rounded-2xl bg-white p-5 shadow-sm">
			<div class="text-xs text-zinc-400">制度模式</div>
			<div class="mt-1 text-3xl font-semibold text-zinc-900">
				{policy.mode === "allowlist" ? "白名单" : "全部"}
			</div>
			<div class="mt-1 text-xs text-zinc-500">
				{policy.mode === "allowlist" ? "仅允许列表内的可安装插件" : "默认全部可安装，屏蔽项除外"}
			</div>
		</div>
	</div>

	<div class="rounded-2xl bg-white p-5 shadow-sm">
		<div class="flex flex-wrap items-start justify-between gap-3">
			<div>
				<h2 class="text-base font-semibold text-zinc-900">设备制度</h2>
				<p class="mt-1 text-xs leading-5 text-zinc-500">
					内置能力随主程序，不受这里控制；规则只作用于可安装的 download 插件。
				</p>
			</div>
			<span class="rounded-full bg-zinc-100 px-2.5 py-1 text-xs text-zinc-500">
				平台级 · 影响全校区
			</span>
		</div>

		<form method="POST" action="?/policy" class="mt-4 space-y-4">
			<div class="flex flex-wrap items-center gap-3">
				<label class="text-sm font-medium text-zinc-700" for="policy-mode">模式</label>
				<select id="policy-mode" name="mode" class="rounded-lg bg-zinc-50 px-3 py-2 text-sm text-zinc-700">
					<option value="all" selected={policy.mode !== "allowlist"}>全部允许（屏蔽优先）</option>
					<option value="allowlist" selected={policy.mode === "allowlist"}>白名单</option>
				</select>
				<span class="text-xs text-zinc-400">白名单下只有勾选的插件对设备可见。</span>
			</div>

			{#if downloadPlugins.length === 0}
				<p class="text-sm text-zinc-500">暂无可安装插件。</p>
			{:else}
				<div class="grid gap-3 md:grid-cols-2">
					{#each downloadPlugins as p}
						<div class="rounded-xl bg-zinc-50 p-3">
							<div class="flex items-center justify-between gap-2">
								<div class="min-w-0">
									<div class="truncate text-sm font-medium text-zinc-800">{p.name}</div>
									<div class="mt-0.5 truncate text-xs text-zinc-400">{p.id}</div>
								</div>
								<span class="shrink-0 text-xs text-zinc-400">{p.version}</span>
							</div>
							<div class="mt-2 flex gap-4 text-xs text-zinc-600">
								<label class="flex items-center gap-1.5">
									<input type="checkbox" name="allowed" value={p.id} checked={checked(policy.allowed, p.id)} />
									允许
								</label>
								<label class="flex items-center gap-1.5">
									<input type="checkbox" name="blocked" value={p.id} checked={checked(policy.blocked, p.id)} />
									屏蔽
								</label>
							</div>
						</div>
					{/each}
				</div>
			{/if}

			<div class="flex justify-end">
				<button class="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white" type="submit">保存制度</button>
			</div>
		</form>
	</div>

	<div class="space-y-3">
		<div class="flex items-end justify-between">
			<div>
				<h2 class="text-base font-semibold text-zinc-900">注册表</h2>
				<p class="mt-1 text-xs text-zinc-500">条目的版本、权限与下载包校验由云端统一执行。</p>
			</div>
			<a class="text-xs text-zinc-500 underline" href="?edit=">新增/编辑</a>
		</div>

		{#if plugins.length === 0}
			<div class="rounded-2xl bg-white p-8 text-center text-sm text-zinc-500">暂无插件条目。</div>
		{:else}
			{#each plugins as p}
				<div class="rounded-2xl bg-white p-5 shadow-sm">
					<div class="flex flex-wrap items-start justify-between gap-3">
						<div class="min-w-0">
							<div class="flex flex-wrap items-center gap-2">
								<h3 class="text-sm font-semibold text-zinc-900">{p.name || p.id}</h3>
								<span class="rounded-full px-2 py-0.5 text-[11px] {p.kind === 'builtin' ? 'bg-zinc-100 text-zinc-500' : 'bg-blue-50 text-blue-700'}">
									{p.kind === "builtin" ? "内置" : "可安装"}
								</span>
								<span class="rounded-full px-2 py-0.5 text-[11px] {p.status === 'disabled' ? 'bg-red-50 text-red-700' : p.status === 'draft' ? 'bg-amber-50 text-amber-700' : 'bg-emerald-50 text-emerald-700'}">
									{p.status || "published"}
								</span>
							</div>
							<div class="mt-1 text-xs text-zinc-400">{p.id} · v{p.version} · min {p.minAgentVersion}</div>
							<p class="mt-2 max-w-2xl text-sm leading-6 text-zinc-600">{p.description}</p>
							<div class="mt-2 text-xs text-zinc-400">{p.author} · 装机 {p.installs ?? 0} 台</div>
						</div>
						<div class="flex shrink-0 flex-wrap gap-2">
							<a class="rounded-lg bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700" href="?edit={encodeURIComponent(String(p.id))}">编辑</a>
							{#if p.kind === "builtin"}
								<span class="rounded-lg bg-zinc-50 px-3 py-2 text-xs text-zinc-400">随主程序</span>
							{:else}
								<form method="POST" action="?/toggle">
									<input type="hidden" name="id" value={p.id} />
									<input type="hidden" name="next" value={p.status === "disabled" ? "published" : "disabled"} />
									<button class="rounded-lg bg-zinc-50 px-3 py-2 text-xs font-medium text-zinc-700" type="submit">
										{p.status === "disabled" ? "启用" : "停用"}
									</button>
								</form>
								<form
									method="POST"
									action="?/delete"
									onsubmit={(event) => {
										if (!confirm(`删除插件 ${p.id}？`)) event.preventDefault();
									}}
								>
									<input type="hidden" name="id" value={p.id} />
									<button class="rounded-lg bg-red-50 px-3 py-2 text-xs font-medium text-red-700" type="submit">删除</button>
								</form>
							{/if}
						</div>
					</div>
				</div>
			{/each}
		{/if}
	</div>

	<div class="rounded-2xl bg-white p-5 shadow-sm">
		<div class="flex items-center justify-between">
			<div>
				<h2 class="text-base font-semibold text-zinc-900">{editing ? "编辑插件" : "新增插件"}</h2>
				<p class="mt-1 text-xs text-zinc-500">只接受云端注册表字段；保存时由云端做完整性与版本号校验。</p>
			</div>
			{#if editing}<a class="text-xs text-zinc-500 underline" href="?edit=">清空</a>{/if}
		</div>

		<form method="POST" action="?/save" class="mt-4 grid gap-3 md:grid-cols-2">
			<label class="text-sm text-zinc-600">ID
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="id" value={v("id")} readonly={!!editing} placeholder="tts-extension" />
			</label>
			<label class="text-sm text-zinc-600">名称
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="name" value={v("name")} />
			</label>
			<label class="text-sm text-zinc-600">版本
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="version" value={v("version")} placeholder="0.1.0" />
			</label>
			<label class="text-sm text-zinc-600">最低主程序版本
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="minAgentVersion" value={v("minAgentVersion")} placeholder="0.7.0" />
			</label>
			<label class="text-sm text-zinc-600">作者
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="author" value={v("author")} />
			</label>
			<label class="text-sm text-zinc-600">类型
				<select class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="kind">
					<option value="download" selected={v("kind") !== "builtin"}>可安装</option>
					<option value="builtin" selected={v("kind") === "builtin"}>内置</option>
				</select>
			</label>
			<label class="text-sm text-zinc-600">状态
				<select class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="status">
					<option value="published" selected={v("status") !== "disabled" && v("status") !== "draft"}>published</option>
					<option value="disabled" selected={v("status") === "disabled"}>disabled</option>
					<option value="draft" selected={v("status") === "draft"}>draft</option>
				</select>
			</label>
			<label class="text-sm text-zinc-600">权限（逗号分隔）
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="permissions" value={Array.isArray(editing?.permissions) ? editing.permissions.join(",") : v("permissions")} placeholder="island,notify" />
			</label>
			<label class="text-sm text-zinc-600 md:col-span-2">描述
				<textarea class="mt-1 min-h-20 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="description">{v("description")}</textarea>
			</label>
			<label class="text-sm text-zinc-600">包相对路径
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="package" value={v("package")} placeholder="plugins/tts-extension-0.1.0.zip" />
			</label>
			<label class="text-sm text-zinc-600">下载地址
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="downloadUrl" value={v("downloadUrl")} placeholder="https://..." />
			</label>
			<label class="text-sm text-zinc-600">SHA256
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="sha256" value={v("sha256")} placeholder="64 位小写十六进制" />
			</label>
			<label class="text-sm text-zinc-600">大小（字节）
				<input class="mt-1 w-full rounded-lg bg-zinc-50 px-3 py-2 text-sm" name="size" value={v("size")} inputmode="numeric" />
			</label>
			<div class="flex justify-end md:col-span-2">
				<button class="rounded-lg bg-zinc-900 px-4 py-2 text-sm font-medium text-white" type="submit">保存插件</button>
			</div>
		</form>
	</div>
</div>
