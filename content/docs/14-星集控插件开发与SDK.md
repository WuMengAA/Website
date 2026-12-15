---
title: 星集控插件开发与 SDK
date: 2026-12-15
status: published
folder: 星集控
category: 星集控
order: 7
---

> 面向：要给星集控写插件的人（也写给三个月后忘了细节的自己）。
> 读完你会知道：组件、插件、功能这三样各自怎么落地，manifest 每个字段什么意思，声明了权限能拿到什么、拿不到什么，以及哪些格式写错会被直接拒收。

## 1. 先分清三样东西（混了就白写）

| 东西 | 是什么 | 写在哪 | 能不能外挂 |
|---|---|---|---|
| **组件** | 界面零件与岛上的「面」 | `Stelarith-shared-qml/`（QML）+ `src/island/` 槽位 | ❌ 只能改主程序 |
| **功能** | 内建域：课表、自动化、监控、分享… | `src/<domain>/` + `main.cpp` 装配 | ❌ 编译进主程序 |
| **插件** | **独立进程**，通过本地 WS 与主程序对话 | 独立目录 `plugins/<id>/` | ✅ 可侧载、可停用、可卸载 |

判断口径一句话：**要让全校机器都长得一样的新界面 → 改组件；要一段新能力但可能有人不想装 → 写插件。**

## 2. 组件是怎么写的（两段式：数据在 C++，皮在 QML）

岛的每个「面」都由三部分决定，缺一不可：

```text
选项表（island_tune.h，键 + 有限枚举）→ 槽位装配（barSlots 产出带 slotIndex 的结构）→ QML 渲染
```

三条硬规则，违反就错位：

1. **选项只能是有限枚举**，不收自由文本；未知键回落默认，不崩。
2. **传给 QML 的是结构（带 slotIndex / state），不是拼好的字符串**——拼串会把「当前节」丢掉，当前节就永远高亮不了，宽度也永远算不准。
3. **颜色/字号/圆角/间距只从 `Theme.qml` 取**，组件一律用 QtShadcn（`ShadcnButton`/`ShadcnSwitch`…），不许手绘。

想加一个「面」的完整动作：选项表加键 → 槽位装配加分支 → QML 加渲染 → 跑 `test-island-forms.mjs` 与 `test-island-metrics.mjs`。

## 3. 插件的运行模型（进程外，这条别绕）

```text
插件进程 ──ws://127.0.0.1:26789（env STE_PLUGIN_PORT）── 被控端
   1) hello{manifest}            →  宿主校验 manifest
   2) ← welcome{ok}              →  ok=true 才继续
   3) register{actions[]}        →  宿主登记「这些 action 归你」
   4) ← action{id,action,params} →  插件回调处理
   5) → result{id,result,error,data}
```

除此之外插件还能**主动**调宿主能力（`api` 消息）与**订阅事件**（`event` 消息）。
`Stelarith-control-qt/src/plugin/StelarithPluginSDK.h` 是官方 SDK：`#include` 它、链 `Qt6::WebSockets`，不需要任何主程序内部符号。

最小可跑示例（SDK 头注释里的原文）：

```cpp
StelarithPlugin::PluginClient cli;
cli.setManifest(QJsonDocument::fromJson(R"({
  "id":"echo","name":"Echo","version":"1.0.0","author":"you",
  "permissions":["island"],"runtime":"native","entry":"echo.exe","actions":["echo"]
})"_json).object());
cli.setActionHandler("echo", [](const QJsonObject &p) {
    return QJsonObject{{"result","done"},{"data",{{"echo", p.value("text")}}}};
});
cli.connectToHost();
return qApp->exec();
```

## 4. manifest：字段、必填、会被拒的原因

| 字段 | 必填 | 说明 |
|---|---|---|
| `id` | ✅ | 空则整插件拒收（`manifest.id 为空`） |
| `name` | — | 界面显示名 |
| `version` | ✅ | 空则拒收；建议与主程序同用四段/三段规则 |
| `author` / `description` | — | 市场与插件页展示 |
| `minAgentVersion` | — | 缺省 `0.0.0`；宿主按版本序比较，装不了就提前拒绝（不是让你点了才失败） |
| `permissions` | — | 子集必须 ∈ 下表 7 项；不认识的权限拿不到能力 |
| `runtime` | — | `native` / `python` / `dotnet`，缺省 `native`（现实现 native、python） |
| `entry` | — | 相对插件目录的可执行文件或脚本 |
| `actions` | — | 本插件处理的远端 action 名 |
| `actionPriority` | — | 同名 action 冲突时高者胜，缺省 0（老插件不受影响） |
| `ui.pages[]` | — | 要出现在导航里的页面（见第 6 节） |

> 校验口径很宽：除了 `id` / `version` 为空会拒整个插件，其余字段坏掉只影响对应能力，不连坐。

## 5. 权限：声明什么，才拿到什么

宿主已知权限（`kKnownPermissions`，写错一个字就等于没声明）：

