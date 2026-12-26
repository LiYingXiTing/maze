/**
 * 无头模式与自定义 UI 接入 API。
 *
 * 内置 React 界面只是「样例实现」：页面以 `?headless=1`（或 `?headless=true`）打开时不会渲染内置 UI，
 * 而是仅暴露全局 `window.MazeWorlds`。任何自定义界面都可以通过这套 API 完成内置 UI 能做到的全部事情：
 * 读写世界/记录/设置存档、归一化与指纹计算、创建并驱动引擎、订阅快照与事件、控制暂停/切换世界/路标/传送等。
 *
 * 低层引擎 `MazeEngine` 的所有公开方法（setVirtualMove、triggerBlink、activeSwitch、switchWorldTo、
 * getOverlapChoices、teleportTo、placeWaypoint、usePickaxe、applyLiveConfig、getDebugState 等）在
 * session.engine 上原样可用；本模块额外补齐画布、存档、结算落库与全局安装。
 */
import {
  ALGORITHM_SPECS,
  CATEGORY_META,
  CONFIG_SECTIONS,
  CONTROL_SECTIONS,
  DEFAULT_CONFIG,
  INTERFACE_SECTIONS,
  MODES,
  SESSIONS,
  VISUAL_SECTIONS,
  combineConfig,
  fingerprintConfig,
  finalizeConfig,
  finalizeWorldConfig,
  overlapWorldConfig,
  playerSettingsFromConfig,
  summaryStats,
  visibleSectionIds,
  worldConfigOf,
} from './config'
import { itemSpecOf, ITEM_DEFS, ITEM_LIST, defaultItemPool, normalizeItemPool } from './items'
import {
  MazeEngine,
  type EngineEvent,
  type EngineResult,
  type EngineSnapshot,
} from './engine'
import {
  loadCurrentWorldId,
  loadPlayerSettings,
  loadRuns,
  loadUiSettings,
  loadWorlds,
  newWorld,
  savePlayerSettings,
  saveRuns,
  saveWorlds,
} from './storage'
import { pluginFingerprint } from './plugins'
import type {
  GameRun,
  GameStartPayload,
  MazeConfig,
  ModeId,
  OverlapWorldSpec,
  SessionMode,
  WorldPlugin,
} from './types'

function randomSeed(): number {
  return (Math.floor(Math.random() * 0xffffffff) + 1) >>> 0
}

export interface MazeWorldsStartOptions {
  mode?: ModeId
  sessionMode?: SessionMode
  /** 存档世界的 id（存在时沿用它的世界配置与玩法）；不传则取当前/第一个世界 */
  worldId?: string
  worldName?: string
  /** 覆盖/追加完整配置（任意字段均可只传一部分） */
  config?: Partial<MazeConfig>
  seed?: number
  plugins?: WorldPlugin[]
  players?: number
  roomCode?: string
  /** 自定义画布；不传则自动创建覆盖视口的 canvas */
  canvas?: HTMLCanvasElement
  /** 是否把成绩写入 localStorage 的记录（默认 true，仅非娱乐模式） */
  persist?: boolean
  onState?: (snap: EngineSnapshot) => void
  onEvent?: (ev: EngineEvent) => void
  onFinish?: (result: EngineResult) => void
  /** 引擎内部动作（pause / mark / waypointTeleport / teleFixed / switchWorld） */
  onAction?: (action: string) => void
}

export interface MazeWorldsSession {
  readonly engine: MazeEngine
  readonly payload: GameStartPayload
  readonly config: MazeConfig
  readonly canvas: HTMLCanvasElement
  /** 最近一次快照 / 结算 */
  lastSnapshot: EngineSnapshot | null
  lastResult: EngineResult | null
  snapshot(): EngineSnapshot
  paused: boolean
  pause(v?: boolean): void
  resume(): void
  finish(): void
  dispose(): void
}

/** 兼容内置界面会用到的引擎启动负载形态 */
export function buildPayload(opts: MazeWorldsStartOptions = {}): GameStartPayload {
  const worlds = loadWorlds()
  const world = (opts.worldId ? worlds.find((w) => w.id === opts.worldId) : undefined)
    ?? worlds.find((w) => w.id === loadCurrentWorldId())
    ?? worlds[0]
  const player = loadPlayerSettings()
  const base: MazeConfig = world
    ? combineConfig(world.config, player)
    : combineConfig(worldConfigOf(DEFAULT_CONFIG), player)
  const config = opts.config
    ? finalizeConfig({ ...base, ...opts.config } as MazeConfig)
    : base
  return {
    worldId: world?.id ?? 'adhoc',
    worldName: opts.worldName ?? world?.name ?? '自定义世界',
    mode: opts.mode ?? world?.mode ?? 'basic',
    sessionMode: opts.sessionMode ?? 'time',
    config,
    seed: opts.seed ?? randomSeed(),
    players: opts.players,
    roomCode: opts.roomCode,
    plugins: opts.plugins ?? world?.plugins,
  }
}

