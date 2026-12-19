import * as React from 'react'
import type { GameStartPayload, MazeConfig, ModeId, SessionMode, WorldPlugin } from './types'
import { finalizeConfig } from './config'
import { uid } from './utils'

export interface NetPlayer {
  id: string
  name: string
  ready?: boolean
}

export interface RoomView {
  code: string
  hostId: string
  started: boolean
  game: { worldName: string; mode: ModeId; sessionMode: SessionMode } | null
  players: NetPlayer[]
}

export interface RemoteState {
  id: string
  name: string
  x: number
  z: number
  y: number
  layer: number
  stage: number
  yaw: number
  quat?: [number, number, number, number]
}

export interface LobbyGameInput {
  worldId?: string
  worldName: string
  mode: ModeId
  sessionMode: SessionMode
  config: MazeConfig
  seed: number
  plugins?: WorldPlugin[]
}

export interface NetStartPayload extends GameStartPayload {
  roomCode: string
  players: number
}

export type NetStatus = 'disconnected' | 'connecting' | 'connected'

export interface NetNotice {
  message: string
  tone?: 'default' | 'success' | 'warning' | 'danger'
}

export interface NetSnapshot {
  status: NetStatus
  selfId: string
  room: RoomView | null
  error: string
  resolvedUrl: string
  nickname: string
  serverUrl: string
}

interface Pending {
  kind: 'create' | 'join'
  resolve: (room: RoomView) => void
  reject: (err: Error) => void
  timer: number
}

export function resolveServerUrl(serverUrl: string) {
  if (serverUrl.trim()) return serverUrl.trim()
  if (typeof window === 'undefined') return 'ws://localhost:8787'
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  const host = window.location.hostname || 'localhost'
  return `${proto}//${host}:8787`
}

class NetClient {
  private ws: WebSocket | null = null
  private status: NetStatus = 'disconnected'
  private selfId = ''
  private room: RoomView | null = null
  private error = ''
  private nickname: string
  private serverUrl: string
  private resolvedUrl: string
  private pending: Pending | null = null
  private remotes = new Map<string, RemoteState>()
  private snap: NetSnapshot
  private snapListeners = new Set<() => void>()
  private stateListeners = new Set<(id: string, state: Omit<RemoteState, 'id' | 'name'>) => void>()
  private eventListeners = new Set<(msg: { id: string; name?: string; event: Record<string, unknown> }) => void>()
  private startListeners = new Set<(p: NetStartPayload) => void>()
  private noticeListeners = new Set<(n: NetNotice) => void>()
  private connectAbort: (() => void) | null = null
  private wantUrl = ''

  constructor(nickname: string, serverUrl: string) {
    this.nickname = nickname
    this.serverUrl = serverUrl
    this.resolvedUrl = resolveServerUrl(serverUrl)
    this.snap = this.buildSnap()
  }

  private buildSnap(): NetSnapshot {
    return {
      status: this.status,
      selfId: this.selfId,
      room: this.room,
      error: this.error,
      resolvedUrl: this.resolvedUrl,
      nickname: this.nickname,
      serverUrl: this.serverUrl,
    }
  }

  private emit() {
    this.snap = this.buildSnap()
    for (const cb of this.snapListeners) cb()
  }

  subscribe = (cb: () => void) => {
    this.snapListeners.add(cb)
    return () => { this.snapListeners.delete(cb) }
  }

  getSnapshot = () => this.snap

  onNotice(cb: (n: NetNotice) => void) {
    this.noticeListeners.add(cb)
    return () => { this.noticeListeners.delete(cb) }
  }
  private notice(message: string, tone: NetNotice['tone'] = 'default') {
    for (const cb of this.noticeListeners) cb({ message, tone })
  }

  onRemoteState(cb: (id: string, state: Omit<RemoteState, 'id' | 'name'>) => void) {
    this.stateListeners.add(cb)
    return () => { this.stateListeners.delete(cb) }
  }
  onRemoteEvent(cb: (msg: { id: string; name?: string; event: Record<string, unknown> }) => void) {
    this.eventListeners.add(cb)
    return () => { this.eventListeners.delete(cb) }
  }
  onStart(cb: (p: NetStartPayload) => void) {
    this.startListeners.add(cb)
    return () => { this.startListeners.delete(cb) }
  }

  getRemotes(): RemoteState[] {
    return [...this.remotes.values()]
  }

  setName(nickname: string) {
    this.nickname = nickname
    this.emit()
    if (this.ws?.readyState === WebSocket.OPEN) {
      this.send({ type: 'hello', name: nickname })
    }
  }

