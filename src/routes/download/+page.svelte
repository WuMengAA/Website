<script lang="ts">
	/**
	 * 下载中心 —— Win2000 资源管理器皮肤（2026-11-27 改版）。
	 *
	 * 数据源仍是 /api/download（项目发行 / 图片 / 视频 / 文档 / 应用），页面只做
	 * 过滤、排序、多选与清单导出；装机引导仍在 /projects/xingjikong，不在此重复。
	 * 皮肤刻意做成 Windows 2000 经典窗体：3D 凸起边框、灰面、深蓝选中条、
	 * 等宽字表格、菜单栏与状态栏。全部样式 scoped 在本组件，不污染站点其它页。
	 */
	import Container from "$lib/components/container.svelte";
	import Seo from "$lib/components/Seo.svelte";
	import { Search } from "@lucide/svelte";

	type Item = {
		id: string;
		type: string;
		title: string;
		desc: string;
		url: string;
		size: number;
		date: string;
		sizeText: string;
	};

	let { data }: { data: import("./$types").PageData } = $props();

	const items = $derived(data.allItems as Item[]);

	let query = $state("");
	let activeType = $state("");
	let sortKey = $state<"title" | "size" | "date">("date");
	let sortDir = $state<1 | -1>(-1);
	let selected = $state<string[]>([]);
	let toast = $state("");

	const counts = $derived.by(() => {
		const c: Record<string, number> = { "": items.length };
		for (const it of items) c[it.type] = (c[it.type] ?? 0) + 1;
		return c;
	});

	const visible = $derived.by(() => {
		const q = query.trim().toLowerCase();
		const list = items.filter(
			(i) =>
				(!activeType || i.type === activeType) &&
				(!q || i.title.toLowerCase().includes(q) || (i.desc || "").toLowerCase().includes(q))
		);
		return [...list].sort((a, b) => {
			if (sortKey === "size") return sortDir * (a.size - b.size);
			if (sortKey === "date") return sortDir * a.date.localeCompare(b.date);
			return sortDir * a.title.localeCompare(b.title);
		});
	});

	const totalSize = $derived(items.reduce((s, i) => s + (i.size || 0), 0));
	const selItems = $derived(items.filter((i) => selected.includes(i.id)));
	const selSize = $derived(selItems.reduce((s, i) => s + (i.size || 0), 0));

	function fmt(n: number): string {
		if (!n) return "—";
		const u = ["B", "KB", "MB", "GB"];
		let v = n;
		let i = 0;
		while (v >= 1024 && i < 3) {
			v /= 1024;
			i += 1;
		}
		return (i ? v.toFixed(1) : String(v)) + " " + u[i];
	}

	function sortBy(key: "title" | "size" | "date") {
		if (sortKey === key) sortDir = sortDir === 1 ? -1 : 1;
		else {
			sortKey = key;
			sortDir = key === "title" ? 1 : -1;
		}
	}

	function toggle(id: string) {
		selected = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
	}

	function isSel(id: string) {
		return selected.includes(id);
 	}

	function selectAllVisible() {
		selected = visible.map((i) => i.id);
	}

	function clearSel() {
		selected = [];
	}

	function flash(msg: string) {
		toast = msg;
		setTimeout(() => {
			if (toast === msg) toast = "";
		}, 2200);
	}

	function doExport() {
		const list = selItems.length ? selItems : visible;
		if (!list.length) {
			flash("没有可导出的条目");
			return;
		}
		const head = "名称\t类型\t大小\t修改日期\t链接";
		const rows = list.map((i) => [i.title, i.type, i.sizeText || fmt(i.size), i.date, i.url || ""].join("\t"));
		const blob = new Blob(["\ufeff" + [head, ...rows].join("\r\n")], { type: "text/plain;charset=utf-8" });
		const a = document.createElement("a");
		a.href = URL.createObjectURL(blob);
		a.download = "Stelarith-资源清单.txt";
		a.click();
		URL.revokeObjectURL(a.href);
		flash(`已导出 ${list.length} 条清单`);
	}

	function doBatch() {
		const list = selItems.filter((i) => i.url);
		if (!list.length) {
			flash("请先勾选带下载链接的条目");
			return;
		}
		const capped = list.slice(0, 10);
		capped.forEach((it, idx) => {
			setTimeout(() => {
				const a = document.createElement("a");
				a.href = it.url;
				a.target = "_blank";
				a.rel = "noopener";
				a.click();
			}, idx * 450);
		});
		flash(
			list.length > capped.length
				? `已发起前 ${capped.length} 个下载（浏览器可能合并提示），其余请用「导出清单」`
				: `已发起 ${capped.length} 个下载`
		);
	}

	const TYPE_LABEL: Record<string, string> = {
		project: "项目发行",
		image: "图片",
		video: "视频",
		doc: "文档",
		app: "应用"
	};
