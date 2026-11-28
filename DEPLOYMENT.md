# Stelarith CMS 部署指南

## 生产现状（2026-11-28 确立 · 唯一真源）

站点已迁到云服务器，**域名、DNS、Cloudflare 配置均未改动**，访问路径：

```
浏览器 → Cloudflare → 隧道 9d95ef14 → 云服务器 147.139.166.233:8090 → node build/index.js
```

| 组件 | 位置 | 说明 |
|---|---|---|
| 站点代码/数据 | `/home/admin/stelarith-site-src`（服务器） | build + content + uploads + node_modules，属主 admin |
| 站点服务 | systemd `stelarith-site`（enabled，Restart=always） | 环境变量 PORT=8090 / ORIGIN / COOKIE_SECURE 等写在 unit 里 |
| 隧道连接器 | systemd `cloudflared-site`（enabled） | `/usr/local/bin/cloudflared tunnel run --token <9d95ef14>` |
| 本机（Windows） | 计划任务 `StelarithServer` → 仓库根 `run-prod.bat` | **灾备副本**，由 BootTrigger + 5 分钟重复触发器守护；隧道 `Cloudflared-Stelarith-Tunnel` 已 Disabled，因此本机不接公网 |

**数据真源在服务器。** 本机副本仅供回滚演练，禁止在本机后台写入内容（否则两套 content 分叉）。

更新上线（代码）：

```bash
# 1) 本机干净树构建（勿在脏工作区直接 build）
node node_modules/vite/bin/vite.js build
# 2) 打包运行产物与配置
tar -czf _deploy_A.tgz build package.json package-lock.json site-crash-guard.cjs loadenv.cjs .env
scp _deploy_A.tgz root@147.139.166.233:/home/admin/
# 3) 服务器解压覆盖，重启服务（数据目录 content/uploads 不要覆盖）
ssh root@147.139.166.233 'tar -xzf /home/admin/_deploy_A.tgz -C /home/admin/stelarith-site-src && chown -R admin:admin /home/admin/stelarith-site-src && systemctl restart stelarith-site'
```

回滚：本机 `Enable-ScheduledTask StelarithServer` + 启用 `Cloudflared-Stelarith-Tunnel` 两个隧道连接器会分流流量，**不要同时开**——宁可短时 502 也不要双真源。

---

本指南覆盖多种部署方式。项目基于 SvelteKit + adapter-auto，可针对目标平台切换 adapter。

## 重要：数据与部署模式

本项目是 **文件型 CMS**：
- 内容存储于 `content/` 目录（Markdown + JSON）
- 上传文件存储于 `uploads/` 目录
- 用户数据存储于 `content/users.json`

**这意味着需要服务端写文件能力**（Node 服务器、Docker、云函数均可）。纯静态托管（纯 CDN）不支持后台写入，仅能展示预生成内容。

---

## 方案一：Node.js 服务器（推荐自部署）

适用：VPS / 云服务器 / 家用 NAS

```bash
# 1. 安装依赖并构建
pnpm install
pnpm build

# 2. 切换 adapter-node（推荐，否则产物是 adapter-auto 探测结果）
pnpm add -D @sveltejs/adapter-node
# svelte.config.js 中 adapter 改为 node

# 3. 运行
node .svelte-kit/output/server/index.js
# 默认端口 3000，可用 PORT 环境变量修改
```

**环境变量**：
- `ADMIN_PASSWORD`：初始管理员兜底密码
- `PORT`：监听端口
- `COOKIE_SECURE`：设为 true（生产 HTTPS 时）

---

## 方案二：Docker

```dockerfile
FROM node:22-alpine
WORKDIR /app
COPY package.json pnpm-lock.yaml ./
RUN corepack enable && pnpm install --frozen-lockfile
COPY . .
RUN pnpm build
EXPOSE 3000
CMD ["node", ".svelte-kit/output/server/index.js"]
```

```yaml
# docker-compose.yml
services:
  stelarith:
    build: .
    ports: ["3000:3000"]
    environment:
      ADMIN_PASSWORD: ${ADMIN_PASSWORD}
      COOKIE_SECURE: "true"
    volumes:
      # 持久化内容与上传（关键！）
      - ./content:/app/content
      - ./uploads:/app/uploads
    restart: unless-stopped
```

> 卷挂载 content 与 uploads 是必须的，否则容器重建会丢数据。

---

## 方案三：Vercel

1. 导入 GitHub 仓库
2. Framework Preset 选择 SvelteKit
3. 构建命令 pnpm build
4. 环境变量 ADMIN_PASSWORD
5. adapter-auto 自动检测 Vercel

