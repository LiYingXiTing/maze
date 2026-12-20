# AGENTS.md · 面向 Agent 的仓库入口

本文件是 Agent 阅读本仓库的**总入口**。所有面向 Agent 的规范文档统一放在 [`docs/agents/`](docs/agents/README.md)，请从这里进入并按顺序阅读；不要在仓库其他位置散落 Agent 文档。

## 先读什么

1. 本文件（仓库地图、命令、不可违反的约定）。
2. [`docs/agents/config-balance.md`](docs/agents/config-balance.md)：**配置平衡度评审与「一异即分」流程**。任何新增 / 修改配置字段、调整指纹、改动配置分类或局内可改性之前，必须先按该文档打分、判定、落表并更新总表。
3. [`README.md`](README.md)：功能、玩法、快速开始与存储说明。

## 项目速览

- **产品**：移动端优先的 3D 迷宫 Web 应用「迷宫世界 / Maze Worlds」；9 种玩法 × 3 种对局模式（娱乐 / 竞速 / 竞赛）；支持世界自包含生成与导入导出、局域网联机、无限世界扩建。
- **技术栈**：Vite 7 + React 19 + TypeScript 5.7 + Tailwind CSS v4（shadcn/ui Nova 风格）+ Three.js 0.182；联机服务端为独立的 `server/`（Node + `ws`，默认端口 8787）。
- **数据**：全部保存在浏览器 `localStorage`，现行键前缀 `maze-worlds:v2:`（世界 / 当前世界 / 玩家配置 / 对局记录 / 界面设置）；旧 `v1` 存档首次读取自动迁移。
- **源码入口**：`src/App.tsx`（状态与路由）、`src/lib/`（纯逻辑）、`src/screens/`（页面）、`src/components/`（表单、小地图、UI 基础件）。

## 核心原则（改动前必看）

1. **平衡度影响决定是否「一异即分」**：一个配置项是否进入赛道指纹，只看它对迷宫 / 对局平衡与公平可比性的影响，**不看它属于世界 / 视觉 / 控制 / 界面哪一类**。评审与判定规则见 [`docs/agents/config-balance.md`](docs/agents/config-balance.md)。
2. **一异即分**：被判定为「影响平衡」的字段（世界配置中的平衡项 + 玩家配置中的疾跑、小地图等平衡项，共 40 项），规范化后取值有任何不同 → 不同指纹 / 不同赛道；相同指纹 + 相同种子 → 完全相同的迷宫与竞技条件。
3. **两种配置待遇不同**：
   - **计入指纹（ranked）**：开局后**锁定**（`engine.applyLiveConfig` 忽略、`GameScreen` 拒绝写入、`ConfigForm` 传入 `lockRanked` 禁用）；联机时以房主下发的值为准（`applyRankedPlayerSettings`）。要改只能在开局前的设置页 / 准备页修改，或走准备页「临时调整」世界配置。
   - **不计指纹（local，个体适配 / 观感）**：不计入指纹，可在设置页或游戏内「画面与控制」面板实时修改并立即生效。
4. **分类只是手段**：世界 / 视觉 / 控制 / 界面的归属只决定存储位置（世界自包含 vs 玩家本机）与编辑入口（世界编辑页 vs 设置页），不决定指纹。世界已移除「覆盖全局配置 / 继承」概念。
5. **配置领域的单一事实来源**：平衡评分与字段归属只在 `src/lib/balance.ts` 的 `FIELD_BALANCE` 中定义；`src/lib/config.ts` 从中派生 `WORLD_KEYS / RANKED_KEYS / LOCAL_KEYS` 等。新增字段若未在 `FIELD_BALANCE` 补齐，`tsc` 会直接报错。
6. **指纹结构变更必须升版并迁移**：当前 `fingerprintConfig` 为 `v: 4`；若改动 canonical 结构（字段集合、`v`、嵌套归一），必须升 `v` 并在 `src/lib/storage.ts` 的 `migrateRunRecord` 中补充旧版识别分支，迁移历史对局指纹，否则历史最佳与记录分组会失配。
7. **界面以移动端为第一形态**：布局默认按移动端（390×844 触屏）设计，横屏 / 桌面端才是需要额外适配的 `wide:` 情形；改 UI 后请用移动端视口截图检查重叠、截断与触控尺寸。
8. **回复与提交**：与用户交流使用简体中文；Git 提交身份使用 `WorkBuddy <workbuddy@workbuddy.cn>`，按代码粒度拆分提交。

## 常用命令

```bash
pnpm dev                          # 本地开发（Vite，http://localhost:5173）
npx tsc --noEmit                  # 类型检查（最快反馈）
pnpm build                        # tsc -b && vite build，输出 dist/
npm run check:balance             # 校验 balance.ts 与 docs/agents/config-balance.md 总表一致
node --experimental-strip-types scripts/balance-check.mjs --print  # 输出文档表体
node server/index.js              # 启动局域网联机服务端（默认 8787，/health 探活）
```