</script>

<Seo
	title="下载中心"
	description="星集控下载中心：项目发行、图片、视频、文档、应用 —— Windows 2000 资源管理器风格，统一搜索、排序、多选与清单导出。"
	path="/download"
/>

<div class="dl2k">
	<Container>
		<div class="desk">
			<div class="desknote">Windows 2000 · 资源管理器皮肤 · 数据源 /api/download</div>
			<div class="window">
			<!-- 标题栏 -->
			<div class="titlebar">
				<span>下载中心 — Stelarith 资源管理器</span>
				<div class="wbtns">
					<button type="button" aria-label="最小化">_</button>
					<button type="button" aria-label="最大化">□</button>
					<button type="button" aria-label="关闭">×</button>
				</div>
			</div>

			<!-- 菜单栏 -->
			<div class="menubar">
				<button type="button" onclick={doExport}>文件</button>
				<button type="button" onclick={selectAllVisible}>编辑</button>
				<button type="button" onclick={() => sortBy("date")}>查看</button>
				<button type="button" onclick={() => (activeType = "")}>收藏</button>
				<button type="button" onclick={() => flash("Win2000 皮肤 · 数据来自 /api/download")}>帮助</button>
			</div>

			<!-- 工具条 -->
			<div class="toolbar">
				<div class="field">
					<Search class="size-3.5 opacity-60" />
					<input bind:value={query} type="search" placeholder="搜索全部资源（名称 / 说明）…" />
				</div>
				<button type="button" class="tbtn" onclick={() => (query = "", (activeType = ""))}>刷新</button>
				<button type="button" class="tbtn" onclick={doBatch} disabled={selected.length === 0}>批量下载</button>
				<button type="button" class="tbtn" onclick={doExport}>导出清单</button>
				<button type="button" class="tbtn" onclick={selectAllVisible}>全选</button>
			</div>

			<!-- 主体：分类树 + 表格 -->
			<div class="body">
				<aside class="tree">
					<button type="button" class="node" class:on={activeType === ""} onclick={() => (activeType = "")}>
						<span class="gl">▸</span>全部资源<span class="n">{counts[""] ?? 0}</span>
					</button>
					{#each Object.keys(TYPE_LABEL) as key}
						<button
							type="button"
							class="node"
							class:on={activeType === key}
							onclick={() => (activeType = activeType === key ? "" : key)}
						>
							<span class="gl">▪</span>{TYPE_LABEL[key]}<span class="n">{counts[key] ?? 0}</span>
						</button>
					{/each}
					<div class="treehint">点分类筛选，点列头排序</div>
				</aside>

				<div class="pane">
					<div class="pathbar">
						<span class="crumb">📍 全部资源</span>
						<span class="sep">›</span>
						<span class="crumb">{activeType ? TYPE_LABEL[activeType] : "按修改日期倒序"}</span>
					</div>

					<div class="grid">
						<table>
							<colgroup>
								<col class="c1" /><col class="c2" /><col class="c3" /><col class="c4" /><col class="c5" /><col class="c6" />
							</colgroup>
							<thead>
								<tr>
									<th onclick={() => sortBy("title")}>名称 {sortKey === "title" ? (sortDir === 1 ? "▲" : "▼") : ""}</th>
									<th>类型</th>
									<th onclick={() => sortBy("size")}>大小 {sortKey === "size" ? (sortDir === 1 ? "▲" : "▼") : ""}</th>
									<th onclick={() => sortBy("date")}>修改日期 {sortKey === "date" ? (sortDir === 1 ? "▲" : "▼") : ""}</th>
									<th>状态</th>
									<th>操作</th>
								</tr>
							</thead>
							<tbody>
								{#if visible.length === 0}
									<tr>
										<td colspan="6" class="empty">
											{query ? `没有找到与「${query}」相关的资源` : "还没有可下载的资源"}
										</td>
									</tr>
								{:else}
									{#each visible as it (it.id)}
										<tr class:on={isSel(it.id)} onclick={() => toggle(it.id)}>
											<td class="name" title={it.title}>{it.title}</td>
											<td><span class="ext">{TYPE_LABEL[it.type] ?? it.type}</span></td>
											<td>{it.sizeText || fmt(it.size)}</td>
											<td>{it.date || "—"}</td>
											<td>
												{#if it.url}
													<span class="dot ok">●</span> 就绪
												{:else}
													<span class="dot no">●</span> 缺失
												{/if}
											</td>
											<td class="op">
												{#if it.url}
													<a
														href={it.url}
														target="_blank"
														rel="noopener"
														onclick={(e) => e.stopPropagation()}>下载</a
													>
												{:else}
													—
												{/if}
											</td>
										</tr>
									{/each}
								{/if}
							</tbody>
						</table>
					</div>
				</div>
			</div>

			<!-- 状态栏 -->
			<div class="statusbar">
				<span class="seg">{toast || "就绪"}</span>
				<span class="seg">共 {items.length} 项</span>
				<span class="seg">已选 {selected.length} 项</span>
				<span class="seg">合计 {fmt(selected.length ? selSize : totalSize)}</span>
				<span class="seg right">Stelarith 资源管理器 · /api/download</span>
			</div>
		</div>
		</div>
	</Container>
</div>

<style>
	.dl2k {
		padding: 8px 0 28px;
	}

	/* 桌面：给浅灰窗体一个语境，避免它像白板直接贴在深色页面上 */
	.desk {
		margin: 12px 0 0;
		padding: 20px 22px 26px;
		border-radius: 10px;
		background: radial-gradient(120% 120% at 50% 0%, #223243 0%, #141d26 55%, #0b1015 100%);
		border: 1px solid rgba(255, 255, 255, 0.07);
		box-shadow:
			inset 0 1px 0 rgba(255, 255, 255, 0.05),
			0 1px 0 rgba(0, 0, 0, 0.4);
	}
	.desknote {
		max-width: 1060px;
		margin: 0 auto 12px;
		font: 400 10px/1 Consolas, monospace;
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: #6f8496;
	}

	.window {
		max-width: 1060px;
		margin: 0 auto;
		background: #d4d0c8;
		border: 2px solid;
		border-color: #f4f2ee #3c3b37 #3c3b37 #f4f2ee;
		box-shadow:
			0 26px 64px rgba(0, 0, 0, 0.72),
			0 0 0 1px rgba(0, 0, 0, 0.45);
		font-family: Consolas, "Cascadia Mono", "SimSun", monospace;
		color: #000;
	}

	/* 标题栏 */
	.titlebar {
		height: 26px;
		display: flex;
		align-items: center;
		gap: 8px;
		padding: 0 4px 0 8px;
		background: linear-gradient(90deg, #0a246a 0%, #3a6ea5 58%, #a6caf0 100%);
		color: #fff;
		font: 700 12px/1 "SimSun", "Microsoft YaHei", sans-serif;
		letter-spacing: 0.5px;
	}
	.wbtns {
		margin-left: auto;
		display: flex;
		gap: 2px;
	}
	.wbtns button {
		width: 18px;
		height: 16px;
		display: grid;
		place-items: center;
		background: #d4d0c8;
		color: #000;
		border: 1px outset #fff;
		font: 400 9px/1 Consolas, monospace;
		cursor: default;
	}

	/* 菜单栏 */
	.menubar {
		display: flex;
		gap: 0;
		padding: 1px 2px;
		border-bottom: 1px solid #808080;
	}
	.menubar button {
		padding: 1px 8px;
		background: transparent;
		border: 0;
		color: #000;
		font: 400 12px/1.5 "SimSun", "Microsoft YaHei", sans-serif;
		cursor: pointer;
	}
	.menubar button:hover {
		background: #0a246a;
		color: #fff;
	}

	/* 工具条 */
	.toolbar {
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 4px;
		border-bottom: 1px solid #b8b4ac;
	}
	.field {
		flex: 1;
		min-width: 120px;
		height: 24px;
		display: flex;
		align-items: center;
		gap: 4px;
		padding: 0 6px;
		background: #fff;
		border: 2px inset #d4d0c8;
	}
	.field :global(svg) {
		flex: none;
	}
	.field input {
		flex: 1;
		min-width: 0;
		height: 20px;
		border: 0;
		outline: none;
		background: transparent;
		font: 400 12px/1 Consolas, monospace;
		color: #000;
	}
	.field input::placeholder {
		color: #666;
	}
	.tbtn {
		height: 24px;
		padding: 0 10px;
		background: #d4d0c8;
		border: 2px outset #fff;
		color: #000;
		font: 400 12px/20px "SimSun", "Microsoft YaHei", sans-serif;
		cursor: pointer;
	}
	.tbtn:hover:not(:disabled) {
		background: #dedbd4;
	}
	.tbtn:active:not(:disabled) {
		border-style: inset;
	}
	.tbtn:disabled {
		color: #808080;
		cursor: default;
	}

	/* 主体 */
	.body {
		display: flex;
		height: 560px;
	}
	.tree {
		width: 168px;
		flex: none;
		display: flex;
		flex-direction: column;
		padding: 4px 0;
		margin: 0 4px 4px 4px;
		background: #fff;
		border: 2px inset #d4d0c8;
		overflow: auto;
	}
	.node {
		display: flex;
		align-items: center;
		gap: 5px;
		height: 24px;
		padding: 0 8px 0 10px;
		background: transparent;
		border: 0;
		color: #000;
		font: 400 12px/1 "SimSun", "Microsoft YaHei", sans-serif;
		text-align: left;
		cursor: pointer;
	}
	.node .gl {
		width: 10px;
		opacity: 0.7;
	}
	.node .n {
		margin-left: auto;
		font: 400 11px/1 Consolas, monospace;
		opacity: 0.75;
	}
	.node:hover {
		background: #e8e6e1;
	}
	.node.on {
		background: #0a246a;
		color: #fff;
	}
	.node.on .n {
		opacity: 0.9;
	}
	.treehint {
		margin-top: auto;
		padding: 6px 10px;
		border-top: 1px solid #e2dfd9;
		font: 400 10px/1.5 "SimSun", sans-serif;
		color: #777;
	}

	.pane {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
	}
	.pathbar {
		height: 24px;
		display: flex;
		align-items: center;
		gap: 6px;
		padding: 0 8px;
		border-bottom: 1px solid #b8b4ac;
		font: 400 11px/1 "SimSun", sans-serif;
		color: #333;
	}
	.crumb {
		color: #000;
	}
	.sep {
		color: #666;
	}

	/* 表格 */
	.grid {
		flex: 1;
		min-height: 0;
		margin: 0 4px 4px;
		overflow: auto;
		background: #fff;
		border: 2px inset #d4d0c8;
	}
	table {
		width: 100%;
		border-collapse: collapse;
		table-layout: fixed;
	}
	col.c1 {
		width: 42%;
	}
	col.c2 {
		width: 11%;
	}
	col.c3 {
		width: 11%;
	}
	col.c4 {
		width: 16%;
	}
	col.c5 {
		width: 11%;
	}
	col.c6 {
		width: 9%;
	}
	thead {
		position: sticky;
		top: 0;
		z-index: 1;
	}
	thead th {
		height: 22px;
		padding: 0 6px;
		text-align: left;
		white-space: nowrap;
		background: #d4d0c8;
		border: 1px solid #b8b4ac;
		border-top: 2px solid #fff;
		border-left: 2px solid #fff;
		font: 400 11px/1 "SimSun", "Microsoft YaHei", sans-serif;
		cursor: pointer;
		user-select: none;
	}
	thead th:last-child,
	thead th:nth-last-child(2) {
		cursor: default;
	}
	tbody td {
		height: 24px;
		padding: 0 6px;
		overflow: hidden;
		white-space: nowrap;
		text-overflow: ellipsis;
		border-bottom: 1px solid #e6e4df;
		font: 400 12px/1 Consolas, "SimSun", monospace;
		color: #111;
		vertical-align: middle;
	}
	tbody tr:nth-child(even) {
		background: #f7f6f3;
	}
	tbody tr {
		cursor: default;
	}
	tbody tr:hover {
		background: #efeee9;
	}
	tbody tr.on,
	tbody tr.on:hover {
		background: #0a246a;
		color: #fff;
	}
	tbody tr.on td {
		color: #fff;
	}
	tbody td .ext {
		font: 400 10px/1 "SimSun", "Microsoft YaHei", sans-serif;
		color: #555;
	}
	tbody tr.on td .ext {
		color: #d6deff;
	}
	tbody td.op a {
		color: #003c8f;
		font: 400 11px/1 "SimSun", "Microsoft YaHei", sans-serif;
		text-decoration: underline;
		text-underline-offset: 2px;
	}
	tbody tr.on td.op a {
		color: #fff;
	}
	td.empty {
		height: 120px;
		text-align: center;
		color: #666;
		font: 400 12px/1 "SimSun", sans-serif;
	}
	.dot {
		font-size: 10px;
	}
	.dot.ok {
		color: #0a7f2e;
	}
	.dot.no {
		color: #b03030;
	}

	/* 状态栏 */
	.statusbar {
		height: 24px;
		display: flex;
		align-items: center;
		gap: 2px;
		padding: 0 2px;
		border-top: 1px solid #fff;
		font: 400 11px/1 Consolas, "SimSun", monospace;
		color: #222;
	}
	.seg {
		padding: 0 8px;
		border: 1px solid #a8a49c;
		border-right-color: #fff;
		border-bottom-color: #fff;
		line-height: 18px;
	}
	.seg.right {
		margin-left: auto;
		border: 0;
		color: #555;
	}

	/* 窄屏：收起日期列与分类树 */
	@media (max-width: 900px) {
		col.c4 {
			width: 0;
		}
		thead th:nth-child(4),
		tbody td:nth-child(4) {
			display: none;
		}
		.tree {
			display: none;
		}
		.body {
			height: 520px;
		}
	}
	@media (max-width: 640px) {
		col.c3 {
			width: 0;
		}
		thead th:nth-child(3),
		tbody td:nth-child(3) {
			display: none;
		}
	}
</style>
