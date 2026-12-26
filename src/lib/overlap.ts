import {
  deriveLayers,
  featuresForOverlapWorld,
  maxChasersFor,
  overlapWorldConfig,
  totalStages,
  type Features,
} from './config'
import {
  clamp,
  hashString,
  makeRng,
} from './utils'
import type { LayerSpec, MazeConfig, OverlapWorldSpec } from './types'
import {
  collectOpenCells,
  generateMaze,
  nearestOpenCell,
  pickCells,
  resolveCircle,
  type LadderInfo,
  type MazeData,
} from './maze'
import { randomItemFromCatalog, type ItemSpec } from './items'

/* ------------------------------------------------------------------ */
/*  shared constants                                                   */
/* ------------------------------------------------------------------ */

const BASE_SPEED = 1.5
const PLAYER_RADIUS = 0.1375

/* ------------------------------------------------------------------ */
/*  data types                                                         */
/* ------------------------------------------------------------------ */

export interface WorldBeanData {
  x: number
  z: number
  eaten: boolean
}

export interface WorldItemData {
  x: number
  z: number
  spec: ItemSpec
  taken: boolean
}

export interface WorldLayerData {
  spec: LayerSpec
  maze: MazeData
  visited: Uint8Array
  explored: Uint8Array
  ladders: LadderInfo[]
  beans: WorldBeanData[]
  items: WorldItemData[]
  /** 空格索引 → beans 下标（拾取 O(1)），由 buildBeanIndex 建立 */
  beanAt?: Map<number, number>
}

export interface WorldGhostData {
  x: number
  z: number
  strength: number
  spawn: 'start' | 'random'
  seed: number
  color?: string
}

export type PhantomKind = 'wall' | 'empty' | 'bean' | 'item' | 'pac' | 'chaser' | 'ladder' | 'player'

export interface PhantomData {
  id: number
  /** 幻影来源世界下标 */
  source: number
  kind: PhantomKind
  x: number
  z: number
  item?: ItemSpec
  seed: number
  /** 中/较低理智：幻影过一段时间后变为可交互的「假真幻影」 */
  real: boolean
  /** 异化为鬼（AI 锁定最高） */
  mutated: boolean
  /** 淡出剩余秒数（说出关键独白后） */
  fade: number | null
  fadeTotal: number
  frozen: boolean
  vx: number
  vz: number
  phase: number
}

