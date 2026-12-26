import type {
  AlgorithmId,
  AlgorithmParamsMap,
  ControlConfig,
  CustomFeatures,
  GhostSpec,
  InterfaceConfig,
  LayerSpec,
  MazeConfig,
  MinimapMode,
  ModeId,
  OverlapWorldElements,
  OverlapWorldSpec,
  PhantomSwitchMode,
  PlayerSettings,
  RunStats,
  SanityTier,
  ScoreBreakdown,
  ScoreLine,
  SessionMode,
  SprintControl,
  VerticalMode,
  VisualConfig,
  WorldConfig,
} from './types'
import { defaultItemPool, normalizeItemPool, type ItemSpec } from './items'
import {
  BALANCE_KEYS_BY_CATEGORY,
  FIELD_BALANCE,
  LOCAL_KEYS,
  RANKED_KEYS,
  balanceVerdictOf,
  categoryOfBalanceKey,
  isRankedKey,
  type ConfigCategory,
} from './balance'
import { clamp, hashString, lerp, makeRng, mixHex } from './utils'
import {
  ALGORITHM_BY_ID,
  ALGORITHM_SPECS,
  defaultAlgorithmParams,
  normalizeAlgorithmParams,
  sanitizeAlgorithmParams,
} from './maze'

export const SIZES = { min: 21, max: 999, step: 2 }
/** 视角灵敏度倍率范围（基准 ×1.00 对应 0.0022 rad/px，触屏拖动再 ×1.25） */
export const SENSITIVITY_MIN = 0.2
export const SENSITIVITY_MAX = 4

export function clampSensitivity(v: number) {
  const n = Number.isFinite(v) ? v : 1
  const clamped = Math.min(SENSITIVITY_MAX, Math.max(SENSITIVITY_MIN, n))
  return Math.round(clamped * 100) / 100
}
export const MAX_CHASERS = 8
export const MAX_ERASE_LIMIT = 28
export const MAX_GHOST_STRENGTH = 5
export const MIN_OVERLAP_WORLDS = 2
export const MAX_OVERLAP_WORLDS = 5
export const SANITY_DROP_MIN = 18
export const SANITY_DROP_MAX = 26
export const BLINK_DURATION_MIN = 60
export const BLINK_DURATION_MAX = 2000
export const AUTO_BLINK_INTERVAL_MIN = 1
export const AUTO_BLINK_INTERVAL_MAX = 180

export const DEFAULT_CUSTOM: CustomFeatures = {
  beans: false,
  pacGhosts: false,
  chasers: false,
  items: false,
  vertical: 'none',
  overlap: false,
  infinite: false,
}

export const DEFAULT_OVERLAP_ELEMENTS: OverlapWorldElements = {
  beans: false,
  pacGhosts: false,
  chasers: false,
  items: false,
  vertical: 'none',
  infinite: false,
}

export function defaultOverlapWorld(index: number, width = 31, height = 31, algorithm: AlgorithmId = index % 2 === 0 ? 'dfs' : 'prim'): OverlapWorldSpec {
  return {
    id: `overlap-w${index + 1}`,
    name: `世界 ${String.fromCharCode(65 + index)}`,
    width: oddSize(width),
    height: oddSize(height),
    algorithm,
    elements: { ...DEFAULT_OVERLAP_ELEMENTS },
  }
}

export function defaultOverlapWorlds(width = 31, height = 31, algorithm: AlgorithmId = 'dfs', count = MIN_OVERLAP_WORLDS): OverlapWorldSpec[] {
  return Array.from({ length: clamp(count, MIN_OVERLAP_WORLDS, MAX_OVERLAP_WORLDS) }, (_, i) => {
    const w = i === 0 ? { ...defaultOverlapWorld(i, width, height, algorithm), id: `overlap-w${i + 1}`, name: '世界 A' } : defaultOverlapWorld(i, width, height, i % 2 === 0 ? algorithm : 'prim')
    return w
  })
}

export const DEFAULT_PHANTOM_MONOLOGUES = [
  '……刚才那个影子，是别的世界漏进来的吗？',
  '墙上的缝里好像有东西在动。',
  '我明明记得这里没有路。',
  '它在看着我。',
]

export const DEFAULT_PHANTOM_KEY_LINE = '这好像是我的幻觉。'

export const DEFAULT_CONFIG: MazeConfig = {
  width: 31,
  height: 31,
  algorithm: 'dfs',
  mazeBoundaryAirwall: true,
  algorithmParams: defaultAlgorithmParams(),
  fogEnabled: true,
  fogEarlyDistance: 30,
  fogMidDistance: 55,
  fogLateDistance: 19,
  fogDarkness: 54,
  fogMistOpacity: 40,
  fogPulse: 50,
  fogTint: 40,
  minimapEnabled: true,
  minimapMode: 'compass',
  minimapRadius: 5,
  minimapShowBeans: true,
  minimapShowItems: true,
  minimapShowGhosts: true,
  minimapShowChasers: true,
  minimapShowLadders: true,
  minimapShowPlayers: true,
  minimapShowPrevious: true,
  minimapExploredOnly: true,
  minimapShowWaypoints: true,
  minimapTeleportEnabled: false,
  wallColor: '#d9d2c3',
  skyColor: '#090a0d',
  floorColor: '#17181d',
  viewBob: 32,
  fov: 78,
  pinchFovEnabled: true,
  blinkButtonsEnabled: true,
  autoBlinkEnabled: true,
  blinkDurationMin: 140,
  blinkDurationMax: 300,
  autoBlinkIntervalMin: 7,
  autoBlinkIntervalMax: 16,
  crosshairEnabled: true,
  sprintMultiplier: 1.5,
  sprintControl: 'button',
  sensitivity: 1,
  waypointsEnabled: true,
  waypointTeleportEnabled: false,
  waypointEraseLimit: 3,
  playerTeleportEnabled: false,
  pacGhostCount: 2,
  pacGhostStrength: 2,
  escapeGhosts: [
    { strength: 2, spawn: 'start' },
    { strength: 3, spawn: 'random' },
  ],
  layerCount: 3,
  ladderDensity: 2.5,
  layerVariation: 35,
  layers: null,
  itemPool: defaultItemPool(),
  overlapWorlds: defaultOverlapWorlds(),
  overlapFear: 3,
  sanityLowMin: 30,
  sanityLowerMin: 45,
  sanityMediumMin: 60,
  sanityFairlyHighMin: 75,
  sanityHighMin: 85,
  phantomSpawnRate: 45,
  phantomRealizeDelay: 16,
  phantomDetectTime: 2.4,
  phantomDetectTouches: 2,
  phantomWitnessDrop: 22,
  phantomMonologues: [...DEFAULT_PHANTOM_MONOLOGUES],
  phantomKeyLine: DEFAULT_PHANTOM_KEY_LINE,
  phantomSwitchMode: 'freeze',
  sixdofWallHeight: 5,
  infiniteNextCount: -1,
  custom: { ...DEFAULT_CUSTOM },
}

/**
 * 字段归属：世界配置 / 视觉 / 控制 / 界面。
 * 归属只表示存储位置与编辑入口，不决定是否计入「一异即分」；
 * 是否计入由 balance.ts 的平衡度评审（FIELD_BALANCE）决定。
 */
export const WORLD_KEYS: (keyof MazeConfig)[] = BALANCE_KEYS_BY_CATEGORY.world
export const VISUAL_KEYS: (keyof MazeConfig)[] = BALANCE_KEYS_BY_CATEGORY.visual
export const CONTROL_KEYS: (keyof MazeConfig)[] = BALANCE_KEYS_BY_CATEGORY.control
export const INTERFACE_KEYS: (keyof MazeConfig)[] = BALANCE_KEYS_BY_CATEGORY.interface

export const CATEGORY_META: { id: ConfigCategory; title: string; description: string }[] = [
  { id: 'world', title: '世界配置', description: '每个世界完整保存自己的生成、迷雾与玩法规则。其中的平衡相关项计入「一异即分」；雾团浓度/闪烁/染色与层内配色等观感项不计入。' },
  { id: 'visual', title: '视觉', description: '配色、视野（含双指缩放快速调整）与视角摇晃。评审均属个体适配与观感项（不计入指纹），随时可改、游戏内实时生效。' },
  { id: 'control', title: '控制', description: '视角灵敏度属个体适配（不计指纹、随时可改）；疾跑倍率与触发方式影响机动优势，计入指纹并在对局中锁定。' },
  { id: 'interface', title: '界面与小地图', description: '小地图的显示方式与逐实体开关均影响信息优势（计入指纹，对局中锁定）；准心只标出视线中心，属本机参照、不计指纹、可实时开关。' },
]

export const CATEGORY_KEYS: Record<ConfigCategory, (keyof MazeConfig)[]> = BALANCE_KEYS_BY_CATEGORY

export function categoryOfKey(key: keyof MazeConfig): ConfigCategory {
  return categoryOfBalanceKey(key)
}

export function worldConfigOf(cfg: Partial<MazeConfig> | Partial<WorldConfig>): WorldConfig {
  const out: Record<string, unknown> = {}
  for (const k of WORLD_KEYS) out[k] = (cfg as Record<string, unknown>)[k]
  return out as unknown as WorldConfig
}

export function playerFieldsOf(cfg: Partial<MazeConfig>): VisualConfig & Omit<ControlConfig, 'sensitivity'> & InterfaceConfig {
  const out: Record<string, unknown> = {}
  for (const k of [...VISUAL_KEYS, 'sprintMultiplier', 'sprintControl', ...INTERFACE_KEYS] as (keyof MazeConfig)[]) {
    out[k] = cfg[k]
  }
  return out as unknown as VisualConfig & Omit<ControlConfig, 'sensitivity'> & InterfaceConfig
}

/** 玩家配置中不计入指纹的字段（视觉 / 控制 / 界面里的个体适配与观感项），可随时实时修改 */
export function localPlayerFieldsOf(cfg: Partial<MazeConfig>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of LOCAL_KEYS) {
    if (FIELD_BALANCE[k].category === 'world') continue
    out[k] = (cfg as Record<string, unknown>)[k]
  }
  return out as unknown as Record<string, unknown>
}

/** 玩家配置中计入指纹的字段（影响平衡的控制与界面项） */
export function rankedPlayerKeys(): (keyof MazeConfig)[] {
  return RANKED_KEYS.filter((k) => FIELD_BALANCE[k].category !== 'world')
}

/**
 * 用 source 中的「影响平衡的玩家配置」覆盖 base 的对应字段（其余保留 base）。
 * 联机时用来让所有玩家在本局采用房主下发的平衡相关玩家配置，保证同局同赛道。
 */
export function applyRankedPlayerSettings(base: PlayerSettings, source: Partial<MazeConfig>): PlayerSettings {
  const out: PlayerSettings = {
    visual: { ...base.visual },
    control: { ...base.control },
    interface: { ...base.interface },
  }
  for (const k of rankedPlayerKeys()) {
    const v = (source as Record<string, unknown>)[k]
    if (v === undefined) continue
    const cat = FIELD_BALANCE[k].category as Exclude<ConfigCategory, 'world'>
    ;(out[cat] as unknown as Record<string, unknown>)[k] = v
  }
  return out
}