  setServerUrl(serverUrl: string) {
    this.serverUrl = serverUrl
    const next = resolveServerUrl(serverUrl)
    if (next !== this.resolvedUrl) {
      // 服务器地址改变：断开旧连接
      this.disconnectInternal('server-changed')
      this.resolvedUrl = next
    }
    this.emit()
  }

  private send(msg: Record<string, unknown>): boolean {
    if (this.ws?.readyState === WebSocket.OPEN) {
      try { this.ws.send(JSON.stringify(msg)); return true } catch { return false }
    }
    return false
  }

  connect(): Promise<void> {
    if (this.status === 'connected' && this.ws?.readyState === WebSocket.OPEN) return Promise.resolve()
    if (this.status === 'connecting' && this.connectAbort) {
      // 复用进行中的连接：等待即可
      return new Promise((resolve, reject) => {
        const ws = this.ws
        if (!ws) { reject(new Error('连接已中断')); return }
        const onOpen = () => { cleanup(); resolve() }
        const onErr = () => { cleanup(); reject(new Error('无法连接到服务端，请检查地址与局域网')) }
        const cleanup = () => { ws.removeEventListener('open', onOpen); ws.removeEventListener('close', onErr); ws.removeEventListener('error', onErr) }
        ws.addEventListener('open', onOpen)
        ws.addEventListener('close', onErr)
        ws.addEventListener('error', onErr)
      })
    }
    this.error = ''
    this.status = 'connecting'
    this.emit()
    let ws: WebSocket
    try {
      ws = new WebSocket(this.resolvedUrl)
    } catch {
      this.status = 'disconnected'
      this.error = '服务器地址格式无效'
      this.emit()
      return Promise.reject(new Error(this.error))
    }
    this.ws = ws
    this.wantUrl = this.resolvedUrl
    return new Promise<void>((resolve, reject) => {
      let settled = false
      const timer = window.setTimeout(() => {
        if (settled) return
        settled = true
        this.connectAbort = null
        try { ws.close() } catch { /* noop */ }
        this.status = 'disconnected'
        this.error = '连接超时 · 请确认服务端已启动，且地址可从本机访问'
        this.emit()
        reject(new Error(this.error))
      }, 6000)
      const abort = () => {
        if (settled) return
        settled = true
        window.clearTimeout(timer)
        this.connectAbort = null
        reject(new Error('连接已取消'))
      }
      this.connectAbort = abort

      ws.onopen = () => {
        this.send({ type: 'hello', name: this.nickname })
      }
      ws.onmessage = (ev) => {
        let msg: Record<string, unknown>
        try { msg = JSON.parse(String(ev.data)) } catch { return }
        if (msg.type === 'welcome') {
          this.selfId = String(msg.id || '')
          this.status = 'connected'
          this.error = ''
          this.emit()
          if (!settled) {
            settled = true
            window.clearTimeout(timer)
            this.connectAbort = null
            resolve()
          }
        }
        this.handleMessage(msg)
      }
      ws.onerror = () => {
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          this.connectAbort = null
          this.status = 'disconnected'
          this.error = '连接失败 · 请确认服务端地址与端口'
          this.emit()
          reject(new Error(this.error))
        }
      }
      ws.onclose = () => {
        if (this.ws !== ws) return
        const wasConnected = this.status === 'connected'
        const wasInRoom = !!this.room
        this.ws = null
        this.status = 'disconnected'
        if (!this.error) this.error = wasConnected ? '与服务端的连接已断开' : this.error
        if (this.room) {
          this.room = null
          this.remotes.clear()
          if (wasInRoom) this.notice('已与服务端断开连接，已退出房间', 'warning')
        }
        if (this.pending) {
          const p = this.pending
          this.pending = null
          window.clearTimeout(p.timer)
          p.reject(new Error('连接已断开'))
        }
        if (!settled) {
          settled = true
          window.clearTimeout(timer)
          this.connectAbort = null
          reject(new Error(this.error || '无法连接'))
        }
        this.emit()
      }
    })
  }

  disconnectInternal(reason: string) {
    const ws = this.ws
    this.ws = null
    if (ws) {
      try { ws.close(1000, reason) } catch { /* noop */ }
    }
    this.pending?.reject(new Error('连接已关闭'))
    if (this.pending) { window.clearTimeout(this.pending.timer); this.pending = null }
    this.status = 'disconnected'
    this.selfId = ''
    this.room = null
    this.remotes.clear()
    this.connectAbort?.()
    this.connectAbort = null
    this.emit()
  }

  disconnect() {
    this.disconnectInternal('client-leave')
    this.error = ''
    this.emit()
  }

  private waitForRoom(kind: 'create' | 'join', sendMsg: Record<string, unknown>): Promise<RoomView> {
    return new Promise<RoomView>((resolve, reject) => {
      if (this.pending) {
        reject(new Error('上一个请求还在处理中，请稍候'))
        return
      }
      const timer = window.setTimeout(() => {
        if (this.pending?.kind === kind) {
          this.pending = null
          reject(new Error('请求超时，请重试'))
        }
      }, 7000)
      this.pending = { kind, resolve, reject, timer }
      if (!this.send(sendMsg)) {
        window.clearTimeout(timer)
        this.pending = null
        reject(new Error('尚未连接到服务端'))
      }
    })
  }

  async createRoom(game: LobbyGameInput): Promise<RoomView> {
    await this.connect()
    return this.waitForRoom('create', { type: 'create', name: this.nickname, game })
  }

  async joinRoom(code: string): Promise<RoomView> {
    await this.connect()
    return this.waitForRoom('join', { type: 'join', code: code.trim().toUpperCase(), name: this.nickname })
  }

  leaveRoom() {
    this.send({ type: 'leave' })
    this.room = null
    this.remotes.clear()
    this.emit()
  }

  startRoom(game?: LobbyGameInput) {
    this.send(game ? { type: 'start', game } : { type: 'start' })
  }

  restartRoom() {
    this.send({ type: 'restart' })
  }

  sendState(state: Record<string, unknown>) {
    if (this.room && this.status === 'connected') this.send({ type: 'state', state })
  }

  sendEvent(event: Record<string, unknown>) {
    if (this.room && this.status === 'connected') this.send({ type: 'event', event })
  }

  private handleMessage(msg: Record<string, unknown>) {
    switch (msg.type) {
      case 'room': {
        const room = msg.room as RoomView
        this.room = room
        if (this.pending && (this.pending.kind === 'create' || this.pending.kind === 'join')) {
          const p = this.pending
          this.pending = null
          window.clearTimeout(p.timer)
          p.resolve(room)
        }
        // 清掉已离开玩家的远程状态
        const ids = new Set(room.players.map((p) => p.id))
        for (const id of [...this.remotes.keys()]) {
          if (!ids.has(id) || id === this.selfId) this.remotes.delete(id)
        }
        if (msg.reason === 'host-changed' && room.hostId === this.selfId && room.players.length > 1) {
          this.notice('房主已离开，你成为新房主', 'default')
        }
        this.emit()
        break
      }
      case 'left': {
        this.room = null
        this.remotes.clear()
        this.emit()
        break
      }
      case 'start': {
        const raw = msg.payload as Record<string, unknown>
        const payload: NetStartPayload = {
          worldId: typeof raw.worldId === 'string' ? raw.worldId : '',
          worldName: String(raw.worldName || '联机世界'),
          mode: raw.mode as ModeId,
          sessionMode: raw.sessionMode as SessionMode,
          config: finalizeConfig(raw.config as MazeConfig),
          seed: Number(raw.seed) >>> 0,
          roomCode: String(raw.roomCode || this.room?.code || ''),
          players: Number(raw.players || this.room?.players.length || 1),
          plugins: Array.isArray(raw.plugins) ? (raw.plugins as WorldPlugin[]) : undefined,
        }
        this.remotes.clear()
        for (const cb of this.startListeners) cb(payload)
        this.emit()
        break
      }
      case 'state': {
        const id = String(msg.id || '')
        const s = msg.state as Record<string, unknown>
        if (!id || id === this.selfId) break
        const player = this.room?.players.find((p) => p.id === id)
        const prev = this.remotes.get(id)
        const next: RemoteState = {
          id,
          name: player?.name ?? prev?.name ?? '旅人',
          x: Number(s.x) || 0, z: Number(s.z) || 0, y: Number(s.y) || 0,
          layer: Number(s.layer) || 0, stage: Number(s.stage) || 0, yaw: Number(s.yaw) || 0,
          quat: Array.isArray(s.quat) && s.quat.length === 4 ? (s.quat as number[]).map(Number) as [number, number, number, number] : undefined,
        }
        this.remotes.set(id, next)
        for (const cb of this.stateListeners) cb(id, s as Omit<RemoteState, 'id' | 'name'>)
        break
      }
      case 'event': {
        const ev = msg.event as Record<string, unknown>
        const id = String(msg.id || '')
        const name = typeof msg.name === 'string' ? msg.name : this.room?.players.find((p) => p.id === id)?.name
        for (const cb of this.eventListeners) cb({ id, name, event: ev })
        break
      }
      case 'error': {
        const message = typeof msg.message === 'string' ? msg.message : '服务端返回了错误'
        if (this.pending) {
          const p = this.pending
          this.pending = null
          window.clearTimeout(p.timer)
          p.reject(new Error(message))
        } else {
          this.error = message
          this.notice(message, 'danger')
          this.emit()
        }
        break
      }
      default:
        break
    }
  }
}

