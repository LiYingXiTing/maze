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
export type AlgorithmId = 'dfs' | 'prim' | 'kruskal'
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
  fogStrength: number
  minimapEnabled: boolean
  minimapMode: MinimapMode
  minimapRadius: number
  minimapShowEntities: boolean
  minimapExploredOnly: boolean
  minimapShowWaypoints: boolean
  minimapTeleportEnabled: boolean
  wallColor: string
  skyColor: string
  floorColor: string
  viewBob: number
  fov: number
  sprintMultiplier: number
  waypointsEnabled: boolean
  waypointTeleportEnabled: boolean
  waypointEraseLimit: number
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