> 注意：Vercel 无服务器函数文件系统只读（/tmp 可写）。若需完整后台写入，请使用 Vercel KV/Blob 或改走方案一。

---

## 方案四：Cloudflare Pages

1. 导入仓库，框架预设 SvelteKit
2. 构建命令 pnpm build
3. adapter-auto 检测到 Cloudflare 使用 adapter-cloudflare
4. 环境变量 ADMIN_PASSWORD

> 受平台无服务器限制，写入需要 D1/R2 或 KV 支持（本项目暂未接入，可后续扩展）。

---

## 方案五：Netlify

1. 导入仓库，构建命令 pnpm build
2. adapter-auto 检测到 Netlify
3. 环境变量 ADMIN_PASSWORD
4. Netlify Functions 支持部分写操作

---

## 部署前必做清单

- 设置 ADMIN_PASSWORD 环境变量（不要用默认值）
- 登录后台，在用户管理修改/添加管理员
- HTTPS 下设置 COOKIE_SECURE=true
- 确认 content/ 与 uploads/ 有持久化存储
- 定期使用后台数据备份导出 JSON 存档
- 不要将 content/users.json 提交到公开 Git 仓库

---

## 视觉基线（美学验收 · 2026-11-28 建立）

功能和美学并列，所以美学也必须可验证：每次发布前后对关键页截图，逐像素对比，漂移一眼可见。

- 工具：`scripts/visual-check.mjs`（本机跑，依赖在 `D:\Stelarith\_tools\visual`：playwright-core 驱动系统 Edge + pngjs + pixelmatch）
- 基线：`D:\Stelarith\_visual\baseline\`（10 页：home / announcements / admin-login / admin / admin-announcements / admin-users / admin-security / admin-backup / admin-media / admin-activities）
- 检查：`node visual-check.mjs --target=https://www.245959623.xyz --mode=check` → 报告 `_visual\runs\<ts>\report.md`，每页 diff 图 `<page>.diff.png`
- 判定：像素差比超阈值 = `DRIFT`（exit 1）；动态页阈值放宽（security 10% / activities 12% / media 8%，其余 1.5–3%）
- 实测噪声（2026-11-28 同版本连跑两次）：静态页 0.00%，security 0.13%、backup 0.87%、activities 0.16%、media 5.88%（缩略图懒加载）

发布固定动作：**部署后跑一次 `--mode=check`** → 有 DRIFT 就逐个看 diff 图，区分"预期改版"与"意外漂移"；预期改版才更新基线（`--mode=baseline`）。

---

## 备份与恢复（站点级 · 2026-11-28 演练实测）

后台 `/admin/backup`（站长权限 `manageSettings`）：

- 一键备份 → 快照落在 `content/backups/app/<ts>/`：`VACUUM INTO` 出的自洽 db + content 文件 + uploads + `manifest.json`（逐件 sha256 / bytes / 关键表行数）
- 列表带逐件完整性校验，可下载 `.tar.gz`（含清单），可恢复（body 必须 `{"confirm":true}`）
- 恢复三道闸：先 verify 快照 → 覆盖前自动建 `pre-restore:<ts>` 快照 → 逐件写回，最后清掉残留 WAL/SHM
- **恢复后必须重启站点服务**（`systemctl restart stelarith-site`）：库文件被整体替换，运行中的进程仍持有旧文件句柄；重启前的新写入不会进入新库
- 中途失败即中止，`pre-restore` 快照保留作回滚点

2026-11-28 隔离演练（`STELARITH_DATA_ROOT` 指向副本 + 8091 端口，生产实例全程未动）：

| 步骤 | 实测 |
|---|---|
| 建快照 | 121 件 / 10.15 MB / integrity=ok |
| 制造差异 | 改一条公告标题，sha 由 `d2fe49…` 变 `ec9cca…`，API 可见 |
| 恢复该快照 | `restored=121`，文件 sha 回 `d2fe49…`，标记消失（文件类数据立即生效） |
| 恢复后重启 | health 200，API 与文件一致 |
| 用自动生成的 `pre-restore` 快照再恢复 | 被改状态完整找回（sha 回 `ec9cca…`），证明回滚点双向可用 |

普通用户导出自己的 posts/projects/docs（`/api/backup`）是另一条独立能力，与本节的站点级备份无关。

Git 版本控制只覆盖入库内容，不替代数据备份（`content/` 运行时产物、uploads、db 都不在 Git 里）。