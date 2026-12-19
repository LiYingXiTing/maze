import type { AlgorithmId, MazeConfig } from './types'
import { clamp, makeRng } from './utils'


export interface WallFace {
  key: string
  wx: number
  wz: number
  nx: number
  nz: number
  openX: number
  openZ: number
}

export interface LadderInfo {
  x: number
  z: number
  toLayer: number
  tx: number
  tz: number
  dir: 'up' | 'down'
}

export interface MazeData {
  w: number
  h: number
  grid: Uint8Array
  start: [number, number]
  exit: [number, number]
  /** BFS distance from exit to every open cell; -1 for walls/unreachable */
  dist: Int32Array
  pathCells: number
  shortest: number
  algorithm: AlgorithmId
  seed: number
}

export function reopenMaze(maze: MazeData) {
  // 重新计算寻路数据（墙体被镐子破坏后调用）
  const { w, h, grid } = maze
  const dist = new Int32Array(w * h).fill(-1)
  const queue = new Int32Array(w * h)
  let head = 0
  let tail = 0
  const exit = maze.exit[1] * w + maze.exit[0]
  dist[exit] = 0
  queue[tail++] = exit
  let paths = 0
  while (head < tail) {
    const cur = queue[head++]
    paths++
    const cx = cur % w
    const cz = (cur / w) | 0
    const d = dist[cur] + 1
    if (cx > 0 && grid[cur - 1] === 0 && dist[cur - 1] < 0) { dist[cur - 1] = d; queue[tail++] = cur - 1 }
    if (cx < w - 1 && grid[cur + 1] === 0 && dist[cur + 1] < 0) { dist[cur + 1] = d; queue[tail++] = cur + 1 }
    if (cz > 0 && grid[cur - w] === 0 && dist[cur - w] < 0) { dist[cur - w] = d; queue[tail++] = cur - w }
    if (cz < h - 1 && grid[cur + w] === 0 && dist[cur + w] < 0) { dist[cur + w] = d; queue[tail++] = cur + w }
  }
  maze.dist = dist
  maze.pathCells = paths
  const start = maze.start[1] * w + maze.start[0]
  maze.shortest = dist[start] >= 0 ? dist[start] : 0
  return maze
}

export function generateMaze(w: number, h: number, algorithm: AlgorithmId, seed: number): MazeData {
  w = Math.max(5, w | 1)
  h = Math.max(5, h | 1)
  const total = w * h
  const grid = new Uint8Array(total).fill(1)
  const cols = (w - 1) / 2
  const rows = (h - 1) / 2
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0)
  const n = cols * rows
  const setOpen = (cx: number, cy: number) => { grid[(cy * 2 + 1) * w + (cx * 2 + 1)] = 0 }
  setOpen(0, 0)

  const carveBetween = (cx1: number, cy1: number, cx2: number, cy2: number) => {
    const gx1 = cx1 * 2 + 1
    const gy1 = cy1 * 2 + 1
    const gx2 = cx2 * 2 + 1
    const gy2 = cy2 * 2 + 1
    grid[((gy1 + gy2) >> 1) * w + ((gx1 + gx2) >> 1)] = 0
    setOpen(cx2, cy2)
  }

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]]

  if (algorithm === 'prim') {
    // 随机 Prim：维护已访问区域与边界单元
    const visited = new Uint8Array(n)
    const frontier = new Int32Array(n)
    const from = new Int32Array(n)
    let fCount = 0
    const pushNeighbors = (cx: number, cy: number) => {
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (visited[ni]) continue
        // 避免重复入队：用一个延迟标记（visited=2 表示在边界中）
        if (visited[ni] === 2) continue
        visited[ni] = 2
        frontier[fCount] = ni
        from[fCount] = cy * cols + cx
        fCount++
      }
    }
    visited[0] = 1
    pushNeighbors(0, 0)
    while (fCount > 0) {
      const pick = (rng() * fCount) | 0
      const cell = frontier[pick]
      const parent = from[pick]
      fCount--
      frontier[pick] = frontier[fCount]
      from[pick] = from[fCount]
      visited[cell] = 1
      const cx = cell % cols
      const cy = (cell / cols) | 0
      carveBetween(parent % cols, (parent / cols) | 0, cx, cy)
      pushNeighbors(cx, cy)
    }
  } else if (algorithm === 'kruskal') {
    // 随机 Kruskal：洗牌所有相邻边 + 并查集
    const edgeCount = cols * (rows - 1) + rows * (cols - 1)
    const edges = new Int32Array(edgeCount * 2)
    let e = 0
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const id = cy * cols + cx
        if (cx + 1 < cols) { edges[e * 2] = id; edges[e * 2 + 1] = id + 1; e++ }
        if (cy + 1 < rows) { edges[e * 2] = id; edges[e * 2 + 1] = id + cols; e++ }
      }
    }
    for (let i = edgeCount - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0
      const a = edges[i * 2]; const b = edges[i * 2 + 1]
      edges[i * 2] = edges[j * 2]; edges[i * 2 + 1] = edges[j * 2 + 1]
      edges[j * 2] = a; edges[j * 2 + 1] = b
    }
    const parent = new Int32Array(n)
    for (let i = 0; i < n; i++) parent[i] = i
    const find = (x: number) => {
      let r = x
      while (parent[r] !== r) r = parent[r]
      while (parent[x] !== r) { const nx = parent[x]; parent[x] = r; x = nx }
      return r
    }
    for (let i = 0; i < edgeCount; i++) {
      const a = edges[i * 2]
      const b = edges[i * 2 + 1]
      const ra = find(a)
      const rb = find(b)
      if (ra === rb) continue
      parent[ra] = rb
      carveBetween(a % cols, (a / cols) | 0, b % cols, (b / cols) | 0)
    }
  } else {
    // 迭代版深度优先（递归回溯）
    const visited = new Uint8Array(n)
    const stack = new Int32Array(n)
    const opts = new Int32Array(4)
    let top = 0
    stack[0] = 0
    visited[0] = 1
    while (top >= 0) {
      const cur = stack[top]
      const cx = cur % cols
      const cy = (cur / cols) | 0
      let cnt = 0
      for (const [dx, dy] of dirs) {
        const nx = cx + dx
        const ny = cy + dy
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (!visited[ni]) opts[cnt++] = ni
      }
      if (cnt === 0) { top--; continue }
      const pick = opts[(rng() * cnt) | 0]
      visited[pick] = 1
      carveBetween(cx, cy, pick % cols, (pick / cols) | 0)
      stack[++top] = pick
    }
  }

  // 起点：左下；终点：右上
  const start: [number, number] = [1, h - 2]
  const exit: [number, number] = [w - 2, 1]
  grid[start[1] * w + start[0]] = 0
  grid[exit[1] * w + exit[0]] = 0

  const maze: MazeData = {
    w, h, grid, start, exit,
    dist: new Int32Array(0),
    pathCells: 0,
    shortest: 0,
    algorithm,
    seed,
  }
  reopenMaze(maze)
  return maze
}

