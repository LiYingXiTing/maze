import type { GameRun, MazeConfig, ModeId, PlayerSettings, UISettings, World, WorldConfig, WorldPlugin } from './types'
import {
  DEFAULT_CONFIG,
  DEFAULT_WORLD_CONFIG,
  clampSensitivity,
  finalizeConfig,
  finalizePlayerSettings,
  finalizeWorldConfig,
  fingerprintConfig,
  legacyFingerprintV2,
  legacyFingerprintV3,
  legacyFingerprintV4,
  legacyFullConfigOf,
  migrateLegacyConfig,
  MODE_ORDER,
  playerSettingsFromConfig,
  SENSITIVITY_MAX,
  SENSITIVITY_MIN,
  worldConfigOf,
} from './config'
import { pluginFingerprint } from './plugins'
import { isThemePreference } from './theme'
import { uid } from './utils'

const PREFIX = 'maze-worlds:v2:'
const LEGACY_PREFIX = 'maze-worlds:v1:'
const K = {
  worlds: PREFIX + 'worlds',
  current: PREFIX + 'current',
  player: PREFIX + 'player-config',
  runs: PREFIX + 'runs',
  ui: PREFIX + 'ui',
  seeded: PREFIX + 'seeded',
}
const LEGACY = {
  worlds: LEGACY_PREFIX + 'worlds',
  current: LEGACY_PREFIX + 'current',
  global: LEGACY_PREFIX + 'global-config',
  runs: LEGACY_PREFIX + 'runs',
  ui: LEGACY_PREFIX + 'ui',
  seeded: LEGACY_PREFIX + 'seeded',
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

export { SENSITIVITY_MIN, SENSITIVITY_MAX, clampSensitivity }

export function defaultUiSettings(): UISettings {
  return {
    theme: 'system',
    backgroundSpeed: 34,
    backgroundDirection: 1,
    backgroundPaused: false,
    backgroundZoom: 1,
    nickname: `旅人-${Math.floor(1000 + Math.random() * 9000)}`,
    serverUrl: '',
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
  const mk = (id: string, name: string, description: string, icon: string, mode: ModeId, config: Partial<WorldConfig>): World => ({
    id, name, description, icon, mode,
    config: finalizeWorldConfig({ ...DEFAULT_WORLD_CONFIG, ...config }),
    createdAt: now, updatedAt: now, plugins: [],
  })
  return [
    mk('w-ember', '余烬回廊', '暖白石墙、低垂薄雾。第一次进入迷宫，从这里开始。', 'maze', 'basic', {
      width: 31, height: 31, algorithm: 'dfs', ...starterFog(4),
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 6,
    }),
    mk('w-wraith', '雾中来客', '浓雾封锁了后半程。三只鬼在暗处醒来，别回头。', 'ghost', 'escape', {
      width: 41, height: 41, algorithm: 'prim', ...starterFog(7),
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 4,
      escapeGhosts: [
        { strength: 2, spawn: 'random' },
        { strength: 3, spawn: 'start' },
        { strength: 2, spawn: 'random' },
      ],
    }),
    mk('w-beans', '豆影迷踪', '金色豆子铺满回廊，三道幽灵的影子在拐角处晃动。', 'orbit', 'pacman', {
      width: 29, height: 31, algorithm: 'kruskal', ...starterFog(2),
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 3,
      pacGhostCount: 3, pacGhostStrength: 2,
    }),
    mk('w-stack', '垂直回响', '三层不等大的迷宫上下堆叠，木质梯子把它们串成一座塔。', 'layers', 'layers', {
      width: 27, height: 27, algorithm: 'dfs', ...starterFog(5),
      waypointsEnabled: true, waypointTeleportEnabled: true, waypointEraseLimit: 3,
      layerCount: 3, ladderDensity: 3, layerVariation: 45, layers: null,
    }),
    mk('w-atelier', '万象工坊', '豆子、幽灵与随机道具同时出现。一份可以继续改造的自定义世界。', 'sparkles', 'custom', {
      width: 31, height: 31, algorithm: 'prim', ...starterFog(3),
      waypointsEnabled: true, waypointTeleportEnabled: false, waypointEraseLimit: 3,
      pacGhostCount: 2, pacGhostStrength: 2,
      custom: { beans: true, pacGhosts: true, chasers: false, items: true, vertical: 'none', overlap: false, infinite: false },
    }),
  ]
}

function normalizeStoredWorld(w: World): World {
  return {
    ...w,
    mode: (MODE_ORDER as string[]).includes(w.mode) ? w.mode : 'basic',
    config: finalizeWorldConfig(w.config),
    plugins: Array.isArray(w.plugins) ? w.plugins : [],
  }
}

/* ------------------------------------------------------------------ */
/*  player settings (visual / control / interface, non-world)          */
/* ------------------------------------------------------------------ */

export function loadPlayerSettings(): PlayerSettings {
  const saved = safeGet<Partial<PlayerSettings> | null>(K.player, null)
  if (saved) return finalizePlayerSettings(saved)
  // 从旧版全局配置与旧界面设置迁移一次
  const legacyGlobal = safeGet<Record<string, unknown> | null>(LEGACY.global, null)
  const legacyUi = safeGet<{ sensitivity?: number } | null>(LEGACY.ui, null)
  const base = finalizeConfig({ ...DEFAULT_CONFIG, ...migrateLegacyConfig(legacyGlobal ?? {}) } as MazeConfig)
  const player = playerSettingsFromConfig(base)
  if (legacyUi && Number.isFinite(legacyUi.sensitivity)) player.control.sensitivity = clampSensitivity(legacyUi.sensitivity as number)
  const fin = finalizePlayerSettings(player)
  savePlayerSettings(fin)
  return fin
}
export function savePlayerSettings(player: PlayerSettings) {
  safeSet(K.player, finalizePlayerSettings(player))
}

export function loadWorlds(): World[] {
  const existing = safeGet<World[] | null>(K.worlds, null)
  if (Array.isArray(existing) && existing.length > 0) {
    return existing.map(normalizeStoredWorld)
  }
  // 迁移旧版世界（覆盖字段 + 全局配置）为自包含的世界配置
  const legacyWorlds = safeGet<World[] | null>(LEGACY.worlds, null)
  if (Array.isArray(legacyWorlds) && legacyWorlds.length > 0) {
    const legacyGlobal = safeGet<Record<string, unknown> | null>(LEGACY.global, null)
    const baseFull = finalizeConfig({ ...DEFAULT_CONFIG, ...migrateLegacyConfig(legacyGlobal ?? {}) } as MazeConfig)
    const migrated = legacyWorlds.map((w) => {
      const rawCfg = migrateLegacyConfig(w.config ?? {})
      const full = finalizeConfig({ ...baseFull, ...rawCfg } as MazeConfig)
      const cfg: Partial<WorldConfig> = worldConfigOf(full)
      cfg.layers = rawCfg.layers === undefined ? null : (rawCfg.layers as WorldConfig['layers'])
      return normalizeStoredWorld({ ...w, config: finalizeWorldConfig(cfg) })
    })
    saveWorlds(migrated)
    const cur = safeGet<string | null>(LEGACY.current, null)
    if (cur && migrated.some((w) => w.id === cur)) saveCurrentWorldId(cur)
    return migrated
  }
  const seeded = safeGet<boolean>(K.seeded, false) || safeGet<boolean>(LEGACY.seeded, false)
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
  return safeGet<string>(K.current, safeGet<string>(LEGACY.current, fallback ?? ''))
}
export function saveCurrentWorldId(id: string) {
  safeSet(K.current, id)
}

/**
 * 把历史对局记录迁移到现行口径（指纹 v5）：
 * - 配置补齐为新版字段（供记录页摘要展示）；
 * - 旧版指纹 v4（旧 40 项平衡字段，含已移除的 overlapStrandCount）、v3（仅世界配置）
 *   或 v2（整份 MazeConfig）改写为现行 v5 指纹，使其仍能与当前世界 / 准备页 / 首页最佳成绩匹配。
 * - 无法识别的记录保留原指纹，只补齐配置，避免误伤未知格式。
 */
function migrateRunRecord(run: GameRun, worlds: World[]): GameRun {
  const rawCfg = (run.config ?? {}) as unknown as Record<string, unknown>
  const merged = Object.assign({}, DEFAULT_CONFIG, migrateLegacyConfig(rawCfg)) as unknown as MazeConfig
  const full = finalizeConfig(merged)
  const world = worlds.find((w) => w.id === run.worldId)
  const pluginsFp = pluginFingerprint(world?.plugins)
  const pluginCandidates = pluginsFp ? ['', pluginsFp] : ['']

  // 已是 v5：指纹一致，直接补齐配置
  for (const used of pluginCandidates) {
    if (fingerprintConfig(run.mode, run.sessionMode, full, used) === run.fingerprint) {
      return { ...run, config: full }
    }
  }

  // 旧版 v4：旧平衡字段集（含 overlapStrandCount / overlapFear，不含本轮新增字段）
  for (const used of pluginCandidates) {
    if (legacyFingerprintV4(run.mode, run.sessionMode, rawCfg, used) === run.fingerprint) {
      return { ...run, config: full, fingerprint: fingerprintConfig(run.mode, run.sessionMode, full, used) }
    }
  }

  // 旧版完整配置形状（保留 overlapStrandCount 等已移除字段）用于 v2 / v3 识别
  const legacyFull = legacyFullConfigOf(rawCfg)

  // 旧版 v3：只取世界配置（分别尝试逐层展开与自动参差 layers=null 两种形态）
  const v3Candidates: Record<string, unknown>[] = [legacyFull]
  if (Array.isArray(legacyFull.layers)) v3Candidates.push({ ...legacyFull, layers: null })
  for (const wcfg of v3Candidates) {
    for (const used of pluginCandidates) {
      if (legacyFingerprintV3(run.mode, run.sessionMode, wcfg, used) === run.fingerprint) {
        return { ...run, config: full, fingerprint: fingerprintConfig(run.mode, run.sessionMode, full, used) }
      }
    }
  }

  // 旧版 v2：整份 MazeConfig（当时 sensitivity 在界面设置中，不属于 MazeConfig）
  const legacyCfg: Record<string, unknown> = { ...legacyFull }
  delete legacyCfg.sensitivity
  for (const used of pluginCandidates) {
    if (legacyFingerprintV2(run.mode, run.sessionMode, legacyCfg, used) === run.fingerprint) {
      return { ...run, config: full, fingerprint: fingerprintConfig(run.mode, run.sessionMode, full, used) }
    }
  }
  return { ...run, config: full }
}

export function loadRuns(): GameRun[] {
  const worlds = safeGet<World[] | null>(K.worlds, null) ?? []
  const saved = safeGet<GameRun[] | null>(K.runs, null)
  if (Array.isArray(saved)) {
    const migrated = saved.map((r) => migrateRunRecord(r, worlds))
    saveRuns(migrated)
    return migrated
  }
  const legacy = safeGet<GameRun[]>(LEGACY.runs, [])
  if (Array.isArray(legacy) && legacy.length > 0) {
    const migrated = legacy.map((r) => migrateRunRecord(r, worlds))
    saveRuns(migrated)
    return migrated
  }
  return []
}
export function saveRuns(runs: GameRun[]) {
  safeSet(K.runs, runs.slice(0, 600))
}

export function loadUiSettings(): UISettings {
  const saved = safeGet<Partial<UISettings> | null>(K.ui, null)
  const legacy = safeGet<Partial<UISettings> | null>(LEGACY.ui, null)
  const source = saved ?? legacy ?? {}
  const ui = { ...defaultUiSettings(), ...source } as UISettings & { sensitivity?: number }
  delete ui.sensitivity
  if (!isThemePreference(ui.theme)) ui.theme = 'system'
  if (!saved && legacy) saveUiSettings(ui)
  return ui
}
export function saveUiSettings(ui: UISettings) {
  const clean = { ...ui } as UISettings & { sensitivity?: number }
  delete clean.sensitivity
  safeSet(K.ui, clean)
}

export function newWorld(mode: ModeId = 'basic'): World {
  const now = Date.now()
  return {
    id: uid('w-'),
    name: '未命名世界',
    description: '在这里写下这个世界的规则与气质。',
    icon: mode === 'custom' ? 'sparkles' : 'maze',
    mode,
    config: finalizeWorldConfig({ ...DEFAULT_WORLD_CONFIG }),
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

export function exportWorldBundle(world: World) {
  return {
    format: 'maze-world' as const,
    version: 2 as const,
    exportedAt: new Date().toISOString(),
    note: '世界配置完整自包含：生成、迷雾与玩法规则都在文件里；视觉、控制与界面配置由玩家本机单独保存。',
    world: {
      name: world.name,
      description: world.description,
      icon: world.icon,
      mode: world.mode,
      config: finalizeWorldConfig(world.config),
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
