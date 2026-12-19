#!/usr/bin/env node
/**
 * 迷宫世界 · 局域网联机服务端
 * ------------------------------------------------------------
 * 独立进程，零数据库：内存房间 + WebSocket 广播。
 * 启动：PORT=8787 HOST=0.0.0.0 node index.js   （或 npm start）
 * 协议：见 server/README.md
 */
import http from 'node:http'
import os from 'node:os'
import { WebSocketServer } from 'ws'

const PORT = Number(process.env.PORT || 8787)
const HOST = process.env.HOST || '0.0.0.0'
const MAX_PLAYERS = Number(process.env.MAX_PLAYERS || 12)
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
const rooms = new Map()
let nextClientId = 1

function log(...args) {
  const t = new Date().toISOString().slice(11, 19)
  console.log(`[${t}]`, ...args)
}

function makeCode() {
  for (let attempt = 0; attempt < 50; attempt++) {
    let code = ''
    for (let i = 0; i < 6; i++) code += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)]
    if (!rooms.has(code)) return code
  }
  return 'M' + Date.now().toString(36).toUpperCase().slice(-5)
}

function randomSeed() {
  return (Math.random() * 0xffffffff) >>> 0
}

function send(ws, msg) {
  if (ws.readyState === ws.OPEN) {
    try { ws.send(JSON.stringify(msg)) } catch (err) { log('send failed', err.message) }
  }
}

function roomView(room) {
  return {
    code: room.code,
    hostId: room.hostId,
    started: room.started,
    game: room.game ? { worldName: room.game.worldName, mode: room.game.mode, sessionMode: room.game.sessionMode } : null,
    players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, ready: true })),
  }
}

function broadcast(room, msg, exceptId = null) {
  const data = JSON.stringify(msg)
  for (const p of room.players.values()) {
    if (p.id === exceptId) continue
    if (p.ws.readyState === p.ws.OPEN) {
      try { p.ws.send(data) } catch (err) { log('broadcast failed', err.message) }
    }
  }
}

function sanitizeName(raw) {
  if (typeof raw !== 'string') return '旅人'
  const name = raw.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 16)
  return name || '旅人'
}

function sanitizeConfigSnapshot(payload) {
  if (!payload || typeof payload !== 'object') throw new Error('缺少游戏配置')
  const mode = typeof payload.mode === 'string' ? payload.mode.slice(0, 24) : ''
  const sessionMode = ['casual', 'time', 'contest'].includes(payload.sessionMode) ? payload.sessionMode : 'time'
  if (!mode) throw new Error('缺少玩法类型')
  if (!payload.config || typeof payload.config !== 'object') throw new Error('缺少世界配置')
  const raw = JSON.stringify(payload)
  if (raw.length > 400_000) throw new Error('配置数据过大')
  return {
    worldId: typeof payload.worldId === 'string' ? payload.worldId.slice(0, 64) : '',
    worldName: typeof payload.worldName === 'string' ? payload.worldName.slice(0, 40) : '未命名世界',
    mode,
    sessionMode,
    config: payload.config,
    seed: Number.isFinite(payload.seed) ? (payload.seed >>> 0) : randomSeed(),
    plugins: Array.isArray(payload.plugins) ? payload.plugins.slice(0, 12) : [],
  }
}

function leaveRoom(client, reason = 'left') {
  const room = rooms.get(client.roomCode)
  client.roomCode = null
  if (!room) return
  const wasHost = room.hostId === client.id
  room.players.delete(client.id)
  log(`room ${room.code}: ${client.name}(${client.id}) ${reason}, ${room.players.size} left`)
  if (room.players.size === 0) {
    rooms.delete(room.code)
    log(`room ${room.code} closed (empty)`)
    return
  }
  if (wasHost) {
    const nextHost = room.players.values().next().value
    room.hostId = nextHost.id
    log(`room ${room.code}: host migrated to ${nextHost.name}(${nextHost.id})`)
  }
  broadcast(room, { type: 'room', room: roomView(room), reason: wasHost ? 'host-changed' : 'player-left' })
}

