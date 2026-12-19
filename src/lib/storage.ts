import type { GameRun, MazeConfig, ModeId, SessionMode, UISettings, World, WorldPlugin } from './types'
import { DEFAULT_CONFIG, finalizeConfig, migrateLegacyConfig, MODE_ORDER, oddSize, resolveConfig } from './config'
import { uid } from './utils'

const PREFIX = 'maze-worlds:v1:'
const K = {
  worlds: PREFIX + 'worlds',
  current: PREFIX + 'current',
  global: PREFIX + 'global-config',
  runs: PREFIX + 'runs',
  ui: PREFIX + 'ui',
  seeded: PREFIX + 'seeded',
}

function safeGet<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    if (raw === null) return fallback
    return JSON.parse(raw) as T
  } catch {
    return fallback
  }
}
function safeSet(key: string, value: unknown) {
  try { localStorage.setItem(key, JSON.stringify(value)) } catch { /* storage unavailable */ }
}

/** 视角灵敏度倍率范围（基准 ×1.00 对应 0.0022 rad/px，触屏拖动再 ×1.25） */
export const SENSITIVITY_MIN = 0.2
export const SENSITIVITY_MAX = 4

export function clampSensitivity(v: number) {
  const n = Number.isFinite(v) ? v : 1
  return Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n))
}

export function defaultUiSettings(): UISettings {
  return {
    backgroundSpeed: 34,
    backgroundDirection: 1,
    backgroundPaused: false,
    backgroundZoom: 1,
    nickname: `旅人-${Math.floor(1000 + Math.random() * 9000)}`,
    serverUrl: '',
    sensitivity: 1,
  }
}

/** 起始世界预设：按旧的 0–10 强度展开为多维度迷雾配置 */
function starterFog(s: number) {
  if (s <= 0) {
    return { fogEnabled: false, fogEarlyDistance: 60, fogMidDistance: 110, fogLateDistance: 60, fogDarkness: 0, fogMistOpacity: 0, fogPulse: 0, fogTint: 0 }
  }
  const n = s / 10
  return {
    fogEnabled: true,
    fogEarlyDistance: Math.round(38 + (17 - 38) * n),
    fogMidDistance: Math.round(68 + (36 - 68) * n),
    fogLateDistance: Math.round(28 + (6.5 - 28) * n),
    fogDarkness: Math.round((0.28 + 0.065 * s) * 100),
    fogMistOpacity: Math.round(n * 100),
    fogPulse: 50,
    fogTint: Math.round(15 + (70 - 15) * n),
  }
}

function starterWorlds(): World[] {
  const now = Date.now()
  const mk = (id: string, name: string, description: string, icon: string, mode: ModeId, config: World['config']): World => ({
    id, name, description, icon, mode, config, createdAt: now, updatedAt: now, plugins: [],
  })
  return [
    mk('w-ember', '余烬回廊', '暖白石墙、低垂薄雾。第一次进入迷宫，从这里开始。', 'maze', 'basic', {
      width: 31, height: 31, algorithm: 'dfs', ...starterFog(4), fov: 78, viewBob: 32, sprintMultiplier: 1.5,
      wallColor: '#d9d2c3', floorColor: '#17181d', skyColor: '#090a0d',
      minimapEnabled: true, minimapMode: 'compass', minimapRadius: 5, minimapExploredOnly: true, minimapTeleportEnabled: false,
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 6,
    }),
    mk('w-wraith', '雾中来客', '浓雾封锁了后半程。三只鬼在暗处醒来，别回头。', 'ghost', 'escape', {
      width: 41, height: 41, algorithm: 'prim', ...starterFog(7), fov: 82, viewBob: 42, sprintMultiplier: 1.65,
      wallColor: '#c7c2b6', floorColor: '#111217', skyColor: '#07070b',
      minimapEnabled: true, minimapMode: 'compass', minimapRadius: 6, minimapExploredOnly: true,
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 4,
      escapeGhosts: [
        { strength: 2, spawn: 'random' },
        { strength: 3, spawn: 'start' },
        { strength: 2, spawn: 'random' },
      ],
    }),
    mk('w-beans', '豆影迷踪', '金色豆子铺满回廊，三道幽灵的影子在拐角处晃动。', 'orbit', 'pacman', {
      width: 29, height: 31, algorithm: 'kruskal', ...starterFog(2), fov: 80, viewBob: 28, sprintMultiplier: 1.7,
      wallColor: '#d8cfb8', floorColor: '#14130f', skyColor: '#090907',
      minimapEnabled: true, minimapMode: 'global', minimapExploredOnly: true, minimapTeleportEnabled: false,
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 3,
      pacGhostCount: 3, pacGhostStrength: 2,
    }),
    mk('w-stack', '垂直回响', '三层不等大的迷宫上下堆叠，木质梯子把它们串成一座塔。', 'layers', 'layers', {
      width: 27, height: 27, algorithm: 'dfs', ...starterFog(5), fov: 80, viewBob: 30, sprintMultiplier: 1.55,
      wallColor: '#b8d1cc', floorColor: '#0f1517', skyColor: '#070c0d',
      minimapEnabled: true, minimapMode: 'compass', minimapRadius: 5, minimapExploredOnly: true,
      waypointsEnabled: true, waypointTeleportEnabled: true, waypointEraseLimit: 3,
      layerCount: 3, ladderDensity: 3, layerVariation: 45, layers: null,
    }),
    mk('w-atelier', '万象工坊', '豆子、幽灵与随机道具同时出现。一份可以继续改造的自定义世界。', 'sparkles', 'custom', {
      width: 31, height: 31, algorithm: 'prim', ...starterFog(3), fov: 82, viewBob: 24, sprintMultiplier: 1.6,
      wallColor: '#e0d6c7', floorColor: '#15141b', skyColor: '#09080e',
      minimapEnabled: true, minimapMode: 'compass', minimapRadius: 5, minimapExploredOnly: true,
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 3,
      pacGhostCount: 2, pacGhostStrength: 2,
      custom: { beans: true, pacGhosts: true, chasers: false, items: true, vertical: 'none', overlap: false, infinite: false },
    }),
  ]
}

