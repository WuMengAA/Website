# audit-core —— 通用审计账本

append-only JSONL + SHA-256 哈希链。**零依赖、纯 Node ESM**，不 import 任何框架代码。

## 解决什么问题

审计有两个形状不同的需求：

| 需求 | 合适的存储 | 本层管不管 |
|---|---|---|
| 后台页面「最近 30 条、按人筛」 | SQLite 索引（各项目自己的 activity 表） | ❌ 不管，各项目自己的事 |
| 出事时「证明这条记录没被改过」 | append-only + 哈希链 | ✅ **只管这个** |

改任何一条记录的任何一个字段，它后面的整条链都会对不上；`verify()` 会指出第一处断点（第几条、什么原因）。

## API

```js
import { createAuditLog } from "./audit-core/audit-log.mjs";

const log = createAuditLog({
  dir: "/var/data/audit",   // 不存在会自动建
  file: "audit.jsonl",      // 可选
  maxBytes: 8 * 1024 * 1024 // 可选：单文件上限，超了滚到 audit-<时间戳>.jsonl
});

log.append({
  actor: "admin", role: "admin",
  action: "content_delete", target: "post:hello",
  detail: "删除文章 hello", ip: "1.2.3.4"
});   // → { seq, at, actor, role, action, target, detail, ip, ua, prevHash, hash }

log.tail({ limit: 20 });  // 最近 20 条，新的在前
log.verify();             // { ok, count, brokenAt, reason? }
log.head();               // { seq, hash } —— 当前链头，可每天发到监控做外部锚定
```

## 记录格式

```
hash = sha256( prevHash + \u0001 + at \u0001 actor \u0001 role \u0001 action \u0001 target \u0001 detail \u0001 ip )
```

`seq=1` 的 `prevHash` 是 64 个 `0`（创世）。`at` 也进哈希 —— 改时间同样会被发现。

## 别的项目怎么用

### 星集控云端（Stelarith-cloud，纯 JS）

```js
// src/index.js 或任意模块
import { createAuditLog } from "../vendor/audit-core/audit-log.mjs";
const log = createAuditLog({ dir: "/home/admin/stelarith-cloud-src/data/audit" });

// 指令下发、配置变更、设备绑定这类"人做的动作"落一条
log.append({ actor: adminName, role: "admin", action: "device_command", target: uid, detail: `action=${action}` });
```

拷一个文件过去就能用，不需要装包、不需要 Node 版本外的依赖。

### 任何 Node 服务

同上。`createAuditLog({ dir })` 只依赖 `node:fs` / `node:path` / `node:crypto`。

## 边界（明确不管的）

- **不做查询索引**：要按人/按动作筛几十万条，请用 SQLite（本站走 `activity.ts` 那一套）。
- **不做远程上报**：跨文件/跨机的链锚定由调用方决定（把 `head().hash` 定时发到监控即可）。
- **不做加密**：哈希防篡改，不防"整份文件被换掉"——那要靠把链头发到外部系统。

## 单测

```bash
node packages/audit-core/audit-log.test.mjs
# 9 项：seq 连续 / 创世 / 链相接 / verify ok / 篡改能发现 / tail 顺序 / 重启续链 / 滚动 / 空账本
```