const server = http.createServer((req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*')
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type')
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  if (req.method === 'OPTIONS') { res.writeHead(204); res.end(); return }
  if (req.url === '/health' || req.url === '/') {
    res.writeHead(200)
    res.end(JSON.stringify({ ok: true, service: 'maze-lan-server', version: '1.0.0', rooms: rooms.size }))
    return
  }
  if (req.url === '/rooms') {
    // 只暴露大厅列表，不泄露邀请码以外的信息；本身就需要邀请码才能加入
    res.writeHead(200)
    res.end(JSON.stringify({ rooms: [...rooms.values()].map((r) => ({ code: r.code, players: r.players.size, started: r.started, worldName: r.game?.worldName ?? '' })) }))
    return
  }
  res.writeHead(404)
  res.end(JSON.stringify({ error: 'not_found' }))
})

const wss = new WebSocketServer({ server, maxPayload: 512 * 1024 })

wss.on('connection', (ws, req) => {
  const client = { id: `p${nextClientId++}`, ws, name: '旅人', roomCode: null, alive: true }
  log(`connect ${client.id} from ${req.socket.remoteAddress}`)
  send(ws, { type: 'welcome', id: client.id, server: 'maze-lan', version: '1.0.0', maxPlayers: MAX_PLAYERS })

  ws.on('pong', () => { client.alive = true })

  ws.on('message', (buf) => {
    let msg
    try { msg = JSON.parse(String(buf)) } catch { send(ws, { type: 'error', message: '消息格式错误（不是合法 JSON）' }); return }
    if (!msg || typeof msg.type !== 'string') return
    try {
      switch (msg.type) {
        case 'hello': {
          client.name = sanitizeName(msg.name)
          send(ws, { type: 'hello', id: client.id, name: client.name })
          break
        }
        case 'ping': {
          send(ws, { type: 'pong', t: msg.t ?? Date.now() })
          break
        }
        case 'create': {
          if (client.roomCode) leaveRoom(client, 'recreate')
          const game = sanitizeConfigSnapshot(msg.game || msg.payload)
          if (msg.name) client.name = sanitizeName(msg.name)
          let code = makeCode()
          const room = {
            code,
            hostId: client.id,
            started: false,
            createdAt: Date.now(),
            game: { ...game },
            players: new Map(),
            lastFinish: null,
          }
          rooms.set(code, room)
          client.roomCode = code
          room.players.set(client.id, { id: client.id, name: client.name, ws })
          log(`room ${code} created by ${client.name}(${client.id}) · ${game.worldName} · ${game.mode}/${game.sessionMode}`)
          send(ws, { type: 'room', room: roomView(room), selfId: client.id, created: true })
          break
        }
        case 'join': {
          const code = String(msg.code || '').trim().toUpperCase()
          const room = rooms.get(code)
          if (!room) { send(ws, { type: 'error', code: 'ROOM_NOT_FOUND', message: `没有找到房间 ${code || '（空）'}` }); break }
          if (room.started) { send(ws, { type: 'error', code: 'ALREADY_STARTED', message: '这间房已经开始游戏了' }); break }
          if (room.players.size >= MAX_PLAYERS) { send(ws, { type: 'error', code: 'ROOM_FULL', message: '房间人数已满' }); break }
          if (client.roomCode) leaveRoom(client, 'join-other')
          if (msg.name) client.name = sanitizeName(msg.name)
          client.roomCode = code
          room.players.set(client.id, { id: client.id, name: client.name, ws })
          log(`room ${code}: ${client.name}(${client.id}) joined`)
          broadcast(room, { type: 'room', room: roomView(room) })
          break
        }
        case 'leave': {
          leaveRoom(client, 'leave')
          send(ws, { type: 'left' })
          break
        }
        case 'start': {
          const room = rooms.get(client.roomCode)
          if (!room) { send(ws, { type: 'error', code: 'NOT_IN_ROOM', message: '你不在任何房间中' }); break }
          if (room.hostId !== client.id) { send(ws, { type: 'error', code: 'NOT_HOST', message: '只有房主可以开始游戏' }); break }
          if (room.players.size < 1) { send(ws, { type: 'error', message: '房间是空的' }); break }
          if (msg.game) {
            const game = sanitizeConfigSnapshot(msg.game)
            room.game = { ...room.game, ...game, seed: msg.game.seed !== undefined ? game.seed : randomSeed() }
          }
          room.started = true
          room.startedAt = Date.now()
          log(`room ${room.code}: started by host, ${room.players.size} players`)
          const payload = {
            type: 'start',
            payload: {
              worldId: room.game.worldId || '',
              worldName: room.game.worldName,
              mode: room.game.mode,
              sessionMode: room.game.sessionMode,
              config: room.game.config,
              seed: room.game.seed,
              roomCode: room.code,
              players: room.players.size,
              plugins: room.game.plugins || [],
            },
          }
          broadcast(room, payload)
          broadcast(room, { type: 'room', room: roomView(room) })
          break
        }
        case 'state': {
          const room = rooms.get(client.roomCode)
          if (!room || !room.started) break
          if (!msg.state || typeof msg.state !== 'object') break
          // 只转发必要字段，防止注入大对象
          const s = msg.state
          broadcast(room, {
            type: 'state', id: client.id,
            state: {
              x: Number(s.x) || 0, z: Number(s.z) || 0, y: Number(s.y) || 0,
              layer: Number(s.layer) || 0, stage: Number(s.stage) || 0,
              yaw: Number(s.yaw) || 0,
              quat: Array.isArray(s.quat) && s.quat.length === 4 ? s.quat.map(Number) : undefined,
            },
          }, client.id)
          break
        }
        case 'event': {
          const room = rooms.get(client.roomCode)
          if (!room || !room.started) break
          if (!msg.event || typeof msg.event !== 'object') break
          const ev = msg.event
          if (ev.type === 'bean' || ev.type === 'item') {
            broadcast(room, { type: 'event', id: client.id, event: { type: ev.type, id: String(ev.id || '').slice(0, 80) } }, client.id)
          } else if (ev.type === 'finish') {
            room.lastFinish = { id: client.id, name: client.name, timeMs: Number(ev.timeMs) || 0, success: !!ev.success, at: Date.now() }
            broadcast(room, { type: 'event', id: client.id, name: client.name, event: { type: 'finish', success: !!ev.success, timeMs: Number(ev.timeMs) || 0, reason: String(ev.reason || '').slice(0, 60) } }, client.id)
          }
          break
        }
        case 'restart': {
          // 房主可在结算后把房间恢复为等待状态，开始新一局
          const room = rooms.get(client.roomCode)
          if (!room || room.hostId !== client.id) break
          room.started = false
          room.lastFinish = null
          broadcast(room, { type: 'room', room: roomView(room), reason: 'restarted' })
          break
        }
        default:
          send(ws, { type: 'error', message: `未知消息类型：${msg.type}` })
      }
    } catch (err) {
      send(ws, { type: 'error', code: 'BAD_REQUEST', message: err instanceof Error ? err.message : String(err) })
    }
  })

  ws.on('close', () => {
    log(`disconnect ${client.id}`)
    leaveRoom(client, 'disconnected')
  })
  ws.on('error', (err) => log(`socket error ${client.id}: ${err.message}`))
})

