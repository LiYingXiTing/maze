import type { ItemSpec } from './items'

export type ModeId =
  | 'basic'
  | 'pacman'
  | 'escape'
  | 'items'
  | 'layers'
  | 'overlap'
  | 'sixdof'
  | 'infinite'
  | 'custom'

export type SessionMode = 'casual' | 'time' | 'contest'
export type AlgorithmId =
  | 'dfs'
  | 'prim'
  | 'kruskal'
  | 'growingTree'
  | 'huntAndKill'
  | 'aldousBroder'
  | 'wilson'
  | 'eller'
  | 'recursiveDivision'
  | 'braided'
export type SprintControl = 'button' | 'progressive' | 'detach'
export type AlgorithmParamsMap = Record<AlgorithmId, Record<string, number>>
export type MinimapMode = 'compass' | 'global'
export type VerticalMode = 'none' | 'layers' | 'sixdof'
export type SpawnKind = 'start' | 'random'

export interface LayerSpec {
  width: number
  height: number
  wallColor?: string
  floorColor?: string
  skyColor?: string
}

export interface GhostSpec {
  strength: number
  spawn: SpawnKind
}

export interface CustomFeatures {
  beans: boolean
  pacGhosts: boolean
  chasers: boolean
  items: boolean
  vertical: VerticalMode
  overlap: boolean
  infinite: boolean
}

/** 重合世界中某一个世界的玩法元素开关（世界间各自独立；重合元素在该世界固定开启） */
export interface OverlapWorldElements {
  beans: boolean
  pacGhosts: boolean
  chasers: boolean
  items: boolean
  vertical: VerticalMode
  infinite: boolean
}

/** 重合世界中的单座世界规格：独立生成、独立配置玩法元素，但与其他世界共享同一个玩家输入 */
export interface OverlapWorldSpec {
  id: string
  name: string
  width: number
  height: number
  algorithm: AlgorithmId
  elements: OverlapWorldElements
}

/** 切换世界时，原世界遗留幻影的处理方式 */
export type PhantomSwitchMode = 'freeze' | 'vanish'

export type SanityTier =
  | 'overlimit'
  | 'full'
  | 'high'
  | 'fairlyHigh'
  | 'medium'
  | 'lower'
  | 'low'
  | 'veryLow'
  | 'insane'

/**
 * 世界配置：只看这个世界本身——生成、迷雾、玩法元素与规则。
 * 归属只表示存储与编辑位置；是否计入「一异即分」由 balance.ts 的平衡度评审决定。
 */
export interface WorldConfig {
  width: number
  height: number
  algorithm: AlgorithmId
  /** 启用时迷宫最外圈有空气墙，无法离开界域；关闭后可从出入口开口离开迷宫并绕到终点 */
  mazeBoundaryAirwall: boolean
  /** 每种生成算法各自的一组参数（未启用的算法也保存默认值） */
  algorithmParams: AlgorithmParamsMap
  /** 迷雾：环境与规则维度（开关 / 三段能见度 / 压暗 / 雾团 / 闪烁 / 染色） */
  fogEnabled: boolean
  fogEarlyDistance: number
  fogMidDistance: number
  fogLateDistance: number
  fogDarkness: number
  fogMistOpacity: number
  fogPulse: number
  fogTint: number
  waypointsEnabled: boolean
  waypointTeleportEnabled: boolean
  waypointEraseLimit: number
  /** 联机时允许玩家之间相互传送 */
  playerTeleportEnabled: boolean
  pacGhostCount: number
  pacGhostStrength: number
  escapeGhosts: GhostSpec[]
  layerCount: number
  ladderDensity: number
  layerVariation: number
  layers: LayerSpec[] | null
  /** 道具玩法（及自定义/重合世界中启用道具的世界）使用的可增删改查道具目录 */
  itemPool: ItemSpec[]
  /** 重合世界：参与重合的多个世界（至少 2 座），每座世界独立配置尺寸/算法/玩法元素 */
  overlapWorlds: OverlapWorldSpec[]
  /** 重合世界恐惧值（1–5）：理智下降越快，且越难识破幻影 */
  overlapFear: number
  /** 理智分档阈值：极低上限 / 低下限 / 较低下限 / 中下限 / 较高下限（默认 30/45/60/75/85） */
  sanityLowMin: number
  sanityLowerMin: number
  sanityMediumMin: number
  sanityFairlyHighMin: number
  sanityHighMin: number
  /** 幻影生成强度（0–100） */
  phantomSpawnRate: number
  /** 「中」理智起：幻影被看到后变为可交互假真幻影的延迟（秒） */
  phantomRealizeDelay: number
  /** 识破幻影所需的准心累计对准秒数 */
  phantomDetectTime: number
  /** 识破幻影所需触碰/穿过次数 */
  phantomDetectTouches: number
  /** 目睹幻影消失时理智总下降量（18–26） */
  phantomWitnessDrop: number
  /** 玩家发现幻影时随机出现的内心独白 */
  phantomMonologues: string[]
  /** 最关键的一句独白（说出后幻影淡出消失） */
  phantomKeyLine: string
  /** 切换世界时原世界的幻影「冻结」或「消失」 */
  phantomSwitchMode: PhantomSwitchMode
  /** 六自由度最高飞行高度（墙始终为 1×1×1 正方体）；沿用了旧的字段名以兼容既有存档 */
  sixdofWallHeight: number
  /** -1 表示无限 */
  infiniteNextCount: number
  custom: CustomFeatures
}

