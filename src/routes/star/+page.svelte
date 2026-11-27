<svelte:head>
	<title>星集控 · 把整所学校的终端收进一个控制台</title>
	<meta
		name="description"
		content="星集控：校区、班级、设备三层归口的教室终端集控。管理端在浏览器，手机也能开；被控端只执行指令，不给人操作。"
	/>
</svelte:head>

<div class="ex doc">
	<div class="ex-tri ex-in-sweep" aria-hidden="true"><i></i><i></i><i></i></div>

	<!-- ═══ Hero ═══ -->
	<section class="hero pt-10" data-hero>
		<p class="meta ex-field relative z-10">
			<span>星集控</span>
			<span><b data-fx-load>1</b> 个校区</span>
			<span><b data-fx-load>2</b> 个班级</span>
			<span><b data-fx-load>19</b> 台在册</span>
		</p>

		<h1 class="mt-2 text-[2.6rem] font-semibold leading-[1.15] tracking-tight md:text-6xl">
			星集控
			<span class="ml-1 align-middle font-mono text-sm font-normal tracking-[0.18em] text-muted-foreground">CONTROL</span>
		</h1>

		<div class="copy">
			<p class="claim"><span class="text-sm font-medium text-primary">校区 · 班级 · 设备，三层归口</span></p>
			<p class="bio ex-read">
				谁在线、谁掉线、谁该升级——一台机器上说清楚。管理端是浏览器页面，手机电脑都能开；被控端只执行指令，永远不给人操作。
			</p>
			<p class="ex-actions">
				<a class="ex-btn go" href="#console">看控制台 <span class="sub">/org</span></a>
				<a class="ex-btn" href="#three">三步接入</a>
				<a class="ex-btn" href="#deploy">自建部署</a>
			</p>
		</div>
	</section>

	<!-- ═══ 控制台预览 ═══ -->
	<section id="console" class="mx-auto mt-14 max-w-[920px] px-5">
		<div class="overflow-hidden rounded-xl border border-border bg-card">
			<div class="flex items-center gap-2 border-b border-border px-4 py-2.5 text-xs text-muted-foreground">
				<span class="flex gap-1.5" aria-hidden="true">
					<i class="h-2 w-2 rounded-full bg-border"></i>
					<i class="h-2 w-2 rounded-full bg-border"></i>
					<i class="h-2 w-2 rounded-full bg-border"></i>
				</span>
				<span class="flex-1 truncate rounded bg-muted px-2 py-1 font-mono">/org　组织管理 · 校区与班级</span>
			</div>

			<div class="grid gap-5 p-5 md:grid-cols-[170px_1fr]">
				<aside class="flex flex-wrap gap-1.5 md:flex-col md:gap-0.5">
					<span class="rounded-md bg-primary px-2.5 py-1.5 text-xs font-medium text-primary-foreground">咸林校区</span>
					<span class="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground">设备台账</span>
					<span class="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground">指令下发</span>
					<span class="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground">事件流水</span>
					<span class="rounded-md px-2.5 py-1.5 text-xs text-muted-foreground">版本与灰度</span>
				</aside>

				<div class="min-w-0">
					<div class="grid grid-cols-2 gap-3 sm:grid-cols-3">
						<div class="rounded-lg border border-border bg-background p-3">
							<div class="text-xs text-muted-foreground">在册终端</div>
							<div class="mt-1 text-2xl font-semibold tabular-nums">19</div>
						</div>
						<div class="rounded-lg border border-border bg-background p-3">
							<div class="text-xs text-muted-foreground">班级归属</div>
							<div class="mt-1 text-2xl font-semibold tabular-nums">2</div>
						</div>
						<div class="rounded-lg border border-border bg-background p-3">
							<div class="text-xs text-muted-foreground">待归口</div>
							<div class="mt-1 text-2xl font-semibold tabular-nums text-primary">1</div>
						</div>
					</div>

					<div class="mt-3 rounded-lg border border-border bg-background p-3">
						<div class="flex flex-wrap justify-between gap-2 text-xs text-muted-foreground">
							<span>终端在线趋势 · 最近 24 小时</span>
							<span>容量 12 个班 · 已用 2</span>
						</div>
						<svg viewBox="0 0 640 88" class="mt-2 w-full" role="img" aria-label="在线终端趋势示意">
							<polyline
								fill="none"
								stroke="var(--primary)"
								stroke-width="2.2"
								stroke-linecap="round"
								points="0,64 40,58 80,61 120,44 160,49 200,33 240,38 280,26 320,30 360,21 400,27 440,18 480,24 520,15 560,19 600,12 640,16"
							/>
							<polyline
								fill="none"
								stroke="var(--border)"
								stroke-width="1.4"
								stroke-dasharray="4 4"
								points="0,74 80,72 160,66 240,60 320,54 400,50 480,46 560,42 640,40"
							/>
						</svg>
					</div>

					<ul class="mt-3 divide-y divide-border text-xs">
						<li class="flex flex-wrap items-baseline gap-2 py-2">
							<span class="rounded bg-primary/10 px-1.5 py-0.5 text-primary">成功</span>
							<span class="font-medium">课表切换</span>
							<span class="text-muted-foreground">2028 级 08 班 · 08:12</span>
						</li>
						<li class="flex flex-wrap items-baseline gap-2 py-2">
							<span class="rounded bg-primary/10 px-1.5 py-0.5 text-primary">完成</span>
							<span class="font-medium">策略下发</span>
							<span class="text-muted-foreground">全校终端 · 07:58</span>
						</li>
						<li class="flex flex-wrap items-baseline gap-2 py-2">
							<span class="rounded bg-muted px-1.5 py-0.5 text-muted-foreground">待处理</span>
							<span class="font-medium">uid 待改名</span>
							<span class="text-muted-foreground">8 台设备 · 07:42</span>
						</li>
						<li class="flex flex-wrap items-baseline gap-2 py-2">
							<span class="rounded bg-primary/10 px-1.5 py-0.5 text-primary">已送达</span>
							<span class="font-medium">通知广播</span>
							<span class="text-muted-foreground">在册终端 · 07:30</span>
						</li>
					</ul>
				</div>
			</div>
		</div>
	</section>

	<!-- ═══ 三步 ═══ -->
	<section id="three" class="mx-auto mt-16 max-w-[920px] px-5">
		<h2 class="text-xl font-semibold">三步，把一所学校接进来</h2>
		<p class="mt-1 text-sm text-muted-foreground">
			先定校区，再挂班级，最后让教室机自己报到。顺序不能反——一个班只归一校区。
		</p>

		<div class="mt-5 grid gap-4 md:grid-cols-3">
			<div class="rounded-xl border border-border bg-card p-5">
				<div class="font-mono text-xs text-muted-foreground">01 / 建校区</div>
				<h3 class="mt-2 font-medium">填名称、校简称、容量</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					校简称是设备 uid 的解析依据。容量就是能开的班数上限，填 0 表示不限。
				</p>
			</div>
			<div class="rounded-xl border border-border bg-card p-5">
				<div class="font-mono text-xs text-muted-foreground">02 / 挂班级</div>
				<h3 class="mt-2 font-medium">年级 + 班号，占一个名额</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					同校区内年级班号唯一。跨校区要挪班，必须走「移班」并留下原因，不能直接改归属。
				</p>
			</div>
			<div class="rounded-xl border border-border bg-card p-5">
				<div class="font-mono text-xs text-muted-foreground">03 / 接设备</div>
				<h3 class="mt-2 font-medium">按规范命名，自动反查班级</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					uid 形如 <code class="rounded bg-muted px-1 py-0.5 font-mono text-[0.8em] break-all">class_xlzx_2028_08</code>，
					注册时即可反查年级与班号；不合规范只告警，不踢下线。
				</p>
			</div>
		</div>
	</section>

	<!-- ═══ 三条硬规矩 ═══ -->
	<section class="mx-auto mt-16 max-w-[920px] px-5">
		<h2 class="text-xl font-semibold">三条硬规矩，写在存储层</h2>
		<p class="mt-1 text-sm text-muted-foreground">
			不靠人记。违规请求直接 409，不给“先这样、后面再改”的机会。
		</p>

		<div class="mt-5 grid gap-4 md:grid-cols-3">
			<div class="rounded-xl border border-border bg-card p-5">
				<h3 class="font-medium">一层归口，不猜</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					一个班级码只归一校区，主键锁死；同校简称有多个校区时，设备必须带校区段，否则拒绝解析。
				</p>
			</div>
			<div class="rounded-xl border border-border bg-card p-5">
				<h3 class="font-medium">管理只走浏览器</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					教室机只执行指令、不给人操作；看状态、改归属、发指令全在网页里。
				</p>
			</div>
			<div class="rounded-xl border border-border bg-card p-5">
				<h3 class="font-medium">能对账</h3>
				<p class="mt-1.5 text-sm text-muted-foreground">
					有班级码但没挂校区的设备自动进“未归属”栏，一键挂载，不用翻日志找漏网。
				</p>
			</div>
		</div>
	</section>

	<!-- ═══ 自建 ═══ -->
	<section id="deploy" class="mx-auto mt-16 mb-10 max-w-[920px] px-5">
		<h2 class="text-xl font-semibold">部署在自己的一台机器上</h2>
		<p class="mt-1 text-sm text-muted-foreground">
			2 核 1G 就能跑。数据是自己的七个库，备份就是拷七个文件。
		</p>

		<div class="mt-5 grid gap-4 md:grid-cols-[1fr_1.15fr]">
			<div class="rounded-xl border border-border bg-card p-5">
				<h3 class="font-medium">最低要求</h3>
				<ol class="mt-2 list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
					<li>Ubuntu 22.04，Node.js ≥ 22，Nginx</li>
					<li>1 个域名指向这台机器</li>
					<li>磁盘 5 GB 足够，业务数据不足 1 MB</li>
				</ol>
			</div>
			<pre class="overflow-auto rounded-xl border border-border bg-muted p-5 font-mono text-xs leading-7"><code><span class="text-muted-foreground"># 起服务</span>
systemctl status stelarith-cloud nginx
<span class="text-muted-foreground"># 健康检查</span>
curl -s localhost:8788/health
<span class="text-muted-foreground"># 两个入口</span>
https://&lt;你的域名&gt;/admin   <span class="text-muted-foreground"># 管理台</span>
https://&lt;你的域名&gt;/org     <span class="text-muted-foreground"># 组织管理</span></code></pre>
		</div>
	</section>
</div>
