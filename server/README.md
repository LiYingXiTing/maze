# 迷宫世界 · 局域网联机服务端

独立于前端交付的最小服务端：一个进程、内存房间、WebSocket 广播，无需数据库。

## 启动

```bash
cd server
npm install        # 仅依赖 ws
npm start          # 默认 0.0.0.0:8787
# 或
PORT=9000 HOST=0.0.0.0 node index.js
```

启动后终端会打印局域网地址（如 `ws://192.168.1.20:8787`）和健康检查地址 `GET /health`。
前端在「准备进入 → 联机游戏」中填入该地址即可，同一 Wi-Fi 下的手机 / 电脑都能加入。

## 协议（JSON over WebSocket）

客户端 → 服务端：

| type | 字段 | 说明 |
| --- | --- | --- |
| `hello` | `name` | 设置昵称 |
| `create` | `name`, `game:{worldName,mode,sessionMode,config,seed,plugins}` | 创建房间，返回 6 位邀请码 |
| `join` | `code`, `name` | 凭邀请码加入未开始的房间（最多 12 人） |
| `leave` | — | 离开房间 |
| `start` | `game?` | 仅房主；广播 `start`，所有客户端用同一配置与种子进入游戏 |
| `state` | `state:{x,z,y,layer,stage,yaw,quat?}` | 位置同步，约 10Hz，由服务端转发给其他人 |
| `event` | `event:{type:'bean'|'item'|'finish', ...}` | 拾取/结算事件同步 |
| `restart` | — | 房主在结算后把房间重置为等待状态 |

服务端 → 客户端：`welcome`、`hello`、`room`、`start`、`state`、`event`、`error`、`left`、`pong`。

## 设计说明

- 房间状态全部在内存中；房主离开时自动把房主迁移给下一位玩家，房间无人即关闭。
- 游戏种子与世界配置、以及房主「影响平衡」的玩家配置（疾跑倍率与触发方式、小地图等等，见 `docs/agents/config-balance.md`）在 `start` 时一并下发；客户端采用房主下发的平衡项并按相同种子生成完全一致的迷宫、豆子、道具与实体 ID，各自保留本机的灵敏度 / FOV / 配色 / 视角摇晃等不计指纹项。拾取事件按 ID 广播，位置与朝向约每秒 10 次同步。
- 幽灵 / 追猎者由各客户端根据相同种子独立模拟，不要求锁步；这符合「联机是可选项」的定位：联机不会改变任何玩法的单人规则。
- 可用 `GET /health` 做探活，`GET /rooms` 查看大厅摘要。