export function playerSettingsFromConfig(cfg: Partial<MazeConfig>): PlayerSettings {
  const out: PlayerSettings = {
    visual: {
      fov: cfg.fov ?? DEFAULT_CONFIG.fov,
      pinchFovEnabled: cfg.pinchFovEnabled ?? DEFAULT_CONFIG.pinchFovEnabled,
      blinkButtonsEnabled: cfg.blinkButtonsEnabled ?? DEFAULT_CONFIG.blinkButtonsEnabled,
      autoBlinkEnabled: cfg.autoBlinkEnabled ?? DEFAULT_CONFIG.autoBlinkEnabled,
      blinkDurationMin: cfg.blinkDurationMin ?? DEFAULT_CONFIG.blinkDurationMin,
      blinkDurationMax: cfg.blinkDurationMax ?? DEFAULT_CONFIG.blinkDurationMax,
      autoBlinkIntervalMin: cfg.autoBlinkIntervalMin ?? DEFAULT_CONFIG.autoBlinkIntervalMin,
      autoBlinkIntervalMax: cfg.autoBlinkIntervalMax ?? DEFAULT_CONFIG.autoBlinkIntervalMax,
      viewBob: cfg.viewBob ?? DEFAULT_CONFIG.viewBob,
      wallColor: cfg.wallColor ?? DEFAULT_CONFIG.wallColor,
      skyColor: cfg.skyColor ?? DEFAULT_CONFIG.skyColor,
      floorColor: cfg.floorColor ?? DEFAULT_CONFIG.floorColor,
    },
    control: {
      sensitivity: cfg.sensitivity ?? DEFAULT_CONFIG.sensitivity,
      sprintMultiplier: cfg.sprintMultiplier ?? DEFAULT_CONFIG.sprintMultiplier,
      sprintControl: cfg.sprintControl ?? DEFAULT_CONFIG.sprintControl,
    },
    interface: {
      crosshairEnabled: cfg.crosshairEnabled ?? DEFAULT_CONFIG.crosshairEnabled,
      minimapEnabled: cfg.minimapEnabled ?? DEFAULT_CONFIG.minimapEnabled,
      minimapMode: cfg.minimapMode ?? DEFAULT_CONFIG.minimapMode,
      minimapRadius: cfg.minimapRadius ?? DEFAULT_CONFIG.minimapRadius,
      minimapShowBeans: cfg.minimapShowBeans ?? DEFAULT_CONFIG.minimapShowBeans,
      minimapShowItems: cfg.minimapShowItems ?? DEFAULT_CONFIG.minimapShowItems,
      minimapShowGhosts: cfg.minimapShowGhosts ?? DEFAULT_CONFIG.minimapShowGhosts,
      minimapShowChasers: cfg.minimapShowChasers ?? DEFAULT_CONFIG.minimapShowChasers,
      minimapShowLadders: cfg.minimapShowLadders ?? DEFAULT_CONFIG.minimapShowLadders,
      minimapShowPlayers: cfg.minimapShowPlayers ?? DEFAULT_CONFIG.minimapShowPlayers,
      minimapShowPrevious: cfg.minimapShowPrevious ?? DEFAULT_CONFIG.minimapShowPrevious,
      minimapExploredOnly: cfg.minimapExploredOnly ?? DEFAULT_CONFIG.minimapExploredOnly,
      minimapShowWaypoints: cfg.minimapShowWaypoints ?? DEFAULT_CONFIG.minimapShowWaypoints,
      minimapTeleportEnabled: cfg.minimapTeleportEnabled ?? DEFAULT_CONFIG.minimapTeleportEnabled,
    },
  }
  return out
}

export const DEFAULT_PLAYER_SETTINGS: PlayerSettings = playerSettingsFromConfig(DEFAULT_CONFIG)
export const DEFAULT_VISUAL_CONFIG: VisualConfig = DEFAULT_PLAYER_SETTINGS.visual
export const DEFAULT_CONTROL_CONFIG: ControlConfig = DEFAULT_PLAYER_SETTINGS.control
export const DEFAULT_INTERFACE_CONFIG: InterfaceConfig = DEFAULT_PLAYER_SETTINGS.interface
export const DEFAULT_WORLD_CONFIG: WorldConfig = worldConfigOf(DEFAULT_CONFIG)

export const ALGORITHM_LABELS: Record<AlgorithmId, string> = Object.fromEntries(
  ALGORITHM_SPECS.map((sp) => [sp.id, sp.label]),
) as Record<AlgorithmId, string>

export const ALGORITHM_IDS: AlgorithmId[] = ALGORITHM_SPECS.map((sp) => sp.id)

export type { ConfigCategory, BalanceAngleId, BalanceScore, FieldBalance } from './balance'
export { BALANCE_ANGLES, BALANCE_THRESHOLD, FIELD_BALANCE, RANKED_KEYS, LOCAL_KEYS, balanceVerdictOf, isRankedKey, scoreBalance } from './balance'

export { ALGORITHM_BY_ID, ALGORITHM_SPECS, defaultAlgorithmParams, normalizeAlgorithmParams, sanitizeAlgorithmParams }

export const SPRINT_CONTROL_LABELS: Record<SprintControl, string> = {
  button: '按钮',
  progressive: '摇杆渐进',
  detach: '摇杆离体',
}

export const GHOST_STRENGTH_LABELS = ['慵懒', '游荡', '警觉', '猎手', '梦魇']
export const FEAR_LABELS = ['一星 · 微风', '二星 · 薄雾', '三星 · 低语', '四星 · 凝视', '五星 · 深渊']

export const MODE_ORDER: ModeId[] = [
  'basic',
  'pacman',
  'escape',
  'items',
  'layers',
  'overlap',
  'sixdof',
  'infinite',
  'custom',
]

export interface ModeMeta {
  id: ModeId
  name: string
  en: string
  tagline: string
  description: string
  accent: string
  depth: string
  duration: string
  rules: string[]
}

export const MODES: Record<ModeId, ModeMeta> = {
  basic: {
    id: 'basic',
    name: '普通',
    en: 'CLASSIC',
    tagline: '从起点，走到终点。',
    description: '最纯粹的网格迷宫。只有回廊、迷雾与出口，把注意力交还给方向感。',
    accent: '#f2a65a',
    depth: '纯粹',
    duration: '约 1–4 分钟',
    rules: ['网格迷宫中从起点步行至终点', '无额外计分项', '所有基础与视觉配置均可调整'],
  },
  pacman: {
    id: 'pacman',
    name: '吃豆人',
    en: 'PACHAZE',
    tagline: '收集豆子，甩开幽灵。',
    description: '回廊里散落着发光的豆子，幽灵在岔路口游荡。吃得越多，分数越高。',
    accent: '#f5c451',
    depth: '收集',
    duration: '约 2–5 分钟',
    rules: ['沿途自动吞下豆子', '幽灵会巡逻并追击，失去 3 次生命则失败', '额外计分：吃豆数量'],
  },
  escape: {
    id: 'escape',
    name: '逃亡',
    en: 'RUN',
    tagline: '鬼在身后醒来。',
    description: '你有几秒钟先跑。随后，每一只鬼都会循着你的脚步追来——别被任何一只追上。',
    accent: '#e86a58',
    depth: '追逃',
    duration: '约 1–3 分钟',
    rules: ['开局短暂安全期后，鬼开始追猎', '每只鬼可单独设置强度与出生位置', '迷雾越浓，计分奖惩越高'],
  },
  items: {
    id: 'items',
    name: '道具',
    en: 'RELICS',
    tagline: '拾取未知，改写路线。',
    description: '回廊中随机生成十余种道具：疾行、护甲、宝物，也可能是迟缓与混乱。',
    accent: '#8fb3ff',
    depth: '变数',
    duration: '约 2–4 分钟',
    rules: ['随机生成增益、减益与功能道具', '拾取即生效，部分道具可主动使用', '宝物与剩余道具会转化成分数'],
  },
  layers: {
    id: 'layers',
    name: '多层',
    en: 'VERTICAL',
    tagline: '上下求索，逐层深入。',
    description: '数座大小不一的迷宫叠成高塔，梯子随机相连。抵达最高层，才算真正走出。',
    accent: '#6fd3c7',
    depth: '纵深',
    duration: '约 4–10 分钟',
    rules: ['每层迷宫尺寸与配色可独立配置', '靠近梯子交互即可上下攀爬', '终点位于最后一层'],
  },
  overlap: {
    id: 'overlap',
    name: '重合世界',
    en: 'OVERLAP',
    tagline: '多座世界，同一个你。',
    description: '2–5 座独立世界在同一坐标重叠：你的每次操作都同时下发给所有世界，各自与墙和实体真实交互。你通常只看见当前世界；理智决定能否主动切换世界，以及来自其他世界的幻影如何渗入、变真乃至异化。',
    accent: '#c49bff',
    depth: '世界',
    duration: '约 3–8 分钟',
    rules: ['操作同时下发给所有存活世界，各自真实碰撞与判定', '当前世界胜利则整局胜利，失败则整局失败；其他世界的胜负只在结算加减分', '理智分九档：满/超限可选世界切换，高理智随机切换，较低起产生幻影、变真与异化', '切换世界后小地图探索记录清空，原世界幻影按配置冻结或消失'],
  },
  sixdof: {
    id: 'sixdof',
    name: '六自由度',
    en: 'FREEFALL',
    tagline: '没有上下，只有朝向。',
    description: '视角不再被地平线锁住。抬头就向上飞，转身就向回走——真正的六自由度移动。',
    accent: '#ff9ccf',
    depth: '空间',
    duration: '约 2–5 分钟',
    rules: ['拖动视角可 360° 自由旋转，无俯仰限制', '移动方向严格跟随摄像机朝向', '迷宫由 1×1×1 方块砌成，可向上飞到升限后越过墙顶', '视角摇晃自动关闭，Z / C 可翻滚'],
  },
  infinite: {
    id: 'infinite',
    name: '无限世界',
    en: 'ENDLESS',
    tagline: '同一个世界，不断扩建。',
    description: '每当你走到出口，世界便沿着回廊继续生长：上一段仍留在身后，像在一座属于你的世界里一段段建造下去。',
    accent: '#9be27a',
    depth: '营造',
    duration: '自定义',
    rules: ['抵达出口后，世界向后扩建出下一段回廊', '可随时返回上一段已建好的迷宫，小地图会标出上一段', '「后续扩建段数」可设为无限或指定段数'],
  },
  custom: {
    id: 'custom',
    name: '自定义',
    en: 'SANDBOX',
    tagline: '你的规则，你的世界。',
    description: '把豆子、幽灵、追猎者、道具、层数、重合、无限模式按需拼装，还可以用世界插件编写新规则。',
    accent: '#e4a2ff',
    depth: '自由',
    duration: '自由',
    rules: ['自由启用各类玩法元素', '层数与六自由度互斥，其余可任意组合', '支持编写世界级插件扩展计分与事件'],
  },
}

export interface SessionMeta {
  id: SessionMode
  name: string
  en: string
  description: string
  timed: boolean
  scored: boolean
}

export const SESSIONS: Record<SessionMode, SessionMeta> = {
  casual: {
    id: 'casual',
    name: '娱乐模式',
    en: 'CASUAL',
    description: '不计时，不计分，不保留成绩。只为走一走。',
    timed: false,
    scored: false,
  },
  time: {
    id: 'time',
    name: '竞速模式',
    en: 'TIME ATTACK',
    description: '从起点迈出第一步开始计时，只记录通关用时。',
    timed: true,
    scored: false,
  },
  contest: {
    id: 'contest',
    name: '竞赛模式',
    en: 'CONTEST',
    description: '同时记录用时与分数，分数详情随时可查。',
    timed: true,
    scored: true,
  },
}

export const SESSION_ORDER: SessionMode[] = ['casual', 'time', 'contest']

/* ------------------------------------------------------------------ */
/*  config normalisation                                               */
/* ------------------------------------------------------------------ */