export interface WorldMark {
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

export interface OverlapWorld {
  index: number
  spec: OverlapWorldSpec
  cfg: MazeConfig
  features: Features
  seedBase: number
  stageIndex: number
  totalStages: number
  stageSeed: number
  layers: WorldLayerData[]
  layerIdx: number
  px: number
  pz: number
  livesLeft: number
  alive: boolean
  outcome: 'playing' | 'won' | 'lost'
  chasers: WorldGhostData[]
  pacs: WorldGhostData[]
  grace: number
  invulnerable: number
  marks: WorldMark[]
  erasedCounts: Map<string, number>
  phantoms: PhantomData[]
  ghostsReady: boolean
}

/* ------------------------------------------------------------------ */
/*  seeds, layer specs, ladder / collectible generation                */
/* ------------------------------------------------------------------ */

export function worldSeedBase(payloadSeed: number, index: number, specId: string): number {
  return hashString(`${payloadSeed >>> 0}:world:${index}:${specId}`) >>> 0
}

export function stageSeedFor(seedBase: number, stage: number): number {
  return stage === 0 ? seedBase >>> 0 : hashString(`${seedBase}:${stage}`) >>> 0
}

export function layerSpecsFor(cfg: MazeConfig, features: Features): LayerSpec[] {
  const specs: LayerSpec[] = features.layers
    ? (cfg.layers && cfg.layers.length >= cfg.layerCount ? cfg.layers.slice(0, cfg.layerCount) : deriveLayers(cfg))
    : [{ width: cfg.width, height: cfg.height }]
  if (specs.length === 0) specs.push({ width: cfg.width, height: cfg.height })
  return specs
}

/** 复刻引擎 placeLadders 的梯子布局（纯数据版） */
export function generateLadders(
  layers: { spec: LayerSpec; maze: MazeData }[],
  cfg: Pick<MazeConfig, 'ladderDensity'>,
  stageSeed: number,
): LadderInfo[][] {
  const out: LadderInfo[][] = layers.map(() => [])
  if (layers.length <= 1) return out
  const used: Set<number>[] = layers.map(() => new Set<number>())
  const addNear = (m: MazeData, cx: number, cz: number, set: Set<number>) => {
    for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
      const x = cx + dx, z = cz + dz
      if (x >= 0 && z >= 0 && x < m.w && z < m.h) set.add(z * m.w + x)
    }
  }
  layers.forEach((l, i) => {
    addNear(l.maze, l.maze.start[0], l.maze.start[1], used[i])
    addNear(l.maze, l.maze.exit[0], l.maze.exit[1], used[i])
  })
  for (let i = 0; i < layers.length - 1; i++) {
    const a = layers[i].maze
    const b = layers[i + 1].maze
    const baseCells = ((a.w - 1) / 2) * ((a.h - 1) / 2)
    const count = clamp(Math.round((baseCells * cfg.ladderDensity) / 100), 1, 12)
    const rng = makeRng(hashString(`ladder:${stageSeed}:${i}`) >>> 0)
    const pickExcluding = (m: MazeData, set: Set<number>, n: number) => {
      const cells = pickCells(m, Math.min(n * 3 + 12, 90), hashString(`lad:${stageSeed}:${i}:${m.w}`) >>> 0, { exclude: set })
      cells.sort((p, q) => {
        const dp = Math.abs(p[0] - m.start[0]) + Math.abs(p[1] - m.start[1])
        const dq = Math.abs(q[0] - m.start[0]) + Math.abs(q[1] - m.start[1])
        return dq - dp
      })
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
      out[i].push({ x: ax, z: az, toLayer: i + 1, tx: bx, tz: bz, dir: 'up' })
      out[i + 1].push({ x: bx, z: bz, toLayer: i, tx: ax, tz: az, dir: 'down' })
    }
  }
  return out
}

/** 豆子铺满逻辑（与引擎原 spawnCollectibles 一致） */
export function generateBeanCells(maze: MazeData, ladders: LadderInfo[]): [number, number][] {
  const w = maze.w
  const exclude = new Set<number>()
  exclude.add(maze.start[1] * w + maze.start[0])
  exclude.add(maze.exit[1] * w + maze.exit[0])
  for (const l of ladders) exclude.add(l.z * w + l.x)
  const MAX_BEANS = 3000
  let cells = collectOpenCells(maze, (x, z) => !exclude.has(z * w + x))
  if (cells.length > MAX_BEANS) {
    const stride = cells.length / MAX_BEANS
    const sampled: [number, number][] = []
    for (let i = 0; i < MAX_BEANS; i++) sampled.push(cells[Math.min(cells.length - 1, Math.floor(i * stride))])
    cells = sampled
  }
  return cells
}

/** 道具生成逻辑（与引擎原 spawnCollectibles 一致，随机来源为道具目录） */
export function generateItemSpawns(
  maze: MazeData,
  ladders: LadderInfo[],
  beanCells: [number, number][],
  itemPool: ItemSpec[],
  stageSeed: number,
  layerIdx: number,
): { x: number; z: number; spec: ItemSpec }[] {
  const w = maze.w
  const exclude = new Set<number>()
  exclude.add(maze.start[1] * w + maze.start[0])
  exclude.add(maze.exit[1] * w + maze.exit[0])
  for (const l of ladders) exclude.add(l.z * w + l.x)
  // 不排斥豆子格：同时开启豆子与道具时豆子铺满通道，道具可以与豆子同格悬浮
  void beanCells
  const pathCells = maze.pathCells || 1
  const count = clamp(Math.round(pathCells * 0.06), 8, 26)
  const cells = pickCells(maze, count, hashString(`items:${stageSeed}:${layerIdx}`) >>> 0, { exclude })
  const rng = makeRng(hashString(`itemtypes:${stageSeed}:${layerIdx}`) >>> 0)
  const out: { x: number; z: number; spec: ItemSpec }[] = []
  for (const [cx, cz] of cells) {
    const spec = randomItemFromCatalog(rng, itemPool)
    if (spec) out.push({ x: cx + 0.5, z: cz + 0.5, spec })
  }
  return out
}

