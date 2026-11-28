<script lang="ts">
	/** 备份中心：整站快照的查看 / 一键备份 / 下载 / 恢复 / 删除。 */
	import { Button } from "$lib/components/ui/button/index.js";
	import { Badge } from "$lib/components/ui/badge/index.js";
	import * as Table from "$lib/components/ui/table/index.js";
	import { confirmDelete } from "$lib/components/admin/confirm.svelte";
	import { formatBytes } from "$lib/storage-quota.js";
	import { toast } from "svelte-sonner";
	import { invalidateAll } from "$app/navigation";
	import { HardDriveDownload, RotateCcw, Trash2, Plus, ShieldCheck, AlertTriangle } from "@lucide/svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();

	let busy = $state<string | null>(null);
	let busyNew = $state(false);

	function fmt(t: string): string {
		try {
			return new Date(t).toLocaleString("zh-CN");
		} catch {
			return t;
		}
	}

	async function create() {
		const reason = (prompt("备份备注（可留空）：", "") ?? "").trim();
		busyNew = true;
		try {
			const res = await fetch("/api/admin/backup", {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ reason })
			});
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				toast.success(`已创建快照 ${d.snapshot?.ts ?? ""}`);
				await invalidateAll();
			} else {
				toast.error(d.error || "备份失败");
			}
		} catch {
			toast.error("备份失败：网络错误");
		}
		busyNew = false;
	}

	async function download(row: { ts: string }) {
		const res = await fetch(`/api/admin/backup/${row.ts}/download`);
		if (!res.ok) {
			const d = await res.json().catch(() => ({}));
			toast.error(d.error || "下载失败");
			return;
		}
		const blob = await res.blob();
		const url = URL.createObjectURL(blob);
		const a = document.createElement("a");
		a.href = url;
		a.download = `${row.ts}.tar.gz`;
		a.click();
		URL.revokeObjectURL(url);
	}

	async function restore(row: { ts: string }) {
		// 二次确认之一：手输快照时间戳，防止点错行。
		const typed = prompt(
			`恢复快照 ${row.ts}\n\n此操作会覆盖当前数据库与全部 content / uploads 文件，不可撤销。\n请输入该快照时间戳以确认：`,
			""
		);
		if (typed === null) return;
		if (typed.trim() !== row.ts) {
			toast.error("时间戳不一致，已取消");
			return;
		}
		// 二次确认之二：危险操作对话框。
		if (
			!(await confirmDelete(
				`恢复快照 ${row.ts}`,
				"将覆盖当前数据；系统会先自动保存一份当前状态的 pre-restore 快照。恢复完成后需重启站点进程生效。"
			))
		) {
			return;
		}
		busy = row.ts;
		try {
			const res = await fetch(`/api/admin/backup/${row.ts}/restore`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body: JSON.stringify({ confirm: true })
			});
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				toast.success(`已恢复，前置快照 ${d.preRestore}`);
				await invalidateAll();
			} else {
				toast.error(d.error || "恢复失败");
			}
		} catch {
			toast.error("恢复失败：网络错误");
		}
		busy = null;
	}

	async function remove(row: { ts: string }) {
		if (!(await confirmDelete(`删除快照 ${row.ts}`, "删除后不可恢复；仅删除本机这份归档，不影响线上数据。"))) return;
		busy = row.ts;
		try {
			const res = await fetch(`/api/admin/backup/${row.ts}`, { method: "DELETE" });
			const d = await res.json().catch(() => ({}));
			if (res.ok) {
				toast.success("快照已删除");
				await invalidateAll();
			} else {
				toast.error(d.error || "删除失败");
			}
		} catch {
			toast.error("删除失败：网络错误");
		}
		busy = null;
	}
</script>

<div class="mb-6 flex items-start justify-between gap-4">
	<div>
		<h1 class="flex items-center gap-2 text-2xl font-heading font-semibold">
			<HardDriveDownload class="h-6 w-6 text-primary" /> 站点备份
		</h1>
		<p class="mt-1 text-sm text-muted-foreground">
			整站快照：数据库一致性副本 + content 文件 + uploads 上传件。可下载归档、可回滚恢复。
		</p>
	</div>
	{#if data.canWrite}
		<Button onclick={create} disabled={busyNew}>
			<Plus class="h-4 w-4 mr-2" />{busyNew ? "备份中..." : "一键备份"}
		</Button>
	{/if}
</div>

<div class="mb-4 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
	<AlertTriangle class="mt-0.5 size-4 shrink-0 text-amber-500" />
	<p>
		恢复会覆盖当前数据库与全部 content / uploads 文件。覆盖前系统会自动留一份 pre-restore
		快照；恢复完成后需重启站点进程，新库才会被加载。
	</p>
</div>

<div class="overflow-x-auto rounded-xl border border-border/60">
	<Table.Root>
		<Table.Header>
			<Table.Row>
				<Table.Head>时间</Table.Head>
				<Table.Head>大小</Table.Head>
				<Table.Head>件数</Table.Head>
				<Table.Head>完整性</Table.Head>
				<Table.Head>备注 / 行数</Table.Head>
				<Table.Head class="text-right">操作</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each data.snapshots as row (row.ts)}
				<Table.Row>
					<Table.Cell class="font-mono text-xs">{row.ts}</Table.Cell>
					<Table.Cell>{formatBytes(row.bytes)}</Table.Cell>
					<Table.Cell>{row.items}</Table.Cell>
					<Table.Cell>
						{#if row.integrity === "ok"}
							<Badge variant="default"><ShieldCheck class="mr-1 size-3" />完整</Badge>
						{:else}
							<Badge variant="destructive">损坏 {row.bad.length} 件</Badge>
						{/if}
					</Table.Cell>
					<Table.Cell>
						<div class="text-xs">{row.reason || "-"}</div>
						<div class="text-xs text-muted-foreground">
							用户 {row.counts?.users ?? "-"} · 会话 {row.counts?.sessions ?? "-"} · 附件 {row.counts?.attachments ?? "-"} · 动态 {row.counts?.activities ?? "-"}
						</div>
					</Table.Cell>
					<Table.Cell class="flex justify-end gap-1">
						<Button variant="outline" size="sm" onclick={() => download(row)} disabled={busy === row.ts}>
							<HardDriveDownload class="mr-1 size-3.5" /> 下载
						</Button>
						{#if data.canWrite}
							<Button
								variant="ghost"
								size="sm"
								class="text-destructive"
								onclick={() => restore(row)}
								disabled={busy === row.ts || row.integrity !== "ok"}
							>
								<RotateCcw class="mr-1 size-3.5" /> 恢复
							</Button>
							<Button
								variant="ghost"
								size="sm"
								class="text-destructive"
								onclick={() => remove(row)}
								disabled={busy === row.ts}
							>
								<Trash2 class="mr-1 size-3.5" /> 删除
							</Button>
						{/if}
					</Table.Cell>
				</Table.Row>
			{:else}
				<Table.Row>
					<Table.Cell colspan="6" class="p-6 text-center text-muted-foreground">还没有快照，点右上角「一键备份」创建第一份</Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</div>