function createCanvas(custom?: HTMLCanvasElement): HTMLCanvasElement {
  if (custom) return custom
  const canvas = document.createElement('canvas')
  canvas.dataset.mazeCanvas = ''
  canvas.style.cssText = 'position:fixed;inset:0;display:block;width:100vw;height:100vh;background:#000;touch-action:none;'
  document.body.appendChild(canvas)
  return canvas
}

export function createSession(opts: MazeWorldsStartOptions = {}): MazeWorldsSession {
  const payload = buildPayload(opts)
  const canvas = createCanvas(opts.canvas)
  const fp = fingerprintConfig(payload.mode, payload.sessionMode, payload.config, pluginFingerprint(payload.plugins))
  let saved = false
  const ctxPayload = payload
  const engine = new MazeEngine({
    canvas,
    payload,
    sensitivity: payload.config.sensitivity,
    callbacks: {
      onState: (snap) => {
        session.lastSnapshot = snap
        opts.onState?.(snap)
      },
      onFinish: (res) => {
        session.lastResult = res
        if (opts.persist !== false && ctxPayload.sessionMode !== 'casual' && !saved) {
          saved = true
          const scored = ctxPayload.sessionMode === 'contest' && res.success
          const run: GameRun = {
            id: `run-${Date.now().toString(36)}-${Math.floor(Math.random() * 1e6).toString(36)}`,
            worldId: ctxPayload.worldId,
            worldName: ctxPayload.worldName,
            mode: ctxPayload.mode,
            sessionMode: ctxPayload.sessionMode,
            fingerprint: fp,
            config: ctxPayload.config,
            seed: ctxPayload.seed,
            status: res.success ? 'finished' : 'failed',
            reason: res.reason,
            timeMs: Math.round(res.timeMs),
            score: scored ? res.score : undefined,
            breakdown: scored ? res.breakdown : undefined,
            stats: res.stats,
            playedAt: Date.now(),
            players: ctxPayload.players,
          }
          try {
            const runs = loadRuns()
            runs.push(run)
            saveRuns(runs)
          } catch { /* 存档不可用不影响对局 */ }
        }
        opts.onFinish?.(res)
      },
      onEvent: (ev) => opts.onEvent?.(ev),
      onAction: (a) => {
        if (a === 'pause') session.pause(true)
        opts.onAction?.(a)
      },
    },
  })

  const session: MazeWorldsSession = {
    engine,
    payload,
    config: payload.config,
    canvas,
    lastSnapshot: null,
    lastResult: null,
    snapshot: () => engine.buildSnapshot(),
    get paused() { return engine.paused || engine.modalPaused },
    pause(v = true) {
      engine.setPaused(v)
    },
    resume() {
      engine.setPaused(false)
    },
    finish() {
      engine.dispose()
    },
    dispose() {
      engine.dispose()
      if (!opts.canvas) canvas.remove()
    },
  }
  engine.start()
  return session
}

export interface MazeWorldsAPI {
  readonly version: string
  readonly headless: boolean
  /** 配置与玩法元数据 */
  readonly config: {
    DEFAULT_CONFIG: MazeConfig
    finalizeConfig: typeof finalizeConfig
    finalizeWorldConfig: typeof finalizeWorldConfig
    combineConfig: typeof combineConfig
    fingerprintConfig: typeof fingerprintConfig
    overlapWorldConfig: typeof overlapWorldConfig
    playerSettingsFromConfig: typeof playerSettingsFromConfig
    worldConfigOf: typeof worldConfigOf
    summaryStats: typeof summaryStats
    visibleSectionIds: typeof visibleSectionIds
    MODES: typeof MODES
    SESSIONS: typeof SESSIONS
    CATEGORY_META: typeof CATEGORY_META
    ALGORITHM_SPECS: typeof ALGORITHM_SPECS
    CONFIG_SECTIONS: typeof CONFIG_SECTIONS
    VISUAL_SECTIONS: typeof VISUAL_SECTIONS
    CONTROL_SECTIONS: typeof CONTROL_SECTIONS
    INTERFACE_SECTIONS: typeof INTERFACE_SECTIONS
  }
  /** 道具目录工具 */
  readonly items: {
    ITEM_DEFS: typeof ITEM_DEFS
    ITEM_LIST: typeof ITEM_LIST
    defaultItemPool: typeof defaultItemPool
    normalizeItemPool: typeof normalizeItemPool
    itemSpecOf: typeof itemSpecOf
  }
  /** 存档读写（与内置界面共用同一份 localStorage） */
  readonly storage: {
    loadWorlds: typeof loadWorlds
    saveWorlds: typeof saveWorlds
    newWorld: typeof newWorld
    loadRuns: typeof loadRuns
    saveRuns: typeof saveRuns
    loadPlayerSettings: typeof loadPlayerSettings
    savePlayerSettings: typeof savePlayerSettings
    loadUiSettings: typeof loadUiSettings
    loadCurrentWorldId: typeof loadCurrentWorldId
  }
  buildPayload(opts?: MazeWorldsStartOptions): GameStartPayload
  start(opts?: MazeWorldsStartOptions): MazeWorldsSession
  /** 最近一次启动的会话 */
  readonly session: MazeWorldsSession | null
  stopAll(): void
  /** 示例：重合世界的默认规格 */
  defaultOverlapWorld(index: number, width?: number, height?: number): OverlapWorldSpec
}

