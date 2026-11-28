/**
 * 开放 API 个人访问令牌（PAT）。
 *
 * 与 OAuth 客户端（oauth-clients.json）是两套东西：这里签发的是给脚本 / 第三方
 * 直连本站只读 API 的 Bearer 令牌。安全约定：
 *   - 明文令牌创建时生成一次，只在创建响应里出现；落盘只存 SHA-256 摘要。
 *   - 列表 / 页面回包一律掩码，只带前 8 位前缀用于人工辨认。
 *   - 吊销是软删除（写 revokedAt），记录保留以备审计追溯。
 *
 * 路径可注入：默认走 CONTENT_DIR，测试传临时文件路径，避免污染运行数据。
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { CONTENT_DIR } from "./paths.js";

export interface ApiToken {
	id: string;
	name: string;
	/** 明文前 8 位，仅用于展示辨认。 */
	prefix: string;
	/** 全量明文的 SHA-256 hex；不落明文。 */
	hash: string;
	scopes: string[];
	createdAt: string;
	createdBy: string;
	lastUsedAt?: string;
	expiresAt?: string;
	revokedAt?: string;
}

export interface TokenSettings {
	/** 每个令牌每分钟允许的请求次数。 */
	limitPerMinute: number;
}

export const DEFAULT_TOKEN_SETTINGS: TokenSettings = { limitPerMinute: 60 };

interface StoreShape {
	items: ApiToken[];
	settings: TokenSettings;
}

/** 掩码后的对外形态：剔除摘要字段。 */
export type MaskedToken = Omit<ApiToken, "hash">;

const DEFAULT_FILE = () => path.join(CONTENT_DIR, "api-tokens.json");

function clampLimit(v: unknown, dflt: number): number {
	const n = Number(v);
	if (!Number.isFinite(n)) return dflt;
	return Math.min(Math.max(Math.round(n), 1), 10000);
}

function readStore(filePath?: string): StoreShape {
	const f = filePath ?? DEFAULT_FILE();
	if (!fs.existsSync(f)) return { items: [], settings: { ...DEFAULT_TOKEN_SETTINGS } };
	try {
		const raw = JSON.parse(fs.readFileSync(f, "utf-8")) ?? {};
		const items = Array.isArray(raw.items) ? (raw.items as ApiToken[]) : [];
		const settings: TokenSettings = {
			limitPerMinute: clampLimit(raw.settings?.limitPerMinute, DEFAULT_TOKEN_SETTINGS.limitPerMinute)
		};
		return { items, settings };
	} catch {
		return { items: [], settings: { ...DEFAULT_TOKEN_SETTINGS } };
	}
}

function writeStore(store: StoreShape, filePath?: string): void {
	const f = filePath ?? DEFAULT_FILE();
	fs.mkdirSync(path.dirname(f), { recursive: true });
	// 0600：令牌摘要文件只允许属主读写，避免被同机其他账号读到。
	fs.writeFileSync(f, JSON.stringify(store, null, 2), { encoding: "utf-8", mode: 0o600 });
}

function hashToken(value: string): string {
	return crypto.createHash("sha256").update(value).digest("hex");
}

/** 摘要比对走恒定时间，避免按哈希前缀计时推断。 */
function safeEqual(a: string, b: string): boolean {
	const ba = Buffer.from(a, "hex");
	const bb = Buffer.from(b, "hex");
	if (ba.length !== bb.length) return false;
	return crypto.timingSafeEqual(ba, bb);
}

function genId(): string {
	return "tok-" + Date.now().toString(36) + crypto.randomBytes(4).toString("hex");
}

export interface CreateTokenInput {
	name: string;
	scopes?: string[];
	createdBy: string;
	expiresAt?: string;
	filePath?: string;
	now?: () => number;
}

/**
 * 创建令牌。返回的 `token` 是明文，**仅此一次**；调用方必须在响应里展示后丢弃。
 * 落盘记录不含明文，只含前缀与摘要。
 */
export function createToken(input: CreateTokenInput): { token: string; record: ApiToken } {
	const now = input.now ? input.now() : Date.now();
	const name = String(input.name || "").trim().slice(0, 60);
	if (!name) throw new Error("令牌名称不能为空");

	const plain = crypto.randomBytes(32).toString("base64url");
	const record: ApiToken = {
		id: genId(),
		name,
		prefix: plain.slice(0, 8),
		hash: hashToken(plain),
		scopes: Array.isArray(input.scopes) && input.scopes.length ? input.scopes : ["read"],
		createdAt: new Date(now).toISOString(),
		createdBy: String(input.createdBy || ""),
		...(input.expiresAt ? { expiresAt: input.expiresAt } : {})
	};

	const store = readStore(input.filePath);
	store.items.push(record);
	writeStore(store, input.filePath);
	return { token: plain, record };
}

/** 列表（掩码）：按创建时间倒序，不带 hash。 */
export function listTokens(filePath?: string): MaskedToken[] {
	const store = readStore(filePath);
	return store.items
		.map(({ hash: _hash, ...rest }) => rest as MaskedToken)
		.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

/** 吊销：写 revokedAt；已吊销的重复调用返回 false。 */
export function revokeToken(id: string, filePath?: string, now?: () => number): boolean {
	const store = readStore(filePath);
	const hit = store.items.find((t) => t.id === id);
	if (!hit || hit.revokedAt) return false;
	hit.revokedAt = new Date((now ? now() : Date.now())).toISOString();
	writeStore(store, filePath);
	return true;
}

/**
 * 校验明文令牌。命中且未吊销、未过期才返回记录；其余情况一律 null。
 * 不区分"不存在 / 已吊销 / 已过期"，避免对外泄露令牌状态。
 */
export function verifyTokenValue(value: string, filePath?: string, now?: () => number): ApiToken | null {
	if (!value || typeof value !== "string") return null;
	const store = readStore(filePath);
	const digest = hashToken(value.trim());
	const hit = store.items.find((t) => safeEqual(t.hash, digest));
	if (!hit) return null;
	if (hit.revokedAt) return null;
	const ts = now ? now() : Date.now();
	if (hit.expiresAt && Date.parse(hit.expiresAt) <= ts) return null;
	return hit;
}

/** 成功使用后刷新 lastUsedAt；找不到记录静默忽略。 */
export function touchToken(id: string, filePath?: string, now?: () => number): void {
	const store = readStore(filePath);
	const hit = store.items.find((t) => t.id === id);
	if (!hit) return;
	hit.lastUsedAt = new Date((now ? now() : Date.now())).toISOString();
	writeStore(store, filePath);
}

export function getTokenSettings(filePath?: string): TokenSettings {
	return readStore(filePath).settings;
}

export function saveTokenSettings(input: Partial<TokenSettings>, filePath?: string): TokenSettings {
	const store = readStore(filePath);
	const next: TokenSettings = {
		limitPerMinute: clampLimit(input.limitPerMinute, store.settings.limitPerMinute)
	};
	store.settings = next;
	writeStore(store, filePath);
	return next;
}