> `npm run check:balance` 等价于 `node --experimental-strip-types scripts/balance-check.mjs`。

## 代码地图（改哪里）

| 位置 | 职责 |
| --- | --- |
| `src/lib/balance.ts` | **平衡度评审表**：六角度定义与权重、51 个字段的归属 / 评分 / 判定理由、`scoreBalance`、`isRankedKey`、`RANKED_KEYS`、`LOCAL_KEYS`。 |
| `src/lib/config.ts` | 默认配置、旧版迁移、字段校验与区块定义、`combineConfig`、`rankedConfigOf`、`localPlayerFieldsOf`、`applyRankedPlayerSettings`、`fingerprintConfig`（v4）、旧指纹 v2/v3（仅迁移用）、计分与环境系数、玩法元数据。 |
| `src/lib/storage.ts` | `maze-worlds:v2:*` 读写、v1 迁移、历史对局指纹迁移（v2/v3 → v4）、示例世界、世界导入导出。 |
| `src/lib/engine.ts` | Three.js 引擎：迷宫构建、碰撞移动、迷雾、疾跑、小地图、传送、插件、联机同步；`applyLiveConfig` 只应用 `LOCAL_KEYS`；画面多点触控（单指环顾 / 双指捏合调 FOV）。 |
| `src/lib/types.ts` | `WorldConfig / VisualConfig / ControlConfig / InterfaceConfig / PlayerSettings / MazeConfig`、`GameRun`、`GameStartPayload`、`ThemePreference` 等类型。 |
| `src/lib/theme.ts` | 主题解析与订阅：`resolveTheme`（`system / light / dark / time`，6:00–18:00 白天）、`applyResolvedTheme`（`html.dark`、`color-scheme`、`theme-color`）、`useThemePreference`（跟随系统 `matchMedia`、跟随时间边界定时与 `visibilitychange` 校正）。`index.html` 首屏内联脚本按同一规则预置 `.dark` 防闪烁。 |
| `src/lib/net.tsx` | WebSocket 联机客户端、房间与开局负载（`config: finalizeConfig(raw.config)`）。 |
| `src/components/ConfigForm.tsx` | 配置表单、字段平衡标签（`BalanceTag`）、`lockRanked` 局内锁定、算法参数 / 迷雾 / 逐层 / 自定义编辑器。 |
| `src/screens/GameScreen.tsx` | 游戏 HUD、实时玩家配置合并、游戏内「画面与控制」面板、结算与成绩归档。 |
| `src/screens/PlayScreen.tsx` | 准备页：玩法 / 对局模式 / 联机 / 世界摘要 / 「临时调整」世界配置抽屉 / 开局。 |
| `src/screens/SettingsScreen.tsx` | 设置页：「通用与界面」（含外观主题四模式）· 视觉 · 控制 · 界面与小地图四页签（即时保存）。主题偏好存于 `maze-worlds:v2:ui.theme`，默认 `system`，不属于配置字段、不影响指纹。 |
| `src/screens/WorldEditScreen.tsx` / `WorldsScreen.tsx` | 世界编辑（仅世界配置）与世界管理、导入导出。 |
| `src/screens/HomeScreen.tsx` / `RecordsScreen.tsx` | 首页（背景与最佳成绩）、记录页（按指纹分组）。 |
| `server/` | 局域网联机服务端与协议说明（`server/README.md`）。 |
| `scripts/balance-check.mjs` | 平衡评审文档与代码一致性检查。 |

## 配置改动工作流（摘要，完整版见 config-balance 文档）

1. 读 `docs/agents/config-balance.md`，按六角度（结构 / 规则 / 信息 / 机动 / 风险 / 适配）给新字段或改动字段打分。
2. 判定：任一正向角度 ≥ 2 或综合得分 ≥ 20 → 计入指纹；否则不计指纹。
3. 改 `src/lib/balance.ts` 的 `FIELD_BALANCE`（含 `rationale`），必要时同步 `types.ts` / `config.ts` 默认值与 `finalize*`。
4. 用 `--print` 更新 `docs/agents/config-balance.md` §5 总表，运行 `npm run check:balance`。
5. 验证三件事：计入项改动 → 指纹变化；不计项改动 → 指纹不变且局内实时生效；局内计入玩家项被锁定。
6. 若改变了指纹 canonical 结构 → 升 `v` + 补 `storage.ts` 历史指纹迁移。
7. 运行 `npx tsc --noEmit` 与 `pnpm build`。

## 其他约定

- 不要删除 `.codebuddy` 目录；用户上传/既有文件不做破坏性操作。
- 联机负载里的 `config` 是「世界配置 + 开局者玩家配置」的合并结果；客户端在 `GameScreen` 中用 `applyRankedPlayerSettings` 采用房主下发的平衡项，本机项保留各自的灵敏度 / FOV / 配色 / 视角摇晃。
- 修改文档后保持 `docs/agents/` 为唯一 Agent 文档目录，并确保本文件与 `docs/agents/README.md` 的链接有效。
