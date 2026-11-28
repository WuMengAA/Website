<script lang="ts">
	import Seo from "$lib/components/Seo.svelte";
	import Container from "$lib/components/container.svelte";
	import type { PageProps } from "./$types";

	let { data }: PageProps = $props();
	const base = $derived(data.baseUrl || "");

	const endpoints = [
		{
			method: "GET",
			path: "/api/open/v1/health",
			desc: "存活探针，返回服务时间戳。"
		},
		{
			method: "GET",
			path: "/api/open/v1/site",
			desc: "站点概况：名称、地址、版本与已发布内容计数。"
		},
		{
			method: "GET",
			path: "/api/open/v1/posts?limit=&offset=",
			desc: "已发布文章摘要列表，不含正文；limit 默认 20、上限 50，offset 默认 0。"
		}
	];

	const errors = [
		{ code: "401", meaning: "未提供令牌，或令牌无效、已吊销、已过期。" },
		{ code: "429", meaning: "超过当前令牌的每分钟配额，需按 Retry-After 头等待后重试。" },
		{ code: "400", meaning: "请求参数格式不正确。" },
		{ code: "500", meaning: "服务端内部错误。" }
	];
</script>

<Seo
	title="开放 API 文档"
	description="站点开放 API 的鉴权方式、限频规则、只读端点与示例请求。"
	path="/api-docs"
/>

<Container>
	<header class="flex flex-col gap-2">
		<h1 class="text-3xl font-semibold tracking-tight">开放 API</h1>
		<p class="max-w-2xl text-sm text-muted-foreground">
			一组只读的公开接口，用于读取站点概况与文章摘要。所有请求均需携带 Bearer 令牌；
			令牌由站点管理员签发。
		</p>
	</header>

	<section class="rounded-lg border bg-card p-5">
		<h2 class="mb-3 text-base font-semibold">鉴权</h2>
		<p class="mb-2 text-sm text-muted-foreground">
			在请求头中携带令牌：
		</p>
		<pre class="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs"><code>Authorization: Bearer &lt;你的令牌&gt;</code></pre>
		<p class="mt-3 text-sm text-muted-foreground">
			缺少令牌、令牌无效、已吊销或已过期时，接口返回 <span class="font-mono">401</span>。
		</p>
	</section>

	<section class="rounded-lg border bg-card p-5">
		<h2 class="mb-3 text-base font-semibold">限频</h2>
		<p class="text-sm text-muted-foreground">
			每个令牌默认每分钟最多请求 60 次（管理员可调整）。响应头携带当前配额信息：
		</p>
		<ul class="mt-2 list-disc pl-5 text-sm text-muted-foreground">
			<li><span class="font-mono">X-RateLimit-Limit</span>：本窗口配额上限</li>
			<li><span class="font-mono">X-RateLimit-Remaining</span>：本窗口剩余次数</li>
			<li><span class="font-mono">X-RateLimit-Reset</span>：配额重置的 Unix 时间戳（秒）</li>
		</ul>
		<p class="mt-3 text-sm text-muted-foreground">
			超出配额时返回 <span class="font-mono">429</span>，并带 <span class="font-mono">Retry-After</span>
			头（需等待的秒数），等待后再重试即可。
		</p>
	</section>

	<section>
		<h2 class="mb-3 text-lg font-semibold">端点</h2>
		<div class="overflow-x-auto rounded-lg border">
			<div class="grid min-w-[560px] grid-cols-[90px_1fr_1.6fr] gap-2 border-b px-4 py-2 text-xs font-medium text-muted-foreground">
				<span>方法</span><span>路径</span><span>说明</span>
			</div>
			{#each endpoints as e (e.path)}
				<div class="grid min-w-[560px] grid-cols-[90px_1fr_1.6fr] items-center gap-2 border-b px-4 py-2.5 text-sm last:border-b-0">
					<span class="font-mono text-xs text-primary">{e.method}</span>
					<span class="font-mono text-xs">{e.path}</span>
					<span class="text-xs text-muted-foreground">{e.desc}</span>
				</div>
			{/each}
		</div>
	</section>

	<section class="rounded-lg border bg-card p-5">
		<h2 class="mb-3 text-base font-semibold">示例请求</h2>

		<h3 class="mb-2 text-sm font-medium">存活探针</h3>
		<pre class="mb-4 overflow-x-auto rounded-md bg-background p-3 font-mono text-xs"><code>curl "{base}/api/open/v1/health" \
  -H "Authorization: Bearer &lt;你的令牌&gt;"</code></pre>

		<h3 class="mb-2 text-sm font-medium">站点概况</h3>
		<pre class="mb-4 overflow-x-auto rounded-md bg-background p-3 font-mono text-xs"><code>curl "{base}/api/open/v1/site" \
  -H "Authorization: Bearer &lt;你的令牌&gt;"</code></pre>

		<h3 class="mb-2 text-sm font-medium">文章摘要（分页）</h3>
		<pre class="overflow-x-auto rounded-md bg-background p-3 font-mono text-xs"><code>curl "{base}/api/open/v1/posts?limit=20&amp;offset=0" \
  -H "Authorization: Bearer &lt;你的令牌&gt;"</code></pre>
	</section>

	<section class="rounded-lg border bg-card p-5">
		<h2 class="mb-3 text-base font-semibold">错误码</h2>
		<div class="overflow-x-auto rounded-lg border">
			<div class="grid min-w-[420px] grid-cols-[100px_1fr] gap-2 border-b px-4 py-2 text-xs font-medium text-muted-foreground">
				<span>状态码</span><span>含义</span>
			</div>
			{#each errors as e (e.code)}
				<div class="grid min-w-[420px] grid-cols-[100px_1fr] items-center gap-2 border-b px-4 py-2.5 text-sm last:border-b-0">
					<span class="font-mono text-xs">{e.code}</span>
					<span class="text-xs text-muted-foreground">{e.meaning}</span>
				</div>
			{/each}
		</div>
	</section>
</Container>
