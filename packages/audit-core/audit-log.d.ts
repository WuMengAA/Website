export interface AuditRecordInput {
	/** ISO 时间，缺省用当前时间 */
	at?: string;
	actor?: string;
	role?: string;
	action: string;
	target?: string;
	detail?: string;
	ip?: string;
	ua?: string;
}

export interface AuditRecord {
	seq: number;
	at: string;
	actor: string;
	role: string;
	action: string;
	target: string;
	detail: string;
	ip: string;
	ua: string;
	prevHash: string;
	hash: string;
}

export interface AuditVerifyResult {
	ok: boolean;
	count: number;
	brokenAt: number | null;
	reason?: string;
}

export interface AuditLog {
	append(rec: AuditRecordInput): AuditRecord;
	tail(opts?: { limit?: number; file?: string }): AuditRecord[];
	verify(opts?: { file?: string }): AuditVerifyResult;
	head(): { seq: number; hash: string };
	file: string;
}

export function createAuditLog(opts: {
	dir: string;
	file?: string;
	maxBytes?: number;
	fsImpl?: any;
}): AuditLog;