| 权限 | 拿到什么 | 备注 |
|---|---|---|
| `island` | `island_show` 推岛（三形态：Capsule / Centered / Fullscreen） | 有硬限制，见下 |
| `notify` | `notify` 发通知 | 受「允许第三方推送灵动岛」开关约束 |
| `settings` | `settings_get` / `settings_set` 读写本地设置 | 只给自己命名空间 |
| `events:noise` | 订阅噪音采样事件 | |
| `events:schedule` | 订阅课表变更事件 | 另有 `schedule_get` 可随时问「现在第几节」 |
| `cmd:exec` | 经宿主白名单执行受限动作 | 高危、只读优先，**不是**把 100+ 内建指令全给你 |
| `ui` | 推一棵 JSON 树，宿主用自家组件渲染 | 不是注入 QML |

校验发生在**宿主侧**（api 调用、事件订阅两处），不是插件自己说了算。越权的结果是那条 `api_result{ok:false,error}`，不会崩、也不会静默成功。

**推岛的硬下限**（代码里的常量，不是配置项，别指望某个班能调松）：

```text
标题 ≤ 120 字 · 正文 ≤ 400 字 · 单条报文 ≤ 64 KB
令牌桶 5 次/秒，突发 10 · 插件可用优先级 1–8（9–10 只给管理端）
```

宿主会记账：`allowed / deniedSwitch / deniedRate / deniedSize / trimmed / clampPriority`。
插件推的东西没出现时，先看这几个计数，比猜快。

## 6. 页面与声明式 UI（插件不碰 QML）

声明一个页面（`hello` 的 manifest 里）：

```json
{"ui": {"pages": [
  {"id": "board", "title": "广播看板", "icon": "radio", "order": 500,
   "view": "broadcast-board"}
]}}
```

- `id` 插件内唯一，对外 id 变成 `plugin:<插件id>:<页面id>`；
- `title` ≤ 24 字符，`order` 缺省 500（插件页一律排在内置页之后）；
- `view` 只能填宿主已登记的视图（当前只有 `broadcast-board` → `pages/BroadcastBoardPage.qml`），填错按空处理。

页面内容由插件经 `pluginUi.setTree` 推 JSON，节点只有这 10 种，**多一个都不行**（未知类型整棵树拒收）：

| 节点 | 可用属性 | 容器 | 可交互 |
|---|---|---|---|
| `card` | title, subtitle | ✅ | |
| `row` | —（只收 text/button 单元，≤4 个） | ✅ | |
| `text` | text, muted | | |
| `title` | text, subtitle | | |
| `button` | text, variant, icon | | ✅ |
| `toggle` | text, hint, value | | ✅ |
| `input` | text, hint, value（≤512 字） | | ✅ |
| `list` | items, icon | | |
| `divider` | — | | |
| `spacer` | size | | |

为什么不让交 QML：QML 能 `import` 任意模块、能读 context property，交 QML 等于把沙箱拆了。**插件永远交数据，宿主永远用自己的组件画。**

## 7. 数据通道（广播歌词/状态这类实时数据）

```cpp
cli.publishData(QJsonObject{{"broadcast.now", QJsonObject{{"title","..."}}}}, /*rev*/ 0);
```

- 四个键：`broadcast.schedule` / `broadcast.now` / `broadcast.lyrics` / `broadcast.status`；
- `rev` 必须严格递增，宿主按 **8 KB / 8 包每秒** 门禁，超了丢包不回错。

## 8. 上架市场：`plugins.json` 一条长这样

```json
{
  "id": "tts-ext", "name": "TTS 扩展", "version": "0.7.9.3",
  "author": "Stelarith 官方", "kind": "extension",
  "description": "一句话说清它解决什么，别写卖点。",
  "minAgentVersion": "0.6.96",
  "permissions": ["island", "events:schedule"],
  "downloadUrl": "https://…/tts-ext.zip"
}
```

- `kind`：`builtin`（编译在主程序里，只能开关）/ `extension`（可下载安装）；
- `minAgentVersion` 用与主程序同序的比较（`dev < alpha.N < rc.N < 裸号 < release`），**版本号必须与渠道对得上**：`-release` 号不能当 dev 包发；
- `downloadUrl` 只写公网可下载地址，禁止本机/内网路径。

## 9. 适配清单（照这个逐条打勾）

- [ ] manifest 里 `id` / `version` 非空，`permissions` 只用那 7 个名字；
- [ ] 只声明用得到的权限——多要一个，用户在插件页就多一行红字；
- [ ] 推岛标题/正文按码点截断，不要指望宿主帮你美化；
- [ ] 所有 UI 走 `ui.pages` + 声明式节点，不交 QML、不画矩形；
- [ ] 事件订阅后处理要幂等（重连会重投，别把通知弹两次）；
- [ ] `publishData` 的 `rev` 递增、单包 < 8 KB；
- [ ] 跑门禁：`test-plugin-ui-gate.mjs`、`test-plugin-island-gate.mjs`、`test-module-registry.mjs`；
- [ ] 在**独立实例**上验（假 uid、隔离端口），别在跑着的生产实例上试装。

## 10. 一句话总结

**插件只交三样东西：我要什么（manifest.permissions）、我处理什么（actions）、我长什么样（声明式 UI 树）。**
其余全部由宿主决定——这就是为什么第三方插件永远伤不到主程序。