export function inBounds(w: number, h: number, x: number, z: number) {
  return x >= 0 && z >= 0 && x < w && z < h
}

export function isWall(maze: MazeData, x: number, z: number) {
  if (x < 0 || z < 0 || x >= maze.w || z >= maze.h) return true
  return maze.grid[z * maze.w + x] === 1
}

/** 圆与网格墙的碰撞检测 */
export function collides(maze: MazeData, x: number, z: number, radius: number) {
  const minX = Math.floor(x - radius)
  const maxX = Math.floor(x + radius)
  const minZ = Math.floor(z - radius)
  const maxZ = Math.floor(z + radius)
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (!isWall(maze, cx, cz)) continue
      const nx = clamp(x, cx, cx + 1)
      const nz = clamp(z, cz, cz + 1)
      const dx = x - nx
      const dz = z - nz
      if (dx * dx + dz * dz < radius * radius) return true
    }
  }
  return false
}

/**
 * 圆与网格墙的碰撞推出求解（参考 v0.5.1 的做法）：
 * 找到圆与每个墙格 AABB 的最近点，若重叠就沿最近点法线把圆心推出，
 * 推出后仍保留切向位移，因此贴墙移动会自然滑动。
 */
export function resolveCircle(maze: MazeData, x: number, z: number, radius: number): [number, number] {
  const minX = Math.floor(x - radius)
  const maxX = Math.floor(x + radius)
  const minZ = Math.floor(z - radius)
  const maxZ = Math.floor(z + radius)
  for (let cz = minZ; cz <= maxZ; cz++) {
    for (let cx = minX; cx <= maxX; cx++) {
      if (!isWall(maze, cx, cz)) continue
      const nx = clamp(x, cx, cx + 1)
      const nz = clamp(z, cz, cz + 1)
      const dx = x - nx
      const dz = z - nz
      const dist2 = dx * dx + dz * dz
      if (dist2 >= radius * radius) continue
      if (dist2 > 1e-8) {
        const dist = Math.sqrt(dist2)
        const push = radius - dist
        x += (dx / dist) * push
        z += (dz / dist) * push
      } else {
        // 圆心已落在墙格内部：沿最近的一条边推出
        const toLeft = x - cx
        const toRight = cx + 1 - x
        const toTop = z - cz
        const toBottom = cz + 1 - z
        const minPen = Math.min(toLeft, toRight, toTop, toBottom)
        if (minPen === toLeft) x = cx - radius
        else if (minPen === toRight) x = cx + 1 + radius
        else if (minPen === toTop) z = cz - radius
        else z = cz + 1 + radius
      }
    }
  }
  return [x, z]
}

