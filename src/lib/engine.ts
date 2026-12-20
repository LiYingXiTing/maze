import * as THREE from 'three'
import type {
  GameStartPayload,
  LayerSpec,
  MazeConfig,
  RunStats,
  ScoreBreakdown,
  ScoreLine,
  WorldPlugin,
} from './types'
import { clamp, lerp, smoothstep, makeRng, hashString, mixHex, uid } from './utils'
import {
  type MazeData,
  type LadderInfo,
  type WallFace,
  generateMaze,
  reopenMaze,
  isWall,
  resolveCircle,
  pickCells,
  collectOpenCells,
  nearestOpenCell,
  buildOverlapField,
  overlapWallAt,
  materializeOverlap,
  tracePath,
  type OverlapField,
} from './maze'
import {
  clampSensitivity,
  deriveLayers,
  emptyStats,
  estimateParSteps,
  featuresFor,
  fogSeverity,
  localPlayerFieldsOf,
  maxChasersFor,
  scoreState,
  totalStages,
  type Features,
} from './config'
import { ITEM_DEFS, randomItemId, type ItemId, ITEM_LIST } from './items'
import { compilePlugins, type CompiledPlugin, type PluginLive } from './plugins'

/* ------------------------------------------------------------------ */
/*  public types                                                       */
/* ------------------------------------------------------------------ */

export interface EngineCallbacks {
  onState: (s: EngineSnapshot) => void
  onFinish: (r: EngineResult) => void
  onEvent: (e: EngineEvent) => void
  onAction: (a: EngineAction) => void
  /** 触屏双指捏合调整 FOV 时通知上层，把新的 fov 写入玩家视觉配置 */
  onFovChange?: (fov: number) => void
}

export type EngineAction = 'pause' | 'mark' | 'waypointTeleport' | 'teleFixed'

export type EngineEvent =
  | { type: 'toast'; message: string; tone?: 'default' | 'success' | 'warning' | 'danger' | 'plugin' }
  | { type: 'glitch' }
  | { type: 'net'; payload: Record<string, unknown> }
  | { type: 'layer'; layer: number }
  | { type: 'stage'; stage: number }

export interface MapMark {
  key: string
  wx: number
  wz: number
  nx: number
  nz: number
  symbol: string
  layer: number
  openX: number
  openZ: number
  erases: number
}

export interface MapEntity {
  type: 'bean' | 'item' | 'ghost' | 'chaser' | 'ladder' | 'player'
  x: number
  z: number
  color: string
  symbol?: string
}

export interface PreviousMapInfo {
  w: number
  h: number
  grid: Uint8Array
  visited: Uint8Array
  start: [number, number]
  exit: [number, number]
}

export interface MapSnapshot {
  w: number
  h: number
  grid: Uint8Array
  visited: Uint8Array
  marks: MapMark[]
  entities: MapEntity[]
  player: { x: number; z: number; dirX: number; dirZ: number }
  start: [number, number]
  exit: [number, number]
  /** 无限世界：上一段已建成的地图（用于小地图展示） */
  previous: PreviousMapInfo | null
}

export interface EffectView {
  id: string
  name: string
  symbol: string
  color: string
  kind: string
  remaining: number
  duration: number
}

export interface OverlapView {
  sanity: number
  dominant: number
  active: number
  total: number
  affinity: number[]
  echoCount: number
  sinceNew: number
}

export interface EngineSnapshot {
  started: boolean
  paused: boolean
  timeMs: number
  progress: number
  layerIndex: number
  layerCount: number
  stage: number
  totalStages: number
  layers: { width: number; height: number; index: number }[]
  nearLadder: LadderView | null
  stats: RunStats
  liveScore: ScoreBreakdown
  effects: EffectView[]
  armor: number
  pickaxes: number
  marksCount: number
  nearWaypoint: MapMark | null
  aimedWall: WallFace | null
  /** 当前对准墙面上已有的路标（若有） */
  aimedMark: MapMark | null
  /** 当前对准墙面已被抹去的次数 */
  aimedErased: number
  graceRemaining: number
  anyChaser: boolean
  anyPac: boolean
  overlap: OverlapView | null
  fog: { phase: number; strength: number; darkness: number; near: number; far: number }
  map: MapSnapshot
  remoteCount: number
  /** 联机同行者列表（用于玩家间传送面板） */
  remotes: { id: string; name: string; x: number; z: number; layer: number; stage: number }[]
  /** 无限世界：是否可返回上一段 */
  canReturnPrev: boolean
  status: 'playing' | 'finished' | 'failed'
  focusWall: WallFace | null
}

export interface EngineResult {
  success: boolean
  reason?: string
  timeMs: number
  stats: RunStats
  score: number
  breakdown: ScoreBreakdown
}

export interface LadderView {
  x: number
  z: number
  toLayer: number
  tx: number
  tz: number
  dir: 'up' | 'down'
}

export interface RemotePlayerInfo {
  id: string
  name: string
  x: number
  z: number
  y?: number
  layer: number
  stage?: number
  yaw?: number
  quat?: [number, number, number, number]
}

export interface NetState {
  x: number
  z: number
  y: number
  layer: number
  stage: number
  yaw: number
  quat?: [number, number, number, number]
}

export interface EngineOptions {
  canvas: HTMLCanvasElement
  payload: GameStartPayload
  callbacks: EngineCallbacks
  sensitivity?: number
  sendNetState?: (s: NetState) => void
}

/* ------------------------------------------------------------------ */
/*  internal types                                                     */
/* ------------------------------------------------------------------ */

interface BeanEntity {
  id: string
  x: number
  z: number
  layer: number
  eaten: boolean
  mesh: THREE.Mesh
  halo?: THREE.Sprite
  phase: number
}

interface ItemEntity {
  id: string
  x: number
  z: number
  layer: number
  itemId: ItemId
  taken: boolean
  sprite: THREE.Sprite
  ring: THREE.Mesh
  phase: number
}

interface ActiveEffect {
  id: string
  name: string
  symbol: string
  color: string
  kind: string
  remaining: number
  duration: number
}

interface StageLayer {
  index: number
  spec: LayerSpec
  field: OverlapField | null
  cache: (MazeData | null)[]
  visited: Uint8Array
  explored: Uint8Array
  ladders: LadderInfo[]
  beans: BeanEntity[]
  items: ItemEntity[]
  /** 空格索引 → 豆子（满铺后用于 O(1) 拾取判定） */
  beanAt?: Map<number, BeanEntity>
}

interface Chaser {
  id: string
  cx: number
  cz: number
  nx: number
  nz: number
  pcx: number
  pcz: number
  prog: number
  prevCx: number
  prevCz: number
  x: number
  z: number
  strength: number
  spawn: 'start' | 'random'
  scatter: number
  seed: number
  group: THREE.Group
}

interface PacGhost {
  id: string
  cx: number
  cz: number
  nx: number
  nz: number
  pcx: number
  pcz: number
  prog: number
  prevCx: number
  prevCz: number
  x: number
  z: number
  color: string
  strength: number
  scatter: number
  seed: number
  group: THREE.Group
}

interface RemoteAvatar {
  group: THREE.Group
  name: string
}

const CHUNK = 16
const CHUNK_RADIUS = 5
/** 行走速度参考 v0.5.1：SPEED 6.0 / CELL 4 = 1.5 格/秒 */
const BASE_SPEED = 1.5
/** 玩家碰撞半径参考 v0.5.1：0.55 / CELL 4 = 0.1375 格 */
const PLAYER_RADIUS = 0.1375
/** 每个墙格都是 1×1×1 的正方体，竖向尺寸与水平格宽一致 */
const WALL_HEIGHT = 1.0
/** 旧版世界以 3 格高为基准，人物/道具/传送门的竖向尺寸按此比例折算，保证比例协调 */
const VERT = WALL_HEIGHT / 3
const EYE_HEIGHT = 1.62 * VERT
/** 触屏拖动视角相对鼠标的倍率（参考 v0.5.1 的触屏 ×1.2 加成） */
const TOUCH_LOOK_SCALE = 1.25
const pinchIdMatch = (pinch: { a: number; b: number }, id: number) => pinch.a === id || pinch.b === id
const SIXDOF_MIN_Y = 0.34
const ARROW_SYMBOLS = ['↑', '↗', '→', '↘', '↓', '↙', '←', '↖']
export const MARK_SYMBOLS = [...'ABCDEFGHIJKLMNOPQRSTUVWXYZ', ...ARROW_SYMBOLS]

const PAC_COLORS = ['#ff6b6b', '#ff9fb2', '#7dd3fc', '#fb923c', '#c084fc']

/* ------------------------------------------------------------------ */
/*  texture helpers                                                    */
/* ------------------------------------------------------------------ */

function makeCanvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d')!
  draw(ctx)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = 4
  return tex
}

function makeWallTexture() {
  const tex = makeCanvasTexture(128, 128, (ctx) => {
    const rng = makeRng(1337)
    ctx.fillStyle = '#e9e9e9'
    ctx.fillRect(0, 0, 128, 128)
    // 细腻的石材颗粒与水平沉积纹理
    for (let i = 0; i < 1400; i++) {
      const x = rng() * 128
      const y = rng() * 128
      const v = 210 + Math.floor(rng() * 44)
      ctx.fillStyle = `rgba(${v},${v},${v},${0.16 + rng() * 0.22})`
      ctx.fillRect(x, y, 1 + rng() * 2, 1 + rng() * 1.5)
    }
    for (let y = 14; y < 128; y += 28 + Math.floor(rng() * 8)) {
      ctx.strokeStyle = 'rgba(70,70,70,0.12)'
      ctx.lineWidth = 1
      ctx.beginPath()
      ctx.moveTo(0, y + rng() * 3)
      ctx.bezierCurveTo(40, y - 2, 90, y + 4, 128, y)
      ctx.stroke()
    }
    // 垂直的微裂痕
    for (let i = 0; i < 4; i++) {
      ctx.strokeStyle = 'rgba(60,60,60,0.10)'
      ctx.lineWidth = 1
      const x = 12 + rng() * 104
      ctx.beginPath()
      ctx.moveTo(x, rng() * 30)
      ctx.lineTo(x + (rng() - 0.5) * 10, 40 + rng() * 60)
      ctx.stroke()
    }
  })
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeFloorTexture() {
  const tex = makeCanvasTexture(256, 256, (ctx) => {
    const rng = makeRng(7331)
    ctx.fillStyle = '#ececec'
    ctx.fillRect(0, 0, 256, 256)
    // 2x2 地砖
    const n = 32
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const v = 228 + Math.floor(rng() * 24)
        ctx.fillStyle = `rgb(${v},${v},${v})`
        ctx.fillRect(i * 8, j * 8, 8, 8)
      }
    }
    ctx.strokeStyle = 'rgba(40,40,40,0.42)'
    ctx.lineWidth = 3
    ctx.strokeRect(0, 0, 256, 256)
    ctx.beginPath(); ctx.moveTo(128, 0); ctx.lineTo(128, 256); ctx.moveTo(0, 128); ctx.lineTo(256, 128); ctx.stroke()
    ctx.strokeStyle = 'rgba(40,40,40,0.14)'
    ctx.lineWidth = 1.5
    ctx.strokeRect(6, 6, 244, 244)
    // 轻微磨损
    for (let i = 0; i < 26; i++) {
      ctx.strokeStyle = `rgba(30,30,30,${0.04 + rng() * 0.06})`
      ctx.lineWidth = 0.8 + rng()
      const x = rng() * 256, y = rng() * 256
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (rng() - 0.5) * 42, y + (rng() - 0.5) * 18); ctx.stroke()
    }
  })
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function makeRadialTexture(inner: string, outer = 'rgba(0,0,0,0)') {
  return makeCanvasTexture(96, 96, (ctx) => {
    const g = ctx.createRadialGradient(48, 48, 0, 48, 48, 48)
    g.addColorStop(0, inner)
    g.addColorStop(0.45, inner.replace(/[\d.]+\)$/, '0.35)'))
    g.addColorStop(1, outer)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 96, 96)
  })
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rr, y)
  ctx.arcTo(x + w, y, x + w, y + h, rr)
  ctx.arcTo(x + w, y + h, x, y + h, rr)
  ctx.arcTo(x, y + h, x, y, rr)
  ctx.arcTo(x, y, x + w, y, rr)
  ctx.closePath()
}

function drawArrowGlyph(ctx: CanvasRenderingContext2D, symbol: string, cx: number, cy: number, size: number, color: string) {
  const map: Record<string, [number, number]> = {
    '↑': [0, -1], '↗': [1, -1], '→': [1, 0], '↘': [1, 1],
    '↓': [0, 1], '↙': [-1, 1], '←': [-1, 0], '↖': [-1, -1],
  }
  const [dx, dy] = map[symbol] ?? [0, -1]
  const len = Math.hypot(dx, dy)
  const ux = dx / len, uy = dy / len
  const px = -uy, py = ux
  const tailX = cx - ux * size * 0.42, tailY = cy - uy * size * 0.42
  const tipX = cx + ux * size * 0.5, tipY = cy + uy * size * 0.5
  ctx.strokeStyle = color
  ctx.fillStyle = color
  ctx.lineWidth = size * 0.13
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  ctx.beginPath()
  ctx.moveTo(tailX, tailY)
  ctx.lineTo(tipX - ux * size * 0.08, tipY - uy * size * 0.08)
  ctx.stroke()
  ctx.beginPath()
  ctx.moveTo(tipX, tipY)
  ctx.lineTo(tipX - ux * size * 0.36 + px * size * 0.28, tipY - uy * size * 0.36 + py * size * 0.28)
  ctx.lineTo(tipX - ux * size * 0.36 - px * size * 0.28, tipY - uy * size * 0.36 - py * size * 0.28)
  ctx.closePath()
  ctx.fill()
}

function makeMarkTexture(symbol: string) {
  const tex = makeCanvasTexture(192, 240, (ctx) => {
    ctx.clearRect(0, 0, 192, 240)
    ctx.shadowColor = 'rgba(0,0,0,0.45)'
    ctx.shadowBlur = 16
    roundRect(ctx, 16, 16, 160, 208, 26)
    ctx.fillStyle = 'rgba(12,12,15,0.92)'
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.lineWidth = 7
    ctx.strokeStyle = '#f2a65a'
    roundRect(ctx, 16, 16, 160, 208, 26)
    ctx.stroke()
    if (ARROW_SYMBOLS.includes(symbol)) {
      drawArrowGlyph(ctx, symbol, 96, 120, 132, '#fff6e8')
    } else {
      ctx.fillStyle = '#fff6e8'
      ctx.font = '700 132px "Geist Variable", "Helvetica Neue", Arial, sans-serif'
      ctx.textAlign = 'center'
      ctx.textBaseline = 'middle'
      ctx.fillText(symbol, 96, 126)
    }
    // 顶部小孔装饰
    ctx.fillStyle = '#f2a65a'
    ctx.beginPath()
    ctx.arc(96, 40, 6, 0, Math.PI * 2)
    ctx.fill()
  })
  tex.anisotropy = 8
  return tex
}

function makeItemTexture(def: { symbol: string; color: string }) {
  const tex = makeCanvasTexture(160, 160, (ctx) => {
    ctx.clearRect(0, 0, 160, 160)
    // 外发光
    const glow = ctx.createRadialGradient(80, 80, 20, 80, 80, 78)
    glow.addColorStop(0, def.color + '88')
    glow.addColorStop(1, def.color + '00')
    ctx.fillStyle = glow
    ctx.beginPath(); ctx.arc(80, 80, 78, 0, Math.PI * 2); ctx.fill()
    // 底板
    ctx.shadowColor = def.color
    ctx.shadowBlur = 18
    roundRect(ctx, 32, 32, 96, 96, 26)
    ctx.fillStyle = '#111216'
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.lineWidth = 6
    ctx.strokeStyle = def.color
    roundRect(ctx, 32, 32, 96, 96, 26)
    ctx.stroke()
    ctx.fillStyle = '#fff8ec'
    ctx.font = '700 56px "Noto Sans CJK SC", "Geist Variable", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText(def.symbol, 80, 83)
  })
  tex.anisotropy = 4
  return tex
}

function makeNameTexture(name: string, color = '#ffffff') {
  return makeCanvasTexture(256, 64, (ctx) => {
    ctx.clearRect(0, 0, 256, 64)
    roundRect(ctx, 28, 12, 200, 40, 20)
    ctx.fillStyle = 'rgba(8,9,12,0.78)'
    ctx.fill()
    ctx.fillStyle = color
    ctx.font = '600 26px "Noto Sans CJK SC", "Geist Variable", sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    const short = name.length > 9 ? name.slice(0, 8) + '…' : name
    ctx.fillText(short, 128, 33)
  })
}

function makePortalTexture() {
  return makeCanvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 64)
    g.addColorStop(0, 'rgba(255,244,214,0.95)')
    g.addColorStop(0.25, 'rgba(255,178,92,0.65)')
    g.addColorStop(0.6, 'rgba(255,140,60,0.18)')
    g.addColorStop(1, 'rgba(255,140,60,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 128, 128)
  })
}

/* ------------------------------------------------------------------ */
/*  engine                                                             */
/* ------------------------------------------------------------------ */

export class MazeEngine {
  readonly cfg: MazeConfig
  readonly features: Features
  readonly callbacks: EngineCallbacks
  readonly mode: GameStartPayload['mode']
  readonly sessionMode: GameStartPayload['sessionMode']
  readonly payload: GameStartPayload
  private canvas: HTMLCanvasElement
  private renderer: THREE.WebGLRenderer
  private scene: THREE.Scene
  private camera: THREE.PerspectiveCamera
  private sensitivity: number
  private sendNetState?: (s: NetState) => void

  /* --- lifecycle --- */
  private raf = 0
  private lastFrame = 0
  private lastSnapshotAt = 0
  private disposed = false
  started = false
  paused = false
  modalPaused = false
  private finished = false
  private status: 'playing' | 'finished' | 'failed' = 'playing'
  private visualTime = 0

  /* --- stage & layers --- */
  private layers: StageLayer[] = []
  private stageIndex = 0
  private totalStages = 1
  private dominant = 0
  private currentLayer = 0
  private stageSeed = 0
  private colors: { wall: THREE.Color; floor: THREE.Color; sky: THREE.Color }

  /* --- player --- */
  private px = 1.5
  private pz = 1.5
  private py = EYE_HEIGHT
  private yaw = 0
  private pitch = 0
  private quat = new THREE.Quaternion()
  private footY = 0
  private bobPhase = 0
  private bobOffset = 0
  private stepDistance = 0
  private timerStarted = false
  private elapsedMs = 0

  /* --- stats & scoring --- */
  stats: RunStats
  private extraLines: ScoreLine[] = []
  private pluginLines: ScoreLine[] = []
  private armorCount = 0
  private pickaxeCharges = 0
  private invulnerable = 0
  private effects = new Map<string, ActiveEffect>()
  private hasTimer = false
  private hasScore = false

  /* --- overlap --- */
  private sanity = 100
  private affinity: number[] = []
  private driftCooldown = 0
  private sinceNewCell = 0
  private lastCellIdx = -1
  private resonateCooldown = 0
  private activeEchoes: number[] = []
  private echoMaterials: THREE.MeshBasicMaterial[] = []