interface NetContextValue extends NetSnapshot {
  client: NetClient
  isHost: boolean
  connected: boolean
  createRoom: (game: LobbyGameInput) => Promise<RoomView>
  joinRoom: (code: string) => Promise<RoomView>
  leaveRoom: () => void
  startRoom: (game?: LobbyGameInput) => void
  restartRoom: () => void
  connect: () => Promise<void>
  disconnect: () => void
  sendState: (state: Record<string, unknown>) => void
  sendEvent: (event: Record<string, unknown>) => void
  getRemotes: () => RemoteState[]
  onRemoteState: (cb: (id: string, state: Omit<RemoteState, 'id' | 'name'>) => void) => () => void
  onRemoteEvent: (cb: (msg: { id: string; name?: string; event: Record<string, unknown> }) => void) => () => void
  onStart: (cb: (p: NetStartPayload) => void) => () => void
}

const NetContext = React.createContext<NetContextValue | null>(null)

export function useNet() {
  const ctx = React.useContext(NetContext)
  if (!ctx) throw new Error('useNet must be used inside NetProvider')
  return ctx
}

export { NetClient }

export function newSeed() {
  try {
    const arr = new Uint32Array(1)
    crypto.getRandomValues(arr)
    return arr[0] >>> 0
  } catch {
    return (Math.random() * 0xffffffff) >>> 0
  }
}