/**
 * 全局配置保留 layers = null 的语义（自动参差），
 * 这样继承全局层配置的世界才能根据自己的基础尺寸与参差度重新派生每层。
 */
export function normalizeGlobalConfig(raw: Partial<MazeConfig>): MazeConfig {
  const clean = migrateLegacyConfig(raw)
  const wantsAuto = clean.layers === null || clean.layers === undefined
  const fin = finalizeConfig({ ...DEFAULT_CONFIG, ...clean, layers: wantsAuto ? null : clean.layers } as MazeConfig)
  if (wantsAuto) fin.layers = null
  return fin
}

export function loadGlobalConfig(): MazeConfig {
  const raw = safeGet<Partial<MazeConfig> | null>(K.global, null)
  if (!raw) return normalizeGlobalConfig({ ...DEFAULT_CONFIG })
  return normalizeGlobalConfig(raw)
}
export function saveGlobalConfig(cfg: MazeConfig) {
  safeSet(K.global, normalizeGlobalConfig(cfg))
}

export function loadWorlds(): World[] {
  const existing = safeGet<World[] | null>(K.worlds, null)
  if (Array.isArray(existing) && existing.length > 0) {
    return existing.map((w) => ({
      ...w,
      mode: (MODE_ORDER as string[]).includes(w.mode) ? w.mode : 'basic',
      config: w.config ?? {},
      plugins: Array.isArray(w.plugins) ? w.plugins : [],
    }))
  }
  const seeded = safeGet<boolean>(K.seeded, false)
  const worlds = starterWorlds()
  if (!seeded) {
    saveWorlds(worlds)
    safeSet(K.seeded, true)
  }
  saveCurrentWorldId(worlds[0].id)
  return worlds
}
export function saveWorlds(worlds: World[]) {
  safeSet(K.worlds, worlds)
}

export function loadCurrentWorldId(fallback?: string): string {
  return safeGet<string>(K.current, fallback ?? '')
}
export function saveCurrentWorldId(id: string) {
  safeSet(K.current, id)
}

export function loadRuns(): GameRun[] {
  const raw = safeGet<GameRun[]>(K.runs, [])
  return Array.isArray(raw) ? raw : []
}
export function saveRuns(runs: GameRun[]) {
  safeSet(K.runs, runs.slice(0, 600))
}

export function loadUiSettings(): UISettings {
  const ui = { ...defaultUiSettings(), ...safeGet<Partial<UISettings>>(K.ui, {}) }
  return { ...ui, sensitivity: clampSensitivity(ui.sensitivity) }
}
export function saveUiSettings(ui: UISettings) {
  safeSet(K.ui, ui)
}

export function newWorld(mode: ModeId = 'basic'): World {
  const now = Date.now()
  return {
    id: uid('w-'),
    name: '未命名世界',
    description: '在这里写下这个世界的规则与气质。',
    icon: mode === 'custom' ? 'sparkles' : 'maze',
    mode,
    config: {},
    createdAt: now,
    updatedAt: now,
    plugins: [],
  }
}

export function duplicateWorld(world: World): World {
  return {
    ...structuredClone(world),
    id: uid('w-'),
    name: `${world.name} · 副本`.slice(0, 24),
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }
}

export function exportWorldBundle(world: World, globalCfg: MazeConfig) {
  const resolved = resolveConfig(world.config, globalCfg)
  return {
    format: 'maze-world' as const,
    version: 1 as const,
    exportedAt: new Date().toISOString(),
    note: '配置已完全展开，不依赖任何全局默认值；导入后世界自包含。',
    world: {
      name: world.name,
      description: world.description,
      icon: world.icon,
      mode: world.mode,
      config: resolved,
      plugins: world.plugins ?? [],
    },
  }
}

export function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1500)
}

export function normalizeImportedPlugins(raw: unknown): WorldPlugin[] {
  if (!Array.isArray(raw)) return []
  const out: WorldPlugin[] = []
  for (const item of raw.slice(0, 12)) {
    if (!item || typeof item !== 'object') continue
    const p = item as Record<string, unknown>
    if (typeof p.code !== 'string' || !p.id) continue
    out.push({
      id: String(p.id).slice(0, 48),
      name: typeof p.name === 'string' ? p.name.slice(0, 40) : String(p.id).slice(0, 40),
      description: typeof p.description === 'string' ? p.description.slice(0, 120) : undefined,
      code: p.code.slice(0, 20000),
      enabled: p.enabled !== false,
    })
  }
  return out
}

export { K as STORAGE_KEYS }