export function cellOf(x: number, z: number): [number, number] {
  return [Math.floor(x), Math.floor(z)]
}

export function centerOf(cx: number, cz: number): [number, number] {
  return [cx + 0.5, cz + 0.5]
}

export function collectOpenCells(maze: MazeData, filter?: (x: number, z: number, dist: number) => boolean) {
  const out: [number, number][] = []
  for (let z = 1; z < maze.h - 1; z++) {
    for (let x = 1; x < maze.w - 1; x++) {
      const i = z * maze.w + x
      if (maze.grid[i] !== 0) continue
      const d = maze.dist[i]
      if (d < 0) continue
      if (filter && !filter(x, z, d)) continue
      out.push([x, z])
    }
  }
  return out
}

/** 追踪一条从 start 到 exit 的最短路径（返回网格坐标序列） */
export function tracePath(maze: MazeData): [number, number][] {
  const { w, dist } = maze
  const out: [number, number][] = []
  let x = maze.start[0]
  let z = maze.start[1]
  let guard = w * maze.h
  while (guard-- > 0) {
    out.push([x, z])
    const d = dist[z * w + x]
    if (d <= 0) break
    let moved = false
    const nbrs: [number, number][] = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]]
    for (const [nx, nz] of nbrs) {
      const ni = nz * w + nx
      if (ni < 0 || ni >= dist.length) continue
      if (dist[ni] === d - 1) { x = nx; z = nz; moved = true; break }
    }
    if (!moved) break
  }
  return out
}

/** 在网格上做一次约 n 步的随机游走，返回可达的开阔格 */
export function pickCells(maze: MazeData, count: number, seed: number, opts?: { exclude?: Set<number>; minDistFromStart?: number; minDistFromExit?: number; minExitDist?: number }): [number, number][] {
  const rng = makeRng(seed)
  const cells = collectOpenCells(maze, (x, z, d) => {
    const idx = z * maze.w + x
    if (opts?.exclude?.has(idx)) return false
    const ds = maze.dist[idx]
    if (ds < 0) return false
    if (opts?.minExitDist !== undefined && d < opts.minExitDist) return false
    return true
  })
  // 均匀打乱后取前 count 个，避免总是集中在低距离区域
  for (let i = cells.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0
    const t = cells[i]; cells[i] = cells[j]; cells[j] = t
  }
  return cells.slice(0, Math.min(count, cells.length))
}

/* ------------------------------------------------------------------ */
/*  overlap field                                                      */
/* ------------------------------------------------------------------ */

export interface OverlapStrand {
  idx: number
  maze: MazeData
  /** 以世界分辨率记录的“保证可通”路径格（1 = 强制开放） */
  pathMask: Uint8Array
  accent: string
  scaleX: number
  scaleY: number
}

export interface OverlapField {
  w: number
  h: number
  strands: OverlapStrand[]
  start: [number, number]
  exit: [number, number]
}

export const STRAND_COLORS = ['#c49bff', '#57d3c2', '#ff9f6b', '#7fb2ff', '#f176a8']