  /* --- actors --- */
  private chasers: Chaser[] = []
  private chaserGrace = 0
  private escapeGraceBase = 9
  private pacGhosts: PacGhost[] = []
  private invulnerableFlash = 0
  private actorGroup = new THREE.Group()
  private beansTotalAll = 0

  /* --- marks --- */
  private marks: MapMark[] = []
  private erasedCounts = new Map<string, number>()
  private markGroup = new THREE.Group()
  private markTextures = new Map<string, THREE.Texture>()

  /* --- portal / fx --- */
  private portalGroup = new THREE.Group()
  private portalLight!: THREE.PointLight
  private portalCore!: THREE.Mesh
  private portalRingA!: THREE.Mesh
  private portalRingB!: THREE.Mesh
  private portalBeam!: THREE.Mesh
  private startRing!: THREE.Mesh
  private floorMesh!: THREE.Mesh
  private dust!: THREE.Points
  private fogSprites: THREE.Sprite[] = []
  private hemi!: THREE.HemisphereLight
  private dirLight!: THREE.DirectionalLight
  private lantern!: THREE.PointLight

  /* --- chunks / materials --- */
  private chunkGroup = new THREE.Group()
  private chunks = new Map<string, THREE.Group>()
  private chunkAnchor = { cx: -9999, cz: -9999, layer: -1, dominant: -1, echoes: '' }
  private unitBox = new THREE.BoxGeometry(1, 1, 1)
  private wallMat!: THREE.MeshStandardMaterial
  private floorMat!: THREE.MeshStandardMaterial
  private wallTex: THREE.Texture
  private floorTex: THREE.Texture
  private beanGeo!: THREE.IcosahedronGeometry
  private beanMat!: THREE.MeshBasicMaterial
  private beanHaloMat!: THREE.SpriteMaterial
  private itemTextures = new Map<string, THREE.Texture>()
  private itemRingGeo!: THREE.RingGeometry
  private beanHaloCache = new Map<string, THREE.Texture>()

  /* --- remote --- */
  private remotePlayers = new Map<string, RemotePlayerInfo>()
  private remoteAvatars = new Map<string, RemoteAvatar>()
  private remoteGroup = new THREE.Group()
  private lastNetSend = 0

  /* --- plugins --- */
  private plugins: CompiledPlugin[] = []
  private pluginFlags = new Map<string, unknown>()
  private disabledPlugins = new Set<string>()

  /* --- input --- */
  private keys = new Set<string>()
  private virtualMove = { x: 0, y: 0 }
  private sprintToggle = false
  private rollInput = 0
  private pointerLocked = false
  private mouseDrag: { active: boolean; x: number; y: number; moved: number; id: number } | null = null
  private touchLook: { id: number; x: number; y: number } | null = null
  /** 当前按在画面上的全部触控点（支持移动时用另一根手指环顾 / 点击 HUD / 双指捏合） */
  private touchPointers = new Map<number, { x: number; y: number }>()
  /** 双指捏合调 FOV 的基线：两指 id、起始间距与起始 FOV */
  private pinch: { a: number; b: number; startDist: number; startFov: number } | null = null
  private pendingFovNotify: number | null = null
  private resizeObserver: ResizeObserver | null = null
  private fogState = { phase: 1, strength: 0, darkness: 0, near: 0, far: 300 }
  private cachedAimedWall: WallFace | null = null
  private aimedWallAt = 0
  private lastCellForProgress = -1
  private layerProgress = 0
  private progress = 0
  /** 无限营造：已经抵达过的最远段数（clearedNo 的最大值） */
  private maxStageCleared = 0
  /** 当前所在段是否属于「返回旧段回看」 */
  private revisitStage = false
  /** 每段已建迷宫的存档（用于小地图显示上一段与返回上一段） */
  private stageMapArchive = new Map<number, PreviousMapInfo>()

  private tmpV1 = new THREE.Vector3()
  private tmpV2 = new THREE.Vector3()
  private tmpQ1 = new THREE.Quaternion()
  private axisX = new THREE.Vector3(1, 0, 0)
  private axisY = new THREE.Vector3(0, 1, 0)
  private axisZ = new THREE.Vector3(0, 0, 1)
  private dummy = new THREE.Object3D()

  constructor(opts: EngineOptions) {
    this.payload = opts.payload
    this.cfg = opts.payload.config
    this.mode = opts.payload.mode
    this.sessionMode = opts.payload.sessionMode
    this.features = featuresFor(this.mode, this.cfg)
    this.callbacks = opts.callbacks
    this.canvas = opts.canvas
    this.sensitivity = clampSensitivity(opts.sensitivity ?? this.cfg.sensitivity ?? 1)
    this.sendNetState = opts.sendNetState
    this.hasTimer = this.sessionMode !== 'casual'
    this.hasScore = this.sessionMode === 'contest'
    this.totalStages = totalStages(this.cfg, this.features.infinite)
    this.escapeGraceBase = clamp(8 + Math.sqrt(this.cfg.width * this.cfg.height) * 0.06, 8, 14)

    this.wallTex = makeWallTexture()
    this.floorTex = makeFloorTexture()
    this.colors = { wall: new THREE.Color(this.cfg.wallColor), floor: new THREE.Color(this.cfg.floorColor), sky: new THREE.Color(this.cfg.skyColor) }

    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    this.renderer.outputColorSpace = THREE.SRGBColorSpace
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.03
    this.renderer.setClearColor(this.colors.sky, 1)

    this.scene = new THREE.Scene()
    this.scene.background = this.colors.sky.clone()
    this.scene.fog = new THREE.Fog(this.colors.sky.clone(), 0.1, 300)
    this.camera = new THREE.PerspectiveCamera(this.cfg.fov, 16 / 9, 0.04, 260)
    this.camera.rotation.order = 'YXZ'
    this.scene.add(this.camera)

    this.setupLightsAndWorld()
    this.setupActors()
    this.scene.add(this.chunkGroup, this.markGroup, this.portalGroup, this.actorGroup, this.remoteGroup)

    this.stats = emptyStats(40)
    this.beanGeo = new THREE.IcosahedronGeometry(0.06, 1)
    this.beanMat = new THREE.MeshBasicMaterial({ color: '#ffd166' })
    this.beanHaloMat = new THREE.SpriteMaterial({
      map: makeRadialTexture('rgba(255,205,96,0.9)'),
      transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending,
    })
    this.itemRingGeo = new THREE.RingGeometry(0.26, 0.32, 28)
    this.itemRingGeo.rotateX(-Math.PI / 2)

    const { compiled } = compilePlugins(opts.payload.plugins)
    this.plugins = compiled

    this.buildStage(0, true)
    this.resize()
    this.bindEvents()
  }

  /* ------------------------------------------------------------------ */
  /*  scene setup                                                        */
  /* ------------------------------------------------------------------ */

  private setupLightsAndWorld() {
    this.hemi = new THREE.HemisphereLight(0xf3ede0, 0x2a2826, 1.45)
    this.scene.add(this.hemi)
    this.dirLight = new THREE.DirectionalLight(0xfff0d8, 1.15)
    this.dirLight.position.set(-0.5, 1, 0.4)
    this.scene.add(this.dirLight)

    this.wallMat = new THREE.MeshStandardMaterial({
      color: this.colors.wall,
      roughness: 0.88,
      metalness: 0.02,
      map: this.wallTex,
      bumpMap: this.wallTex,
      bumpScale: 0.035,
    })
    this.floorMat = new THREE.MeshStandardMaterial({
      color: this.colors.floor,
      roughness: 0.94,
      metalness: 0.04,
      map: this.floorTex,
    })
    const floorGeo = new THREE.PlaneGeometry(320, 320)
    this.floorMesh = new THREE.Mesh(floorGeo, this.floorMat)
    this.floorMesh.rotation.x = -Math.PI / 2
    this.floorMesh.position.y = 0
    this.scene.add(this.floorMesh)

    // 尘埃
    const dustGeo = new THREE.BufferGeometry()
    const count = 420
    const arr = new Float32Array(count * 3)
    const rng = makeRng(99)
    for (let i = 0; i < count; i++) {
      arr[i * 3] = (rng() - 0.5) * 26
      arr[i * 3 + 1] = 0.08 + rng() * WALL_HEIGHT
      arr[i * 3 + 2] = (rng() - 0.5) * 26
    }
    dustGeo.setAttribute('position', new THREE.BufferAttribute(arr, 3))
    this.dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({
      color: 0xffe2b8, size: 0.02, transparent: true, opacity: 0.5, depthWrite: false, sizeAttenuation: true,
    }))
    this.scene.add(this.dust)

    // 提灯
    this.lantern = new THREE.PointLight(0xffd2a0, 16, 11, 1.7)
    this.lantern.position.set(0, 0.09, 0.05)
    this.camera.add(this.lantern)