export function buildBeanIndex(layer: WorldLayerData): void {
  const map = new Map<number, number>()
  const w = layer.maze.w
  layer.beans.forEach((b, i) => {
    if (b.eaten) return
    map.set(Math.floor(b.z) * w + Math.floor(b.x), i)
  })
  layer.beanAt = map
}

/** 生成一段回廊的全部层数据（供后台世界初始化 / 无限扩建） */
export function buildWorldStageLayers(
  cfg: MazeConfig,
  features: Features,
  stageSeed: number,
): WorldLayerData[] {
  const specs = layerSpecsFor(cfg, features)
  const algoParams = cfg.algorithmParams?.[cfg.algorithm] ?? {}
  const layers: WorldLayerData[] = []
  const mazeOnly: { spec: LayerSpec; maze: MazeData }[] = []
  for (let i = 0; i < specs.length; i++) {
    const spec = specs[i]
    const maze = generateMaze(spec.width, spec.height, cfg.algorithm, (stageSeed + i * 7919) >>> 0, algoParams)
    mazeOnly.push({ spec, maze })
    layers.push({
      spec,
      maze,
      visited: new Uint8Array(maze.w * maze.h),
      explored: new Uint8Array(maze.w * maze.h),
      ladders: [],
      beans: [],
      items: [],
    })
  }
  if (layers.length > 1) {
    const ladders = generateLadders(mazeOnly, cfg, stageSeed)
    for (let i = 0; i < layers.length; i++) layers[i].ladders = ladders[i]
  }
  for (let i = 0; i < layers.length; i++) {
    const layer = layers[i]
    if (features.beans) {
      layer.beans = generateBeanCells(layer.maze, layer.ladders).map(([cx, cz]) => ({ x: cx + 0.5, z: cz + 0.5, eaten: false }))
    }
    if (features.items) {
      layer.items = generateItemSpawns(layer.maze, layer.ladders, layer.beans.map((b) => [Math.floor(b.x), Math.floor(b.z)] as [number, number]), cfg.itemPool, stageSeed, i)
        .map((it) => ({ x: it.x, z: it.z, spec: it.spec, taken: false }))
    }
    buildBeanIndex(layer)
  }
  return layers
}

/** 与引擎 bestYawAt 相同：出生时朝向更靠近出口的方向 */
export function bestYawAt(maze: MazeData, cx: number, cz: number): number {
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
  return Math.atan2(-(best.nx - cx), -(best.nz - cz))
}

/* ------------------------------------------------------------------ */
/*  world construction                                                 */
/* ------------------------------------------------------------------ */