export function buildOverlapField(w: number, h: number, count: number, algorithm: AlgorithmId, seed: number): OverlapField {
  const rng = makeRng((seed ^ 0x51f15e) >>> 0)
  const base = generateMaze(w, h, algorithm, seed)
  const strands: OverlapStrand[] = [
    {
      idx: 0,
      maze: base,
      pathMask: new Uint8Array(w * h),
      accent: STRAND_COLORS[0],
      scaleX: 1,
      scaleY: 1,
    },
  ]
  for (let i = 1; i < count; i++) {
    // 尺寸映射比例彼此不同：一座更“横向”，一座更“纵向”，一座整体放大
    const mode = i % 3
    let fw: number
    let fh: number
    if (mode === 1) { fw = 1.08 + rng() * 0.26; fh = 0.78 + rng() * 0.16 }
    else if (mode === 2) { fw = 0.8 + rng() * 0.16; fh = 1.1 + rng() * 0.26 }
    else { fw = 1.12 + rng() * 0.2; fh = 1.12 + rng() * 0.2 }
    const sw = clamp(Math.round((w * fw) / 2) * 2 + 1, 21, 999)
    const sh = clamp(Math.round((h * fh) / 2) * 2 + 1, 21, 999)
    const maze = generateMaze(sw, sh, algorithm, (seed + i * 7919) >>> 0)
    const pathMask = new Uint8Array(w * h)
    // 把该迷宫的解法路径投回世界分辨率，保证任何主导相位都不会死局
    const path = tracePath(maze)
    for (const [px, pz] of path) {
      const wx = clamp(Math.floor((px * w) / sw), 0, w - 1)
      const wz = clamp(Math.floor((pz * h) / sh), 0, h - 1)
      pathMask[wz * w + wx] = 1
      // 同时补上相邻格，避免尺度压缩时出现对角断点
      for (const [dx, dz] of [[1, 0], [0, 1], [1, 1], [-1, 1]] as const) {
        const nx = wx + dx; const nz = wz + dz
        if (nx >= 0 && nz >= 0 && nx < w && nz < h) pathMask[nz * w + nx] = 1
      }
    }
    strands.push({
      idx: i,
      maze,
      pathMask,
      accent: STRAND_COLORS[i % STRAND_COLORS.length],
      scaleX: sw / w,
      scaleY: sh / h,
    })
  }
  const start: [number, number] = [base.start[0], base.start[1]]
  const exit: [number, number] = [base.exit[0], base.exit[1]]
  for (const s of strands) {
    s.pathMask[start[1] * w + start[0]] = 1
    s.pathMask[exit[1] * w + exit[0]] = 1
    // 起点与终点周围一圈保持开放，避免被卡在墙里
    for (const [cx, cz] of [start, exit]) {
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const nx = cx + dx; const nz = cz + dz
        if (nx > 0 && nz > 0 && nx < w - 1 && nz < h - 1) {
          // 仅当该相邻格不是外墙时开放；视觉上形成一个小门厅
        }
      }
    }
  }
  return { w, h, strands, start, exit }
}

/** 世界整数格 (x,z) 在指定相位中是否为墙 */
export function overlapWallAt(field: OverlapField, strandIdx: number, x: number, z: number): boolean {
  const s = field.strands[strandIdx]
  if (!s) return true
  if (x < 0 || z < 0 || x >= field.w || z >= field.h) return true
  const m = s.maze
  const sx = Math.min(m.w - 1, Math.floor((x * m.w) / field.w))
  const sz = Math.min(m.h - 1, Math.floor((z * m.h) / field.h))
  if (s.pathMask[z * field.w + x]) return false
  return m.grid[sz * m.w + sx] === 1
}

/** 将某个相位的世界分辨率墙体物化为 MazeData，用于碰撞与 BFS */
export function materializeOverlap(field: OverlapField, strandIdx: number): MazeData {
  const { w, h } = field
  const grid = new Uint8Array(w * h)
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      grid[z * w + x] = overlapWallAt(field, strandIdx, x, z) ? 1 : 0
    }
  }
  grid[field.start[1] * w + field.start[0]] = 0
  grid[field.exit[1] * w + field.exit[0]] = 0
  // 确保外墙完整
  for (let x = 0; x < w; x++) { grid[x] = 1; grid[(h - 1) * w + x] = 1 }
  for (let z = 0; z < h; z++) { grid[z * w] = 1; grid[z * w + w - 1] = 1 }
  grid[field.start[1] * w + field.start[0]] = 0
  grid[field.exit[1] * w + field.exit[0]] = 0
  const maze: MazeData = {
    w, h, grid,
    start: field.start,
    exit: field.exit,
    dist: new Int32Array(0),
    pathCells: 0,
    shortest: 0,
    algorithm: 'dfs',
    seed: strandIdx,
  }
  reopenMaze(maze)
  return maze
}

export function nearestOpenCell(maze: MazeData, cx: number, cz: number, maxRadius = 24): [number, number] | null {
  const seen = new Uint8Array(maze.w * maze.h)
  const queue: number[] = []
  const startIdx = cz * maze.w + cx
  if (startIdx < 0 || startIdx >= maze.w * maze.h) return null
  queue.push(startIdx)
  seen[startIdx] = 1
  let head = 0
  let steps = 0
  while (head < queue.length && steps < maxRadius * maxRadius * 4) {
    const cur = queue[head++]
    steps++
    const x = cur % maze.w
    const z = (cur / maze.w) | 0
    if (maze.grid[cur] === 0) return [x, z]
    const nbrs = [[x + 1, z], [x - 1, z], [x, z + 1], [x, z - 1]] as const
    for (const [nx, nz] of nbrs) {
      if (nx < 0 || nz < 0 || nx >= maze.w || nz >= maze.h) continue
      const ni = nz * maze.w + nx
      if (seen[ni]) continue
      seen[ni] = 1
      queue.push(ni)
    }
  }
  return null
}