/** 迷雾综合强度（0–10，仅用于计分与环境系数；关闭迷雾为 0） */
export function fogSeverity(cfg: Pick<MazeConfig, 'fogEnabled' | 'fogLateDistance' | 'fogDarkness'>): number {
  if (!cfg.fogEnabled) return 0
  return Math.round(clamp((45 - cfg.fogLateDistance) / 9 + (cfg.fogDarkness / 100) * 3.2, 0.5, 10) * 10) / 10
}

/**
 * 兼容旧存档：把旧版单值 `fogStrength` 展开为多维度迷雾配置，
 * 把旧版总开关 `minimapShowEntities` 展开为逐实体开关。
 */
export function migrateLegacyConfig(input: unknown): Record<string, unknown> {
  if (!input || typeof input !== 'object') return {}
  const raw = { ...(input as Record<string, unknown>) }
  if (raw.fogStrength !== undefined && raw.fogEnabled === undefined) {
    const s = clamp(Math.round(Number(raw.fogStrength) || 0), 0, 10)
    raw.fogEnabled = s > 0
    if (s === 0) {
      raw.fogEarlyDistance = 60
      raw.fogMidDistance = 110
      raw.fogLateDistance = 60
      raw.fogDarkness = 0
      raw.fogMistOpacity = 0
      raw.fogPulse = 0
      raw.fogTint = 0
    } else {
      const n = s / 10
      raw.fogEarlyDistance = Math.round(lerp(38, 17, n))
      raw.fogMidDistance = Math.round(lerp(68, 36, n))
      raw.fogLateDistance = Math.round(lerp(28, 6.5, n))
      raw.fogDarkness = Math.round((0.28 + 0.065 * s) * 100)
      raw.fogMistOpacity = Math.round(n * 100)
      raw.fogPulse = 50
      raw.fogTint = Math.round(lerp(15, 70, n))
    }
  }
  delete raw.fogStrength
  if (raw.minimapShowEntities !== undefined && raw.minimapShowBeans === undefined) {
    const on = !!raw.minimapShowEntities
    raw.minimapShowBeans = on
    raw.minimapShowItems = on
    raw.minimapShowGhosts = on
    raw.minimapShowChasers = on
    raw.minimapShowLadders = on
    raw.minimapShowPlayers = on
  }
  delete raw.minimapShowEntities
  if (raw.sprintControl !== undefined && !['button', 'progressive', 'detach'].includes(String(raw.sprintControl))) {
    delete raw.sprintControl
  }
  if (raw.playerTeleportEnabled === undefined) raw.playerTeleportEnabled = false
  return raw
}

export function oddSize(v: number) {
  const n = Math.round(Number.isFinite(v) ? v : 31)
  let odd = n % 2 === 0 ? n + 1 : n
  odd = clamp(odd, SIZES.min, SIZES.max)
  if (odd % 2 === 0) odd -= 1
  return odd
}

export function maxChasersFor(width: number, height: number) {
  const cells = ((width - 1) / 2) * ((height - 1) / 2)
  return clamp(Math.floor(cells / 110), 1, MAX_CHASERS)
}

export function deriveLayers(cfg: Pick<MazeConfig, 'width' | 'height' | 'layerCount' | 'layerVariation' | 'wallColor' | 'floorColor' | 'skyColor'>): LayerSpec[] {
  const rng = makeRng(hashString(`layers:${cfg.width}:${cfg.height}:${cfg.layerCount}:${cfg.layerVariation}`))
  const out: LayerSpec[] = []
  const amt = cfg.layerVariation / 100
  for (let i = 0; i < cfg.layerCount; i++) {
    if (i === 0) {
      out.push({ width: cfg.width, height: cfg.height })
      continue
    }
    // 参差度：每层在基准尺寸上独立缩放并轻微偏移中心，保证长宽不同
    const fw = 1 + (rng() * 2 - 1) * 0.38 * amt + (i % 2 === 0 ? 0.05 : -0.03) * amt
    const fh = 1 + (rng() * 2 - 1) * 0.38 * amt + (i % 2 === 0 ? -0.04 : 0.06) * amt
    let w = oddSize(Math.round(cfg.width * clamp(fw, 0.45, 1.7)))
    let h = oddSize(Math.round(cfg.height * clamp(fh, 0.45, 1.7)))
    if (w === cfg.width && h === cfg.height) {
      w = oddSize(w + (i % 2 === 0 ? 2 : -2))
    }
    // 每层颜色向邻色轻微偏移，让塔有层次
    const tint = 0.06 + 0.1 * rng()
    out.push({
      width: w,
      height: h,
      wallColor: mixHex(cfg.wallColor, i % 2 === 0 ? cfg.floorColor : cfg.skyColor, tint),
      floorColor: cfg.floorColor,
      skyColor: cfg.skyColor,
    })
  }
  return out
}

export function sanitizeLayer(layer: Partial<LayerSpec>, fallback: LayerSpec): LayerSpec {
  const out: LayerSpec = {
    width: oddSize(layer.width ?? fallback.width),
    height: oddSize(layer.height ?? fallback.height),
  }
  if (layer.wallColor) out.wallColor = layer.wallColor
  if (layer.floorColor) out.floorColor = layer.floorColor
  if (layer.skyColor) out.skyColor = layer.skyColor
  return out
}

function normalizeCustom(input: Partial<CustomFeatures> | undefined): CustomFeatures {
  const c = { ...DEFAULT_CUSTOM, ...(input ?? {}) }
  const vertical: VerticalMode = c.vertical === 'layers' || c.vertical === 'sixdof' ? c.vertical : 'none'
  return {
    beans: !!c.beans,
    pacGhosts: !!c.pacGhosts,
    chasers: !!c.chasers,
    items: !!c.items,
    vertical,
    overlap: !!c.overlap,
    infinite: !!c.infinite,
  }
}

export function normalizeGhosts(input: unknown, width: number, height: number): GhostSpec[] {
  const max = maxChasersFor(width, height)
  const arr = Array.isArray(input) ? input : DEFAULT_CONFIG.escapeGhosts
  const out: GhostSpec[] = []
  const limit = clamp(arr.length || 1, 1, max)
  for (let i = 0; i < limit; i++) {
    const raw = (arr[i] ?? {}) as Partial<GhostSpec>
    out.push({
      strength: clamp(Math.round(raw.strength ?? 2), 1, MAX_GHOST_STRENGTH),
      spawn: raw.spawn === 'start' ? 'start' : 'random',
    })
  }
  return out
}

function normalizeOverlapElements(input: unknown): OverlapWorldElements {
  const e = (input && typeof input === 'object' ? input : {}) as Partial<OverlapWorldElements>
  const vertical: VerticalMode = e.vertical === 'layers' || e.vertical === 'sixdof' ? e.vertical : 'none'
  return {
    beans: !!e.beans,
    pacGhosts: !!e.pacGhosts,
    chasers: !!e.chasers,
    items: !!e.items,
    vertical,
    infinite: !!e.infinite,
  }
}

export function normalizeOverlapWorlds(
  input: unknown,
  width: number,
  height: number,
  algorithm: AlgorithmId,
  legacyCount?: number,
): OverlapWorldSpec[] {
  const arr = Array.isArray(input) ? input : null
  if (!arr || arr.length === 0) {
    const count = typeof legacyCount === 'number' && Number.isFinite(legacyCount)
      ? clamp(Math.round(legacyCount), MIN_OVERLAP_WORLDS, MAX_OVERLAP_WORLDS)
      : MIN_OVERLAP_WORLDS
    return defaultOverlapWorlds(width, height, algorithm, count)
  }
  const limit = clamp(arr.length, MIN_OVERLAP_WORLDS, MAX_OVERLAP_WORLDS)
  const out: OverlapWorldSpec[] = []
  const usedIds = new Set<string>()
  for (let i = 0; i < limit; i++) {
    const raw = (arr[i] ?? {}) as Partial<OverlapWorldSpec>
    let id = typeof raw.id === 'string' && raw.id.trim() ? raw.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : `overlap-w${i + 1}`
    if (!id || usedIds.has(id)) id = `overlap-w${i + 1}-${i}`
    usedIds.add(id)
    const name = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim().slice(0, 24) : `世界 ${String.fromCharCode(65 + i)}`
    const algo: AlgorithmId = ALGORITHM_IDS.includes(raw.algorithm as AlgorithmId) ? (raw.algorithm as AlgorithmId) : algorithm
    out.push({
      id,
      name,
      width: oddSize(Number.isFinite(Number(raw.width)) ? Number(raw.width) : width),
      height: oddSize(Number.isFinite(Number(raw.height)) ? Number(raw.height) : height),
      algorithm: algo,
      elements: normalizeOverlapElements(raw.elements),
    })
  }
  while (out.length < MIN_OVERLAP_WORLDS) {
    const i = out.length
    out.push({ ...defaultOverlapWorld(i, width, height, algorithm), id: `overlap-w${i + 1}-${i}`, name: `世界 ${String.fromCharCode(65 + i)}` })
  }
  return out
}

function normalizePhantomMonologues(input: unknown): string[] {
  if (!Array.isArray(input)) return [...DEFAULT_PHANTOM_MONOLOGUES]
  const out: string[] = []
  for (const item of input) {
    if (typeof item !== 'string') continue
    const text = item.trim().slice(0, 120)
    if (text) out.push(text)
    if (out.length >= 16) break
  }
  return out
}

function normalizePhantomKeyLine(input: unknown): string {
  return typeof input === 'string' && input.trim() ? input.trim().slice(0, 140) : DEFAULT_PHANTOM_KEY_LINE
}

/**
 * 将解析后的配置补齐、夹取到合法范围，并展开派生字段（每层规格）。
 * 该函数是幂等的：finalize(finalize(c)) === finalize(c)
 */
