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

/**
 * 世界配置：只看这个世界本身——生成、迷雾、玩法元素与规则。
 * 归属只表示存储与编辑位置；是否计入「一异即分」由 balance.ts 的平衡度评审决定。
 */
export interface WorldConfig {
  width: number
  height: number
  algorithm: AlgorithmId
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
  overlapStrandCount: number
  overlapFear: number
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
