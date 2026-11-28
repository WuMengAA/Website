# 视觉基线检查（scripts/visual-check.mjs）

发布链的美学验收工具：对生产的 10 个关键页截图，与上次基线逐像素对比，漂移可见。

## 运行环境

依赖装在 `D:\Stelarith\_tools\visual`（不在本仓库 node_modules）：

```
cd D:\Stelarith\_tools\visual
npm install playwright-core pngjs pixelmatch
```

浏览器：系统 Edge（`C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe`），无需下载 Chromium。

## 用法

```
# 存/更新基线（有意改版后才做）
node D:\Stelarith\_tools\visual\visual-check.mjs --target=https://www.245959623.xyz --mode=baseline

# 发布后检查（DRIFT 则 exit 1）
node D:\Stelarith\_tools\visual\visual-check.mjs --target=https://www.245959623.xyz --mode=check
```

- 登录口令：优先 `$env:ADMIN_PASSWORD`，否则读站点 `.env` 的 `ADMIN_PASSWORD`
- 产物：`D:\Stelarith\_visual\baseline\`（基线）、`D:\Stelarith\_visual\runs\<ts>\`（本次截图 + diff 图 + report.md）

## 注意

- 本仓库这份是副本，实际运行以 `D:\Stelarith\_tools\visual\visual-check.mjs` 为准；改规则两边同步。
- 全部 viewport 截图（1440×900）：长列表页 fullPage 截图会让无头 Edge 超时/崩溃，v1 先求稳。
- `admin-media` 缩略图懒加载会造成 3–6% 抖动，阈值已放宽到 8%；看 diff 图确认差异是否只在缩略图区。