/** 视觉配置：画面呈现，独立于世界保存；评审均为个体适配/观感项，不计入指纹、可随时调整 */
export interface VisualConfig {
  wallColor: string
  skyColor: string
  floorColor: string
  viewBob: number
  fov: number
  /** 触屏双指捏合 / 张开快速调整 FOV（55°–115°） */
  pinchFovEnabled: boolean
  /** 画面显示主动「眨眼 / 闭眼 / 睁眼」按钮（纯视觉效果） */
  blinkButtonsEnabled: boolean
  /** 每隔一段时间自动眨眼（纯视觉效果） */
  autoBlinkEnabled: boolean
  /** 一次眨眼（闭→睁）总持续时间下限 / 上限（毫秒）；主动切换世界也使用同一时长 */
  blinkDurationMin: number
  blinkDurationMax: number
  /** 自动眨眼间隔下限 / 上限（秒） */
  autoBlinkIntervalMin: number
  autoBlinkIntervalMax: number
}

/** 控制配置：视角手感与疾跑控制（灵敏度不计指纹；疾跑倍率与触发方式计入指纹） */
export interface ControlConfig {
  /** 视角灵敏度倍率（基准 ×1.00） */
  sensitivity: number
  sprintMultiplier: number
  /** 疾跑控制模式：按钮（现状）/ 摇杆渐进 / 摇杆离体 */
  sprintControl: SprintControl
}

/** 界面配置：小地图与 HUD 辅助显示；小地图各项影响信息优势（计入指纹并在对局中锁定），准心为不计指纹的本机参照 */
export interface InterfaceConfig {
  /** 屏幕中心显示准心 */
  crosshairEnabled: boolean
  minimapEnabled: boolean
  minimapMode: MinimapMode
  minimapRadius: number
  minimapShowBeans: boolean
  minimapShowItems: boolean
  minimapShowGhosts: boolean
  minimapShowChasers: boolean
  minimapShowLadders: boolean
  minimapShowPlayers: boolean
  minimapShowPrevious: boolean
  minimapExploredOnly: boolean
  minimapShowWaypoints: boolean
  minimapTeleportEnabled: boolean
}

/** 非世界配置（玩家本机）：视觉 + 控制 + 界面，游戏内外都可随时修改 */
export interface PlayerSettings {
  visual: VisualConfig
  control: ControlConfig
  interface: InterfaceConfig
}

/** 引擎与配置表单使用的合并视图（世界配置 + 玩家配置） */
export interface MazeConfig extends WorldConfig, VisualConfig, ControlConfig, InterfaceConfig {}

export type DeepPartial<T> = {
  [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K]
}

export interface WorldPlugin {
  id: string
  name: string
  description?: string
  code: string
  enabled: boolean
}

export interface World {
  id: string
  name: string
  description: string
  icon: string
  createdAt: number
  updatedAt: number
  mode: ModeId
  /** 世界只保存自己的世界配置 */
  config: WorldConfig
  plugins?: WorldPlugin[]
}

/** 界面主题偏好：跟随系统 / 固定白天 / 固定黑夜 / 跟随现实时间 */
export type ThemePreference = 'system' | 'light' | 'dark' | 'time'

export interface UISettings {
  theme: ThemePreference
  backgroundSpeed: number
  backgroundDirection: 1 | -1
  backgroundPaused: boolean
  backgroundZoom: number
  nickname: string
  serverUrl: string
}

export interface ScoreLine {
  label: string
  detail?: string
  points: number
  kind?: 'base' | 'bonus' | 'penalty' | 'multiplier' | 'plugin'
}

export interface ScoreBreakdown {
  total: number
  lines: ScoreLine[]
}

export interface RunStats {
  steps: number
  parSteps: number
  beansEaten: number
  beansTotal: number
  livesLeft: number
  treasure: number
  miscPickups: number
  armorLeft: number
  pickaxeBreaks: number
  sanityLeft: number
  resonances: number
  stageBonus: number
  stagesCleared: number
  teleports: number
  layersCount: number
  sixDof: boolean
  overlap: boolean
  /** 重合世界中其他非真玩家世界的胜利 / 失败次数与结算加减分（仅结算时呈现） */
  overlapWorldsWon?: number
  overlapWorldsLost?: number
  overlapBonus?: number
  timeMs: number
  finished: boolean
  difficulty?: number
}

export interface GameRun {
  id: string
  worldId: string
  worldName: string
  mode: ModeId
  sessionMode: SessionMode
  fingerprint: string
  config: MazeConfig
  seed: number
  status: 'finished' | 'failed'
  reason?: string
  timeMs: number
  score?: number
  breakdown?: ScoreBreakdown
  stats?: RunStats
  playedAt: number
  players?: number
  stage?: number
}

export interface GameStartPayload {
  worldId: string
  worldName: string
  mode: ModeId
  sessionMode: SessionMode
  config: MazeConfig
  seed: number
  players?: number
  roomCode?: string
  plugins?: WorldPlugin[]
}
