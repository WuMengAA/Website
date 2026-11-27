/**
 * /hot —— 热点内容聚合（推流 + 榜单）。
 *
 * 数据全部来自既有 content-store，不新开库、不新开接口：
 * 文章 / 公告 / 论坛帖三处按各自字段排序后取头部若干条。
 * 推流条是纯 CSS 无限滚动，服务端只吐数据，客户端零请求。
 */
import type { PageServerLoad } from "./$types";
import { listItems, getAnnouncements, getForumThreads } from "$lib/server/content-store.js";

const head = <T,>(arr: T[], n: number): T[] => arr.slice(0, n);

export const load: PageServerLoad = () => {
	const posts = listItems("posts")
		.filter((p) => p.status === "published")
		.sort((a, b) => String(b.date).localeCompare(String(a.date)));

	const announcements = getAnnouncements({ activeOnly: true })
		.slice()
		.sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
		.map((a) => ({
			id: a.id,
			title: a.title,
			level: a.level,
			createdAt: a.createdAt,
			pinned: !!a.pinned
		}));

	const threads = getForumThreads(undefined, false)
		.filter((t) => t.status === "published")
		.sort((a, b) => (b.views || 0) - (a.views || 0))
		.map((t) => ({
			id: t.id,
			title: t.title,
			author: t.author,
			views: t.views || 0,
			createdAt: t.createdAt
		}));

	// 推流条：三路各取头部，混合后按日期排，只留前 10 条
	const stream = [
		...head(posts, 6).map((p) => ({ kind: "文章" as const, title: p.title, url: `/posts/${p.slug}`, date: p.date })),
		...head(announcements, 2).map((a) => ({ kind: "公告" as const, title: a.title, url: "/announcements", date: a.createdAt })),
		...head(threads, 2).map((t) => ({ kind: "讨论" as const, title: t.title, url: "/forum", date: t.createdAt }))
	]
		.sort((a, b) => String(b.date).localeCompare(String(a.date)))
		.slice(0, 10);

	return {
		stream,
		latest: head(posts, 12).map((p) => ({
			slug: p.slug,
			title: p.title,
			date: p.date,
			category: p.category ?? "",
			tags: (p.tags ?? []).slice(0, 3),
			excerpt: (p.excerpt ?? "").slice(0, 120)
		})),
		threads: head(threads, 6),
		announcements: head(announcements, 6)
	};
};
