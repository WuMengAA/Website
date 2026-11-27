<script lang="ts">
	let { data } = $props();
</script>

<svelte:head>
	<title>热点内容 · Stelarith</title>
	<meta name="description" content="星集控站点热点：最新文章、置顶公告与热门讨论，一条推流看全站。" />
</svelte:head>

<div class="mx-auto max-w-[1000px] px-5 py-12">
	<header>
		<p class="font-mono text-xs tracking-[0.18em] text-muted-foreground">HOT / 全站热点</p>
		<h1 class="mt-2 text-3xl font-semibold tracking-tight">最近在发生什么</h1>
		<p class="mt-2 text-sm text-muted-foreground">
			文章、公告、讨论三路合流。推流条自动滚动，鼠标移上去会停。
		</p>
	</header>

	<!-- ═══ 推流条 ═══ -->
	<div class="marquee mt-7 overflow-hidden border-y border-border py-3" aria-label="热点推流">
		<div class="marquee-track">
			{#each [0, 1] as _pass (String(_pass))}
				{#each data.stream as it, i (String(it.url) + i)}
					<a href={it.url} class="marquee-item" class:active={i === 0 && _pass === 0}>
						<span class="kind">{it.kind}</span>
						<span class="title">{it.title}</span>
						<span class="date">{String(it.date).slice(0, 10)}</span>
					</a>
				{/each}
			{/each}
		</div>
	</div>

	<div class="mt-9 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
		<!-- ═══ 最新文章 ═══ -->
		<section>
			<div class="flex items-baseline justify-between">
				<h2 class="text-lg font-semibold">最新文章</h2>
				<a href="/posts" class="text-xs text-muted-foreground hover:text-foreground">全部 →</a>
			</div>
			<ol class="mt-4 space-y-3">
				{#each data.latest as p, i (p.slug)}
					<li>
						<a href={`/posts/${p.slug}`} class="group flex gap-3 rounded-xl border border-border bg-card p-4 transition-colors hover:bg-accent">
							<span class="mt-0.5 font-mono text-xs text-muted-foreground">No.{String(i + 1).padStart(3, "0")}</span>
							<span class="min-w-0 flex-1">
								<span class="block font-medium leading-snug group-hover:text-primary">{p.title}</span>
								{#if p.excerpt}
									<span class="mt-1 block text-xs leading-relaxed text-muted-foreground">{p.excerpt}</span>
								{/if}
								<span class="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
									<span class="font-mono">{String(p.date).slice(0, 10)}</span>
									{#if p.category}<span class="rounded bg-muted px-1.5 py-0.5">{p.category}</span>{/if}
									{#each p.tags as t (t)}<span>#{t}</span>{/each}
								</span>
							</span>
						</a>
					</li>
				{:else}
					<li class="rounded-xl border border-border bg-card p-6 text-sm text-muted-foreground">还没有已发布的文章。</li>
				{/each}
			</ol>
		</section>

		<div class="space-y-6">
			<!-- ═══ 公告 ═══ -->
			<section>
				<div class="flex items-baseline justify-between">
					<h2 class="text-lg font-semibold">公告</h2>
					<a href="/announcements" class="text-xs text-muted-foreground hover:text-foreground">全部 →</a>
				</div>
				<ul class="mt-4 space-y-2">
					{#each data.announcements as a (a.id)}
						<li class="flex items-start gap-2 rounded-lg border border-border bg-card px-3 py-2.5 text-sm">
							<span
								class="mt-1.5 h-1.5 w-1.5 flex-none rounded-full"
								style="background:var(--{a.level === 'danger' ? 'destructive-solid' : a.level === 'warning' ? 'warning' : a.level === 'success' ? 'success' : 'primary'})"
							></span>
							<span class="min-w-0 flex-1">
								<span class="block leading-snug">{a.title}</span>
								<span class="mt-0.5 block font-mono text-xs text-muted-foreground">
									{a.pinned ? "置顶 · " : ""}{String(a.createdAt).slice(0, 10)}
								</span>
							</span>
						</li>
					{:else}
						<li class="rounded-lg border border-border bg-card px-3 py-2.5 text-sm text-muted-foreground">暂无生效公告。</li>
					{/each}
				</ul>
			</section>

			<!-- ═══ 热门讨论 ═══ -->
			<section>
				<div class="flex items-baseline justify-between">
					<h2 class="text-lg font-semibold">热门讨论</h2>
					<a href="/forum" class="text-xs text-muted-foreground hover:text-foreground">去论坛 →</a>
				</div>
				<ul class="mt-4 divide-y divide-border rounded-xl border border-border bg-card">
					{#each data.threads as t, i (t.id)}
						<li class="flex items-baseline gap-3 px-4 py-3">
							<span class="font-mono text-xs text-muted-foreground">{String(i + 1).padStart(2, "0")}</span>
							<span class="min-w-0 flex-1">
								<a href="/forum" class="block truncate text-sm hover:text-primary">{t.title}</a>
								<span class="text-xs text-muted-foreground">{t.author} · {t.views} 次浏览</span>
							</span>
						</li>
					{:else}
						<li class="px-4 py-3 text-sm text-muted-foreground">论坛还没有公开讨论。</li>
					{/each}
				</ul>
			</section>

			<a
				href="/pulse"
				class="block rounded-xl border border-border bg-card p-4 text-sm text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
			>
				想看实时活跃度？去「站点动态」看在线人数与最近 40 条操作 →
			</a>
		</div>
	</div>
</div>

<style>
	/* 推流：两份内容首尾相接，位移半程即无缝回环；hover 暂停给手点留时间 */
	.marquee-track {
		display: flex;
		gap: 2rem;
		width: max-content;
		animation: stream 48s linear infinite;
	}
	.marquee:hover .marquee-track,
	.marquee:focus-within .marquee-track {
		animation-play-state: paused;
	}
	.marquee-item {
		display: inline-flex;
		align-items: baseline;
		gap: 0.6rem;
		white-space: nowrap;
		font-size: 0.8125rem;
		color: var(--muted-foreground);
	}
	.marquee-item .kind {
		padding: 0 0.4rem;
		border-radius: 3px;
		background: var(--muted);
		color: var(--foreground);
		font-size: 0.6875rem;
	}
	.marquee-item .title {
		color: var(--foreground);
		font-weight: 500;
	}
	.marquee-item.active .title {
		color: var(--primary);
	}
	.marquee-item .date {
		font-family: ui-monospace, monospace;
		font-size: 0.6875rem;
		color: var(--muted-foreground);
	}
	@keyframes stream {
		from {
			transform: translateX(0);
		}
		to {
			transform: translateX(-50%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.marquee-track {
			animation: none;
		}
	}
</style>