// 心跳：清理僵尸连接
const heartbeat = setInterval(() => {
  for (const ws of wss.clients) {
    const anyWs = ws
    if (anyWs.isAlive === false) { anyWs.terminate(); continue }
    anyWs.isAlive = false
    try { anyWs.ping() } catch { /* noop */ }
  }
}, 30_000)
wss.on('connection', (ws) => {
  ws.isAlive = true
  ws.on('pong', () => { ws.isAlive = true })
})

function localAddresses() {
  const out = []
  for (const list of Object.values(os.networkInterfaces())) {
    for (const ni of list || []) {
      if (ni.family === 'IPv4' && !ni.internal) out.push(ni.address)
    }
  }
  return out
}

server.listen(PORT, HOST, () => {
  log(`Maze LAN server listening on http://${HOST}:${PORT}`)
  for (const ip of localAddresses()) log(`  LAN: ws://${ip}:${PORT}  ·  健康检查 http://${ip}:${PORT}/health`)
  log('等待玩家连接…（Ctrl+C 退出）')
})

function shutdown() {
  log('shutting down…')
  clearInterval(heartbeat)
  for (const ws of wss.clients) { try { ws.close(1001, 'server shutdown') } catch { /* noop */ } }
  wss.close(() => server.close(() => process.exit(0)))
  setTimeout(() => process.exit(0), 1500).unref()
}
process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