function makeWorldGhosts(world: OverlapWorld): void {
  const { cfg, features } = world
  const layer = world.layers[0]
  const maze = layer.maze
  const stageSeed = world.stageSeed
  const layerStart = maze.start
  const chasers: WorldGhostData[] = []
  if (features.chasers) {
    const specs = cfg.escapeGhosts.slice(0, maxChasersFor(cfg.width, cfg.height))
    const randCells = pickCells(maze, Math.max(16, specs.length * 6), hashString(`chaser:${stageSeed}:0`) >>> 0, { minExitDist: 0 })
    let randIdx = 0
    specs.forEach((spec, i) => {
      let cx = layerStart[0], cz = layerStart[1]
      if (spec.spawn === 'random') {
        for (let tries = 0; tries < randCells.length; tries++) {
          const cand = randCells[randIdx++ % randCells.length]
          if (Math.abs(cand[0] - layerStart[0]) + Math.abs(cand[1] - layerStart[1]) > 6 || tries === randCells.length - 1) {
            cx = cand[0]; cz = cand[1]; break
          }
        }
      }
      chasers.push({
        x: cx + 0.5, z: cz + 0.5, strength: spec.strength, spawn: spec.spawn, seed: i * 17 + 3,
      })
    })
  }
  const pacs: WorldGhostData[] = []
  if (features.pacGhosts) {
    const count = cfg.pacGhostCount
    const cells = pickCells(maze, Math.max(12, count * 5), hashString(`pac:${stageSeed}:0`) >>> 0, { minExitDist: 0 })
    const pool = cells.filter((c) => Math.abs(c[0] - layerStart[0]) + Math.abs(c[1] - layerStart[1]) > 4)
    const source = pool.length >= count ? pool : cells
    const colors = ['#ff6b6b', '#ff9fb2', '#7dd3fc', '#fb923c', '#c084fc']
    for (let i = 0; i < count; i++) {
      const cand = source[i % Math.max(1, source.length)] ?? [layerStart[0], layerStart[1]]
      pacs.push({ x: cand[0] + 0.5, z: cand[1] + 0.5, strength: cfg.pacGhostStrength, spawn: 'random', seed: i * 31 + 5, color: colors[i % colors.length] })
    }
  }
  world.chasers = chasers
  world.pacs = pacs
  world.ghostsReady = true
}

export function createOverlapWorld(
  index: number,
  spec: OverlapWorldSpec,
  baseCfg: MazeConfig,
  payloadSeed: number,
): OverlapWorld {
  const cfg = overlapWorldConfig(baseCfg, spec)
  const features = featuresForOverlapWorld(spec, baseCfg)
  const seedBase = worldSeedBase(payloadSeed, index, spec.id)
  const stageSeed = stageSeedFor(seedBase, 0)
  const layers = buildWorldStageLayers(cfg, features, stageSeed)
  const start = layers[0].maze.start
  const world: OverlapWorld = {
    index,
    spec,
    cfg,
    features,
    seedBase,
    stageIndex: 0,
    totalStages: totalStages(cfg, features.infinite),
    stageSeed,
    layers,
    layerIdx: 0,
    px: start[0] + 0.5,
    pz: start[1] + 0.5,
    livesLeft: 3,
    alive: true,
    outcome: 'playing',
    chasers: [],
    pacs: [],
    grace: 0,
    invulnerable: 1.2,
    marks: [],
    erasedCounts: new Map(),
    phantoms: [],
    ghostsReady: false,
  }
  makeWorldGhosts(world)
  // 初始视野
  revealWorldLayer(layers[0], start[0], start[1], 3)
  return world
}

export function refreshWorldConfig(world: OverlapWorld, baseCfg: MazeConfig): void {
  world.cfg = overlapWorldConfig(baseCfg, world.spec)
  world.features = featuresForOverlapWorld(world.spec, baseCfg)
  world.totalStages = totalStages(world.cfg, world.features.infinite)
  // 仅同步玩法元素开关：若中途改变世界元素（正常不会），旧数据保持
}