export function createMazeWorldsAPI(headless = false): MazeWorldsAPI {
  let current: MazeWorldsSession | null = null
  const api: MazeWorldsAPI = {
    version: '0.3.0',
    headless,
    config: {
      DEFAULT_CONFIG,
      finalizeConfig,
      finalizeWorldConfig,
      combineConfig,
      fingerprintConfig,
      overlapWorldConfig,
      playerSettingsFromConfig,
      worldConfigOf,
      summaryStats,
      visibleSectionIds,
      MODES,
      SESSIONS,
      CATEGORY_META,
      ALGORITHM_SPECS,
      CONFIG_SECTIONS,
      VISUAL_SECTIONS,
      CONTROL_SECTIONS,
      INTERFACE_SECTIONS,
    },
    items: {
      ITEM_DEFS,
      ITEM_LIST,
      defaultItemPool,
      normalizeItemPool,
      itemSpecOf,
    },
    storage: {
      loadWorlds,
      saveWorlds,
      newWorld,
      loadRuns,
      saveRuns,
      loadPlayerSettings,
      savePlayerSettings,
      loadUiSettings,
      loadCurrentWorldId,
    },
    buildPayload,
    start(opts) {
      if (current) {
        try { current.dispose() } catch { /* noop */ }
      }
      current = createSession(opts)
      return current
    },
    get session() { return current },
    stopAll() {
      if (current) {
        try { current.dispose() } catch { /* noop */ }
        current = null
      }
    },
    defaultOverlapWorld(index, width = 31, height = 31) {
      return {
        id: `overlap-w${index + 1}`,
        name: `世界 ${String.fromCharCode(65 + index)}`,
        width: (width % 2 === 0 ? width + 1 : width),
        height: (height % 2 === 0 ? height + 1 : height),
        algorithm: index % 2 === 0 ? 'dfs' : 'prim',
        elements: { beans: false, pacGhosts: false, chasers: false, items: false, vertical: 'none', infinite: false },
      }
    },
  }
  return api
}

declare global {
  interface Window {
    MazeWorlds: MazeWorldsAPI
  }
}

/** 把 API 挂到 window.MazeWorlds；内置 UI 与无头模式都可用 */
export function installMazeWorldsAPI(headless: boolean): MazeWorldsAPI {
  const api = createMazeWorldsAPI(headless)
  window.MazeWorlds = api
  return api
}

/**
 * 无头模式入口：不挂载内置 React 界面，只准备 DOM 容器与全局 API。
 * 支持 `?headless=1&mode=overlap&session=time&seed=123&autostart=1` 直接开局；也可由脚本稍后调用 `MazeWorlds.start()`。
 */
export function bootHeadless(): MazeWorldsAPI {
  const api = installMazeWorldsAPI(true)
  const root = document.getElementById('root')
  if (root) {
    root.innerHTML = ''
    root.setAttribute('data-headless', '1')
  }
  document.documentElement.setAttribute('data-maze-headless', '1')
  const params = new URLSearchParams(window.location.search)
  const mode = params.get('mode') as ModeId | null
  const session = params.get('session') as SessionMode | null
  const seedRaw = params.get('seed')
  const seed = seedRaw && Number.isFinite(Number(seedRaw)) ? Number(seedRaw) >>> 0 : undefined
  if (params.get('autostart') === '1' || params.get('autostart') === 'true' || mode || seed !== undefined) {
    try {
      api.start({
        mode: mode && mode in MODES ? mode : undefined,
        sessionMode: session && session in SESSIONS ? session : undefined,
        seed,
        worldId: params.get('world') ?? undefined,
        persist: params.get('persist') !== '0',
      })
    } catch (err) {
      console.error('[MazeWorlds] headless autostart failed:', err)
    }
  }
  window.dispatchEvent(new CustomEvent('maze-worlds:ready', { detail: api }))
  return api
}
