# Agent 文档索引

本目录是仓库内**唯一的 Agent 文档存放处**；入口文档为仓库根目录的 [`AGENTS.md`](../../AGENTS.md)。

| 文档 | 内容 | 何时必读 |
| --- | --- | --- |
| [`config-balance.md`](config-balance.md) | 配置「平衡度影响」六角度评审、加权计算、判定规则、全部 51 个字段的评分总表、判例、指纹 v4 与局内锁定 / 联机 / 迁移的实现映射 | 新增或修改任何配置字段；调整字段归属 / 设置页；改动指纹、局内可改性、联机配置下发、历史记录迁移之前 |

## 维护约定

- 新增面向 Agent 的规范时，在此目录新增 Markdown 并在上表登记，同时在根目录 `AGENTS.md` 的「先读什么」中给出入口。
- `docs/agents/config-balance.md` §5 总表由 `src/lib/balance.ts` 生成并校验：修改评分后运行
  `node --experimental-strip-types scripts/balance-check.mjs --print` 输出表体，替换后运行 `npm run check:balance`（应输出 `balance-check OK`）。
- 文档中的命令、文件路径必须与仓库实际一致；若重命名文件，请同步更新本文、`AGENTS.md` 与 `config-balance.md` 的「实现落点」表。