export function finalizeConfig(input: MazeConfig): MazeConfig {
  const src = migrateLegacyConfig(input) as unknown as MazeConfig & Record<string, unknown>
  const width = oddSize(src.width)
  const height = oddSize(src.height)
  const layerCount = clamp(Math.round(src.layerCount || 3), 2, 6)
  const algorithm: AlgorithmId = ALGORITHM_IDS.includes(src.algorithm) ? src.algorithm : 'dfs'
  const rawParams = src.algorithmParams as unknown
  const algorithmParams = sanitizeAlgorithmParams(rawParams)
  // 若调用方只给了当前算法的参数，也合并进来（import 旧结构时常见）
  if (rawParams && typeof rawParams === 'object' && !(rawParams as Record<string, unknown>)[algorithm]) {
    const direct = normalizeAlgorithmParams(algorithm, rawParams as Record<string, unknown>)
    if (Object.keys(direct).length > 0) algorithmParams[algorithm] = direct
  }
  const hex = (v: unknown, fb: string) => (typeof v === 'string' && /^#[0-9a-fA-F]{6}$/.test(v) ? v : fb)
  const num = (v: unknown, fb: number) => (Number.isFinite(Number(v)) ? Number(v) : fb)
  const rawSrc = src as MazeConfig & Record<string, unknown>
  const base: MazeConfig = {
    width,
    height,
    algorithm,
    mazeBoundaryAirwall: src.mazeBoundaryAirwall === undefined ? true : !!src.mazeBoundaryAirwall,
    algorithmParams,
    fogEnabled: src.fogEnabled === undefined ? true : !!src.fogEnabled,
    fogEarlyDistance: clamp(Math.round(num(src.fogEarlyDistance, DEFAULT_CONFIG.fogEarlyDistance)), 6, 160),
    fogMidDistance: clamp(Math.round(num(src.fogMidDistance, DEFAULT_CONFIG.fogMidDistance)), 8, 220),
    fogLateDistance: clamp(Math.round(num(src.fogLateDistance, DEFAULT_CONFIG.fogLateDistance)), 3, 140),
    fogDarkness: clamp(Math.round(num(src.fogDarkness, DEFAULT_CONFIG.fogDarkness)), 0, 100),
    fogMistOpacity: clamp(Math.round(num(src.fogMistOpacity, DEFAULT_CONFIG.fogMistOpacity)), 0, 100),
    fogPulse: clamp(Math.round(num(src.fogPulse, DEFAULT_CONFIG.fogPulse)), 0, 100),
    fogTint: clamp(Math.round(num(src.fogTint, DEFAULT_CONFIG.fogTint)), 0, 100),
    minimapEnabled: src.minimapEnabled === undefined ? true : !!src.minimapEnabled,
    minimapMode: src.minimapMode === 'global' ? 'global' : 'compass',
    minimapRadius: clamp(Math.round(num(src.minimapRadius, DEFAULT_CONFIG.minimapRadius)), 3, 9),
    minimapShowBeans: src.minimapShowBeans === undefined ? true : !!src.minimapShowBeans,
    minimapShowItems: src.minimapShowItems === undefined ? true : !!src.minimapShowItems,
    minimapShowGhosts: src.minimapShowGhosts === undefined ? true : !!src.minimapShowGhosts,
    minimapShowChasers: src.minimapShowChasers === undefined ? true : !!src.minimapShowChasers,
    minimapShowLadders: src.minimapShowLadders === undefined ? true : !!src.minimapShowLadders,
    minimapShowPlayers: src.minimapShowPlayers === undefined ? true : !!src.minimapShowPlayers,
    minimapShowPrevious: src.minimapShowPrevious === undefined ? true : !!src.minimapShowPrevious,
    minimapExploredOnly: src.minimapExploredOnly === undefined ? true : !!src.minimapExploredOnly,
    minimapShowWaypoints: src.minimapShowWaypoints === undefined ? true : !!src.minimapShowWaypoints,
    minimapTeleportEnabled: !!src.minimapTeleportEnabled,
    wallColor: hex(src.wallColor, DEFAULT_CONFIG.wallColor),
    skyColor: hex(src.skyColor, DEFAULT_CONFIG.skyColor),
    floorColor: hex(src.floorColor, DEFAULT_CONFIG.floorColor),
    viewBob: clamp(Math.round(num(src.viewBob, DEFAULT_CONFIG.viewBob)), 0, 100),
    fov: clamp(Math.round(num(src.fov, DEFAULT_CONFIG.fov)), 55, 115),
    pinchFovEnabled: src.pinchFovEnabled === undefined ? true : !!src.pinchFovEnabled,
    blinkButtonsEnabled: src.blinkButtonsEnabled === undefined ? true : !!src.blinkButtonsEnabled,
    autoBlinkEnabled: src.autoBlinkEnabled === undefined ? true : !!src.autoBlinkEnabled,
    blinkDurationMin: clamp(Math.round(num(src.blinkDurationMin, DEFAULT_CONFIG.blinkDurationMin)), BLINK_DURATION_MIN, BLINK_DURATION_MAX - 50),
    blinkDurationMax: clamp(Math.round(num(src.blinkDurationMax, DEFAULT_CONFIG.blinkDurationMax)), BLINK_DURATION_MIN + 50, BLINK_DURATION_MAX),
    autoBlinkIntervalMin: clamp(Math.round(num(src.autoBlinkIntervalMin, DEFAULT_CONFIG.autoBlinkIntervalMin)), AUTO_BLINK_INTERVAL_MIN, AUTO_BLINK_INTERVAL_MAX - 1),
    autoBlinkIntervalMax: clamp(Math.round(num(src.autoBlinkIntervalMax, DEFAULT_CONFIG.autoBlinkIntervalMax)), AUTO_BLINK_INTERVAL_MIN + 1, AUTO_BLINK_INTERVAL_MAX),
    crosshairEnabled: src.crosshairEnabled === undefined ? true : !!src.crosshairEnabled,
    sprintMultiplier: Math.round(clamp(num(src.sprintMultiplier, DEFAULT_CONFIG.sprintMultiplier), 1, 3) * 100) / 100,
    sprintControl: (['button', 'progressive', 'detach'] as SprintControl[]).includes(src.sprintControl) ? src.sprintControl : 'button',
    sensitivity: clampSensitivity(num(src.sensitivity, DEFAULT_CONFIG.sensitivity)),
    waypointsEnabled: src.waypointsEnabled === undefined ? true : !!src.waypointsEnabled,
    waypointTeleportEnabled: !!src.waypointTeleportEnabled,
    waypointEraseLimit: clamp(Math.round(num(src.waypointEraseLimit, 3)), 0, MAX_ERASE_LIMIT),
    playerTeleportEnabled: !!src.playerTeleportEnabled,
    pacGhostCount: clamp(Math.round(num(src.pacGhostCount, 2)), 0, 5),
    pacGhostStrength: clamp(Math.round(num(src.pacGhostStrength, 2)), 1, MAX_GHOST_STRENGTH),
    escapeGhosts: normalizeGhosts(src.escapeGhosts, width, height),
    layerCount,
    ladderDensity: Math.round(clamp(num(src.ladderDensity, 2.5), 0.5, 8) * 10) / 10,
    layerVariation: clamp(Math.round(num(src.layerVariation, 35)), 0, 100),
    layers: null,
    itemPool: src.itemPool === undefined ? defaultItemPool() : normalizeItemPool(src.itemPool),
    overlapWorlds: normalizeOverlapWorlds(
      src.overlapWorlds,
      width,
      height,
      algorithm,
      Number.isFinite(Number(rawSrc.overlapStrandCount)) ? Number(rawSrc.overlapStrandCount) : undefined,
    ),
    overlapFear: clamp(Math.round(num(src.overlapFear, 3)), 1, 5),
    sanityLowMin: clamp(Math.round(num(src.sanityLowMin, DEFAULT_CONFIG.sanityLowMin)), 1, 90),
    sanityLowerMin: clamp(Math.round(num(src.sanityLowerMin, DEFAULT_CONFIG.sanityLowerMin)), 2, 94),
    sanityMediumMin: clamp(Math.round(num(src.sanityMediumMin, DEFAULT_CONFIG.sanityMediumMin)), 3, 97),
    sanityFairlyHighMin: clamp(Math.round(num(src.sanityFairlyHighMin, DEFAULT_CONFIG.sanityFairlyHighMin)), 4, 99),
    sanityHighMin: clamp(Math.round(num(src.sanityHighMin, DEFAULT_CONFIG.sanityHighMin)), 5, 100),
    phantomSpawnRate: clamp(Math.round(num(src.phantomSpawnRate, DEFAULT_CONFIG.phantomSpawnRate)), 0, 100),
    phantomRealizeDelay: Math.round(clamp(num(src.phantomRealizeDelay, DEFAULT_CONFIG.phantomRealizeDelay), 2, 90) * 10) / 10,
    phantomDetectTime: Math.round(clamp(num(src.phantomDetectTime, DEFAULT_CONFIG.phantomDetectTime), 0.5, 12) * 10) / 10,
    phantomDetectTouches: clamp(Math.round(num(src.phantomDetectTouches, DEFAULT_CONFIG.phantomDetectTouches)), 1, 8),
    phantomWitnessDrop: clamp(Math.round(num(src.phantomWitnessDrop, DEFAULT_CONFIG.phantomWitnessDrop)), SANITY_DROP_MIN, SANITY_DROP_MAX),
    phantomMonologues: normalizePhantomMonologues(src.phantomMonologues),
    phantomKeyLine: normalizePhantomKeyLine(src.phantomKeyLine),
    phantomSwitchMode: (src.phantomSwitchMode === 'vanish' ? 'vanish' : 'freeze') as PhantomSwitchMode,
    sixdofWallHeight: Math.round(clamp(num(src.sixdofWallHeight, 5), 4, 8) * 10) / 10,
    infiniteNextCount: src.infiniteNextCount === -1 ? -1 : clamp(Math.round(num(src.infiniteNextCount, 0)), 0, 20),
    custom: normalizeCustom(src.custom),
  }
  // 阈值保持严格递增：极低上限 < 低下限 < 较低下限 < 中下限 < 较高下限 < 高下限
  base.sanityLowerMin = clamp(Math.max(base.sanityLowerMin, base.sanityLowMin + 1), base.sanityLowMin + 1, 94)
  base.sanityMediumMin = clamp(Math.max(base.sanityMediumMin, base.sanityLowerMin + 1), base.sanityLowerMin + 1, 97)
  base.sanityFairlyHighMin = clamp(Math.max(base.sanityFairlyHighMin, base.sanityMediumMin + 1), base.sanityMediumMin + 1, 99)
  base.sanityHighMin = clamp(Math.max(base.sanityHighMin, base.sanityFairlyHighMin + 1), base.sanityFairlyHighMin + 1, 100)
  // 眨眼时长与间隔保持下限 < 上限
  if (base.blinkDurationMax <= base.blinkDurationMin) base.blinkDurationMax = Math.min(BLINK_DURATION_MAX, base.blinkDurationMin + 40)
  if (base.autoBlinkIntervalMax <= base.autoBlinkIntervalMin) base.autoBlinkIntervalMax = Math.min(AUTO_BLINK_INTERVAL_MAX, base.autoBlinkIntervalMin + 1)
  if (base.blinkDurationMin >= base.blinkDurationMax) base.blinkDurationMin = Math.max(BLINK_DURATION_MIN, base.blinkDurationMax - 40)
  if (base.autoBlinkIntervalMin >= base.autoBlinkIntervalMax) base.autoBlinkIntervalMin = Math.max(AUTO_BLINK_INTERVAL_MIN, base.autoBlinkIntervalMax - 1)
  const auto = deriveLayers(base)
  const rawLayers = src.layers
  if (Array.isArray(rawLayers) && rawLayers.length > 0) {
    const layers: LayerSpec[] = []
    for (let i = 0; i < layerCount; i++) {
      layers.push(sanitizeLayer(rawLayers[i] ?? auto[i], auto[i]))
    }
    base.layers = layers
  } else {
    base.layers = auto
  }
  return base
}

/**
 * 解析一个世界的完整世界配置（世界自包含）。
 * 未显式指定逐层配置时保留 layers = null（自动参差），运行时再按视觉配色派生。
 */
export function finalizeWorldConfig(input?: Partial<WorldConfig> | Partial<MazeConfig> | null): WorldConfig {
  const clean = migrateLegacyConfig(input ?? {})
  const wantsAuto = clean.layers === null || clean.layers === undefined
  const full = finalizeConfig({ ...DEFAULT_CONFIG, ...clean } as unknown as MazeConfig)
  const world = worldConfigOf(full)
  if (wantsAuto) world.layers = null
  return world
}

export function finalizeVisualConfig(input?: Partial<VisualConfig> | null): VisualConfig {
  const clean = migrateLegacyConfig(input ?? {})
  const full = finalizeConfig({ ...DEFAULT_CONFIG, ...clean } as unknown as MazeConfig)
  return playerSettingsFromConfig(full).visual
}

export function finalizeControlConfig(input?: Partial<ControlConfig> | null): ControlConfig {
  const clean = migrateLegacyConfig(input ?? {})
  const full = finalizeConfig({ ...DEFAULT_CONFIG, ...clean } as unknown as MazeConfig)
  return playerSettingsFromConfig(full).control
}

export function finalizeInterfaceConfig(input?: Partial<InterfaceConfig> | null): InterfaceConfig {
  const clean = migrateLegacyConfig(input ?? {})
  const full = finalizeConfig({ ...DEFAULT_CONFIG, ...clean } as unknown as MazeConfig)
  return playerSettingsFromConfig(full).interface
}

/** 解析非世界配置（支持结构化 {visual,control,interface} 与旧版扁平大配置两种输入） */
export function finalizePlayerSettings(input?: Partial<PlayerSettings> | Partial<MazeConfig> | null): PlayerSettings {
  const raw = migrateLegacyConfig(input ?? {}) as Record<string, unknown>
  const flat: Record<string, unknown> = {}
  for (const cat of ['visual', 'control', 'interface'] as const) {
    const sub = raw[cat]
    if (sub && typeof sub === 'object') Object.assign(flat, sub as Record<string, unknown>)
  }
  for (const k of [...VISUAL_KEYS, ...CONTROL_KEYS, ...INTERFACE_KEYS] as (keyof MazeConfig)[]) {
    if (raw[k] !== undefined) flat[k] = raw[k]
  }
  const full = finalizeConfig({ ...DEFAULT_CONFIG, ...flat } as unknown as MazeConfig)
  return playerSettingsFromConfig(full)
}

/** 把世界配置与玩家配置组合为引擎使用的完整配置 */
export function combineConfig(world: WorldConfig, player: PlayerSettings): MazeConfig {
  const flat: Record<string, unknown> = { ...DEFAULT_CONFIG }
  const w = worldConfigOf(world)
  for (const k of WORLD_KEYS) flat[k] = (w as unknown as Record<string, unknown>)[k as string]
  Object.assign(flat, player.visual, player.control, player.interface)
  return finalizeConfig(flat as unknown as MazeConfig)
}

export function canonicalize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(',')}]`
  const obj = value as Record<string, unknown>
  return `{${Object.keys(obj)
    .filter((k) => obj[k] !== undefined)
    .sort()
    .map((k) => `${JSON.stringify(k)}:${canonicalize(obj[k])}`)
    .join(',')}}`
}

/**
 * 归一化用于指纹的 layers：若逐层宽高与自动派生完全一致（或未指定），视为自动参差 null；
 * 否则只保留每层宽高（层内配色属于观感项，不参与指纹）。
 */
function normalizeRankedLayers(cfg: Partial<MazeConfig>): { width: number; height: number }[] | null {
  const raw = cfg.layers
  if (!Array.isArray(raw) || raw.length === 0) return null
  const merged = { ...DEFAULT_CONFIG, ...cfg } as MazeConfig
  const auto = deriveLayers(merged)
  const dims = raw.map((l) => ({ width: l.width, height: l.height }))
  const same = dims.length === auto.length && dims.every((l, i) => l.width === auto[i].width && l.height === auto[i].height)
  return same ? null : dims
}

/**
 * 从合并配置中投影出「计入一异即分」的字段集合：
 * 所有经平衡度评审判定为 rank 的字段（世界配置 + 玩家配置中的平衡相关项），
 * 与配置分类无关；观感 / 个体适配字段（LOCAL_KEYS）不参与。
 */
export function rankedConfigOf(cfg: Partial<MazeConfig> | WorldConfig): Record<string, unknown> {
  const src = cfg as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of RANKED_KEYS) {
    if (k === 'layers') {
      out.layers = normalizeRankedLayers(src as Partial<MazeConfig>)
      continue
    }
    out[k] = src[k]
  }
  return out
}

/**
 * 配置指纹（一异即分）：取玩法、对局模式、插件，以及所有经平衡评审判定为「影响平衡」的配置项
 * （可来自世界配置，也可来自玩家控制 / 界面配置）。非平衡项（灵敏度、视野、配色、视角摇晃、
 * 雾气观感、眨眼观感、幻影独白文本等）不参与，可随时修改而不产生新赛道。
 */
export function fingerprintConfig(mode: ModeId, sessionMode: SessionMode, cfg: MazeConfig, pluginFingerprint = ''): string {
  const canonical = canonicalize({
    v: 5,
    mode,
    session: sessionMode,
    cfg: rankedConfigOf(cfg),
    plugins: pluginFingerprint,
  })
  const a = hashString(canonical)
  const b = hashString(canonical + ':salt')
  return (a.toString(16).padStart(14, '0') + b.toString(16).padStart(14, '0')).slice(0, 20)
}

/* ----------------------------- 旧版指纹（仅迁移） ----------------------------- */

const LEGACY_WORLD_KEYS_V2 = [
  'width', 'height', 'algorithm', 'algorithmParams', 'fogEnabled', 'fogEarlyDistance', 'fogMidDistance',
  'fogLateDistance', 'fogDarkness', 'fogMistOpacity', 'fogPulse', 'fogTint', 'waypointsEnabled',
  'waypointTeleportEnabled', 'waypointEraseLimit', 'playerTeleportEnabled', 'pacGhostCount',
  'pacGhostStrength', 'escapeGhosts', 'layerCount', 'ladderDensity', 'layerVariation', 'layers',
  'overlapStrandCount', 'overlapFear', 'sixdofWallHeight', 'infiniteNextCount', 'custom',
] as const

const LEGACY_V2_KEYS_V2 = [
  ...LEGACY_WORLD_KEYS_V2,
  'wallColor', 'skyColor', 'floorColor', 'viewBob', 'fov', 'pinchFovEnabled',
  'sensitivity', 'sprintMultiplier', 'sprintControl',
  'crosshairEnabled', 'minimapEnabled', 'minimapMode', 'minimapRadius', 'minimapShowBeans',
  'minimapShowItems', 'minimapShowGhosts', 'minimapShowChasers', 'minimapShowLadders',
  'minimapShowPlayers', 'minimapShowPrevious', 'minimapExploredOnly', 'minimapShowWaypoints',
  'minimapTeleportEnabled',
] as const

/** v4 指纹使用的影响平衡字段（旧版 overlapStrandCount，不含本次新增字段） */
const LEGACY_V4_RANKED_KEYS = [
  'width', 'height', 'algorithm', 'algorithmParams', 'fogEnabled', 'fogEarlyDistance',
  'fogMidDistance', 'fogLateDistance', 'fogDarkness', 'waypointsEnabled', 'waypointTeleportEnabled',
  'waypointEraseLimit', 'playerTeleportEnabled', 'pacGhostCount', 'pacGhostStrength', 'escapeGhosts',
  'layerCount', 'ladderDensity', 'layerVariation', 'layers', 'overlapStrandCount', 'overlapFear',
  'sixdofWallHeight', 'infiniteNextCount', 'custom',
  'sprintMultiplier', 'sprintControl',
  'minimapEnabled', 'minimapMode', 'minimapRadius', 'minimapShowBeans', 'minimapShowItems',
  'minimapShowGhosts', 'minimapShowChasers', 'minimapShowLadders', 'minimapShowPlayers',
  'minimapShowPrevious', 'minimapExploredOnly', 'minimapShowWaypoints', 'minimapTeleportEnabled',
] as const

/** 将旧版存档配置投影为旧版完整 MazeConfig 形状（保留已移除的 overlapStrandCount 等字段） */
export function legacyFullConfigOf(rawCfg: unknown): Record<string, unknown> {
  const clean = migrateLegacyConfig(rawCfg ?? {})
  const fin = finalizeConfig({ ...DEFAULT_CONFIG, ...clean } as MazeConfig) as unknown as Record<string, unknown>
  const out: Record<string, unknown> = {}
  for (const k of LEGACY_V2_KEYS_V2) {
    out[k] = k === 'overlapStrandCount'
      ? clamp(Number.isFinite(Number((clean as Record<string, unknown>).overlapStrandCount)) ? Math.round(Number((clean as Record<string, unknown>).overlapStrandCount)) : 3, 2, 5)
      : fin[k]
  }
  return out
}

function legacyRankedV4Projection(full: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const k of LEGACY_V4_RANKED_KEYS) {
    if (k === 'layers') {
      out.layers = normalizeRankedLayers(full as unknown as Partial<MazeConfig>)
    } else {
      out[k] = full[k]
    }
  }
  return out
}

/** 旧版指纹 v4（含 overlapStrandCount/overlapFear 旧字段集）：仅用于识别并迁移历史对局记录。 */
export function legacyFingerprintV4(mode: ModeId, sessionMode: SessionMode, rawCfg: unknown, pluginFingerprint = ''): string {
  const full = legacyFullConfigOf(rawCfg)
  const canonical = canonicalize({
    v: 4,
    mode,
    session: sessionMode,
    cfg: legacyRankedV4Projection(full),
    plugins: pluginFingerprint,
  })
  const a = hashString(canonical)
  const b = hashString(canonical + ':salt')
  return (a.toString(16).padStart(14, '0') + b.toString(16).padStart(14, '0')).slice(0, 20)
}

/** 旧版指纹 v2（整份 MazeConfig）：仅用于识别并迁移历史对局记录。 */
export function legacyFingerprintV2(mode: ModeId, sessionMode: SessionMode, cfg: Record<string, unknown>, pluginFingerprint = ''): string {
  const canonical = canonicalize({
    v: 2,
    mode,
    session: sessionMode,
    cfg,
    plugins: pluginFingerprint,
  })
  const a = hashString(canonical)
  const b = hashString(canonical + ':salt')
  return (a.toString(16).padStart(14, '0') + b.toString(16).padStart(14, '0')).slice(0, 20)
}

/** 旧版指纹 v3（仅世界配置）：仅用于识别并迁移历史对局记录。 */
export function legacyFingerprintV3(mode: ModeId, sessionMode: SessionMode, worldCfg: Record<string, unknown>, pluginFingerprint = ''): string {
  const out: Record<string, unknown> = {}
  for (const k of LEGACY_WORLD_KEYS_V2) out[k] = worldCfg[k]
  const canonical = canonicalize({
    v: 3,
    mode,
    session: sessionMode,
    cfg: out,
    plugins: pluginFingerprint,
  })
  const a = hashString(canonical)
  const b = hashString(canonical + ':salt')
  return (a.toString(16).padStart(14, '0') + b.toString(16).padStart(14, '0')).slice(0, 20)
}

export function balanceVerdict(key: keyof MazeConfig) {
  return balanceVerdictOf(key)
}

/* ------------------------------------------------------------------ */
/*  feature resolution                                                 */
/* ------------------------------------------------------------------ */

export interface Features {
  beans: boolean
  pacGhosts: boolean
  chasers: boolean
  items: boolean
  layers: boolean
  sixDof: boolean
  overlap: boolean
  infinite: boolean
}

export const SANITY_TIER_LABELS: Record<SanityTier, string> = {
  overlimit: '超限',
  full: '满理智',
  high: '高理智',
  fairlyHigh: '较高理智',
  medium: '中理智',
  lower: '较低理智',
  low: '低理智',
  veryLow: '极低理智',
  insane: '失智',
}

export const SANITY_TIER_ORDER: SanityTier[] = ['insane', 'veryLow', 'low', 'lower', 'medium', 'fairlyHigh', 'high', 'full', 'overlimit']

/** 九档理智：>100 超限 · 100 满 · [高下限,100) 高 · [较高下限,高下限) 较高 · … · (0,极低上限) 极低 · <=0 失智 */
export function sanityTierOf(
  sanity: number,
  cfg: Pick<MazeConfig, 'sanityLowMin' | 'sanityLowerMin' | 'sanityMediumMin' | 'sanityFairlyHighMin' | 'sanityHighMin'>,
): SanityTier {
  const s = Number.isFinite(sanity) ? sanity : 0
  if (s > 100.0001) return 'overlimit'
  if (s >= 99.9999) return 'full'
  if (s >= cfg.sanityHighMin) return 'high'
  if (s >= cfg.sanityFairlyHighMin) return 'fairlyHigh'
  if (s >= cfg.sanityMediumMin) return 'medium'
  if (s >= cfg.sanityLowerMin) return 'lower'
  if (s >= cfg.sanityLowMin) return 'low'
  if (s > 0) return 'veryLow'
  return 'insane'
}

export function sanityTierRank(tier: SanityTier): number {
  return SANITY_TIER_ORDER.indexOf(tier)
}

export function featuresFor(mode: ModeId, cfg: Pick<MazeConfig, 'custom' | 'pacGhostCount'>): Features {
  const c = cfg.custom
  const custom = mode === 'custom'
  const vertical = custom ? c.vertical : 'none'
  return {
    beans: mode === 'pacman' || (custom && c.beans),
    pacGhosts: (mode === 'pacman' && cfg.pacGhostCount > 0) || (custom && c.pacGhosts && cfg.pacGhostCount > 0),
    chasers: mode === 'escape' || (custom && c.chasers),
    items: mode === 'items' || (custom && c.items),
    layers: mode === 'layers' || (custom && vertical === 'layers'),
    sixDof: mode === 'sixdof' || (custom && vertical === 'sixdof'),
    overlap: mode === 'overlap' || (custom && c.overlap),
    infinite: mode === 'infinite' || (custom && c.infinite),
  }
}

/**
 * 重合世界中某一座世界自己的玩法元素（重合元素固定开启；其余按该世界元素开关）。
 * 每座世界共享玩家输入，但各自生成、各自判定胜负。
 */
export function featuresForOverlapWorld(spec: OverlapWorldSpec, cfg: Pick<MazeConfig, 'pacGhostCount'>): Features {
  const e = spec.elements
  return {
    beans: !!e.beans,
    pacGhosts: !!e.pacGhosts && cfg.pacGhostCount > 0,
    chasers: !!e.chasers,
    items: !!e.items,
    layers: e.vertical === 'layers',
    sixDof: e.vertical === 'sixdof',
    overlap: true,
    infinite: !!e.infinite,
  }
}

/** 为某座重合世界派生等效配置（用于生成/元素/计分等按世界调用） */
export function overlapWorldConfig(cfg: MazeConfig, spec: OverlapWorldSpec): MazeConfig {
  return {
    ...cfg,
    width: spec.width,
    height: spec.height,
    algorithm: spec.algorithm,
    custom: {
      beans: spec.elements.beans,
      pacGhosts: spec.elements.pacGhosts,
      chasers: spec.elements.chasers,
      items: spec.elements.items,
      vertical: spec.elements.vertical,
      overlap: true,
      infinite: spec.elements.infinite,
    },
  }
}

export function modeWithDynamicConfig(mode: ModeId, cfg: MazeConfig): MazeConfig {
  // 自定义玩法中，层数/六自由度互斥已由 vertical 字段保证；这里保证层数至少为 2
  if ((mode === 'layers' || (mode === 'custom' && cfg.custom.vertical === 'layers')) && cfg.layerCount < 2) {
    return { ...cfg, layerCount: 2 }
  }
  return cfg
}

export function totalStages(cfg: MazeConfig, infinite: boolean) {
  if (!infinite) return 1
  return cfg.infiniteNextCount === -1 ? Infinity : cfg.infiniteNextCount + 1
}

/* ------------------------------------------------------------------ */
/*  score                                                              */
/* ------------------------------------------------------------------ */

export function estimateParSteps(shortestSteps: number, cfg: MazeConfig, features: Features) {
  let steps = shortestSteps
  if (features.layers) steps *= 1.15
  if (features.overlap) steps *= 1.25
  if (features.sixDof) steps *= 1.1
  if (features.beans) steps *= 1.12
  if (features.items) steps *= 1.1
  // 冲刺速度不会改变几何路径，但会缩短用时：折算到基准里
  steps /= Math.max(1, cfg.sprintMultiplier) ** 0.5
  return Math.max(12, steps)
}

export function scoreState(mode: ModeId, sessionMode: SessionMode, cfg: MazeConfig, stats: RunStats): ScoreBreakdown {
  if (sessionMode !== 'contest' || !stats.finished) return { total: 0, lines: [] }
  const f = featuresFor(mode, cfg)
  const lines: ScoreLine[] = []
  const sec = stats.timeMs / 1000
  const par = Math.max(20, stats.parSteps * 0.43 + 11)

  lines.push({ label: '抵达终点', detail: '完成本局', points: 1000, kind: 'base' })
  const timeRatio = clamp((par - sec) / par, -0.4, 1)
  lines.push({
    label: '用时奖励',
    detail: `${sec.toFixed(1)}s / 基准 ${par.toFixed(0)}s`,
    points: Math.round(timeRatio * 480),
    kind: timeRatio >= 0 ? 'bonus' : 'penalty',
  })

  const add = (label: string, detail: string, points: number, kind: ScoreLine['kind'] = 'bonus') => {
    if (points !== 0) lines.push({ label, detail, points: Math.round(points), kind })
  }

  const beans = f.beans ? stats.beansEaten : 0
  const pacThreat = f.pacGhosts ? cfg.pacGhostCount * cfg.pacGhostStrength * 16 : 0
  const chaserThreat = f.chasers ? cfg.escapeGhosts.reduce((s, g) => s + g.strength, 0) * 34 : 0

  if (f.beans) {
    add('豆子', `${stats.beansEaten} × 12`, stats.beansEaten * 12)
    if (stats.beansEaten === stats.beansTotal && stats.beansTotal > 0) add('一颗不剩', '吃完全部豆子', 120)
  }
  if (f.pacGhosts) {
    add('幽灵威胁', `${cfg.pacGhostCount} 只 · 强度 ${cfg.pacGhostStrength}`, pacThreat)
    add('剩余生命', `${stats.livesLeft} × 40`, stats.livesLeft * 40)
  }
  if (f.chasers) {
    add('追猎者威胁', `${cfg.escapeGhosts.length} 只 · 强度和 ${cfg.escapeGhosts.reduce((s, g) => s + g.strength, 0)}`, chaserThreat)
    add('生还奖励', '未被任何鬼追上', 300)
    const fog = fogSeverity(cfg)
    const fogPoints = fog === 0 ? -140 : Math.round(fog ** 1.55 * 13)
    add('迷雾奖惩', fog === 0 ? '关闭迷雾 · 无险可依' : `迷雾强度 ${fog.toFixed(1)} · 越浓越危险`, fogPoints, fog === 0 ? 'penalty' : 'bonus')
  }
  if (f.items) {
    add('宝物', `${stats.treasure} × 150`, stats.treasure * 150)
    add('道具拾取', `${stats.miscPickups} × 15`, stats.miscPickups * 15)
    add('未用复活甲', `${stats.armorLeft} × 60`, stats.armorLeft * 60)
    add('开路奖励', `镐子破墙 ${stats.pickaxeBreaks} 次`, stats.pickaxeBreaks * 40)
  }
  if (f.layers) {
    add('纵深奖励', `${stats.layersCount} 层高塔`, (stats.layersCount - 1) * 140)
  }
  if (f.sixDof) {
    add('空间难度', '六自由度 · 飞行升限 ' + cfg.sixdofWallHeight.toFixed(1) + ' 格', 320)
  }
  if (f.overlap) {
    add('残存理智', `${Math.round(stats.sanityLeft)}% × 6`, stats.sanityLeft * 6)
    add('世界切换', `${stats.resonances} 次 × 40`, stats.resonances * 40)
    if (stats.overlapBonus) {
      add(
        '其他世界结算',
        `胜 ${stats.overlapWorldsWon ?? 0} · 败 ${stats.overlapWorldsLost ?? 0}`,
        stats.overlapBonus,
        stats.overlapBonus >= 0 ? 'bonus' : 'penalty',
      )
    }
  }
  if (f.infinite) {
    add('营造累计', `已扩建 ${stats.stagesCleared} 段`, stats.stageBonus)
  }
  if (stats.teleports > 0) {
    add('传送修正', `${stats.teleports} 次 × -25`, stats.teleports * -25, 'penalty')
  }

  // 插件计分规则：只作用于已完成的竞赛局，在环境系数之前插入
  const pluginLines = (stats as RunStats & { pluginLines?: ScoreLine[] }).pluginLines ?? []
  for (const pl of pluginLines) {
    lines.push({ ...pl, points: Math.round(pl.points), kind: 'plugin' })
  }

  const area = cfg.layers?.[0] ? cfg.layers[0].width * cfg.layers[0].height : cfg.width * cfg.height
  const envMult = clamp(
    1 +
      Math.log2(Math.max(1, area / (31 * 31))) * 0.045 +
      fogSeverity(cfg) * 0.018 +
      (cfg.sprintMultiplier - 1) * 0.035 +
      (cfg.waypointsEnabled ? 0 : 0.04) +
      (cfg.waypointEraseLimit === 0 ? 0.02 : 0),
    0.8,
    1.85,
  )
  const pre = lines.reduce((s, l) => s + l.points, 0)
  const envDelta = Math.round(pre * (envMult - 1))
  lines.push({
    label: '环境系数',
    detail: `× ${envMult.toFixed(3)}（尺寸 / 迷雾 / 冲刺 / 限制）`,
    points: envDelta,
    kind: 'multiplier',
  })
  const total = Math.max(0, pre + envDelta)
  return { total, lines }
}

export function emptyStats(parSteps = 50): RunStats {
  return {
    steps: 0,
    parSteps,
    beansEaten: 0,
    beansTotal: 0,
    livesLeft: 3,
    treasure: 0,
    miscPickups: 0,
    armorLeft: 0,
    pickaxeBreaks: 0,
    sanityLeft: 100,
    resonances: 0,
    stageBonus: 0,
    stagesCleared: 0,
    teleports: 0,
    layersCount: 1,
    sixDof: false,
    overlap: false,
    overlapWorldsWon: 0,
    overlapWorldsLost: 0,
    overlapBonus: 0,
    timeMs: 0,
    finished: false,
  }
}

/* ------------------------------------------------------------------ */
/*  metadata for forms & summaries                                     */
/* ------------------------------------------------------------------ */

export type FieldType = 'select' | 'number' | 'slider' | 'switch' | 'color' | 'segmented' | 'ghosts' | 'layers' | 'custom' | 'infinite' | 'algorithmParams' | 'overlapWorlds' | 'itemPool' | 'stringList' | 'text'

export interface FieldMeta {
  key: keyof MazeConfig
  label: string
  type: FieldType
  help?: string
  min?: number
  max?: number
  step?: number
  unit?: string
  options?: { value: string | number; label: string }[]
  showIf?: (cfg: MazeConfig) => boolean
}

export interface SectionMeta {
  id: string
  title: string
  description: string
  fields: FieldMeta[]
}

export const WORLD_SECTIONS: SectionMeta[] = [
  {
    id: 'custom',
    title: '元素开关',
    description: '把想要的玩法拼在一起。层数与六自由度互斥，其余可自由叠加。',
    fields: [{ key: 'custom', label: '启用元素', type: 'custom' }],
  },
  {
    id: 'maze',
    title: '迷宫与生成',
    description: '世界的骨架。尺寸会自动取奇数，长宽可以不同；每种算法都有自己的一组参数。',
    fields: [
      {
        key: 'algorithm',
        label: '生成算法',
        type: 'select',
        options: ALGORITHM_SPECS.map((sp) => ({ value: sp.id, label: sp.label })),
      },
      { key: 'algorithmParams', label: '算法参数', type: 'algorithmParams', help: '每个算法独立保存一组参数，切换算法后仍各自保留。' },
      { key: 'width', label: '迷宫宽度', type: 'number', min: 21, max: 999, step: 2, unit: '格' },
      { key: 'height', label: '迷宫高度', type: 'number', min: 21, max: 999, step: 2, unit: '格' },
      {
        key: 'mazeBoundaryAirwall',
        label: '迷宫界域外空气墙',
        type: 'switch',
        help: '开启：最外圈由空气墙封住（出口开口处同样被堵住）；关闭：可从出入口离开迷宫界域，甚至绕外墙直接走到终点。',
      },
    ],
  },
  {
    id: 'fog',
    title: '迷雾',
    description: '迷雾拆成多个维度：三段能见距离、后段压暗、雾团浓度、闪烁与染色，互不牵连。前五项影响辨路/规则并计入指纹；雾团浓度、闪烁与染色仅影响观感，不计入。',
    fields: [
      { key: 'fogEnabled', label: '启用迷雾', type: 'switch', help: '关闭后全程能见度拉满，竞赛模式中会扣除「无险可依」的分。' },
      { key: 'fogEarlyDistance', label: '初段能见距离', type: 'slider', min: 6, max: 160, step: 1, unit: '格', help: '开局初段，薄雾蒙住远处，靠提灯辨认近处转角。', showIf: (c) => c.fogEnabled },
      { key: 'fogMidDistance', label: '中段能见距离', type: 'slider', min: 8, max: 220, step: 1, unit: '格', help: '行至中段，雾气短暂让开，能看清更长一段路。', showIf: (c) => c.fogEnabled },
      { key: 'fogLateDistance', label: '后段能见距离', type: 'slider', min: 3, max: 140, step: 1, unit: '格', help: '临近终点，视野收紧、压迫感增强。', showIf: (c) => c.fogEnabled },
      { key: 'fogDarkness', label: '后段压暗', type: 'slider', min: 0, max: 100, step: 1, unit: '%', help: '后段环境光与提灯压暗的程度。', showIf: (c) => c.fogEnabled },
      { key: 'fogMistOpacity', label: '雾团浓度', type: 'slider', min: 0, max: 100, step: 1, unit: '%', help: '飘浮在身边的半透明雾团数量与浓度。', showIf: (c) => c.fogEnabled },
      { key: 'fogPulse', label: '提灯闪烁', type: 'slider', min: 0, max: 100, step: 1, unit: '%', help: '后段提灯明暗呼吸与闪烁的幅度。', showIf: (c) => c.fogEnabled },
      { key: 'fogTint', label: '雾气染色', type: 'slider', min: 0, max: 100, step: 1, unit: '%', help: '雾气向墙色靠拢的程度：越高雾气越浓白，越低越贴近天空。', showIf: (c) => c.fogEnabled },
    ],
  },
  {
    id: 'waypoints',
    title: '路标',
    description: '在墙面上留下大写字母或八方向箭头。每个位置可抹去的次数有限。',
    fields: [
      { key: 'waypointsEnabled', label: '启用路标', type: 'switch' },
      { key: 'waypointTeleportEnabled', label: '启用路标传送', type: 'switch', help: '靠近任意路标时，可传送到内容相同的其他路标。', showIf: (c) => c.waypointsEnabled },
      { key: 'waypointEraseLimit', label: '同一位置最多抹去', type: 'slider', min: 0, max: MAX_ERASE_LIMIT, step: 1, unit: '次', help: '默认 3，最大 28。达到上限后该位置不可再标记。', showIf: (c) => c.waypointsEnabled },
    ],
  },
  {
    id: 'coop',
    title: '同行与传送',
    description: '联机对局中玩家之间的互助规则；单人对局不生效。',
    fields: [
      { key: 'playerTeleportEnabled', label: '玩家间传送', type: 'switch', help: '开启后，联机同行时可在底部「同行」面板传送到其他玩家所在位置（计入传送次数，竞赛模式会扣分）。' },
    ],
  },
  {
    id: 'pacman',
    title: '豆子与幽灵',
    description: '吃豆人玩法的专属规则，也用于自定义玩法。豆子会铺满所有可通行的空地。',
    fields: [
      { key: 'pacGhostCount', label: '幽灵数量', type: 'slider', min: 0, max: 5, step: 1, unit: '只' },
      { key: 'pacGhostStrength', label: '幽灵强度', type: 'slider', min: 1, max: 5, step: 1, help: '五档：慵懒、游荡、警觉、猎手、梦魇。' },
    ],
  },
  {
    id: 'escape',
    title: '逃亡与追猎者',
    description: '安全期结束后，每只鬼都会循着你的方向追来。',
    fields: [{ key: 'escapeGhosts', label: '鬼', type: 'ghosts' }],
  },
  {
    id: 'items',
    title: '道具目录',
    description: '可完整增删改查本世界随机生成的道具：名称、符号、颜色、类型、权重、持续时间、说明与生效效果。删除后不再刷出，权重越高越常见。',
    fields: [{ key: 'itemPool', label: '道具目录', type: 'itemPool' }],
  },
  {
    id: 'layers',
    title: '多层高塔',
    description: '每层都是独立迷宫，梯子把相邻两层连在一起。宽高参与生成并计入指纹；层内配色只影响观感。',
    fields: [
      { key: 'layerCount', label: '层数', type: 'slider', min: 2, max: 6, step: 1, unit: '层' },
      { key: 'ladderDensity', label: '梯子密度', type: 'slider', min: 0.5, max: 8, step: 0.5, unit: '/百格' },
      { key: 'layerVariation', label: '层均参差度', type: 'slider', min: 0, max: 100, step: 1, help: '越高，各层尺寸差异越大。' },
      { key: 'layers', label: '逐层配置', type: 'layers', help: '默认自动参差；可逐层固定宽高、覆盖配色。' },
    ],
  },
  {
    id: 'overlap',
    title: '重合世界',
    description: '几乎真正的多个世界在同一坐标重叠：同一份输入下发给所有世界，各自与墙/实体交互；你通常只看见当前世界。理智分九档影响能否主动切换世界、幻影出现/识破/变真/异化，以及被动切换与红染。',
    fields: [
      { key: 'overlapWorlds', label: '重合的世界', type: 'overlapWorlds', help: '每座世界独立尺寸、算法与玩法元素开关；重合元素固定开启。至少 2 座，最多 5 座。' },
      { key: 'overlapFear', label: '恐惧度', type: 'segmented', options: [1, 2, 3, 4, 5].map((n) => ({ value: n, label: `${'★'.repeat(n)}` })), help: '越高理智下降越快，也越难识破幻影。' },
      { key: 'sanityLowMin', label: '低理智下限', type: 'slider', min: 1, max: 90, step: 1, unit: '%', help: '达到此值且低于「较低理智下限」为低理智；高于 0% 且低于此值为极低理智；0% 及以下失智。默认 30%。' },
      { key: 'sanityLowerMin', label: '较低理智下限', type: 'slider', min: 2, max: 94, step: 1, unit: '%', help: '达到此值且低于「中理智下限」为较低理智；最低一档幻影在此档开始可在视野内生成并成片出现。默认 45%。' },
      { key: 'sanityMediumMin', label: '中理智下限', type: 'slider', min: 3, max: 97, step: 1, unit: '%', help: '达到此值且低于「较高理智下限」为中理智：幻影进入视野计时后可变为假真幻影，并有小概率异化为鬼。默认 60%。' },
      { key: 'sanityFairlyHighMin', label: '较高理智下限', type: 'slider', min: 4, max: 99, step: 1, unit: '%', help: '达到此值且低于「高理智下限」为较高理智：不可主动切换世界，开始出现幻影。默认 75%。' },
      { key: 'sanityHighMin', label: '高理智下限', type: 'slider', min: 5, max: 100, step: 1, unit: '%', help: '达到此值且低于 100% 为高理智（可随机切换世界）；100% 为满理智；超过 100% 为超限。默认 85%。' },
      { key: 'phantomSpawnRate', label: '幻影生成强度', type: 'slider', min: 0, max: 100, step: 1, unit: '%', help: '越高幻影生成与成片出现越频繁。' },
      { key: 'phantomRealizeDelay', label: '幻影变真延迟', type: 'slider', min: 2, max: 90, step: 0.5, unit: '秒', help: '中理智及以下：幻影进入视野后经过该时间变为可交互的假真幻影。' },
      { key: 'phantomDetectTime', label: '识破所需对准时间', type: 'slider', min: 0.5, max: 12, step: 0.1, unit: '秒', help: '准心持续对准幻影的累计时间（恐惧度越高越难）。' },
      { key: 'phantomDetectTouches', label: '识破所需触碰次数', type: 'slider', min: 1, max: 8, step: 1, unit: '次', help: '穿过/触碰幻影达到该次数后才计入发现进度。' },
      { key: 'phantomWitnessDrop', label: '目睹幻影消失理智下降', type: 'slider', min: SANITY_DROP_MIN, max: SANITY_DROP_MAX, step: 1, unit: '%', help: '伴随幻影淡出逐渐扣除的理智总量。' },
      {
        key: 'phantomSwitchMode',
        label: '切换世界时原世界幻影',
        type: 'segmented',
        options: [{ value: 'freeze', label: '冻结' }, { value: 'vanish', label: '消失' }],
        help: '主动/被动切换世界后，原世界已生成幻影的处理方式。',
      },
      { key: 'phantomMonologues', label: '随机内心独白', type: 'stringList', help: '发现幻影时随机说出其中一句。' },
      { key: 'phantomKeyLine', label: '关键独白', type: 'text', help: '说出这句后幻影开始变淡消失。' },
    ],
  },
  {
    id: 'sixdof',
    title: '六自由度适配',
    description: '视角无限制旋转、移动严格跟随摄像机；墙体仍是 1×1×1 的方块，飞得够高就能越过墙顶。',
    fields: [{ key: 'sixdofWallHeight', label: '飞行升限', type: 'slider', min: 4, max: 8, step: 0.5, unit: '格' }],
  },
  {
    id: 'infinite',
    title: '无限营造',
    description: '抵达出口后，世界会在原有基础上继续扩建下一段回廊，上一段始终保留、可随时返回。',
    fields: [{ key: 'infiniteNextCount', label: '后续扩建段数', type: 'infinite' }],
  },
]

export const VISUAL_SECTIONS: SectionMeta[] = [
  {
    id: 'visual',
    title: '视觉与视角',
    description: '画面配色、视野与视角摇晃。均经平衡评审判为个体适配/观感项，不计入指纹，随时可改并实时生效。',
    fields: [
      { key: 'fov', label: '视野 FOV', type: 'slider', min: 55, max: 115, step: 1, unit: '°' },
      { key: 'pinchFovEnabled', label: '双指缩放调整 FOV', type: 'switch', help: '在画面上双指捏合 / 张开快速缩放视野（55°–115°）；仅触屏生效，本机项、随时可改并实时生效。' },
      { key: 'viewBob', label: '视角摇晃', type: 'slider', min: 0, max: 100, step: 1, help: '0 为关闭；行走时镜头轻微起伏与侧摆，六自由度玩法中自动关闭。' },
      { key: 'wallColor', label: '墙颜色', type: 'color' },
      { key: 'skyColor', label: '天空颜色', type: 'color' },
      { key: 'floorColor', label: '地板颜色', type: 'color' },
      { key: 'blinkButtonsEnabled', label: '显示眨眼 / 闭眼 / 睁眼按钮', type: 'switch', help: '对局画面上显示三个主动眨眼按钮，纯视觉效果。' },
      { key: 'autoBlinkEnabled', label: '间隔自动眨眼', type: 'switch', help: '每隔一段时间自动眨眼一次，纯视觉效果，不影响规则与指纹。' },
      { key: 'blinkDurationMin', label: '眨眼时长下限', type: 'slider', min: BLINK_DURATION_MIN, max: 1000, step: 10, unit: '毫秒', help: '一次完整眨眼（闭合到睁开）的最短持续时间；主动切换世界也使用该时长。' },
      { key: 'blinkDurationMax', label: '眨眼时长上限', type: 'slider', min: 160, max: BLINK_DURATION_MAX, step: 10, unit: '毫秒', help: '一次完整眨眼的最长持续时间。' },
      { key: 'autoBlinkIntervalMin', label: '自动眨眼间隔下限', type: 'slider', min: AUTO_BLINK_INTERVAL_MIN, max: 120, step: 1, unit: '秒', showIf: (c) => c.autoBlinkEnabled },
      { key: 'autoBlinkIntervalMax', label: '自动眨眼间隔上限', type: 'slider', min: 2, max: AUTO_BLINK_INTERVAL_MAX, step: 1, unit: '秒', showIf: (c) => c.autoBlinkEnabled },
    ],
  },
]

export const CONTROL_SECTIONS: SectionMeta[] = [
  {
    id: 'control',
    title: '控制与疾跑',
    description: '视角灵敏度属个体适配，不计指纹、随时可改；疾跑倍率与触发方式影响机动优势，计入指纹并在对局中锁定。',
    fields: [
      { key: 'sensitivity', label: '视角灵敏度', type: 'slider', min: SENSITIVITY_MIN, max: SENSITIVITY_MAX, step: 0.05, unit: '×', help: '鼠标与触屏共用；触屏拖动额外 ×1.25。' },
      { key: 'sprintMultiplier', label: '疾跑速度倍率', type: 'slider', min: 1, max: 3, step: 0.05, unit: '×', help: '1 表示关闭疾跑。' },
      {
        key: 'sprintControl',
        label: '疾跑控制模式',
        type: 'segmented',
        options: [
          { value: 'button', label: '按钮' },
          { value: 'progressive', label: '摇杆渐进' },
          { value: 'detach', label: '摇杆离体' },
        ],
        help: '按钮：点击底部疾跑键切换（现状）。摇杆渐进：摇杆推得越深，速度由慢走渐进到疾跑。摇杆离体：把摇杆手柄推出底盘范围外、进入外侧的「疾跑球」时瞬间开启疾跑。',
        showIf: (c) => c.sprintMultiplier > 1,
      },
    ],
  },
]

export const INTERFACE_SECTIONS: SectionMeta[] = [
  {
    id: 'hud',
    title: '准心',
    description: '屏幕中心的视线参照，帮助对准墙面标记与飞行方向；不揭示地图或实体，经评审不计入「一异即分」指纹，可随时开关、实时生效。',
    fields: [
      { key: 'crosshairEnabled', label: '显示准心', type: 'switch', help: '对局中在画面中心显示一个小准心（本机显示项，不计指纹）。' },
    ],
  },
  {
    id: 'minimap',
    title: '小地图',
    description: '罗盘式只显示身边一圈，全局式显示整张地图。每种实体都可以单独决定是否显示；均影响信息优势，计入「一异即分」指纹，对局中锁定。',
    fields: [
      { key: 'minimapEnabled', label: '启用小地图', type: 'switch' },
      { key: 'minimapMode', label: '显示模式', type: 'segmented', options: [{ value: 'compass', label: '罗盘式' }, { value: 'global', label: '全局式' }], showIf: (c) => c.minimapEnabled },
      { key: 'minimapRadius', label: '罗盘半径', type: 'slider', min: 3, max: 9, step: 1, unit: '格', showIf: (c) => c.minimapEnabled && c.minimapMode === 'compass' },
      { key: 'minimapExploredOnly', label: '全局式仅显示已探索', type: 'switch', help: '未探索区域以迷雾覆盖。', showIf: (c) => c.minimapEnabled && c.minimapMode === 'global' },
      { key: 'minimapShowBeans', label: '显示豆子', type: 'switch', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowItems', label: '显示道具', type: 'switch', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowGhosts', label: '显示幽灵', type: 'switch', help: '吃豆人玩法与自定义玩法中的巡逻幽灵。', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowChasers', label: '显示追猎者', type: 'switch', help: '逃亡玩法与自定义玩法中苏醒后的鬼。', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowLadders', label: '显示梯子', type: 'switch', help: '多层高塔中连接相邻两层的梯子位置。', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowPlayers', label: '显示其他玩家', type: 'switch', help: '联机同行者的位置。', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowPrevious', label: '显示上一段地图', type: 'switch', help: '无限世界中，在小地图上保留上一段已建好的迷宫缩略图。', showIf: (c) => c.minimapEnabled },
      { key: 'minimapShowWaypoints', label: '显示路标', type: 'switch', showIf: (c) => c.minimapEnabled && c.waypointsEnabled },
      { key: 'minimapTeleportEnabled', label: '允许地图传送', type: 'switch', help: '罗盘式可传送至半径内任意一点；全局式可传送至全局内任意一点。点击地图即可。', showIf: (c) => c.minimapEnabled },
    ],
  },
]

export const CONFIG_SECTIONS: SectionMeta[] = [...WORLD_SECTIONS, ...VISUAL_SECTIONS, ...CONTROL_SECTIONS, ...INTERFACE_SECTIONS]

export const SECTION_MAP: Record<string, SectionMeta> = Object.fromEntries(CONFIG_SECTIONS.map((s) => [s.id, s]))

/** 某个玩法下世界配置可见的区块（视觉 / 控制 / 界面属于玩家配置，在设置页单独展示） */
export function visibleSectionIds(mode: ModeId, cfg: MazeConfig): string[] {
  const ids = ['maze', 'fog', 'waypoints', 'coop']
  const overlapOn = mode === 'overlap' || (mode === 'custom' && cfg.custom.overlap)
  const worldHasItems = overlapOn && cfg.overlapWorlds.some((w) => w.elements.items)
  switch (mode) {
    case 'pacman':
      ids.push('pacman')
      break
    case 'escape':
      ids.push('escape')
      break
    case 'items':
      ids.push('items')
      break
    case 'layers':
      ids.push('layers')
      break
    case 'overlap':
      ids.push('overlap')
      if (worldHasItems) ids.push('items')
      break
    case 'sixdof':
      ids.push('sixdof')
      break
    case 'infinite':
      ids.push('infinite')
      break
    case 'custom': {
      ids.unshift('custom')
      if (cfg.custom.beans || cfg.custom.pacGhosts) ids.push('pacman')
      if (cfg.custom.chasers) ids.push('escape')
      if (cfg.custom.items || worldHasItems) ids.push('items')
      if (cfg.custom.vertical === 'layers') ids.push('layers')
      if (cfg.custom.vertical === 'sixdof') ids.push('sixdof')
      if (cfg.custom.overlap) ids.push('overlap')
      if (cfg.custom.infinite) ids.push('infinite')
      break
    }
  }
  return ids
}

export interface SummaryStat {
  label: string
  value: string
}

export function summaryStats(mode: ModeId, cfg: WorldConfig): SummaryStat[] {
  const f = featuresFor(mode, cfg)
  const out: SummaryStat[] = []
  if (f.layers && mode === 'layers') {
    out.push({ label: '规模', value: `${cfg.layerCount} 层 · ${cfg.layers?.[0]?.width ?? cfg.width}×${cfg.layers?.[0]?.height ?? cfg.height} 起` })
  } else {
    out.push({ label: '规模', value: `${cfg.width} × ${cfg.height}` })
  }
  out.push({ label: '生成', value: ALGORITHM_LABELS[cfg.algorithm] ?? cfg.algorithm })
  out.push({
    label: '迷雾',
    value: !cfg.fogEnabled ? '关闭' : `${cfg.fogEarlyDistance}/${cfg.fogMidDistance}/${cfg.fogLateDistance} 格`,
  })
  if (f.layers) out.push({ label: '层数', value: `${cfg.layerCount} 层` })
  if (f.overlap) {
    const names = cfg.overlapWorlds.map((w) => w.name).join(' / ')
    out.push({ label: '重合', value: `${cfg.overlapWorlds.length} 座 · ${names}` })
  }
  if (f.beans) out.push({ label: '豆子', value: '大量' })
  if (f.pacGhosts) out.push({ label: '幽灵', value: `${cfg.pacGhostCount} 只 · ${GHOST_STRENGTH_LABELS[cfg.pacGhostStrength - 1]}` })
  if (f.chasers) out.push({ label: '追猎者', value: `${cfg.escapeGhosts.length} 只` })
  if (f.items) out.push({ label: '道具', value: `${cfg.itemPool.length} 种随机` })
  if (f.sixDof) out.push({ label: '飞行升限', value: `${cfg.sixdofWallHeight.toFixed(1)} 格` })
  if (f.infinite) out.push({ label: '扩建', value: cfg.infiniteNextCount === -1 ? '无限' : `${cfg.infiniteNextCount} 段后续` })
  if (cfg.playerTeleportEnabled) out.push({ label: '玩家间传送', value: '开启' })
  if (mode === 'custom') out.push({ label: '元素', value: customFeatureLabels(cfg.custom).join(' + ') || '纯迷宫' })
  return out
}

export function customFeatureLabels(c: CustomFeatures): string[] {
  const out: string[] = []
  if (c.beans) out.push('豆子')
  if (c.pacGhosts) out.push('幽灵')
  if (c.chasers) out.push('鬼')
  if (c.items) out.push('道具')
  if (c.vertical === 'layers') out.push('多层')
  if (c.vertical === 'sixdof') out.push('六自由度')
  if (c.overlap) out.push('重合')
  if (c.infinite) out.push('无限')
  return out
}

export function configDigest(cfg: MazeConfig): string {
  const algo = (ALGORITHM_LABELS[cfg.algorithm] ?? cfg.algorithm).split(' ')[0]
  const fog = cfg.fogEnabled ? `迷雾 ${cfg.fogLateDistance}格` : '无雾'
  return `${cfg.width}×${cfg.height} · ${algo} · ${fog}`
}

export function validateWorldImport(raw: unknown): { ok: true; data: { name: string; description?: string; mode: ModeId; config: WorldConfig; plugins?: unknown[]; icon?: string } } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object') return { ok: false, error: '文件内容不是有效的 JSON 对象' }
  const obj = raw as Record<string, unknown>
  const body = (obj.format === 'maze-world' && obj.world && typeof obj.world === 'object' ? obj.world : obj) as Record<string, unknown>
  if (typeof body.mode !== 'string' || !(MODE_ORDER as string[]).includes(body.mode)) {
    return { ok: false, error: '缺少合法的玩法类型（mode）' }
  }
  const cfg = body.config
  if (!cfg || typeof cfg !== 'object') return { ok: false, error: '缺少世界配置（config）' }
  // 兼容旧版导出（整份大配置）：只取其中的世界配置字段，视觉/控制/界面忽略
  const finalized = finalizeWorldConfig(cfg as Partial<WorldConfig>)
  return {
    ok: true,
    data: {
      name: typeof body.name === 'string' && body.name.trim() ? body.name.trim().slice(0, 40) : '导入的世界',
      description: typeof body.description === 'string' ? body.description.slice(0, 160) : '',
      mode: body.mode as ModeId,
      config: finalized,
      plugins: Array.isArray(body.plugins) ? (body.plugins as unknown[]) : undefined,
      icon: typeof body.icon === 'string' ? body.icon : undefined,
    },
  }
}