export function revealWorldLayer(layer: WorldLayerData, cx: number, cz: number, radius: number): void {
  const maze = layer.maze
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

/** 无限世界：为后台世界推进到下一段（新迷宫重新生成） */
function advanceWorldStage(world: OverlapWorld): void {
  world.stageIndex += 1
  world.stageSeed = stageSeedFor(world.seedBase, world.stageIndex)
  world.layers = buildWorldStageLayers(world.cfg, world.features, world.stageSeed)
  world.layerIdx = 0
  world.grace = 0
  world.phantoms = world.phantoms.filter((p) => !p.frozen || true)
  const start = world.layers[0].maze.start
  world.px = start[0] + 0.5
  world.pz = start[1] + 0.5
  makeWorldGhosts(world)
  revealWorldLayer(world.layers[0], start[0], start[1], 3)
}

/* ------------------------------------------------------------------ */
/*  inactive world simulation (headless, same input as active world)   */
/* ------------------------------------------------------------------ */

export interface InactiveInput {
  /** 本帧世界坐标位移（已乘速度与 dt） */
  dx: number
  dz: number
  /** 是否已开始计时（首次移动后所有世界一起进入计时） */
  active: boolean
  dt: number
}

export interface InactiveStepResult {
  won: boolean
  lost: boolean
  /** 被幽灵送回了起点 */
  respawned: boolean
}

/** 后台世界（非当前渲染世界）的轻量模拟：真实撞墙、拾取、抵达终点、幽灵追击 */
export function stepInactiveWorld(world: OverlapWorld, input: InactiveInput): InactiveStepResult {
  const res: InactiveStepResult = { won: false, lost: false, respawned: false }
  if (!world.alive || world.outcome !== 'playing') return res
  const { dt } = input
  if (world.invulnerable > 0) world.invulnerable = Math.max(0, world.invulnerable - dt)
  const layer = world.layers[world.layerIdx]
  if (!layer) return res
  const maze = layer.maze
  const boundary = world.cfg.mazeBoundaryAirwall

  if (Math.abs(input.dx) > 1e-6 || Math.abs(input.dz) > 1e-6) {
    const [nx, nz] = resolveCircle(maze, world.px + input.dx, world.pz + input.dz, PLAYER_RADIUS, boundary)
    if (boundary) {
      world.px = clamp(nx, PLAYER_RADIUS, maze.w - PLAYER_RADIUS)
      world.pz = clamp(nz, PLAYER_RADIUS, maze.h - PLAYER_RADIUS)
    } else {
      world.px = clamp(nx, -3, maze.w + 3)
      world.pz = clamp(nz, -3, maze.h + 3)
    }
  }

  // 视野记录
  const pcx = Math.floor(world.px), pcz = Math.floor(world.pz)
  if (pcx >= 0 && pcz >= 0 && pcx < maze.w && pcz < maze.h) {
    const idx = pcz * maze.w + pcx
    if (layer.explored[idx] === 0) layer.explored[idx] = 1
    revealWorldLayer(layer, pcx, pcz, 3)
  }

  // 豆子 / 道具拾取（只影响该世界自身，不计入真玩家得分）
  if (layer.beanAt) {
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const cx = pcx + dx, cz = pcz + dz
        if (cx < 0 || cz < 0 || cx >= maze.w || cz >= maze.h) continue
        const bi = layer.beanAt.get(cz * maze.w + cx)
        if (bi === undefined) continue
        const b = layer.beans[bi]
        if (b.eaten) continue
        if (Math.hypot(b.x - world.px, b.z - world.pz) < 0.48) {
          b.eaten = true
          layer.beanAt.delete(cz * maze.w + cx)
        }
      }
    }
  }
  for (const it of layer.items) {
    if (it.taken) continue
    if (Math.hypot(it.x - world.px, it.z - world.pz) < 0.56) it.taken = true
  }

  // 出口
  if (world.layerIdx === world.layers.length - 1) {
    const ex = maze.exit
    if (Math.abs(world.px - (ex[0] + 0.5)) < 0.52 && Math.abs(world.pz - (ex[1] + 0.5)) < 0.52) {
      const lastStage = world.stageIndex >= world.totalStages - 1
      if (!world.features.infinite || lastStage) {
        world.outcome = 'won'
        world.alive = false
        res.won = true
        return res
      }
      advanceWorldStage(world)
      return res
    }
  }

  // 幽灵
  if (input.active) {
    if (world.grace > 0) world.grace = Math.max(0, world.grace - dt)
    if (world.features.chasers && world.grace <= 0) {
      for (const g of world.chasers) {
        const speed = BASE_SPEED * (0.4 + g.strength * 0.06)
        const dx = world.px - g.x, dz = world.pz - g.z
        const d = Math.hypot(dx, dz) || 1
        const step = Math.min(d, speed * dt)
        const [nx, nz] = resolveCircle(maze, g.x + (dx / d) * step, g.z + (dz / d) * step, PLAYER_RADIUS, boundary)
        g.x = boundary ? clamp(nx, PLAYER_RADIUS, maze.w - PLAYER_RADIUS) : nx
        g.z = boundary ? clamp(nz, PLAYER_RADIUS, maze.h - PLAYER_RADIUS) : nz
        if (world.invulnerable <= 0 && Math.hypot(g.x - world.px, g.z - world.pz) < 0.62) {
          world.outcome = 'lost'
          world.alive = false
          res.lost = true
          return res
        }
      }
    }
    if (world.features.pacGhosts) {
      for (const g of world.pacs) {
        const speed = BASE_SPEED * (0.32 + g.strength * 0.06)
        const dx = world.px - g.x, dz = world.pz - g.z
        const d = Math.hypot(dx, dz) || 1
        const chase = d < 9
        const tx = chase ? dx / d : Math.cos(g.seed + world.stageSeed + (world.px + g.z) * 0.01)
        const tz = chase ? dz / d : Math.sin(g.seed + world.stageSeed + (world.px + g.z) * 0.01)
        const [nx, nz] = resolveCircle(maze, g.x + tx * speed * dt, g.z + tz * speed * dt, PLAYER_RADIUS, boundary)
        g.x = boundary ? clamp(nx, PLAYER_RADIUS, maze.w - PLAYER_RADIUS) : nx
        g.z = boundary ? clamp(nz, PLAYER_RADIUS, maze.h - PLAYER_RADIUS) : nz
        if (world.invulnerable <= 0 && Math.hypot(g.x - world.px, g.z - world.pz) < 0.58) {
          world.livesLeft -= 1
          if (world.livesLeft <= 0) {
            world.outcome = 'lost'
            world.alive = false
            res.lost = true
            return res
          }
          const m0 = world.layers[0].maze
          world.px = m0.start[0] + 0.5
          world.pz = m0.start[1] + 0.5
          world.layerIdx = 0
          world.invulnerable = 2.6
          res.respawned = true
          // 幽灵散开
          for (const pg of world.pacs) {
            const oc = nearestOpenCell(m0, clamp(Math.floor(pg.x), 0, m0.w - 1), clamp(Math.floor(pg.z), 0, m0.h - 1), 24)
            if (oc) { pg.x = oc[0] + 0.5; pg.z = oc[1] + 0.5 }
          }
          return res
        }
      }
    }
  }
  return res
}

/**
 * 推送交互（E 键）给后台世界：靠近梯子则攀爬，否则无操作。
 * 返回是否产生了变化。
 */
export function interactInactiveWorld(world: OverlapWorld): boolean {
  if (!world.alive || world.outcome !== 'playing') return false
  const layer = world.layers[world.layerIdx]
  if (!layer) return false
  let best: LadderInfo | null = null
  let bd = 1.15
  for (const l of layer.ladders) {
    const d = Math.hypot(l.x + 0.5 - world.px, l.z + 0.5 - world.pz)
    if (d < bd) { bd = d; best = l }
  }
  if (!best) return false
  world.layerIdx = best.toLayer
  world.px = best.tx + 0.5
  world.pz = best.tz + 0.5
  world.invulnerable = Math.max(world.invulnerable, 1.0)
  const next = world.layers[world.layerIdx]
  if (next) revealWorldLayer(next, best.tx, best.tz, 3)
  return true
}
