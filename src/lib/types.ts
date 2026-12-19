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

export interface MazeConfig {
  width: number
  height: number
  algorithm: AlgorithmId
  /** 每种生成算法各自的一组参数（未启用的算法也保存默认值） */
  algorithmParams: AlgorithmParamsMap
  /** 迷雾：正式拆分为多个维度（开关 / 三段能见度 / 压暗 / 雾团 / 闪烁 / 染色） */
  fogEnabled: boolean
  fogEarlyDistance: number
  fogMidDistance: number
  fogLateDistance: number
  fogDarkness: number
  fogMistOpacity: number
  fogPulse: number
  fogTint: number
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
  wallColor: string
  skyColor: string
  floorColor: string
  viewBob: number
  fov: number
  sprintMultiplier: number
  /** 疾跑控制模式：按钮（现状）/ 摇杆渐进 / 摇杆离体 */
  sprintControl: SprintControl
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

export type ConfigOverrides = Partial<MazeConfig>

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
  config: ConfigOverrides
  plugins?: WorldPlugin[]
}

export interface UISettings {
  backgroundSpeed: number
  backgroundDirection: 1 | -1
  backgroundPaused: boolean
  backgroundZoom: number
  nickname: string
  serverUrl: string
  sensitivity: number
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