    // 雾团
    const mistTex = makeCanvasTexture(128, 128, (ctx) => {
      const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64)
      g.addColorStop(0, 'rgba(255,255,255,0.55)')
      g.addColorStop(0.5, 'rgba(255,255,255,0.18)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
    })
    const rng2 = makeRng(2024)
    for (let i = 0; i < 12; i++) {
      const mat = new THREE.SpriteMaterial({ map: mistTex, transparent: true, opacity: 0, depthWrite: false, fog: false })
      const sp = new THREE.Sprite(mat)
      sp.userData = {
        angle: rng2() * Math.PI * 2,
        radius: 3 + rng2() * 11,
        y: 0.24 + rng2() * 0.62,
        scale: 1.7 + rng2() * 1.7,
        speed: (rng2() - 0.5) * 0.12,
        ox: (rng2() - 0.5) * 2,
      }
      sp.scale.set(sp.userData.scale, sp.userData.scale * 0.6, 1)
      this.scene.add(sp)
      this.fogSprites.push(sp)
    }
  }

  private setupActors() {
    this.actorGroup.name = 'actors'
    this.remoteGroup.name = 'remote'
  }

  private createPortal() {
    // 清理旧 portal 子节点
    while (this.portalGroup.children.length) {
      const c = this.portalGroup.children.pop() as THREE.Object3D
      const mesh = c as THREE.Mesh
      if (mesh.geometry && mesh.geometry !== this.unitBox) mesh.geometry.dispose?.()
    }
    const coreTex = makePortalTexture()
    this.portalCore = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.28, 0),
      new THREE.MeshBasicMaterial({ color: '#ffbe73', transparent: true, opacity: 0.95 }),
    )
    this.portalCore.position.y = 0.48
    this.portalGroup.add(this.portalCore)

    const ringMat = new THREE.MeshBasicMaterial({ color: '#ffb45e', transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    this.portalRingA = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.016, 8, 48), ringMat)
    this.portalRingA.rotation.x = -Math.PI / 2
    this.portalRingA.position.y = 0.02
    this.portalGroup.add(this.portalRingA)
    this.portalRingB = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.011, 8, 40), ringMat.clone())
    this.portalRingB.rotation.x = -Math.PI / 2
    this.portalRingB.position.y = 0.3
    this.portalGroup.add(this.portalRingB)

    const beamGeo = new THREE.CylinderGeometry(0.08, 0.27, 3.0, 20, 1, true)
    this.portalBeam = new THREE.Mesh(
      beamGeo,
      new THREE.MeshBasicMaterial({ color: '#ffb45e', transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }),
    )
    this.portalBeam.position.y = 1.5
    this.portalGroup.add(this.portalBeam)

    const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: coreTex, transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending }))
    glow.scale.set(0.8, 0.8, 1)
    glow.position.y = 0.46
    this.portalGroup.add(glow)

    this.portalLight = new THREE.PointLight(0xffb060, 26, 12, 1.8)
    this.portalLight.position.y = 0.53
    this.portalGroup.add(this.portalLight)
    this.startRing = new THREE.Mesh(
      new THREE.RingGeometry(0.3, 0.35, 40),
      new THREE.MeshBasicMaterial({ color: '#e9e2d0', transparent: true, opacity: 0.35, side: THREE.DoubleSide }),
    )
    this.startRing.rotation.x = -Math.PI / 2
    this.startRing.position.y = 0.012
    this.scene.add(this.startRing)
  }

  /* ------------------------------------------------------------------ */
  /*  stage building                                                     */
  /* ------------------------------------------------------------------ */

  private currentStageSeed(stage: number) {
    return stage === 0 ? this.payload.seed >>> 0 : hashString(`${this.payload.seed}:${stage}`) >>> 0
  }

  private get overlayStrands() {
    return Math.max(1, this.cfg.overlapStrandCount)
  }

  private buildStage(stage: number, initial = false, opts?: { keepGear?: boolean; preserveStats?: boolean }) {
    const savedStats = opts?.preserveStats ? { ...this.stats } : null
    const savedElapsed = this.elapsedMs
    const savedTimer = this.timerStarted
    this.stageIndex = stage
    this.revisitStage = stage < this.maxStageCleared
    this.finalBreakdown = null
    this.stageSeed = this.currentStageSeed(stage)
    this.currentLayer = 0
    this.dominant = 0
    this.sanity = 100
    this.sinceNewCell = 0
    this.lastCellIdx = -1
    this.driftCooldown = 0
    this.resonateCooldown = 0
    this.affinity = Array.from({ length: this.overlayStrands }, (_, i) => (i === 0 ? 1 : 0.38 - i * 0.04))
    this.portalGroup.visible = false

    // 清理上一阶段的对象
    this.clearActors()
    this.clearBeansAndItems()
    this.clearAllChunks()
    this.marks = []
    this.erasedCounts.clear()
    this.refreshWaypointMeshes()
    this.effects.clear()
    this.armorCount = 0
    this.pickaxeCharges = 0
    this.invulnerable = 0
    if (stage > 0 && !opts?.keepGear) {
      // 进入新一段时清空携带的护甲/镐子，避免跨段膨胀；返回旧段时保留
      this.armorCount = 0
      this.pickaxeCharges = 0
    }

    this.layers = []
    const specs: LayerSpec[] = this.features.layers
      ? (this.cfg.layers && this.cfg.layers.length >= this.cfg.layerCount
          ? this.cfg.layers.slice(0, this.cfg.layerCount)
          : deriveLayers(this.cfg))
      : [{ width: this.cfg.width, height: this.cfg.height }]
    if (specs.length === 0) specs.push({ width: this.cfg.width, height: this.cfg.height })

    for (let i = 0; i < specs.length; i++) {
      const spec = specs[i]
      const w = spec.width
      const h = spec.height
      let field: OverlapField | null = null
      const cache: (MazeData | null)[] = []
      const algoParams = this.cfg.algorithmParams?.[this.cfg.algorithm] ?? {}
      if (this.features.overlap) {
        field = buildOverlapField(w, h, this.overlayStrands, this.cfg.algorithm, (this.stageSeed + i * 104729) >>> 0, algoParams)
        const base = materializeOverlap(field, 0)
        base.seed = (this.stageSeed + i * 7919) >>> 0
        cache[0] = base
      } else {
        const maze = generateMaze(w, h, this.cfg.algorithm, (this.stageSeed + i * 7919) >>> 0, algoParams)
        cache[0] = maze
      }
      const visited = new Uint8Array(w * h)
      const explored = new Uint8Array(w * h)
      this.layers.push({ index: i, spec, field, cache, visited, explored, ladders: [], beans: [], items: [] })
    }

    // 梯子
    if (this.layers.length > 1) this.placeLadders()
    // 实体
    for (const layer of this.layers) this.spawnCollectibles(layer)

    this.portalGroup.visible = this.layers.length >= 1
    this.portalGroup.position.set(0, 0, 0)
    // 重新生成 portal 网格（旧材质/几何释放）
    this.createPortal()

    this.beansTotalAll = this.layers.reduce((s, l) => s + l.beans.length, 0)
    if (initial) {
      const base = this.layers[0].cache[0]!
      let parBase = base.shortest
      if (this.layers.length > 1) parBase = this.layers.reduce((s, l) => s + (l.cache[0]?.shortest ?? base.shortest), 0) * 0.82
      const parSteps = estimateParSteps(parBase, this.cfg, this.features)
      this.stats = emptyStats(parSteps)
      this.stats.beansTotal = this.beansTotalAll
      this.extraLines = []
      this.pluginLines = []
      this.elapsedMs = 0
      this.timerStarted = false
    } else if (savedStats) {
      // 返回旧段 / 从旧段继续向前：保留全部累计统计与计时
      this.stats = savedStats
      this.elapsedMs = savedElapsed
      this.timerStarted = savedTimer
      this.stats.timeMs = savedElapsed
    } else {
      this.stats.beansTotal = this.beansTotalAll
    }
    this.stats.layersCount = this.layers.length
    this.stats.sixDof = this.features.sixDof
    this.stats.overlap = this.features.overlap
    if (!savedStats) this.stats.livesLeft = 3

    // 颜色
    this.applyLayerPalette()
    // 玩家
    this.placePlayerAtStart(true)
    // 初始可见区域
    const layer = this.layers[0]
    const start = this.maze.start
    layer.explored[start[1] * this.maze.w + start[0]] = 1
    this.revealAround(layer, start[0], start[1], 3)
    this.lastCellIdx = start[1] * this.maze.w + start[0]
    this.updateProgress(true)
    // 实体与相位
    this.spawnActorsForLayer(initial ? false : true)
    this.updateActiveEchoes(true)
    this.refreshWaypointMeshes()
    this.syncPortal()
    this.syncChunks(true)
    this.updateFog(0)
    if (!this.stageMapArchive.has(stage)) this.archiveCurrentStage()
  }

  private archiveCurrentStage() {
    if (this.layers.length === 0) return
    const layer = this.layers[0]
    const maze = layer.cache[0]
    if (!maze) return
    this.stageMapArchive.set(this.stageIndex, {
      w: maze.w,
      h: maze.h,
      grid: maze.grid.slice(),
      visited: layer.visited.slice(),
      start: [maze.start[0], maze.start[1]],
      exit: [maze.exit[0], maze.exit[1]],
    })
  }

  private applyLayerPalette() {
    const spec = this.layers[this.currentLayer]?.spec
    const wallHex = spec?.wallColor || this.cfg.wallColor
    const floorHex = spec?.floorColor || this.cfg.floorColor
    const skyHex = spec?.skyColor || this.cfg.skyColor
    this.colors.wall.set(wallHex)
    this.colors.floor.set(floorHex)
    this.colors.sky.set(skyHex)
    this.wallMat.color.copy(this.colors.wall)
    this.floorMat.color.copy(this.colors.floor)
  }

  private disposeGroup(group: THREE.Object3D) {
    group.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry && m.geometry !== this.unitBox && m.geometry !== this.beanGeo) m.geometry.dispose?.()
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) {
          const mm = mat as THREE.MeshBasicMaterial
          if (mm.map && mm.map !== this.wallTex && mm.map !== this.floorTex) mm.map.dispose?.()
          mat.dispose()
        }
      }
    })
  }

  private clearBeansAndItems() {
    for (const layer of this.layers) {
      for (const b of layer.beans) { b.mesh.removeFromParent(); b.halo?.removeFromParent() }
      for (const it of layer.items) { it.sprite.removeFromParent(); it.ring.removeFromParent() }
    }
    // 清空所有演员（包括上一阶段的梯子）
    for (const child of [...this.actorGroup.children]) this.disposeGroup(child)
    this.actorGroup.clear()
    this.beanHaloCache.clear()
  }

  private clearActors() {
    for (const c of this.chasers) {
      this.actorGroup.remove(c.group)
      this.disposeGroup(c.group)
    }
    for (const g of this.pacGhosts) {
      this.actorGroup.remove(g.group)
      this.disposeGroup(g.group)
    }
    this.chasers = []
    this.pacGhosts = []
  }

  private placeLadders() {
    const cfg = this.cfg
    const used: Set<number>[] = this.layers.map(() => new Set<number>())
    const addNear = (maze: MazeData, cx: number, cz: number, set: Set<number>) => {
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
        const x = cx + dx, z = cz + dz
        if (x >= 0 && z >= 0 && x < maze.w && z < maze.h) set.add(z * maze.w + x)
      }
    }
    for (const layer of this.layers) {
      const m = layer.cache[0]!
      addNear(m, m.start[0], m.start[1], used[layer.index])
      addNear(m, m.exit[0], m.exit[1], used[layer.index])
    }
    for (let i = 0; i < this.layers.length - 1; i++) {
      const a = this.layers[i].cache[0]!
      const b = this.layers[i + 1].cache[0]!
      const baseCells = ((a.w - 1) / 2) * ((a.h - 1) / 2)
      const count = clamp(Math.round((baseCells * cfg.ladderDensity) / 100), 1, 12)
      const rng = makeRng(hashString(`ladder:${this.stageSeed}:${i}`) >>> 0)
      const pickExcluding = (m: MazeData, set: Set<number>, n: number) => {
        const cells = pickCells(m, Math.min(n * 3 + 12, 90), hashString(`lad:${this.stageSeed}:${i}:${m.w}`) >>> 0, { exclude: set })
        // 优先选择距离起点较远的格子，避免梯子全挤在门口
        cells.sort((p, q) => {
          const dp = Math.abs(p[0] - m.start[0]) + Math.abs(p[1] - m.start[1])
          const dq = Math.abs(q[0] - m.start[0]) + Math.abs(q[1] - m.start[1])
          return dq - dp
        })
        // 随机取一部分但保持至少 1 个
        const shuffled = cells.slice()
        for (let k = shuffled.length - 1; k > 0; k--) {
          const j = Math.floor(rng() * (k + 1))
          const t = shuffled[k]; shuffled[k] = shuffled[j]; shuffled[j] = t
        }
        return shuffled.slice(0, n)
      }
      const cellsA = pickExcluding(a, used[i], count)
      const cellsB = pickExcluding(b, used[i + 1], count)
      const pairs = Math.min(cellsA.length, cellsB.length, count)
      for (let k = 0; k < pairs; k++) {
        const [ax, az] = cellsA[k]
        const [bx, bz] = cellsB[k]
        used[i].add(az * a.w + ax)
        used[i + 1].add(bz * b.w + bx)
        this.layers[i].ladders.push({ x: ax, z: az, toLayer: i + 1, tx: bx, tz: bz, dir: 'up' })
        this.layers[i + 1].ladders.push({ x: bx, z: bz, toLayer: i, tx: ax, tz: az, dir: 'down' })
      }
    }
    // 创建 3D 梯子
    for (const layer of this.layers) {
      for (const lad of layer.ladders) {
        const g = new THREE.Group()
        const wood = new THREE.MeshStandardMaterial({ color: '#c3925e', roughness: 0.72, metalness: 0.05, emissive: '#3a2414', emissiveIntensity: 0.35 })
        const railGeo = new THREE.BoxGeometry(0.065, 0.84, 0.065)
        for (const side of [-0.23, 0.23]) {
          const rail = new THREE.Mesh(railGeo, wood)
          rail.position.set(side, 0.42, 0)
          g.add(rail)
        }
        for (let r = 0; r < 7; r++) {
          const rung = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.03, 0.03), wood)
          rung.position.set(0, 0.1 + r * 0.11, 0)
          g.add(rung)
        }
        const marker = new THREE.Mesh(
          new THREE.TorusGeometry(0.16, 0.018, 8, 24),
          new THREE.MeshBasicMaterial({ color: '#79e2d0', transparent: true, opacity: 0.85 }),
        )
        marker.rotation.x = Math.PI / 2
        marker.position.y = 0.74
        g.add(marker)
        g.position.set(lad.x + 0.5, 0, lad.z + 0.5)
        this.actorGroup.add(g)
      }
    }
  }

  private spawnCollectibles(layer: StageLayer) {
    // 返回旧段回看时不重新生成收集品：那一段已经被走过、拿过，避免重复刷分
    if (this.revisitStage) return
    const base = layer.cache[0]!
    const w = base.w
    const h = base.h
    const layerIdx = layer.index
    // 只排除起点、终点与梯子所在格：其余空地尽量全部铺上豆子
    const exclude = new Set<number>()
    exclude.add(base.start[1] * w + base.start[0])
    exclude.add(base.exit[1] * w + base.exit[0])
    for (const l of layer.ladders) exclude.add(l.z * w + l.x)

    if (this.features.beans) {
      const MAX_BEANS = 3000
      let cells = collectOpenCells(base, (x, z) => !exclude.has(z * w + x))
      if (cells.length > MAX_BEANS) {
        // 超大迷宫：均匀抽样铺满整张地图（而不是只堆在起点附近）
        const stride = cells.length / MAX_BEANS
        const sampled: [number, number][] = []
        for (let i = 0; i < MAX_BEANS; i++) sampled.push(cells[Math.min(cells.length - 1, Math.floor(i * stride))])
        cells = sampled
      }
      const haloEnabled = cells.length <= 700
      const haloMat = new THREE.SpriteMaterial({
        map: makeRadialTexture('rgba(255,206,100,0.95)'),
        transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending,
      })
      const beanAt = new Map<number, BeanEntity>()
      cells.forEach(([cx, cz], i) => {
        const mesh = new THREE.Mesh(this.beanGeo, this.beanMat)
        mesh.position.set(cx + 0.5, 0.24, cz + 0.5)
        let halo: THREE.Sprite | undefined
        if (haloEnabled) {
          halo = new THREE.Sprite(haloMat)
          halo.scale.set(0.22, 0.22, 1)
          halo.position.set(0, 0, 0)
          mesh.add(halo)
        }
        this.actorGroup.add(mesh)
        const bean: BeanEntity = {
          id: `s${this.stageIndex}-l${layerIdx}-b${i}`, x: cx + 0.5, z: cz + 0.5, layer: layerIdx, eaten: false, mesh, halo, phase: (i * 1.7) % 6.28,
        }
        layer.beans.push(bean)
        beanAt.set(cz * w + cx, bean)
      })
      layer.beanAt = beanAt
    }
    if (this.features.items) {
      const pathCells = base.pathCells || 1
      const count = clamp(Math.round(pathCells * 0.06), 8, 26)
      const beanExclude = new Set(exclude)
      for (const b of layer.beans) beanExclude.add(Math.floor(b.z) * w + Math.floor(b.x))
      const cells = pickCells(base, count, hashString(`items:${this.stageSeed}:${layerIdx}`) >>> 0, { exclude: beanExclude })
      const rng = makeRng(hashString(`itemtypes:${this.stageSeed}:${layerIdx}`) >>> 0)
      cells.forEach(([cx, cz], i) => {
        const itemId = randomItemId(rng)
        const def = ITEM_DEFS[itemId]
        const sprite = this.getItemSprite(itemId)
        sprite.position.set(cx + 0.5, 0.27, cz + 0.5)
        this.actorGroup.add(sprite)
        const ring = new THREE.Mesh(this.itemRingGeo, new THREE.MeshBasicMaterial({ color: def.color, transparent: true, opacity: 0.55, side: THREE.DoubleSide, depthWrite: false }))
        ring.position.set(cx + 0.5, 0.012, cz + 0.5)
        this.actorGroup.add(ring)
        layer.items.push({
          id: `s${this.stageIndex}-l${layerIdx}-i${i}`, x: cx + 0.5, z: cz + 0.5, layer: layerIdx, itemId, taken: false, sprite, ring, phase: i * 0.9,
        })
      })
    }
  }

  private getItemSprite(itemId: ItemId) {
    const def = ITEM_DEFS[itemId]
    let tex = this.itemTextures.get(itemId)
    if (!tex) {
      tex = makeItemTexture(def)
      this.itemTextures.set(itemId, tex)
    }
    const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, fog: true })
    const sp = new THREE.Sprite(mat)
    sp.scale.set(0.24, 0.24, 1)
    sp.userData.itemId = itemId
    return sp
  }

  private clearAllChunks() {
    for (const g of this.chunks.values()) {
      this.chunkGroup.remove(g)
      g.traverse((o) => {
        const im = o as THREE.InstancedMesh
        if (im.isInstancedMesh) im.dispose()
      })
    }
    this.chunks.clear()
    this.chunkAnchor = { cx: -9999, cz: -9999, layer: -1, dominant: -1, echoes: '' }
  }

  /* ------------------------------------------------------------------ */
  /*  overlap helpers                                                    */
  /* ------------------------------------------------------------------ */

  private getMaze(layerIdx: number, strand: number): MazeData {
    const layer = this.layers[layerIdx]
    const s = layer.field ? strand : 0
    let m = layer.cache[s]
    if (!m) {
      m = materializeOverlap(layer.field!, s)
      m.seed = (this.stageSeed + layerIdx * 7919 + s) >>> 0
      layer.cache[s] = m
    }
    return m
  }

  private get maze(): MazeData {
    return this.getMaze(this.currentLayer, this.dominant)
  }

  private get activeLayer(): StageLayer {
    return this.layers[this.currentLayer]
  }

  private computeEchoes(sanity = this.sanity): number[] {
    if (!this.features.overlap) return []
    const k = this.overlayStrands
    if (k <= 1) return []
    const count = clamp(
      Math.floor((1 - sanity / 100) * (k - 1) * (0.95 + this.cfg.overlapFear * 0.08) + 0.3),
      0,
      k - 1,
    )
    const others: number[] = []
    for (let i = 0; i < k; i++) if (i !== this.dominant) others.push(i)
    others.sort((a, b) => (this.affinity[b] ?? 0) - (this.affinity[a] ?? 0))
    return others.slice(0, count).sort((a, b) => a - b)
  }

  private updateActiveEchoes(force = false) {
    const next = this.computeEchoes()
    const same = next.length === this.activeEchoes.length && next.every((v, i) => v === this.activeEchoes[i])
    if (!force && same) return
    this.activeEchoes = next
    // 更新/创建每种相位的透明材质
    this.echoMaterials = []
    for (let i = 0; i < this.overlayStrands; i++) {
      const accent = ['#c49bff', '#57d3c2', '#ff9f6b', '#7fb2ff', '#f176a8'][i % 5]
      const mat = new THREE.MeshBasicMaterial({
        color: accent,
        transparent: true,
        opacity: 0.2,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      })
      this.echoMaterials.push(mat)
    }
  }

  private echoSetSignature() {
    return `${this.dominant}:${this.activeEchoes.join(',')}`
  }

  /* ------------------------------------------------------------------ */
  /*  geometry chunks                                                    */
  /* ------------------------------------------------------------------ */

  private syncChunks(force = false) {
    const maze = this.maze
    const pcx = Math.floor(this.px / CHUNK)
    const pcz = Math.floor(this.pz / CHUNK)
    const echoSig = this.echoSetSignature()
    const sameAnchor = this.chunkAnchor.cx === pcx && this.chunkAnchor.cz === pcz && this.chunkAnchor.layer === this.currentLayer && this.chunkAnchor.dominant === this.dominant && this.chunkAnchor.echoes === echoSig
    if (!force && sameAnchor) return
    if (force) this.clearAllChunks()
    this.chunkAnchor = { cx: pcx, cz: pcz, layer: this.currentLayer, dominant: this.dominant, echoes: echoSig }
    const needed = new Set<string>()
    for (let dz = -CHUNK_RADIUS; dz <= CHUNK_RADIUS; dz++) {
      for (let dx = -CHUNK_RADIUS; dx <= CHUNK_RADIUS; dx++) {
        const cx = pcx + dx
        const cz = pcz + dz
        // 圆形视野，去掉四角
        if (dx * dx + dz * dz > (CHUNK_RADIUS + 0.5) * (CHUNK_RADIUS + 0.5)) continue
        const key = `${cx},${cz}`
        needed.add(key)
        if (!this.chunks.has(key)) {
          const g = this.buildChunk(cx, cz, maze)
          if (g) { this.chunks.set(key, g); this.chunkGroup.add(g) }
        }
      }
    }
    for (const [key, g] of this.chunks) {
      if (!needed.has(key)) {
        this.chunkGroup.remove(g)
        g.traverse((o) => { const im = o as THREE.InstancedMesh; if (im.isInstancedMesh) im.dispose() })
        this.chunks.delete(key)
      }
    }
  }

  private buildChunk(cx: number, cz: number, maze: MazeData): THREE.Group | null {
    const x0 = cx * CHUNK, z0 = cz * CHUNK
    if (x0 >= maze.w || z0 >= maze.h || x0 + CHUNK <= 0 || z0 + CHUNK <= 0) return null
    const layer = this.activeLayer
    const wh = WALL_HEIGHT
    const wallPos: number[] = []
    const echoPos: number[][] = this.activeEchoes.map(() => [])
    for (let z = Math.max(0, z0); z < Math.min(maze.h, z0 + CHUNK); z++) {
      for (let x = Math.max(0, x0); x < Math.min(maze.w, x0 + CHUNK); x++) {
        const idx = z * maze.w + x
        if (maze.grid[idx] === 1) {
          wallPos.push(x, z)
          continue
        }
        if (layer.field && this.activeEchoes.length) {
          for (let e = 0; e < this.activeEchoes.length; e++) {
            const s = this.activeEchoes[e]
            if (overlapWallAt(layer.field, s, x, z)) echoPos[e].push(x, z)
          }
        }
      }
    }
    if (wallPos.length === 0 && echoPos.every((e) => e.length === 0)) return null
    const group = new THREE.Group()
    if (wallPos.length > 0) {
      const count = wallPos.length / 2
      const mesh = new THREE.InstancedMesh(this.unitBox, this.wallMat, count)
      mesh.frustumCulled = false
      const d = this.dummy
      for (let i = 0; i < count; i++) {
        const x = wallPos[i * 2], z = wallPos[i * 2 + 1]
        d.position.set(x + 0.5, wh / 2, z + 0.5)
        d.rotation.set(0, 0, 0)
        d.scale.set(1, wh, 1)
        d.updateMatrix()
        mesh.setMatrixAt(i, d.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      group.add(mesh)
    }
    for (let e = 0; e < this.activeEchoes.length; e++) {
      const arr = echoPos[e]
      if (arr.length === 0) continue
      const count = arr.length / 2
      const strandIdx = this.activeEchoes[e]
      const mat = this.echoMaterials[strandIdx] ?? this.echoMaterials[0]
      const mesh = new THREE.InstancedMesh(this.unitBox, mat, count)
      mesh.frustumCulled = false
      mesh.renderOrder = 2
      const d = this.dummy
      // 回声迷宫同样是正方体墙，只是向内收了一圈
      const eh = 0.84
      for (let i = 0; i < count; i++) {
        const x = arr[i * 2], z = arr[i * 2 + 1]
        d.position.set(x + 0.5, eh / 2, z + 0.5)
        d.rotation.set(0, 0, 0)
        d.scale.set(0.84, eh, 0.84)
        d.updateMatrix()
        mesh.setMatrixAt(i, d.matrix)
      }
      mesh.instanceMatrix.needsUpdate = true
      group.add(mesh)
    }
    return group
  }

  /* ------------------------------------------------------------------ */
  /*  player placement, orientation & helpers                            */
  /* ------------------------------------------------------------------ */

  private layerStart(layerIdx = this.currentLayer): [number, number] {
    const m = this.getMaze(layerIdx, 0)
    return m.start
  }

  private layerExit(layerIdx = this.currentLayer): [number, number] {
    const m = this.getMaze(layerIdx, 0)
    return m.exit
  }

  private bestYawAt(maze: MazeData, cx: number, cz: number) {
    const idx = cz * maze.w + cx
    const d = maze.dist[idx]
    if (d < 0) return 0
    let best = { nx: cx + 1, nz: cz }
    let bestD = Infinity
    for (const [nx, nz] of [[cx + 1, cz], [cx - 1, cz], [cx, cz + 1], [cx, cz - 1]] as const) {
      if (nx < 0 || nz < 0 || nx >= maze.w || nz >= maze.h) continue
      if (maze.grid[nz * maze.w + nx] !== 0) continue
      const nd = maze.dist[nz * maze.w + nx]
      if (nd >= 0 && nd < bestD) { bestD = nd; best = { nx, nz } }
    }
    const dx = best.nx - cx, dz = best.nz - cz
    // forward = (-sin(yaw), -cos(yaw))
    return Math.atan2(-dx, -dz)
  }

  private placePlayerAtStart(resetTimer: boolean) {
    const maze = this.maze
    const [sx, sz] = maze.start
    this.px = sx + 0.5
    this.pz = sz + 0.5
    this.py = EYE_HEIGHT
    this.footY = 0
    this.yaw = this.bestYawAt(maze, sx, sz)
    this.pitch = 0
    this.quat.setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'))
    this.bobOffset = 0
    this.bobPhase = 0
    this.invulnerable = Math.max(this.invulnerable, 1.2)
    this.lastCellForProgress = -1
    if (resetTimer) this.layerProgress = 0
  }

  private isWallAt(maze: MazeData, x: number, z: number) {
    return isWall(maze, x, z)
  }

  private snapPlayerToOpen() {
    const maze = this.maze
    const cx = clamp(Math.floor(this.px), 0, maze.w - 1)
    const cz = clamp(Math.floor(this.pz), 0, maze.h - 1)
    if (maze.grid[cz * maze.w + cx] === 0) return
    const open = nearestOpenCell(maze, cx, cz, 32)
    if (open) {
      this.px = open[0] + 0.5
      this.pz = open[1] + 0.5
      this.lastCellForProgress = -1
    }
  }

  private revealAround(layer: StageLayer, cx: number, cz: number, radius: number) {
    const maze = this.getMaze(layer.index, this.dominant)
    const r = Math.ceil(radius)
    const rr = radius * radius
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dz * dz > rr) continue
        const x = cx + dx, z = cz + dz
        if (x < 0 || z < 0 || x >= maze.w || z >= maze.h) continue
        layer.visited[z * maze.w + x] = 1
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  waypoints                                                          */
  /* ------------------------------------------------------------------ */

  private faceKey(f: { wx: number; wz: number; nx: number; nz: number }) {
    return `${f.wx},${f.wz},${f.nx},${f.nz}`
  }

  getAimedWall(): WallFace | null {
    const dx0 = -Math.sin(this.yaw)
    const dz0 = -Math.cos(this.yaw)
    let dx = dx0, dz = dz0
    if (this.features.sixDof) {
      this.tmpV1.set(0, 0, -1).applyQuaternion(this.quat)
      dx = this.tmpV1.x; dz = this.tmpV1.z
    }
    const len = Math.hypot(dx, dz)
    if (len < 0.2) return null
    dx /= len; dz /= len
    const maze = this.maze
    const step = 0.04
    const max = 3.3
    for (let t = 0.12; t <= max; t += step) {
      const x = this.px + dx * t
      const z = this.pz + dz * t
      const cx = Math.floor(x), cz = Math.floor(z)
      if (cx < 0 || cz < 0 || cx >= maze.w || cz >= maze.h) return null
      if (maze.grid[cz * maze.w + cx] === 1) {
        // 根据上一步位置判断撞击的是哪一面
        const px = this.px + dx * (t - step)
        const pz = this.pz + dz * (t - step)
        const pcx = Math.floor(px), pcz = Math.floor(pz)
        let nx = 0, nz = 0
        if (pcx !== cx) nx = pcx < cx ? -1 : 1
        if (pcz !== cz) nz = pcz < cz ? -1 : 1
        if (nx !== 0 && nz !== 0) {
          // 斜角撞击：取位移更大的方向
          if (Math.abs(dx) > Math.abs(dz)) nz = 0; else nx = 0
        }
        if (nx === 0 && nz === 0) continue
        const openX = cx + nx, openZ = cz + nz
        if (openX < 0 || openZ < 0 || openX >= maze.w || openZ >= maze.h) continue
        if (maze.grid[openZ * maze.w + openX] === 1) continue
        return { key: this.faceKey({ wx: cx, wz: cz, nx, nz }), wx: cx, wz: cz, nx, nz, openX, openZ }
      }
    }
    return null
  }

  private refreshWaypointMeshes() {
    while (this.markGroup.children.length) {
      const c = this.markGroup.children.pop() as THREE.Mesh
      c.removeFromParent()
    }
    const plane = new THREE.PlaneGeometry(0.36, 0.44)
    for (const m of this.marks) {
      if (m.layer !== this.currentLayer) continue
      let tex = this.markTextures.get(m.symbol)
      if (!tex) {
        tex = makeMarkTexture(m.symbol)
        this.markTextures.set(m.symbol, tex)
      }
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: true })
      const mesh = new THREE.Mesh(plane, mat)
      mesh.position.set(m.wx + 0.5 + m.nx * 0.508, 0.52, m.wz + 0.5 + m.nz * 0.508)
      if (m.nx === 1) mesh.rotation.y = Math.PI / 2
      else if (m.nx === -1) mesh.rotation.y = -Math.PI / 2
      else if (m.nz === 1) mesh.rotation.y = 0
      else mesh.rotation.y = Math.PI
      mesh.renderOrder = 3
      this.markGroup.add(mesh)
    }
  }

  placeWaypoint(symbol: string): boolean {
    if (!this.cfg.waypointsEnabled) {
      this.toast('这个世界的路标已被关闭', 'warning')
      return false
    }
    const face = this.getAimedWall()
    if (!face) {
      this.toast('走近一些，对准 3 格以内的一面墙', 'warning')
      return false
    }
    const existing = this.marks.find((m) => m.layer === this.currentLayer && m.key === face.key)
    if (existing) {
      existing.symbol = symbol
      this.refreshWaypointMeshes()
      this.pushSnapshot(true)
      return true
    }
    const erased = this.erasedCounts.get(`${this.currentLayer}:${face.key}`) ?? 0
    if (erased > 0 && erased >= this.cfg.waypointEraseLimit) {
      this.toast('这面墙已被反复抹去，不能再留下标记', 'warning')
      return false
    }
    const mark: MapMark = { ...face, layer: this.currentLayer, symbol, erases: erased }
    this.marks.push(mark)
    this.refreshWaypointMeshes()
    this.toast(`已在墙面留下「${symbol}」`, 'success')
    this.pushSnapshot(true)
    return true
  }

  eraseWaypoint(): boolean {
    if (!this.cfg.waypointsEnabled) return false
    const face = this.getAimedWall()
    if (!face) {
      this.toast('对准一处路标才能抹去', 'warning')
      return false
    }
    const idx = this.marks.findIndex((m) => m.layer === this.currentLayer && m.key === face.key)
    if (idx < 0) {
      this.toast('这里没有路标', 'warning')
      return false
    }
    const key = `${this.currentLayer}:${face.key}`
    const erased = (this.erasedCounts.get(key) ?? 0) + 1
    if (this.cfg.waypointEraseLimit <= 0 || erased > this.cfg.waypointEraseLimit) {
      this.toast(`同一位置最多只能抹去 ${this.cfg.waypointEraseLimit} 次`, 'warning')
      return false
    }
    this.marks.splice(idx, 1)
    this.erasedCounts.set(key, erased)
    this.refreshWaypointMeshes()
    this.toast(`路标已抹去（该位置剩余 ${this.cfg.waypointEraseLimit - erased} 次）`, 'default')
    this.pushSnapshot(true)
    return true
  }

  getNearWaypoint(maxDist = 1.7): MapMark | null {
    let best: MapMark | null = null
    let bd = maxDist
    for (const m of this.marks) {
      if (m.layer !== this.currentLayer) continue
      const ox = m.openX + 0.5, oz = m.openZ + 0.5
      const d = Math.hypot(ox - this.px, oz - this.pz)
      if (d < bd) { bd = d; best = { ...m, erases: this.erasedCounts.get(`${m.layer}:${m.key}`) ?? m.erases } }
    }
    return best
  }

  getWaypointTargets(): { current: MapMark; targets: MapMark[] } | null {
    if (!this.cfg.waypointsEnabled || !this.cfg.waypointTeleportEnabled) return null
    const near = this.getNearWaypoint()
    if (!near) return null
    const maze = this.maze
    const targets = this.marks.filter((m) => {
      if (m.layer !== this.currentLayer) return false
      if (m.symbol !== near.symbol) return false
      if (m.key === near.key) return false
      if (m.openX < 0 || m.openZ < 0 || m.openX >= maze.w || m.openZ >= maze.h) return false
      return maze.grid[m.openZ * maze.w + m.openX] === 0
    })
    return { current: near, targets }
  }

  teleportToWaypoint(target: MapMark) {
    if (!this.cfg.waypointsEnabled || !this.cfg.waypointTeleportEnabled) return
    const maze = this.maze
    if (maze.grid[target.openZ * maze.w + target.openX] !== 0) {
      this.toast('那个路标此刻位于墙体内，无法抵达', 'warning')
      return
    }
    this.px = target.openX + 0.5
    this.pz = target.openZ + 0.5
    this.py = EYE_HEIGHT
    this.stats.teleports += 1
    this.timerStarted = true
    this.revealAround(this.activeLayer, target.openX, target.openZ, 3)
    this.lastCellForProgress = -1
    this.afterTeleportFx()
  }

  /* ------------------------------------------------------------------ */
  /*  teleport & effects                                                 */
  /* ------------------------------------------------------------------ */

  private afterTeleportFx() {
    this.invulnerable = Math.max(this.invulnerable, 0.8)
    this.emit({ type: 'glitch' })
    this.updateProgress(true)
    this.syncChunks(true)
    this.pushSnapshot(true)
  }

  /** 小地图 / 定点传送：校验目标是否合法 */
  teleportTo(x: number, z: number, reason: 'minimap' | 'item' | 'plugin' = 'minimap'): boolean {
    if (this.finished) return false
    const maze = this.maze
    const cx = Math.floor(x), cz = Math.floor(z)
    if (cx < 0 || cz < 0 || cx >= maze.w || cz >= maze.h) return false
    if (maze.grid[cz * maze.w + cx] === 1) {
      if (reason === 'minimap') this.toast('那里是一堵墙', 'warning')
      return false
    }
    if (reason === 'minimap') {
      if (!this.cfg.minimapEnabled || !this.cfg.minimapTeleportEnabled) {
        this.toast('当前世界未开启小地图传送', 'warning')
        return false
      }
      if (this.cfg.minimapMode === 'compass') {
        const d = Math.hypot(cx + 0.5 - this.px, cz + 0.5 - this.pz)
        if (d > this.cfg.minimapRadius + 0.8) {
          this.toast(`超出罗盘半径（${this.cfg.minimapRadius} 格）`, 'warning')
          return false
        }
      }
      this.stats.teleports += 1
    }
    if (reason === 'plugin' && !this.features.overlap) {
      // 任意插件传送按地图传送计数，避免破坏计分公平
      this.stats.teleports += 1
    }
    this.px = cx + 0.5
    this.pz = cz + 0.5
    this.py = EYE_HEIGHT
    this.timerStarted = true
    this.revealAround(this.activeLayer, cx, cz, 3)
    if (this.features.overlap) {
      const idx = cz * maze.w + cx
      this.activeLayer.explored[idx] = 1
    }
    this.lastCellForProgress = -1
    this.afterTeleportFx()
    return true
  }

  private hasEffect(id: string) {
    const e = this.effects.get(id)
    return !!e && e.remaining > 0
  }

  addEffect(id: string, seconds: number) {
    if (seconds <= 0) return
    const def = ITEM_DEFS[id as ItemId]
    const existing = this.effects.get(id)
    this.effects.set(id, {
      id,
      name: def?.name ?? id,
      symbol: def?.symbol ?? '星',
      color: def?.color ?? '#e4a2ff',
      kind: def?.kind ?? 'buff',
      duration: existing ? Math.max(existing.duration, seconds) : seconds,
      remaining: existing ? Math.max(existing.remaining, seconds) : seconds,
    })
  }

  private onEffectExpired(id: string) {
    if (id === 'phase' && this.px >= 0) {
      if (this.getMaze(this.currentLayer, this.dominant).grid[Math.floor(this.pz) * this.maze.w + Math.floor(this.px)] === 1) {
        this.snapPlayerToOpen()
        this.afterTeleportFx()
      }
    }
  }

  private updateEffects(dt: number) {
    for (const [id, e] of [...this.effects]) {
      e.remaining -= dt
      if (e.remaining <= 0) {
        this.effects.delete(id)
        this.onEffectExpired(id)
      }
    }
    if (this.invulnerable > 0) this.invulnerable = Math.max(0, this.invulnerable - dt)
  }

  /* ------------------------------------------------------------------ */
  /*  input events                                                       */
  /* ------------------------------------------------------------------ */

  private bindEvents() {
    window.addEventListener('keydown', this.onKeyDown)
    window.addEventListener('keyup', this.onKeyUp)
    window.addEventListener('blur', this.onWindowBlur)
    document.addEventListener('visibilitychange', this.onVisibility)
    document.addEventListener('pointerlockchange', this.onPointerLockChange)
    this.canvas.addEventListener('pointerdown', this.onCanvasPointerDown)
    this.canvas.addEventListener('pointermove', this.onCanvasPointerMove)
    this.canvas.addEventListener('pointerup', this.onCanvasPointerUp)
    this.canvas.addEventListener('pointercancel', this.onCanvasPointerUp)
    this.canvas.addEventListener('contextmenu', this.onContextMenu)
    this.resizeObserver = new ResizeObserver(() => this.resize())
    this.resizeObserver.observe(this.canvas)
  }

  private unbindEvents() {
    window.removeEventListener('keydown', this.onKeyDown)
    window.removeEventListener('keyup', this.onKeyUp)
    window.removeEventListener('blur', this.onWindowBlur)
    document.removeEventListener('visibilitychange', this.onVisibility)
    document.removeEventListener('pointerlockchange', this.onPointerLockChange)
    this.canvas.removeEventListener('pointerdown', this.onCanvasPointerDown)
    this.canvas.removeEventListener('pointermove', this.onCanvasPointerMove)
    this.canvas.removeEventListener('pointerup', this.onCanvasPointerUp)
    this.canvas.removeEventListener('pointercancel', this.onCanvasPointerUp)
    this.canvas.removeEventListener('contextmenu', this.onContextMenu)
    this.resizeObserver?.disconnect()
  }

  private isEditableTarget(target: EventTarget | null) {
    const el = target as HTMLElement | null
    if (!el) return false
    const tag = el.tagName
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable
  }

  private onContextMenu = (e: Event) => e.preventDefault()

  private onKeyDown = (e: KeyboardEvent) => {
    if (!this.started || this.finished) return
    if (this.isEditableTarget(e.target)) return
    const code = e.code
    if (code === 'Escape') {
      if (!this.pointerLocked) this.callbacks.onAction('pause')
      return
    }
    if (this.paused || this.modalPaused) return
    if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyZ', 'KeyC'].includes(code)) {
      e.preventDefault()
    }
    this.keys.add(code)
    if (e.repeat) return
    if (code === 'KeyE') this.interact()
    else if (code === 'KeyQ') this.callbacks.onAction('mark')
    else if (code === 'KeyX') this.eraseWaypoint()
    else if (code === 'KeyT') this.callbacks.onAction('waypointTeleport')
    else if (code === 'KeyR') this.cycleResonate()
  }

  private onKeyUp = (e: KeyboardEvent) => {
    this.keys.delete(e.code)
  }

  private onWindowBlur = () => {
    this.keys.clear()
    if (this.started && !this.paused && !this.finished) this.callbacks.onAction('pause')
  }

  private onVisibility = () => {
    if (document.hidden && this.started && !this.paused && !this.finished) this.callbacks.onAction('pause')
  }

  private onPointerLockChange = () => {
    const locked = document.pointerLockElement === this.canvas
    const was = this.pointerLocked
    this.pointerLocked = locked
    if (was && !locked && this.started && !this.paused && !this.finished) {
      this.callbacks.onAction('pause')
    }
  }

  private clearTouchPointers() {
    this.touchPointers.clear()
    this.touchLook = null
    this.pinch = null
  }

  private beginPinch() {
    const ids = [...this.touchPointers.keys()]
    if (ids.length < 2) { this.pinch = null; return }
    const a = ids[0]
    const b = ids[1]
    const pa = this.touchPointers.get(a)!
    const pb = this.touchPointers.get(b)!
    this.pinch = {
      a, b,
      startDist: Math.max(1, Math.hypot(pa.x - pb.x, pa.y - pb.y)),
      startFov: this.cfg.fov,
    }
    this.touchLook = null
  }

  /**
   * 根据当前落在画面上的触控点数重新决定手势：
   * 单指 → 环顾；双指且开启「双指缩放调整 FOV」→ 捏合缩放；关闭该开关时多指仍由首指环顾。
   */
  private refreshTouchMode() {
    const ids = [...this.touchPointers.keys()]
    if (ids.length === 0) {
      this.touchLook = null
      this.pinch = null
      return
    }
    if (ids.length === 1) {
      this.pinch = null
      const id = ids[0]
      const p = this.touchPointers.get(id)!
      if (!this.touchLook || this.touchLook.id !== id) this.touchLook = { id, x: p.x, y: p.y }
      return
    }
    if (this.cfg.pinchFovEnabled) {
      const a = ids[0]
      const b = ids[1]
      if (!this.pinch || this.pinch.a !== a || this.pinch.b !== b) this.beginPinch()
      this.touchLook = null
    } else {
      this.pinch = null
      if (!this.touchLook || !this.touchPointers.has(this.touchLook.id)) {
        const id = ids[0]
        const p = this.touchPointers.get(id)!
        this.touchLook = { id, x: p.x, y: p.y }
      }
    }
  }

  private updatePinch() {
    const pinch = this.pinch
    if (!pinch || !this.cfg.pinchFovEnabled) return
    const pa = this.touchPointers.get(pinch.a)
    const pb = this.touchPointers.get(pinch.b)
    if (!pa || !pb) return
    const dist = Math.hypot(pa.x - pb.x, pa.y - pb.y)
    if (dist < 4) return
    // 双指张开（距离变远）→ 视野收窄（放大画面）；捏合（距离变近）→ 视野加宽（看到更多）
    const next = clamp(Math.round(pinch.startFov * (pinch.startDist / dist)), 55, 115)
    if (next === this.cfg.fov) return
    this.cfg.fov = next
    this.pendingFovNotify = next
  }

  private onCanvasPointerDown = (e: PointerEvent) => {
    if (this.paused || this.modalPaused || this.finished || !this.started) return
    if (e.pointerType === 'mouse') {
      if (e.button !== 0) return
      this.mouseDrag = { active: true, x: e.clientX, y: e.clientY, moved: 0, id: e.pointerId }
      try { this.canvas.setPointerCapture(e.pointerId) } catch { /* noop */ }
    } else {
      this.touchPointers.set(e.pointerId, { x: e.clientX, y: e.clientY })
      try { this.canvas.setPointerCapture(e.pointerId) } catch { /* noop */ }
      this.refreshTouchMode()
    }
  }

  private onCanvasPointerMove = (e: PointerEvent) => {
    if (this.paused || this.modalPaused || this.finished) return
    if (e.pointerType === 'mouse') {
      if (this.pointerLocked) {
        this.applyLook(e.movementX, e.movementY)
        return
      }
      const d = this.mouseDrag
      if (!d || !d.active || d.id !== e.pointerId) return
      const dx = e.clientX - d.x
      const dy = e.clientY - d.y
      d.x = e.clientX; d.y = e.clientY
      d.moved += Math.abs(dx) + Math.abs(dy)
      this.applyLook(dx, dy)
    } else {
      const p = this.touchPointers.get(e.pointerId)
      if (!p) return
      p.x = e.clientX; p.y = e.clientY
      if (this.pinch && (pinchIdMatch(this.pinch, e.pointerId))) {
        this.updatePinch()
        return
      }
      if (this.touchLook && this.touchLook.id === e.pointerId) {
        const dx = e.clientX - this.touchLook.x
        const dy = e.clientY - this.touchLook.y
        this.touchLook.x = e.clientX; this.touchLook.y = e.clientY
        this.applyLook(dx * TOUCH_LOOK_SCALE, dy * TOUCH_LOOK_SCALE)
      }
    }
  }

  private onCanvasPointerUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse') {
      const d = this.mouseDrag
      this.mouseDrag = null
      if (d && d.moved < 4 && !this.pointerLocked && !this.paused && !this.modalPaused && !this.finished && e.type === 'pointerup') {
        this.requestPointerLock()
      }
    } else {
      if (!this.touchPointers.delete(e.pointerId)) return
      this.refreshTouchMode()
    }
  }

  requestPointerLock() {
    if (this.features.sixDof) { /* 六自由度也可锁定鼠标 */ }
    try {
      const p = this.canvas.requestPointerLock?.() as unknown as Promise<void> | undefined
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch { /* 不支持指针锁定时退化为拖拽视角 */ }
  }

  exitPointerLock() {
    try { if (document.pointerLockElement === this.canvas) document.exitPointerLock() } catch { /* noop */ }
  }

  applyLook(dx: number, dy: number) {
    if (this.paused || this.modalPaused || this.finished) return
    if (this.hasEffect('chaos')) dx = -dx
    const sens = this.sensitivity * 0.0022
    if (this.features.sixDof) {
      this.quat.multiply(this.tmpQ1.setFromAxisAngle(this.axisY, -dx * sens))
      this.quat.multiply(this.tmpQ1.setFromAxisAngle(this.axisX, -dy * sens * 0.88))
      this.quat.normalize()
    } else {
      this.yaw -= dx * sens
      this.pitch -= dy * sens * 0.88
      this.pitch = clamp(this.pitch, -1.35, 1.35)
    }
  }

  setVirtualMove(x: number, y: number) {
    this.virtualMove.x = clamp(x, -1, 1)
    this.virtualMove.y = clamp(y, -1, 1)
  }

  setSprintToggle(v: boolean) {
    this.sprintToggle = v
  }

  setRollInput(dir: number) {
    this.rollInput = clamp(dir, -1, 1)
  }

  /* ------------------------------------------------------------------ */
  /*  lifecycle methods                                                  */
  /* ------------------------------------------------------------------ */

  start() {
    if (this.started || this.disposed) return
    this.started = true
    this.lastFrame = performance.now()
    this.raf = requestAnimationFrame(this.loop)
    this.firePluginStart()
    this.pushSnapshot(true)
  }

  setPaused(v: boolean) {
    if (this.paused === v) return
    this.paused = v
    this.keys.clear()
    this.virtualMove.x = 0
    this.virtualMove.y = 0
    if (v) {
      this.clearTouchPointers()
      this.exitPointerLock()
    }
    this.pushSnapshot(true)
  }

  setModalPaused(v: boolean) {
    this.modalPaused = v
    if (v) {
      this.keys.clear()
      this.virtualMove.x = 0
      this.virtualMove.y = 0
      this.clearTouchPointers()
    }
  }

  setSensitivity(v: number) {
    this.sensitivity = clampSensitivity(v)
  }

  /**
   * 游戏中随时更新「不影响平衡」的玩家配置（个体适配 / 观感项：灵敏度、FOV、配色、
   * 视角摇晃、局部界面等），立即生效。世界配置与影响平衡的玩家配置（疾跑、小地图等）
   * 在对局中锁定：前者需另开一局，后者需在开局前设定，故此处一律忽略。
   */
  applyLiveConfig(next: MazeConfig): boolean {
    if (this.finished) return false
    const cur = this.cfg
    const player = localPlayerFieldsOf(next)
    let changed = false
    for (const [k, v] of Object.entries(player)) {
      if ((cur as unknown as Record<string, unknown>)[k] !== v) {
        (cur as unknown as Record<string, unknown>)[k] = v
        changed = true
      }
    }
    const sens = clampSensitivity(next.sensitivity ?? 1)
    if (sens !== this.sensitivity) { this.sensitivity = sens; changed = true }
    if (this.cfg.sprintControl !== 'button' || this.cfg.sprintMultiplier <= 1) this.sprintToggle = false
    if (!changed) return false
    if (this.touchPointers.size > 0) this.refreshTouchMode()
    this.applyLayerPalette()
    this.updateFog(0)
    this.pushSnapshot(true)
    return true
  }

  resize() {
    if (this.disposed) return
    const w = this.canvas.clientWidth || window.innerWidth
    const h = this.canvas.clientHeight || window.innerHeight
    if (w <= 0 || h <= 0) return
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  /* ------------------------------------------------------------------ */
  /*  main loop                                                          */
  /* ------------------------------------------------------------------ */

  private loop = (now: number) => {
    if (this.disposed) return
    this.raf = requestAnimationFrame(this.loop)
    const dtReal = Math.min(0.05, Math.max(0.001, (now - this.lastFrame) / 1000))
    this.lastFrame = now
    this.visualTime += dtReal
    const running = this.started && !this.paused && !this.modalPaused && !this.finished
    if (running) this.simulate(dtReal)
    this.updateVisuals(dtReal)
    if (this.pendingFovNotify !== null) {
      const fov = this.pendingFovNotify
      this.pendingFovNotify = null
      this.callbacks.onFovChange?.(fov)
    }
    this.renderer.render(this.scene, this.camera)
    if (this.started && now - this.lastSnapshotAt > 90) {
      this.lastSnapshotAt = now
      this.pushSnapshot(false)
    }
  }

  private simulate(dt: number) {
    const cfg = this.cfg
    const maze = this.maze

    if (this.timerStarted) {
      this.elapsedMs += dt * 1000
      this.stats.timeMs = this.elapsedMs
    }

    // 视角键
    if (!this.features.sixDof) {
      const turn = (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0)
      if (turn !== 0) this.yaw += turn * 2.1 * dt
    } else {
      const turn = (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0)
      if (turn !== 0) {
        this.quat.multiply(this.tmpQ1.setFromAxisAngle(this.axisY, turn * 2.1 * dt))
        this.quat.normalize()
      }
      const roll = ((this.keys.has('KeyC') ? 1 : 0) - (this.keys.has('KeyZ') ? 1 : 0)) + this.rollInput
      if (roll !== 0) {
        this.quat.multiply(this.tmpQ1.setFromAxisAngle(this.axisZ, -roll * 1.9 * dt))
        this.quat.normalize()
      }
    }

    // 输入方向
    const keyF = (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) - (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0)
    const keyR = (this.keys.has('KeyD') ? 1 : 0) - (this.keys.has('KeyA') ? 1 : 0)
    let fwd = clamp(keyF + this.virtualMove.y, -1, 1)
    let strafe = clamp(keyR + this.virtualMove.x, -1, 1)
    if (this.hasEffect('chaos')) strafe = -strafe
    const inputLen = Math.hypot(fwd, strafe)
    if (inputLen > 1) { fwd /= inputLen; strafe /= inputLen }

    // 疾跑：按配置的控制模式决定触发方式
    //  - button：Shift / 疾跑键切换（现状）
    //  - progressive：摇杆推得越深越接近疾跑（满推 = 疾跑，72% 以内为走路）
    //  - detach：摇杆手柄推出底盘范围外的「疾跑球」时瞬间开启（由摇杆调用 setSprintToggle）
    const keySprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight')
    let sprintFactor = 1
    if (cfg.sprintMultiplier > 1) {
      if (cfg.sprintControl === 'progressive') {
        const mag = Math.min(1, Math.hypot(this.virtualMove.x, this.virtualMove.y))
        const t = clamp((mag - 0.72) / 0.28, 0, 1)
        sprintFactor = lerp(1, cfg.sprintMultiplier, t)
        if (keySprint || this.sprintToggle) sprintFactor = Math.max(sprintFactor, cfg.sprintMultiplier)
      } else {
        // button 与 detach 都由布尔开关决定是否处于疾跑状态
        const on = keySprint || this.sprintToggle
        sprintFactor = on ? cfg.sprintMultiplier : 1
      }
    }
    const sprinting = sprintFactor > 1.001
    let speedMul = 1
    if (this.hasEffect('swift1')) speedMul *= 1.25
    if (this.hasEffect('swift2')) speedMul *= 1.5
    if (this.hasEffect('slow1')) speedMul *= 0.72
    const speed = BASE_SPEED * sprintFactor * speedMul

    if (inputLen > 0.01) {
      let dx = 0, dz = 0, dy = 0
      if (this.features.sixDof) {
        this.tmpV1.set(0, 0, -1).applyQuaternion(this.quat)
        this.tmpV2.set(1, 0, 0).applyQuaternion(this.quat)
        dx = this.tmpV1.x * fwd + this.tmpV2.x * strafe
        dy = this.tmpV1.y * fwd + this.tmpV2.y * strafe
        dz = this.tmpV1.z * fwd + this.tmpV2.z * strafe
      } else {
        const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw)
        const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw)
        dx = fx * fwd + rx * strafe
        dz = fz * fwd + rz * strafe
      }
      const l = Math.hypot(dx, dy, dz) || 1
      dx = (dx / l) * speed * dt
      dy = (dy / l) * speed * dt
      dz = (dz / l) * speed * dt
      this.movePlayer(dx, dz, dy, dt, sprinting)
    } else {
      this.stepDistance = 0
    }

    // 物品效果计时
    this.updateEffects(dt)
    // 收集品
    this.checkPickups(dt)
    // 理智 & 相位
    this.updateOverlap(dt)
    // 追猎者与幽灵
    this.updateActors(dt)
    // 进度 & 雾
    this.updateProgress(false)
    this.updateFog(dt)
    // 插件
    this.tickPlugins(dt)
    // 网络
    const now = performance.now()
    if (now - this.lastNetSend > 90) {
      this.lastNetSend = now
      this.emitNetState()
    }
  }

  private movePlayer(dx: number, dz: number, dy: number, dt: number, sprinting: boolean) {
    const maze = this.maze
    const phase = this.hasEffect('phase')
    const ox = this.px, oy = this.py, oz = this.pz
    if (this.features.sixDof) {
      // 六自由度：高于墙顶时可自由飞越迷宫；贴地时与普通模式一样做圆 vs 墙体推出
      const nextY = clamp(this.py + dy, SIXDOF_MIN_Y, Math.max(SIXDOF_MIN_Y, this.cfg.sixdofWallHeight))
      const aboveWalls = nextY > WALL_HEIGHT + 0.12
      if (aboveWalls || phase) {
        this.px += dx
        this.pz += dz
      } else {
        const [rx, rz] = resolveCircle(maze, this.px + dx, this.pz + dz, PLAYER_RADIUS)
        this.px = rx
        this.pz = rz
      }
      this.px = clamp(this.px, PLAYER_RADIUS, maze.w - PLAYER_RADIUS)
      this.pz = clamp(this.pz, PLAYER_RADIUS, maze.h - PLAYER_RADIUS)
      const cellX = clamp(Math.floor(this.px), 0, maze.w - 1)
      const cellZ = clamp(Math.floor(this.pz), 0, maze.h - 1)
      const overWall = maze.grid[cellZ * maze.w + cellX] === 1
      // 降落到墙格上方时停在墙顶，不会穿进正方体里
      this.py = overWall ? Math.max(nextY, WALL_HEIGHT + 0.16) : nextY
    } else {
      if (phase) {
        this.px += dx
        this.pz += dz
      } else {
        const [rx, rz] = resolveCircle(maze, this.px + dx, this.pz + dz, PLAYER_RADIUS)
        this.px = rx
        this.pz = rz
      }
      this.px = clamp(this.px, PLAYER_RADIUS, maze.w - PLAYER_RADIUS)
      this.pz = clamp(this.pz, PLAYER_RADIUS, maze.h - PLAYER_RADIUS)
      this.py = EYE_HEIGHT
    }
    const moved = Math.hypot(this.px - ox, this.pz - oz, this.features.sixDof ? this.py - oy : 0)
    if (moved > 0.0005) {
      if (!this.timerStarted) {
        this.timerStarted = true
        this.emit({ type: 'toast', message: this.sessionMode === 'casual' ? '开始走动 · 娱乐模式不计时' : '计时开始', tone: 'default' })
      }
      this.stepDistance += moved
      this.stats.steps = Math.round((this.stats.steps || 0) + moved * 10) / 10
      this.bobPhase += moved * (sprinting ? 2.5 : 2.15)
      this.stepDistance = this.stepDistance % 1000
      // 进入新格
      const cx = Math.floor(this.px), cz = Math.floor(this.pz)
      const cellIdx = cz * maze.w + cx
      if (cellIdx !== this.lastCellIdx) {
        this.lastCellIdx = cellIdx
        this.onEnterCell(cx, cz, cellIdx)
      }
    }
    if (this.stepDistance === 0) this.stepDistance = 0
  }

  private onEnterCell(cx: number, cz: number, cellIdx: number) {
    const layer = this.activeLayer
    if (this.features.overlap) {
      if (layer.explored[cellIdx] === 0) {
        layer.explored[cellIdx] = 1
        if (this.timerStarted) {
          this.sanity = clamp(this.sanity + 2.2, 0, 100)
          this.sinceNewCell = 0
        }
      } else if (this.timerStarted) {
        this.sanity = clamp(this.sanity - 0.02 * this.cfg.overlapFear, 0, 100)
      }
    }
    this.revealAround(layer, cx, cz, 3)
    this.updateProgress(true)
  }

  private checkPickups(dt: number) {
    const layer = this.activeLayer
    const magnet = this.hasEffect('magnet')
    // 磁铁吸附
    if (magnet) {
      const R = 5
      for (const b of layer.beans) {
        if (b.eaten) continue
        const dx = this.px - b.x, dz = this.pz - b.z
        const d = Math.hypot(dx, dz)
        if (d < R && d > 0.1) {
          const step = Math.min(d, 5.2 * dt)
          b.x += (dx / d) * step
          b.z += (dz / d) * step
        }
      }
      for (const it of layer.items) {
        if (it.taken) continue
        const dx = this.px - it.x, dz = this.pz - it.z
        const d = Math.hypot(dx, dz)
        if (d < R && d > 0.1) {
          const step = Math.min(d, 5.2 * dt)
          it.x += (dx / d) * step
          it.z += (dz / d) * step
        }
      }
    }
    // 豆子：无磁铁时只查玩家身边 3×3 格（满铺豆子后 O(1)），有磁铁时才扫全量
    if (magnet || !layer.beanAt) {
      for (const b of layer.beans) {
        if (b.eaten) continue
        if (Math.abs(b.x - this.px) < 0.5 && Math.abs(b.z - this.pz) < 0.5 && Math.hypot(b.x - this.px, b.z - this.pz) < 0.48) {
          this.collectBean(b, true)
        }
      }
    } else {
      const maze = this.maze
      const pcx = Math.floor(this.px), pcz = Math.floor(this.pz)
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          const cx = pcx + dx, cz = pcz + dz
          if (cx < 0 || cz < 0 || cx >= maze.w || cz >= maze.h) continue
          const b = layer.beanAt.get(cz * maze.w + cx)
          if (!b || b.eaten) continue
          if (Math.hypot(b.x - this.px, b.z - this.pz) < 0.48) this.collectBean(b, true)
        }
      }
    }
    // 道具
    for (const it of layer.items) {
      if (it.taken) continue
      if (Math.hypot(it.x - this.px, it.z - this.pz) < 0.56) {
        this.collectItem(it, true)
      }
    }
  }

  private collectBean(b: BeanEntity, byMe: boolean): boolean {
    if (b.eaten) return false
    b.eaten = true
    b.mesh.visible = false
    if (byMe) {
      if (!this.revisitStage) {
        this.stats.beansEaten += 1
        this.emit({ type: 'net', payload: { type: 'bean', id: b.id } })
      }
      this.pushSnapshot(false)
    }
    return true
  }

  private collectItem(it: ItemEntity, byMe: boolean) {
    if (it.taken) return
    it.taken = true
    it.sprite.visible = false
    it.ring.visible = false
    if (!byMe) return
    this.emit({ type: 'net', payload: { type: 'item', id: it.id } })
    this.applyItem(it.itemId)
  }

  /** 远端玩家已拾取某实体：仅移除表现 */
  netRemoveEntity(id: string) {
    for (const layer of this.layers) {
      if (id.includes(`-l${layer.index}-b`)) {
        const b = layer.beans.find((x) => x.id === id)
        if (b) { b.eaten = true; b.mesh.visible = false }
      }
      if (id.includes(`-l${layer.index}-i`)) {
        const it = layer.items.find((x) => x.id === id)
        if (it) { it.taken = true; it.sprite.visible = false; it.ring.visible = false }
      }
    }
  }

  private applyItem(itemId: ItemId) {
    const def = ITEM_DEFS[itemId]
    this.emit({ type: 'toast', message: `${def.name} · ${def.description}`, tone: def.kind === 'debuff' ? 'warning' : def.kind === 'treasure' ? 'success' : 'default' })
    switch (itemId) {
      case 'treasure':
        this.stats.treasure += 1
        break
      case 'armor':
        this.stats.miscPickups += 1
        this.armorCount += 1
        break
      case 'pickaxe':
        this.stats.miscPickups += 1
        this.pickaxeCharges += 1
        break
      case 'teleFixed':
        this.stats.miscPickups += 1
        this.modalPaused = true
        this.callbacks.onAction('teleFixed')
        break
      case 'teleRandom': {
        this.stats.miscPickups += 1
        const maze = this.maze
        const cells = pickCells(maze, 24, hashString(`tp:${this.elapsedMs}:${Math.random()}`) >>> 0, { minExitDist: 0 })
        const far = cells.filter(([x, z]) => Math.hypot(x + 0.5 - this.px, z + 0.5 - this.pz) > 6)
        const pick = far[0] ?? cells[0]
        if (pick) {
          this.px = pick[0] + 0.5
          this.pz = pick[1] + 0.5
          this.timerStarted = true
          this.revealAround(this.activeLayer, pick[0], pick[1], 3)
          this.lastCellForProgress = -1
          this.afterTeleportFx()
        }
        break
      }
      case 'echo':
        if (this.features.overlap) {
          this.stats.miscPickups += 1
          this.sanity = clamp(this.sanity + 15, 0, 100)
        } else {
          this.stats.miscPickups += 1
          this.extraLines.push({ label: '回响（宝物）', detail: '非重合世界中的回响', points: 80, kind: 'bonus' })
        }
        break
      case 'eagle':
        this.stats.miscPickups += 1
        this.revealAround(this.activeLayer, Math.floor(this.px), Math.floor(this.pz), 13)
        this.addEffect('eagle', def.duration ?? 6)
        break
      case 'phase':
        this.stats.miscPickups += 1
        this.addEffect('phase', def.duration ?? 4)
        break
      default:
        if (def.duration) {
          this.stats.miscPickups += 1
          this.addEffect(itemId, def.duration)
        }
    }
    this.updateActiveEchoes(false)
    this.pushSnapshot(true)
  }

  /* ------------------------------------------------------------------ */
  /*  overlap sanity & phases                                            */
  /* ------------------------------------------------------------------ */

  private updateOverlap(dt: number) {
    if (!this.features.overlap) return
    this.resonateCooldown = Math.max(0, this.resonateCooldown - dt)
    this.updateActiveEchoes(false)
    if (!this.timerStarted) return
    const fear = this.cfg.overlapFear
    // 自然流失
    let decay = 0.35 + fear * 0.26
    this.sinceNewCell += dt
    if (this.sinceNewCell > 5) decay += 0.3 * fear
    this.sanity = clamp(this.sanity - decay * dt, 0, 100)

    // 低理智相位漂移
    if (this.sanity < 58) {
      this.driftCooldown -= dt
      if (this.driftCooldown <= 0) {
        const k = this.overlayStrands
        const weights = this.affinity.map((a, i) => (i === this.dominant ? a * 0.45 : a + 0.12))
        const total = weights.reduce((s, v) => s + v, 0)
        let r = Math.random() * total
        let pick = this.dominant
        for (let i = 0; i < k; i++) {
          r -= weights[i]
          if (r <= 0) { pick = i; break }
        }
        const interval = lerp(0.95, 4.4, this.sanity / 58) / (1 + (fear - 1) * 0.08)
        this.driftCooldown = interval
        if (pick !== this.dominant) {
          this.shiftDominant(pick)
          this.toast(`理智动摇 · 相位漂移至「相位 ${'ABCDE'[pick]}」`, 'warning')
        }
      }
    } else {
      this.driftCooldown = Math.min(this.driftCooldown, 0.6)
    }
  }

  private shiftDominant(idx: number) {
    if (!this.features.overlap) return
    if (idx === this.dominant) return
    this.dominant = idx
    const oldMaze = this.maze
    const nextMaze = this.maze
    // 材质当前相位缓存
    const pcx = Math.floor(this.px), pcz = Math.floor(this.pz)
    if (pcx < 0 || pcz < 0 || pcx >= nextMaze.w || pcz >= nextMaze.h || nextMaze.grid[pcz * nextMaze.w + pcx] === 1) {
      // 被新相位的墙吞没：推向最近通道
      const open = nearestOpenCell(nextMaze, clamp(pcx, 0, nextMaze.w - 1), clamp(pcz, 0, nextMaze.h - 1), 40) ?? oldMaze.start
      this.px = open[0] + 0.5
      this.pz = open[1] + 0.5
      this.lastCellForProgress = -1
    }
    // 幽灵也一起被新相位挤到通道中
    for (const g of this.chasers) this.snapGhostToMaze(g)
    for (const g of this.pacGhosts) this.snapGhostToMaze(g)
    this.updateActiveEchoes(true)
    this.refreshWaypointMeshes()
    this.syncChunks(true)
    this.emit({ type: 'glitch' })
    this.updateProgress(true)
    this.pushSnapshot(true)
  }

  private snapGhostToMaze(g: Chaser | PacGhost) {
    const maze = this.maze
    const cx = clamp(Math.floor(g.x), 0, maze.w - 1)
    const cz = clamp(Math.floor(g.z), 0, maze.h - 1)
    if (maze.grid[cz * maze.w + cx] === 1) {
      const open = nearestOpenCell(maze, cx, cz, 20)
      if (open) {
        g.x = open[0] + 0.5; g.z = open[1] + 0.5
        g.cx = open[0]; g.cz = open[1]; g.nx = open[0]; g.nz = open[1]
        g.pcx = open[0]; g.pcz = open[1]
        g.prog = 1; g.prevCx = open[0]; g.prevCz = open[1]
      }
    }
  }

  resonateTo(idx: number): boolean {
    if (!this.features.overlap) return false
    if (idx < 0 || idx >= this.overlayStrands) return false
    if (this.resonateCooldown > 0) {
      this.toast('相位还未平复，稍等片刻', 'default')
      return false
    }
    this.resonateCooldown = 1.4
    this.affinity[idx] = (this.affinity[idx] ?? 0.3) + (idx === this.dominant ? 0.22 : 0.55)
    if (idx === this.dominant) {
      this.toast(`更深的共鸣 · 相位 ${'ABCDE'[idx]} 更稳定了`, 'default')
      return true
    }
    this.stats.resonances += 1
    this.shiftDominant(idx)
    this.toast(`与「相位 ${'ABCDE'[idx]}」共鸣 · 世界随之改写`, 'success')
    this.pushSnapshot(true)
    return true
  }

  cycleResonate() {
    if (!this.features.overlap) return
    const next = (this.dominant + 1) % this.overlayStrands
    this.resonateTo(next)
  }

  /* ------------------------------------------------------------------ */
  /*  actors: chasers & pac ghosts                                       */
  /* ------------------------------------------------------------------ */

  private spawnActorsForLayer(isLayerChange: boolean) {
    // 清理旧的幽灵组（保留梯子 & 收集品）
    this.clearActors()
    const layer = this.activeLayer
    const maze = this.maze
    const layerStart = this.getMaze(this.currentLayer, 0).start

    if (this.features.chasers) {
      const specs = this.cfg.escapeGhosts.slice(0, maxChasersFor(this.cfg.width, this.cfg.height))
      const randCells = pickCells(maze, Math.max(16, specs.length * 6), hashString(`chaser:${this.stageSeed}:${this.currentLayer}`) >>> 0, { minExitDist: 0 })
      let randIdx = 0
      specs.forEach((spec, i) => {
        let cx = layerStart[0], cz = layerStart[1]
        if (spec.spawn === 'random') {
          // 取离起点较远的随机格
          for (let tries = 0; tries < randCells.length; tries++) {
            const cand = randCells[randIdx++ % randCells.length]
            if (Math.abs(cand[0] - layerStart[0]) + Math.abs(cand[1] - layerStart[1]) > 6 || tries === randCells.length - 1) {
              cx = cand[0]; cz = cand[1]; break
            }
          }
        }
        const group = this.makeChaserMesh(i)
        this.actorGroup.add(group)
        this.chasers.push({
          id: `chaser-${i}`, cx, cz, nx: cx, nz: cz, pcx: cx, pcz: cz, prog: 1,
          prevCx: cx, prevCz: cz,
          x: cx + 0.5 + (spec.spawn === 'start' ? Math.cos(i * 2.1) * 0.18 : 0),
          z: cz + 0.43 + (spec.spawn === 'start' ? Math.sin(i * 2.1) * 0.18 : 0),
          strength: spec.strength, spawn: spec.spawn, scatter: 0, seed: i * 17 + 3, group,
        })
      })
      this.chaserGrace = isLayerChange && this.timerStarted ? Math.min(6, this.escapeGraceBase) : this.escapeGraceBase
    } else {
      this.chaserGrace = 0
    }

    if (this.features.pacGhosts) {
      const count = this.cfg.pacGhostCount
      const cells = pickCells(maze, Math.max(12, count * 5), hashString(`pac:${this.stageSeed}:${this.currentLayer}`) >>> 0, { minExitDist: 0 })
      const pool = cells.filter((c) => Math.abs(c[0] - layerStart[0]) + Math.abs(c[1] - layerStart[1]) > 4)
      const source = pool.length >= count ? pool : cells
      for (let i = 0; i < count; i++) {
        const cand = source[i % Math.max(1, source.length)] ?? [layerStart[0], layerStart[1]]
        const cx = cand[0], cz = cand[1]
        const group = this.makePacMesh(i)
        this.actorGroup.add(group)
        const gx = cx + 0.5, gz = cz + 0.5
        this.pacGhosts.push({
          id: `pac-${i}`, cx, cz, nx: cx, nz: cz, pcx: cx, pcz: cz, prog: 1, prevCx: cx, prevCz: cz,
          x: gx, z: gz,
          color: PAC_COLORS[i % PAC_COLORS.length], strength: this.cfg.pacGhostStrength,
          scatter: 2.2, seed: i * 31 + 5, group,
        })
        group.position.set(gx, 0.05, gz)
      }
    }
    this.stats.livesLeft = 3
    this.stats.armorLeft = this.armorCount
    void layer
  }

  private makeChaserMesh(index: number): THREE.Group {
    const g = new THREE.Group()
    const bodyMat = new THREE.MeshBasicMaterial({ color: '#060609', transparent: true, opacity: 0.93 })
    const body = new THREE.Mesh(new THREE.ConeGeometry(0.36, 1.35, 16, 1, true), bodyMat)
    body.position.y = 0.95
    g.add(body)
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.25, 16, 12), bodyMat)
    head.position.y = 1.52
    g.add(head)
    const eyeMat = new THREE.MeshBasicMaterial({ color: '#ff3b30', fog: false })
    for (const sx of [-0.085, 0.085]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), eyeMat)
      eye.position.set(sx, 1.55, -0.21)
      g.add(eye)
    }
    const glow = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRadialTexture('rgba(255,59,48,0.55)'),
      transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    }))
    glow.scale.set(1.6, 1.6, 1)
    glow.position.y = 1.25
    g.add(glow)
    g.scale.setScalar(VERT * 1.1)
    g.userData.index = index
    return g
  }

  private makePacMesh(index: number): THREE.Group {
    const color = PAC_COLORS[index % PAC_COLORS.length]
    const g = new THREE.Group()
    const mat = new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.45, roughness: 0.5 })
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.3, 20, 16), mat)
    body.scale.set(1, 1.05, 1)
    body.position.y = 0.6
    g.add(body)
    const skirt = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.36, 20, 1, true), mat)
    skirt.position.y = 0.32
    g.add(skirt)
    const white = new THREE.MeshBasicMaterial({ color: '#ffffff' })
    const black = new THREE.MeshBasicMaterial({ color: '#111318' })
    for (const sx of [-0.105, 0.105]) {
      const eyeW = new THREE.Mesh(new THREE.SphereGeometry(0.085, 12, 10), white)
      eyeW.position.set(sx, 0.66, 0.255); eyeW.scale.set(1, 1.15, 0.6)
      g.add(eyeW)
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.044, 10, 8), black)
      pupil.position.set(sx * 0.85, 0.66, 0.315)
      g.add(pupil)
    }
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({
      map: makeRadialTexture(`${color}aa`), transparent: true, opacity: 0.28, depthWrite: false, blending: THREE.AdditiveBlending,
    }))
    halo.scale.set(1.5, 1.5, 1); halo.position.y = 0.58
    g.add(halo)
    g.scale.setScalar(VERT * 1.15)
    return g
  }

  private bfsField: Int32Array | null = null
  private bfsCell = -1
  private bfsAge = 9

  private computePlayerBfs(): Int32Array {
    const maze = this.maze
    const w = maze.w, h = maze.h
    const dist = new Int32Array(w * h).fill(-1)
    const queue = new Int32Array(w * h)
    let head = 0, tail = 0
    const sx = clamp(Math.floor(this.px), 0, w - 1)
    const sz = clamp(Math.floor(this.pz), 0, h - 1)
    const si = sz * w + sx
    if (maze.grid[si] === 1) return dist
    dist[si] = 0
    queue[tail++] = si
    while (head < tail) {
      const cur = queue[head++]
      const cx = cur % w, cz = (cur / w) | 0
      const nd = dist[cur] + 1
      if (cx > 0 && maze.grid[cur - 1] === 0 && dist[cur - 1] < 0) { dist[cur - 1] = nd; queue[tail++] = cur - 1 }
      if (cx < w - 1 && maze.grid[cur + 1] === 0 && dist[cur + 1] < 0) { dist[cur + 1] = nd; queue[tail++] = cur + 1 }
      if (cz > 0 && maze.grid[cur - w] === 0 && dist[cur - w] < 0) { dist[cur - w] = nd; queue[tail++] = cur - w }
      if (cz < h - 1 && maze.grid[cur + w] === 0 && dist[cur + w] < 0) { dist[cur + w] = nd; queue[tail++] = cur + w }
    }
    return dist
  }

  private updateActors(dt: number) {
    const hasAny = this.chasers.length > 0 || this.pacGhosts.length > 0
    if (!hasAny) return
    const maze = this.maze

    // 追猎者安全期
    if (this.features.chasers && this.chaserGrace > 0 && this.timerStarted) {
      this.chaserGrace = Math.max(0, this.chaserGrace - dt)
      if (this.chaserGrace === 0) this.toast('它们醒了', 'danger')
    }

    // 定期重算 BFS 流场
    this.bfsAge += dt
    const bfsInterval = maze.w * maze.h > 160000 ? 0.9 : 0.35
    if (this.timerStarted && this.bfsAge > bfsInterval) {
      this.bfsAge = 0
      this.bfsField = this.computePlayerBfs()
      this.bfsCell = Math.floor(this.pz) * maze.w + Math.floor(this.px)
    }
    const bfs = this.bfsField && this.timerStarted ? this.bfsField : null

    for (const g of this.chasers) {
      if (g.scatter > 0) { g.scatter -= dt; continue }
      if (!this.timerStarted || this.chaserGrace > 0) continue
      // 速度按原 3.7 格/秒时的相对倍率折算，保持追逐难度不变
      const speed = BASE_SPEED * (0.4 + g.strength * 0.06)
      this.stepGhost(g, speed, dt, bfs, false)
      this.updateGhostMesh(g.group, g.x, g.z, 0.1)
      // 碰撞（六自由度飞在墙顶之上时不会被地面的追猎者碰到）
      const dy = this.features.sixDof ? Math.abs(this.py - EYE_HEIGHT) : 0
      if (this.invulnerable <= 0 && Math.hypot(g.x - this.px, g.z - this.pz) < 0.62 && dy < 0.7) {
        this.onCaughtByChaser(g)
        if (this.finished) return
      }
    }

    for (const g of this.pacGhosts) {
      if (g.scatter > 0) g.scatter -= dt
      const speed = BASE_SPEED * (0.32 + g.strength * 0.06)
      this.stepGhost(g, speed, dt, bfs, true)
      this.updateGhostMesh(g.group, g.x, g.z, 0.02)
      if (this.invulnerable <= 0 && Math.hypot(g.x - this.px, g.z - this.pz) < 0.58) {
        this.onCaughtByPac(g)
        if (this.finished) return
      }
    }
  }

  private updateGhostMesh(group: THREE.Group, x: number, z: number, bobAmp: number) {
    group.position.x = x
    group.position.z = z
    group.position.y = bobAmp > 0 ? 0.025 + Math.sin(this.visualTime * 3.1 + x) * bobAmp * 0.33 : 0.05
  }

  /**
   * 让幽灵沿着 BFS 流场（或随机游走）前进一格。流场不可达时直线穿墙逼近，保证不会呆立。
   */
  private stepGhost(g: Chaser | PacGhost, speed: number, dt: number, bfs: Int32Array | null, wanderWhenFar: boolean) {
    const maze = this.maze
    const w = maze.w, h = maze.h
    const centerX = (cx: number) => cx + 0.5
    // 当前位于某格中，先移动到 nx,nz 的中心
    if (g.prog >= 1) {
      // 到达 nx,nz，确定下一格
      g.cx = g.nx; g.cz = g.nz
      g.prevCx = g.pcx; g.prevCz = g.pcz
      g.pcx = g.cx; g.pcz = g.cz
      g.prog = 1
      const curIdx = g.cz * w + g.cx
      if (curIdx < 0 || curIdx >= w * h || maze.grid[curIdx] === 1) {
        this.snapGhostToMaze(g)
      }
      const cx = clamp(g.cx, 0, w - 1), cz = clamp(g.cz, 0, h - 1)
      const curD = bfs ? bfs[cz * w + cx] : -1
      const nbrs: [number, number][] = []
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx, nz = cz + dz
        if (nx < 0 || nz < 0 || nx >= w || nz >= h) continue
        if (maze.grid[nz * w + nx] !== 0) continue
        nbrs.push([nx, nz])
      }
      let next: [number, number] | null = null
      if (wanderWhenFar && (g.scatter > 0 || curD < 0 || curD > 12)) {
        // 随机游走，尽量不回头
        const fwd = nbrs.filter(([nx, nz]) => !(nx === g.pcx && nz === g.pcz))
        const pool = fwd.length ? fwd : nbrs
        if (pool.length) next = pool[Math.floor(Math.random() * pool.length)]
      } else if (curD >= 0) {
        let bestD = curD
        const bestOpts: [number, number][] = []
        for (const [nx, nz] of nbrs) {
          const nd = bfs![nz * w + nx]
          if (nd < 0) continue
          if (nd < bestD) { bestD = nd; bestOpts.length = 0; bestOpts.push([nx, nz]) }
          else if (nd === bestD) bestOpts.push([nx, nz])
        }
        if (bestOpts.length) next = bestOpts[Math.floor(Math.random() * bestOpts.length)]
      }
      if (!next) {
        // 流场不可达：直线穿墙追踪（幽灵可以短暂穿墙，保证不会卡死）
        const dx = this.px - g.x, dz = this.pz - g.z
        const d = Math.hypot(dx, dz) || 1
        g.x += (dx / d) * speed * 0.62 * dt
        g.z += (dz / d) * speed * 0.62 * dt
        g.cx = clamp(Math.floor(g.x), 0, w - 1)
        g.cz = clamp(Math.floor(g.z), 0, h - 1)
        g.pcx = g.cx; g.pcz = g.cz
        g.nx = g.cx; g.nz = g.cz
        g.prog = 1
        return
      }
      g.nx = next[0]; g.nz = next[1]; g.prog = 0
    }
    g.prog = Math.min(1, g.prog + (speed * dt) / 1.0)
    g.x = lerp(centerX(g.cx), centerX(g.nx), g.prog)
    g.z = lerp(g.cz + 0.5, g.nz + 0.5, g.prog)
  }

  private tryAbsorbArmor(): boolean {
    if (this.armorCount > 0) {
      this.armorCount -= 1
      this.invulnerable = Math.max(this.invulnerable, 2.6)
      this.emit({ type: 'toast', message: '复活甲碎裂 · 抵挡了一次袭击', tone: 'success' })
      return true
    }
    return false
  }

  private onCaughtByChaser(g: Chaser) {
    if (this.tryAbsorbArmor()) {
      g.scatter = 3.2
      // 弹开一点距离
      const dx = g.x - this.px, dz = g.z - this.pz
      const d = Math.hypot(dx, dz) || 1
      g.x += (dx / d) * 1.2; g.z += (dz / d) * 1.2
      g.nx = clamp(Math.floor(g.x), 0, this.maze.w - 1); g.nz = clamp(Math.floor(g.z), 0, this.maze.h - 1)
      g.cx = g.nx; g.cz = g.nz; g.prog = 1
      this.pushSnapshot(true)
      return
    }
    this.finishRun(false, '被追猎者追上了')
  }

  private onCaughtByPac(g: PacGhost) {
    if (this.invulnerable > 0) return
    if (this.tryAbsorbArmor()) {
      g.scatter = 3.5
      return
    }
    this.stats.livesLeft -= 1
    g.scatter = 2.6
    if (this.stats.livesLeft <= 0) {
      this.finishRun(false, '被幽灵夺走了全部三次机会')
      return
    }
    this.emit({ type: 'glitch' })
    this.emit({ type: 'toast', message: `被幽灵碰到了 · 还剩 ${this.stats.livesLeft} 次机会`, tone: 'danger' })
    const maze = this.getMaze(this.currentLayer, 0)
    this.px = maze.start[0] + 0.5
    this.pz = maze.start[1] + 0.5
    this.py = EYE_HEIGHT
    this.invulnerable = 2.6
    this.lastCellForProgress = -1
    for (const pg of this.pacGhosts) pg.scatter = 2.8
    this.afterTeleportFx()
  }

  /* ------------------------------------------------------------------ */
  /*  interactions: ladder / pickaxe                                     */
  /* ------------------------------------------------------------------ */

  getNearLadder(maxDist = 1.15): LadderInfo | null {
    const layer = this.activeLayer
    let best: LadderInfo | null = null
    let bd = maxDist
    for (const l of layer.ladders) {
      const d = Math.hypot(l.x + 0.5 - this.px, l.z + 0.5 - this.pz)
      if (d < bd) {
        if (this.features.sixDof && Math.abs(this.py - EYE_HEIGHT) > 0.7) continue
        bd = d; best = l
      }
    }
    return best
  }

  interact() {
    if (this.paused || this.modalPaused || this.finished) return
    const ladder = this.getNearLadder()
    if (ladder) {
      this.climbLadder(ladder)
      return
    }
    if (this.pickaxeCharges > 0) {
      this.usePickaxe()
    }
  }

  private climbLadder(l: LadderInfo) {
    this.currentLayer = l.toLayer
    const targetMaze = this.maze
    this.px = l.tx + 0.5
    this.pz = l.tz + 0.5
    this.py = EYE_HEIGHT
    this.yaw = this.bestYawAt(targetMaze, l.tx, l.tz)
    this.pitch = 0
    this.quat.setFromEuler(new THREE.Euler(0, this.yaw, 0, 'YXZ'))
    this.invulnerable = Math.max(this.invulnerable, 1.0)
    this.lastCellForProgress = -1
    this.layerProgress = 0
    this.applyLayerPalette()
    this.syncPortal()
    this.spawnActorsForLayer(true)
    this.updateActiveEchoes(true)
    this.refreshWaypointMeshes()
    const cellIdx = l.tz * targetMaze.w + l.tx
    this.activeLayer.explored[cellIdx] = 1
    this.lastCellIdx = cellIdx
    this.revealAround(this.activeLayer, l.tx, l.tz, 3)
    this.syncChunks(true)
    this.emit({ type: 'glitch' })
    this.emit({ type: 'layer', layer: this.currentLayer })
    this.emit({ type: 'toast', message: `来到第 ${this.currentLayer + 1} 层`, tone: 'success' })
    this.updateProgress(true)
    this.pushSnapshot(true)
  }

  usePickaxe(): boolean {
    if (this.finished || this.paused || this.modalPaused) return false
    if (this.pickaxeCharges <= 0) {
      this.toast('还没有镐子 · 去拾取一件吧', 'warning')
      return false
    }
    const face = this.getAimedWall()
    if (!face) {
      this.toast('对准 3 格以内的一面墙再使用镐子', 'warning')
      return false
    }
    if (face.wx <= 0 || face.wz <= 0 || face.wx >= this.maze.w - 1 || face.wz >= this.maze.h - 1) {
      this.toast('外墙太厚，镐子敲不开', 'warning')
      return false
    }
    const maze = this.maze
    const idx = face.wz * maze.w + face.wx
    if (maze.grid[idx] !== 1) return false
    maze.grid[idx] = 0
    reopenMaze(maze)
    this.pickaxeCharges -= 1
    this.stats.pickaxeBreaks += 1
    this.syncChunks(true)
    this.emit({ type: 'glitch' })
    this.emit({ type: 'toast', message: '墙体碎裂，一条新路出现了', tone: 'success' })
    this.updateProgress(true)
    this.pushSnapshot(true)
    return true
  }

  /* ------------------------------------------------------------------ */
  /*  progress, portal & fog                                             */
  /* ------------------------------------------------------------------ */

  private updateProgress(force: boolean) {
    const maze = this.maze
    const w = maze.w, h = maze.h
    const cx = clamp(Math.floor(this.px), 0, w - 1)
    const cz = clamp(Math.floor(this.pz), 0, h - 1)
    const idx = cz * w + cx
    if (force || idx !== this.lastCellForProgress) {
      this.lastCellForProgress = idx
      const d = maze.dist[idx]
      const base = this.getMaze(this.currentLayer, 0)
      const startD = base.dist[base.start[1] * base.w + base.start[0]]
      if (d >= 0 && startD > 0) {
        this.layerProgress = clamp(1 - d / startD, 0, 1)
      }
    }
    const count = this.layers.length
    this.progress = clamp((this.currentLayer + this.layerProgress) / count, 0, 1)
    // 终点检测
    if (!this.finished && this.currentLayer === this.layers.length - 1) {
      const ex = this.getMaze(this.currentLayer, 0).exit
      const dx = Math.abs(this.px - (ex[0] + 0.5))
      const dz = Math.abs(this.pz - (ex[1] + 0.5))
      const near = dx < 0.52 && dz < 0.52
      const yOk = !this.features.sixDof || Math.abs(this.py - EYE_HEIGHT) < 0.6
      if (near && yOk) this.onReachExit()
    }
  }

  private onReachExit() {
    if (this.finished) return
    if (!this.features.infinite) {
      this.finishRun(true)
      return
    }
    const clearedNo = this.stageIndex + 1
    const revisit = this.stageIndex < this.maxStageCleared
    if (revisit) {
      // 从旧段再次走到出口：不重复结算奖励，继续向前回到已抵达的最远一段
      this.archiveCurrentStage()
      const nextIndex = this.stageIndex + 1
      this.emit({ type: 'stage', stage: nextIndex + 1 })
      this.emit({ type: 'toast', message: `继续向前 · 回到第 ${nextIndex + 1} 段`, tone: 'default' })
      this.buildStage(nextIndex, false, { keepGear: true, preserveStats: true })
      this.invulnerable = 1.5
      return
    }
    const clearBonus = 160 * clearedNo
    const allBeans = this.features.beans && this.stats.beansTotal > 0 && this.stats.beansEaten >= this.stats.beansTotal
    this.stats.stagesCleared = clearedNo
    this.stats.stageBonus += clearBonus
    const total = this.totalStages
    if (clearedNo < total) {
      // 中间段：把本段豆子分并入累计，重置当前段统计；上一段已建好的地图保留
      if (this.features.beans) {
        this.stats.stageBonus += this.stats.beansEaten * 12 + (allBeans ? 120 : 0)
        this.stats.beansEaten = 0
      }
      this.archiveCurrentStage()
      this.maxStageCleared = Math.max(this.maxStageCleared, clearedNo)
      this.emit({ type: 'stage', stage: clearedNo + 1 })
      this.emit({ type: 'toast', message: `第 ${clearedNo} 段已建成 · 世界继续延伸（+${clearBonus}）`, tone: 'success' })
      this.buildStage(clearedNo, false)
      this.invulnerable = 1.5
      return
    }
    // 最后一段：保留当前豆子交给结算，stageBonus 只加营造奖励
    this.finishRun(true)
  }

  /** 无限世界：返回上一段已建好的回廊（保留统计与随身物品） */
  returnToPreviousStage(): boolean {
    if (!this.features.infinite || this.finished || this.stageIndex <= 0) return false
    this.archiveCurrentStage()
    const saved = { ...this.stats }
    const target = this.stageIndex - 1
    this.buildStage(target, false, { keepGear: true, preserveStats: true })
    // buildStage 用传入的 savedStats 还原累计统计，这里再同步一遍避免差异
    this.stats = saved
    this.stats.layersCount = this.layers.length
    this.stats.timeMs = this.elapsedMs
    // 落点放在终点的相邻可通行格（站在出口旁但不会立刻再次触发通关）
    const layerIdx = this.layers.length - 1
    const maze = this.getMaze(layerIdx, 0)
    const ex = maze.exit[0], ez = maze.exit[1]
    let px = maze.start[0] + 0.5, pz = maze.start[1] + 0.5
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = ex + dx, nz = ez + dz
      if (nx > 0 && nz > 0 && nx < maze.w - 1 && nz < maze.h - 1 && maze.grid[nz * maze.w + nx] === 0) {
        px = nx + 0.5; pz = nz + 0.5
        break
      }
    }
    this.debugSetPos(px, pz, layerIdx)
    this.invulnerable = 1.5
    this.lastCellForProgress = -1
    this.revisitStage = true
    this.updateProgress(true)
    this.pushSnapshot(true)
    this.toast(`已回到第 ${target + 1} 段 · 已建好的回廊仍在`, 'default')
    return true
  }

  private syncPortal() {
    if (!this.portalGroup || this.portalGroup.children.length === 0) return
    const exit = this.getMaze(this.currentLayer, 0).exit
    const show = this.currentLayer === this.layers.length - 1
    this.portalGroup.visible = show
    this.portalGroup.position.set(exit[0] + 0.5, 0, exit[1] + 0.5)
    const start = this.getMaze(this.currentLayer, 0).start
    this.startRing.position.set(start[0] + 0.5, 0.02, start[1] + 0.5)
  }

  private updateFog(dt: number) {
    const cfg = this.cfg
    const pal = this.layers[this.currentLayer]?.spec
    const skyHex = pal?.skyColor || cfg.skyColor
    const wallHex = pal?.wallColor || cfg.wallColor
    if (!cfg.fogEnabled) {
      this.fogState = { phase: 1, strength: 0, darkness: 0, near: 0.1, far: 420 }
      const fog = this.scene.fog as THREE.Fog
      fog.near = 0.1; fog.far = 420
      fog.color.set(skyHex)
      ;(this.scene.background as THREE.Color).set(skyHex)
      this.hemi.intensity = 1.45
      this.dirLight.intensity = 1.1
      this.lantern.intensity = 16
      for (const sp of this.fogSprites) (sp.material as THREE.SpriteMaterial).opacity = 0
      return
    }
    const p = this.progress
    const t1 = smoothstep(0.27, 0.42, p)
    const t2 = smoothstep(0.6, 0.74, p)
    const earlyFar = cfg.fogEarlyDistance
    const midFar = cfg.fogMidDistance
    const lateFar = cfg.fogLateDistance
    let far = lerp(lerp(earlyFar, midFar, t1), lateFar, t2)
    const tint = cfg.fogTint / 100
    const darknessN = cfg.fogDarkness / 100
    const mistHex = mixHex(skyHex, wallHex, 0.05 + 0.22 * tint)
    const lateHex = mixHex(skyHex, '#1d070c', 0.35 + 0.5 * darknessN)
    let colorHex = mixHex(mistHex, skyHex, t1)
    colorHex = mixHex(colorHex, lateHex, t2)
    let darkness = t2 * darknessN * 0.95
    let near = far * lerp(0.18, 0.045, t2)
    const phase = t2 > 0.5 ? 2 : t1 < 0.5 ? 0 : 1
    if (this.hasEffect('blind')) {
      far = Math.min(far, 6.2)
      near = 1.1
      colorHex = mixHex(colorHex, '#05060a', 0.7)
      darkness = Math.max(darkness, 0.42)
    }
    this.fogState = { phase, strength: fogSeverity(cfg), darkness, near, far }
    const fog = this.scene.fog as THREE.Fog
    fog.near = near; fog.far = far
    fog.color.set(colorHex)
    ;(this.scene.background as THREE.Color).set(colorHex)
    const pulse = cfg.fogPulse / 100
    const flicker = phase === 2 ? 1 + (Math.sin(this.visualTime * 19) * 0.05 + Math.sin(this.visualTime * 7.3) * 0.07) * pulse : 1
    this.hemi.intensity = (1.45 - darkness * 0.95) * (phase === 2 ? 0.96 : 1)
    this.dirLight.intensity = 1.1 - darkness * 0.55
    this.lantern.intensity = (15 + 6 * (1 - t1)) * flicker
    // 雾团
    const mist = cfg.fogMistOpacity / 100
    const fogOpacity = mist * (phase === 0 ? 0.21 : phase === 1 ? 0.075 : 0.18)
    const mistLight = mixHex(colorHex, wallHex, 0.35)
    for (let i = 0; i < this.fogSprites.length; i++) {
      const sp = this.fogSprites[i]
      const m = sp.material as THREE.SpriteMaterial
      m.opacity = lerp(m.opacity, fogOpacity, Math.min(1, dt * 2.2))
      m.color.set(mistLight)
      const u = sp.userData
      const ang = u.angle + this.visualTime * u.speed
      const tx = this.px + Math.cos(ang) * u.radius + u.ox + Math.sin(this.visualTime * 0.2 + i) * 0.6
      const tz = this.pz + Math.sin(ang) * u.radius + Math.cos(this.visualTime * 0.17 + i) * 0.6
      if (Math.hypot(sp.position.x - this.px, sp.position.z - this.pz) > 22) {
        sp.position.set(tx, u.y, tz)
      } else {
        sp.position.x = lerp(sp.position.x, tx, Math.min(1, dt * 0.6))
        sp.position.z = lerp(sp.position.z, tz, Math.min(1, dt * 0.6))
      }
      if (sp.position.y === 0) sp.position.y = u.y
      m.rotation = Math.sin(this.visualTime * 0.1 + i) * 0.5 + u.speed * 4
    }
  }

  /* ------------------------------------------------------------------ */
  /*  visual updates                                                     */
  /* ------------------------------------------------------------------ */

  private updateVisuals(dt: number) {
    // 相机
    let bob = 0
    if (!this.features.sixDof && this.cfg.viewBob > 0) {
      const moving = this.started && !this.paused && !this.modalPaused && !this.finished && (Math.abs(this.virtualMove.x) + Math.abs(this.virtualMove.y) > 0.05 || [...this.keys].some((k) => ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown'].includes(k)))
      if (moving) this.bobOffset = Math.sin(this.bobPhase * 2.1) * (this.cfg.viewBob / 100) * 0.085 * VERT
      else this.bobOffset = lerp(this.bobOffset, 0, Math.min(1, dt * 6))
      bob = this.bobOffset
    }
    this.camera.position.set(this.px, this.py + bob, this.pz)
    if (this.features.sixDof) {
      this.camera.quaternion.copy(this.quat)
    } else {
      this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ')
    }
    this.camera.fov = lerp(this.camera.fov, this.cfg.fov, Math.min(1, dt * 6))
    this.camera.updateProjectionMatrix()

    // 地板跟随（按整数格吸附，纹理不滑动）
    this.floorMesh.position.x = Math.round(this.px)
    this.floorMesh.position.z = Math.round(this.pz)
    this.dust.position.set(Math.round(this.px), 0, Math.round(this.pz))

    // 区块
    this.syncChunks(false)

    // 回声材质透明度
    if (this.features.overlap) {
      const vis = this.silhouetteVisibility()
      for (let i = 0; i < this.echoMaterials.length; i++) {
        const mat = this.echoMaterials[i]
        const active = this.activeEchoes.includes(i)
        mat.opacity = active ? vis * (0.7 + 0.3 * Math.min(1, this.affinity[i] ?? 0.3)) : 0
      }
    }

    // 实体动画
    const layer = this.activeLayer
    if (layer) {
      for (const b of layer.beans) {
        if (b.eaten) {
          if (b.mesh.visible) b.mesh.visible = false
          continue
        }
        // 远处豆子不参与逐帧动画与绘制（大迷宫满铺时保持流畅）
        const near = Math.abs(b.x - this.px) <= 24 && Math.abs(b.z - this.pz) <= 24
        if (b.mesh.visible !== near) b.mesh.visible = near
        if (!near) continue
        b.mesh.position.set(b.x, 0.24 + Math.sin(this.visualTime * 2.6 + b.phase) * 0.025, b.z)
        b.mesh.rotation.y = this.visualTime * 1.8 + b.phase
      }
      for (const it of layer.items) {
        if (it.taken) continue
        it.sprite.position.set(it.x, 0.27 + Math.sin(this.visualTime * 2.2 + it.phase) * 0.027, it.z)
        it.ring.position.set(it.x, 0.012, it.z)
        const s = 1 + Math.sin(this.visualTime * 3 + it.phase) * 0.08
        it.ring.scale.set(s, s, 1)
        ;(it.ring.material as THREE.MeshBasicMaterial).opacity = 0.4 + 0.2 * Math.sin(this.visualTime * 3 + it.phase)
      }
    }
    // 传送门动画
    if (this.portalGroup && this.portalGroup.visible) {
      if (this.portalCore) {
        this.portalCore.rotation.y = this.visualTime * 1.3
        this.portalCore.position.y = 0.48 + Math.sin(this.visualTime * 2.2) * 0.04
      }
      if (this.portalRingA) this.portalRingA.rotation.z = this.visualTime * 0.7
      if (this.portalRingB) {
        this.portalRingB.rotation.z = -this.visualTime * 0.9
        this.portalRingB.position.y = 0.3 + Math.sin(this.visualTime * 1.6) * 0.04
      }
      if (this.portalBeam) (this.portalBeam.material as THREE.MeshBasicMaterial).opacity = 0.12 + 0.05 * Math.sin(this.visualTime * 2.4)
      if (this.portalLight) this.portalLight.intensity = 22 + Math.sin(this.visualTime * 3) * 6
    }
    // 幽灵朝向 & 浮动
    for (const g of this.chasers) {
      const dx = this.px - g.x, dz = this.pz - g.z
      if (Math.hypot(dx, dz) > 0.01) g.group.rotation.y = Math.atan2(dx, dz)
      g.group.position.y = 0.025 + Math.sin(this.visualTime * 2.8 + g.seed) * 0.025
    }
    for (const g of this.pacGhosts) {
      const dx = this.px - g.x, dz = this.pz - g.z
      if (Math.hypot(dx, dz) > 0.01) g.group.rotation.y = Math.atan2(dx, dz)
      g.group.position.y = 0.05 + Math.sin(this.visualTime * 3.4 + g.seed) * 0.018
      g.group.position.x = g.x
      g.group.position.z = g.z
    }
    // 远程玩家
    this.updateRemoteAvatars()
    // 尘埃漂移
    this.dust.rotation.y = this.visualTime * 0.01
  }

  private silhouetteVisibility() {
    const s = this.sanity
    if (s >= 70) return lerp(0.1, 0.16, (100 - s) / 30)
    if (s >= 35) return lerp(0.16, 0.34, (70 - s) / 35)
    return lerp(0.34, 0.58, (35 - s) / 35)
  }

  /* ------------------------------------------------------------------ */
  /*  remote players                                                     */
  /* ------------------------------------------------------------------ */

  setRemotePlayers(list: RemotePlayerInfo[]) {
    const next = new Map<string, RemotePlayerInfo>()
    for (const p of list) next.set(p.id, p)
    this.remotePlayers = next
  }

  private updateRemoteAvatars() {
    for (const [id, avatar] of this.remoteAvatars) {
      if (!this.remotePlayers.has(id)) {
        avatar.group.removeFromParent()
        avatar.group.traverse((o) => {
          const m = o as THREE.Mesh
          if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mm) => mm.dispose())
        })
        this.remoteAvatars.delete(id)
      }
    }
    for (const [id, p] of this.remotePlayers) {
      let avatar = this.remoteAvatars.get(id)
      if (!avatar) {
        const group = new THREE.Group()
        const mat = new THREE.MeshBasicMaterial({ color: '#6ee7ff', transparent: true, opacity: 0.8 })
        const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.8, 4, 12), mat)
        body.position.y = 0.85
        group.add(body)
        const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeRadialTexture('rgba(110,231,255,0.75)'), transparent: true, opacity: 0.5, depthWrite: false, blending: THREE.AdditiveBlending }))
        halo.scale.set(1.8, 1.8, 1); halo.position.y = 1.0
        group.add(halo)
        const nameSprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: makeNameTexture(p.name, '#d9f7ff'), transparent: true, depthWrite: false }))
        // 名字牌不跟着身体缩小，保持可读
        nameSprite.scale.set(1.5 / VERT, 0.375 / VERT, 1)
        nameSprite.position.y = 0.92 / VERT
        group.add(nameSprite)
        group.scale.setScalar(VERT)
        this.remoteGroup.add(group)
        avatar = { group, name: p.name }
        this.remoteAvatars.set(id, avatar)
      }
      const visible = p.layer === this.currentLayer && (p.stage ?? 0) === this.stageIndex
      avatar.group.visible = visible
      if (visible) {
        avatar.group.position.set(p.x, this.features.sixDof ? (p.y ?? 0) : 0, p.z)
        if (this.features.sixDof && p.quat) {
          avatar.group.quaternion.set(p.quat[0], p.quat[1], p.quat[2], p.quat[3])
        } else if (p.yaw !== undefined) {
          avatar.group.rotation.y = p.yaw
        }
      }
    }
  }

  /* ------------------------------------------------------------------ */
  /*  plugins                                                            */
  /* ------------------------------------------------------------------ */

  private makeLive(): PluginLive {
    return {
      get timeMs() { return 0 },
      progress: 0,
      sanity: 0,
      player: { x: 0, z: 0, layer: 0 },
      stats: {},
      toast: (text, tone) => this.toast(text, tone ?? 'plugin'),
      addPoints: (label, points, detail) => {
        this.extraLines.push({ label: `插件 · ${label}`, detail, points: Math.round(points), kind: 'plugin' })
      },
      reveal: (radius) => {
        this.revealAround(this.activeLayer, Math.floor(this.px), Math.floor(this.pz), clamp(radius, 1, 20))
      },
      teleport: (x, z) => this.teleportTo(x, z, 'plugin'),
      addEffect: (id, seconds) => this.addEffect(id, seconds),
      getFlag: (key) => this.pluginFlags.get(key),
      setFlag: (key, value) => { this.pluginFlags.set(key, value) },
    }
  }

  private liveFacade: PluginLive = this.makeLive()
  private getLive(): PluginLive {
    const engine = this
    return {
      get timeMs() { return engine.elapsedMs },
      get progress() { return engine.progress },
      get sanity() { return engine.sanity },
      player: { x: 0, z: 0, layer: 0 },
      get stats() {
        return {
          beansEaten: engine.stats.beansEaten, beansTotal: engine.stats.beansTotal,
          treasure: engine.stats.treasure, miscPickups: engine.stats.miscPickups,
          livesLeft: engine.stats.livesLeft, steps: engine.stats.steps,
          armorLeft: engine.armorCount, pickaxes: engine.pickaxeCharges,
          sanity: engine.sanity, layers: engine.layers.length, stage: engine.stageIndex,
        }
      },
      toast: (text, tone) => engine.toast(text, tone ?? 'plugin'),
      addPoints: (label, points, detail) => {
        engine.extraLines.push({ label: `插件 · ${label}`, detail, points: Math.round(points), kind: 'plugin' })
      },
      reveal: (radius) => engine.revealAround(engine.activeLayer, Math.floor(engine.px), Math.floor(engine.pz), clamp(radius, 1, 20)),
      teleport: (x, z) => engine.teleportTo(x, z, 'plugin'),
      addEffect: (id, seconds) => engine.addEffect(id, seconds),
      getFlag: (key) => engine.pluginFlags.get(key),
      setFlag: (key, value) => { engine.pluginFlags.set(key, value) },
    }
  }

  private pluginGuard(p: CompiledPlugin, fn: () => void) {
    if (this.disabledPlugins.has(p.id)) return
    try {
      fn()
    } catch (err) {
      this.disabledPlugins.add(p.id)
      this.toast(`插件「${p.name}」出错，已暂停：${err instanceof Error ? err.message : String(err)}`, 'warning')
    }
  }

  private firePluginStart() {
    const live = this.liveFacade
    ;(live.player as { x: number; z: number; layer: number }) = { x: this.px, z: this.pz, layer: this.currentLayer }
    for (const p of this.plugins) {
      this.pluginGuard(p, () => p.onStart?.(this.liveFacade))
    }
  }

  private tickPlugins(dt: number) {
    if (this.plugins.length === 0) return
    this.liveFacade.player.x = this.px; this.liveFacade.player.z = this.pz; this.liveFacade.player.layer = this.currentLayer
    for (const p of this.plugins) {
      if (p.onTick) this.pluginGuard(p, () => p.onTick?.(this.liveFacade, dt))
    }
  }

  private gatherPluginLines(stats: RunStats): ScoreLine[] {
    const out: ScoreLine[] = this.extraLines.map((l) => ({ ...l }))
    if (this.plugins.length === 0) return out
    ;(this.liveFacade.player as { x: number; z: number; layer: number }) = { x: this.px, z: this.pz, layer: this.currentLayer }
    for (const p of this.plugins) {
      if (!p.score) continue
      this.pluginGuard(p, () => {
        const res = p.score?.(this.liveFacade)
        if (Array.isArray(res)) {
          for (const l of res) {
            if (l && typeof l.label === 'string' && Number.isFinite(l.points)) {
              out.push({ label: l.label, detail: l.detail, points: Math.round(l.points), kind: l.kind ?? 'plugin' })
            }
          }
        }
      })
    }
    return out
  }

  /* ------------------------------------------------------------------ */
  /*  finish & snapshots                                                 */
  /* ------------------------------------------------------------------ */

  private buildStatsSnapshot(): RunStats {
    return {
      ...this.stats,
      armorLeft: this.armorCount,
      sanityLeft: this.sanity,
      livesLeft: this.stats.livesLeft,
      timeMs: this.elapsedMs,
      layersCount: this.layers.length,
      sixDof: this.features.sixDof,
      overlap: this.features.overlap,
    }
  }

  private computeLiveBreakdown(): ScoreBreakdown {
    if (!this.hasScore) return { total: 0, lines: [] }
    const stats = this.buildStatsSnapshot()
    const pluginLines = this.gatherPluginLines(stats)
    const s2: RunStats & { pluginLines?: ScoreLine[] } = { ...stats, finished: true, pluginLines }
    return scoreState(this.mode, this.sessionMode, this.cfg, s2)
  }

  private finishRun(success: boolean, reason?: string) {
    if (this.finished) return
    this.finished = true
    this.clearTouchPointers()
    this.status = success ? 'finished' : 'failed'
    this.timerStarted = true
    this.stats.timeMs = this.elapsedMs
    this.stats.finished = success
    this.stats.armorLeft = this.armorCount
    this.stats.sanityLeft = this.sanity
    this.exitPointerLock()
    this.keys.clear()
    this.virtualMove.x = 0; this.virtualMove.y = 0

    const live = this.liveFacade
    if (this.plugins.length) {
      for (const p of this.plugins) {
        if (p.onFinish) this.pluginGuard(p, () => p.onFinish?.(live, { success, timeMs: this.elapsedMs, reason: reason ?? '' }))
      }
    }
    const baseStats = this.buildStatsSnapshot()
    let breakdown: ScoreBreakdown = { total: 0, lines: [] }
    if (success && this.hasScore) {
      const pluginLines = this.gatherPluginLines(baseStats)
      breakdown = scoreState(this.mode, this.sessionMode, this.cfg, { ...baseStats, finished: true, pluginLines } as RunStats)
    }
    const finalStats = { ...baseStats, finished: success, timeMs: this.elapsedMs }
    const result: EngineResult = {
      success,
      reason,
      timeMs: this.elapsedMs,
      stats: finalStats,
      score: breakdown.total,
      breakdown,
    }
    this.emit({ type: 'net', payload: { type: 'finish', success, timeMs: this.elapsedMs, reason: reason ?? '' } })
    this.finalBreakdown = breakdown
    this.callbacks.onFinish(result)
    this.pushSnapshot(true)
  }

  /** 调试/自动化辅助：立即完成（仅用于本地测试与演示脚本） */
  debugTeleport(x: number, z: number) {
    this.px = x; this.pz = z; this.lastCellForProgress = -1
    this.timerStarted = true
    if (this.features.sixDof) this.py = EYE_HEIGHT
    this.syncChunks(true)
  }

  debugComplete() {
    this.timerStarted = true
    this.onReachExit()
  }

  getDebugState() {
    return {
      px: this.px, py: this.py, pz: this.pz, yaw: this.yaw, layer: this.currentLayer, stage: this.stageIndex,
      paused: this.paused, modalPaused: this.modalPaused, timerStarted: this.timerStarted, started: this.started,
      maze: { w: this.maze.w, h: this.maze.h, start: this.maze.start, exit: this.maze.exit, grid: this.maze.grid, dist: this.maze.dist },
      marks: this.marks, sanity: this.sanity, dominant: this.dominant, elapsedMs: this.elapsedMs,
      effects: [...this.effects.keys()], chasers: this.chasers.length, pac: this.pacGhosts.length,
      finished: this.finished, layersCount: this.layers.length, teleports: this.stats.teleports, pickaxes: this.pickaxeCharges, armor: this.armorCount, livesLeft: this.stats.livesLeft, remotes: this.remotePlayers.size,
      beans: this.layers.reduce((n, l) => n + l.beans.length, 0),
      items: this.layers.reduce((n, l) => n + l.items.filter((i) => !i.taken).length, 0),
    }
  }

  debugSetPos(x: number, z: number, layer = 0) {
    if (layer !== this.currentLayer) {
      this.currentLayer = layer
      this.applyLayerPalette()
      this.syncPortal()
      this.spawnActorsForLayer(true)
      this.refreshWaypointMeshes()
    }
    this.px = x; this.pz = z; this.lastCellForProgress = -1; this.timerStarted = true
    if (this.features.sixDof) this.py = EYE_HEIGHT
    this.revealAround(this.activeLayer, Math.floor(x), Math.floor(z), 3)
    this.syncChunks(true)
  }

  /** 主动向上攀爬的梯子（调试/演示用） */
  private debugUpLadder(): LadderInfo | null {
    const ladders = this.activeLayer.ladders
    return ladders.find((l) => l.toLayer === this.currentLayer + 1) ?? ladders.find((l) => l.toLayer > this.currentLayer) ?? null
  }

  debugReachExit() {
    const ex = this.getMaze(this.currentLayer, 0).exit
    if (this.currentLayer < this.layers.length - 1) {
      // 直接爬梯到下一层（只向上走）
      const l = this.debugUpLadder()
      if (l) {
        this.climbLadder(l)
        return false
      }
    }
    this.px = ex[0] + 0.5; this.pz = ex[1] + 0.5; this.lastCellForProgress = -1; this.timerStarted = true
    if (this.features.sixDof) this.py = EYE_HEIGHT
    this.updateProgress(true)
    return true
  }

  debugTrigger(action: string, arg?: unknown) {
    if (action === 'complete') { this.debugReachExitUntilDone(); return }
    if (action === 'fail') { this.finishRun(false, '调试失败'); return }
    if (action === 'prevStage') { this.returnToPreviousStage(); return }
    if (action === 'item') { this.applyItem(arg as ItemId); return }
    if (action === 'phase') { this.resonateTo(arg as number); return }
    if (action === 'setSanity') { this.sanity = arg as number; this.updateActiveEchoes(true); this.syncChunks(true); return }
    if (action === 'applyEffect') { this.addEffect(arg as string, 999); return }
    if (action === 'nextLayer') {
      const l = this.debugUpLadder()
      if (l) this.climbLadder(l)
      return
    }
    if (action === 'breakWall') {
      const f = this.getAimedWall()
      if (f && this.maze.grid[f.wz * this.maze.w + f.wx] === 1) {
        this.maze.grid[f.wz * this.maze.w + f.wx] = 0
        reopenMaze(this.maze)
        this.syncChunks(true)
        this.updateProgress(true)
      }
    }
  }

  private debugReachExitUntilDone(guard = 0) {
    if (this.finished || guard > 12) return
    if (this.currentLayer < this.layers.length - 1) {
      const l = this.debugUpLadder()
      if (l) { this.climbLadder(l); this.debugReachExitUntilDone(guard + 1) }
      return
    }
    const ex = this.getMaze(this.currentLayer, 0).exit
    this.px = ex[0] + 0.5; this.pz = ex[1] + 0.5; this.lastCellForProgress = -1; this.timerStarted = true; this.elapsedMs = Math.max(this.elapsedMs, 1000)
    if (this.features.sixDof) this.py = EYE_HEIGHT
    this.updateProgress(true)
  }

  private toast(message: string, tone: 'default' | 'success' | 'warning' | 'danger' | 'plugin' = 'default') {
    this.emit({ type: 'toast', message, tone })
  }

  private emit(ev: EngineEvent) {
    this.callbacks.onEvent(ev)
  }

  private emitNetState() {
    if (!this.sendNetState) return
    this.sendNetState({
      x: Math.round(this.px * 100) / 100,
      z: Math.round(this.pz * 100) / 100,
      y: Math.round(this.py * 100) / 100,
      layer: this.currentLayer,
      stage: this.stageIndex,
      yaw: Math.round(this.yaw * 1000) / 1000,
      quat: this.features.sixDof ? [this.quat.x, this.quat.y, this.quat.z, this.quat.w] : undefined,
    })
  }

  /** 联机：传送到某位同行者身边 */
  teleportToPlayer(id: string): boolean {
    if (this.finished) return false
    if (!this.cfg.playerTeleportEnabled) {
      this.toast('当前世界未开启玩家间传送', 'warning')
      return false
    }
    const target = this.remotePlayers.get(id)
    if (!target) {
      this.toast('那位同行者已经不在这里了', 'warning')
      return false
    }
    if (target.layer !== this.currentLayer || (target.stage ?? 0) !== this.stageIndex) {
      this.toast(`「${target.name}」不在你当前的层/段`, 'warning')
      return false
    }
    const maze = this.maze
    const near = nearestOpenCell(maze, clamp(Math.floor(target.x), 0, maze.w - 1), clamp(Math.floor(target.z), 0, maze.h - 1), 8)
    if (!near) {
      this.toast('找不到可以落脚的格子', 'warning')
      return false
    }
    this.px = near[0] + 0.5
    this.pz = near[1] + 0.5
    this.py = EYE_HEIGHT
    this.stats.teleports += 1
    this.timerStarted = true
    this.revealAround(this.activeLayer, near[0], near[1], 3)
    this.lastCellForProgress = -1
    this.afterTeleportFx()
    this.toast(`已传送到「${target.name}」身边`, 'success')
    return true
  }

  private buildMapSnapshot(): MapSnapshot {
    const maze = this.maze
    const layer = this.activeLayer
    const cfg = this.cfg
    const marks: MapMark[] = []
    for (const m of this.marks) {
      if (m.layer !== this.currentLayer) continue
      marks.push({ ...m, erases: this.erasedCounts.get(`${m.layer}:${m.key}`) ?? m.erases })
    }
    const entities: MapEntity[] = []
    // 小地图实体逐类独立开关（不再有一个总开关）
    if (cfg.minimapShowItems) {
      for (const it of layer.items) if (!it.taken) entities.push({ type: 'item', x: it.x, z: it.z, color: ITEM_DEFS[it.itemId].color, symbol: ITEM_DEFS[it.itemId].symbol })
    }
    if (cfg.minimapShowBeans) {
      for (const b of layer.beans) if (!b.eaten) entities.push({ type: 'bean', x: b.x, z: b.z, color: '#ffd166' })
    }
    if (cfg.minimapShowLadders) {
      for (const l of layer.ladders) entities.push({ type: 'ladder', x: l.x + 0.5, z: l.z + 0.5, color: '#79e2d0' })
    }
    if (cfg.minimapShowGhosts) {
      for (const g of this.pacGhosts) entities.push({ type: 'ghost', x: g.x, z: g.z, color: g.color })
    }
    if (cfg.minimapShowChasers) {
      for (const c of this.chasers) {
        if (this.timerStarted && this.chaserGrace <= 0) entities.push({ type: 'chaser', x: c.x, z: c.z, color: '#ff453a' })
      }
    }
    if (cfg.minimapShowPlayers) {
      for (const rp of this.remotePlayers.values()) {
        if (rp.layer === this.currentLayer && (rp.stage ?? 0) === this.stageIndex) entities.push({ type: 'player', x: rp.x, z: rp.z, color: '#6ee7ff' })
      }
    }
    let dirX = -Math.sin(this.yaw), dirZ = -Math.cos(this.yaw)
    if (this.features.sixDof) {
      this.tmpV1.set(0, 0, -1).applyQuaternion(this.quat)
      const l = Math.hypot(this.tmpV1.x, this.tmpV1.z)
      if (l > 0.05) { dirX = this.tmpV1.x / l; dirZ = this.tmpV1.z / l }
    }
    const start = this.getMaze(this.currentLayer, 0).start
    const exit = this.getMaze(this.currentLayer, 0).exit
    let previous: PreviousMapInfo | null = null
    if (this.features.infinite && this.stageIndex > 0) {
      const arch = this.stageMapArchive.get(this.stageIndex - 1)
      if (arch) previous = { ...arch, grid: arch.grid, visited: arch.visited }
    }
    return {
      w: maze.w, h: maze.h, grid: maze.grid, visited: layer.visited, marks, entities,
      player: { x: this.px, z: this.pz, dirX, dirZ }, start, exit, previous,
    }
  }

  buildSnapshot(): EngineSnapshot {
    const stats = this.buildStatsSnapshot()
    const liveScore = this.finished && this.finalBreakdown ? this.finalBreakdown : this.finalBreakdown ?? this.computeLiveBreakdown()
    const nearLadder = this.getNearLadder()
    const effects: EffectView[] = [...this.effects.values()].map((e) => ({ id: e.id, name: e.name, symbol: e.symbol, color: e.color, kind: e.kind, remaining: Math.max(0, e.remaining), duration: e.duration }))
    const aimed = this.started && !this.finished ? this.getAimedWall() : null
    const aimedErased = aimed ? (this.erasedCounts.get(`${this.currentLayer}:${aimed.key}`) ?? 0) : 0
    const aimedRaw = aimed ? this.marks.find((m) => m.layer === this.currentLayer && m.key === aimed.key) ?? null : null
    const aimedMark = aimedRaw ? { ...aimedRaw, erases: aimedErased } : null
    return {
      started: this.started,
      paused: this.paused || this.modalPaused,
      timeMs: this.elapsedMs,
      progress: this.progress,
      layerIndex: this.currentLayer,
      layerCount: this.layers.length,
      stage: this.stageIndex + 1,
      totalStages: Number.isFinite(this.totalStages) ? this.totalStages : -1,
      layers: this.layers.map((l, i) => ({ width: l.cache[0]?.w ?? l.spec.width, height: l.cache[0]?.h ?? l.spec.height, index: i })),
      nearLadder: nearLadder ? { x: nearLadder.x, z: nearLadder.z, toLayer: nearLadder.toLayer, tx: nearLadder.tx, tz: nearLadder.tz, dir: nearLadder.dir } : null,
      stats,
      liveScore,
      effects,
      armor: this.armorCount,
      pickaxes: this.pickaxeCharges,
      marksCount: this.marks.filter((m) => m.layer === this.currentLayer).length,
      nearWaypoint: this.getNearWaypoint(),
      aimedWall: aimed,
      aimedMark,
      aimedErased,
      graceRemaining: Math.max(0, this.chaserGrace),
      anyChaser: this.features.chasers,
      anyPac: this.features.pacGhosts,
      overlap: this.features.overlap
        ? { sanity: this.sanity, dominant: this.dominant, active: 1 + this.activeEchoes.length, total: this.overlayStrands, affinity: [...this.affinity], echoCount: this.activeEchoes.length, sinceNew: this.sinceNewCell }
        : null,
      fog: { ...this.fogState },
      map: this.buildMapSnapshot(),
      remoteCount: this.remotePlayers.size,
      remotes: [...this.remotePlayers.values()].map((rp) => ({ id: rp.id, name: rp.name, x: rp.x, z: rp.z, layer: rp.layer, stage: rp.stage ?? 0 })),
      canReturnPrev: this.features.infinite && this.stageIndex > 0 && !this.finished,
      status: this.status,
      focusWall: aimed,
    }
  }

  private finalBreakdown: ScoreBreakdown | null = null
  private lastSnapshotKey = ''

  private pushSnapshot(force: boolean) {
    if (this.disposed) return
    if (force) this.lastSnapshotAt = performance.now()
    this.callbacks.onState(this.buildSnapshot())
    void this.lastSnapshotKey
  }

  /* ------------------------------------------------------------------ */
  /*  dispose                                                            */
  /* ------------------------------------------------------------------ */

  dispose() {
    if (this.disposed) return
    this.disposed = true
    this.clearTouchPointers()
    cancelAnimationFrame(this.raf)
    this.unbindEvents()
    this.exitPointerLock()
    this.clearAllChunks()
    try { this.renderer.dispose() } catch { /* noop */ }
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      if (m.geometry) m.geometry.dispose?.()
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) mat.dispose()
      }
    })
    this.wallTex.dispose()
    this.floorTex.dispose()
    for (const t of this.itemTextures.values()) t.dispose()
    for (const t of this.markTextures.values()) t.dispose()
  }
}