export function NetProvider({
  children,
  nickname,
  serverUrl,
  onPatch,
}: {
  children: React.ReactNode
  nickname: string
  serverUrl: string
  onPatch: (patch: { nickname?: string; serverUrl?: string }) => void
}) {
  const clientRef = React.useRef<NetClient | null>(null)
  if (!clientRef.current) clientRef.current = new NetClient(nickname, serverUrl)
  const client = clientRef.current
  const [snap, setSnap] = React.useState<NetSnapshot>(() => client.getSnapshot())
  React.useEffect(() => {
    const un = client.subscribe(() => setSnap(client.getSnapshot()))
    return un
  }, [client])

  React.useEffect(() => {
    if (client.getSnapshot().nickname !== nickname) client.setName(nickname)
  }, [client, nickname])
  React.useEffect(() => {
    if (client.getSnapshot().serverUrl !== serverUrl) client.setServerUrl(serverUrl)
  }, [client, serverUrl])

  const value = React.useMemo<NetContextValue>(() => ({
    ...snap,
    client,
    isHost: !!snap.room && snap.room.hostId === snap.selfId,
    connected: snap.status === 'connected',
    createRoom: (g) => client.createRoom(g),
    joinRoom: (c) => client.joinRoom(c),
    leaveRoom: () => client.leaveRoom(),
    startRoom: (game) => client.startRoom(game),
    restartRoom: () => client.restartRoom(),
    connect: () => client.connect(),
    disconnect: () => client.disconnect(),
    sendState: (s) => client.sendState(s),
    sendEvent: (e) => client.sendEvent(e),
    getRemotes: () => client.getRemotes(),
    onRemoteState: (cb) => client.onRemoteState(cb),
    onRemoteEvent: (cb) => client.onRemoteEvent(cb),
    onStart: (cb) => client.onStart(cb),
  }), [client, snap])

  // 昵称 / 服务器地址的持久化由上层 App 的 onPatch 负责，这里仅用于错误提示
  React.useEffect(() => {
    void onPatch
  }, [onPatch])

  return (
    <NetContext.Provider value={value}>
      {children}
    </NetContext.Provider>
  )
}

/** App 层挂载一次：把网络通知转成 toast。必须在 ToastProvider 与 NetProvider 内。 */
export function NetToaster() {
  const net = useNet()
  const toast = useToastSafe()
  React.useEffect(() => {
    return net.client.onNotice((n) => {
      toast(n.message, { tone: n.tone ?? 'default' })
    })
  }, [net.client, toast])
  return null
}

function useToastSafe() {
  const ctx = React.useContext(ToastCtx)
  return ctx?.toast ?? (() => {})
}

import { ToastContext as ToastCtx } from '@/components/ui/toast'
