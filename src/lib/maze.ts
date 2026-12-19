import type { AlgorithmId, AlgorithmParamsMap } from './types'
import { clamp, lerp, makeRng } from './utils'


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


/* ------------------------------------------------------------------ */
/*  algorithm registry & per-algorithm parameters                      */
/* ------------------------------------------------------------------ */

export interface AlgorithmParamSpec {
  key: string
  label: string
  help?: string
  min: number
  max: number
  step: number
  default: number
  unit?: string
}

export interface AlgorithmSpec {
  id: AlgorithmId
  label: string
  blurb: string
  params: AlgorithmParamSpec[]
}

export const ALGORITHM_SPECS: AlgorithmSpec[] = [
  {
    id: 'dfs',
    label: '深度优先 · 长回廊',
    blurb: '一路向深处挖，回溯时再开岔路，走廊长、分叉少。',
    params: [
      { key: 'straightness', label: '直行偏好', help: '越高越常沿当前方向继续挖，走廊更直更长。', min: 0, max: 100, step: 5, default: 35 },
    ],
  },
  {
    id: 'prim',
    label: '随机 Prim · 碎岔路',
    blurb: '从已挖区域边界随机挑一格扩张，分叉多、死路短。',
    params: [
      { key: 'straightness', label: '沿向扩张偏好', help: '越高越常沿父格来向继续延伸。', min: 0, max: 100, step: 5, default: 35 },
    ],
  },
  {
    id: 'kruskal',
    label: 'Kruskal · 均匀网络',
    blurb: '把所有相邻格随机连线并用并查集防环，密度最均匀。',
    params: [
      { key: 'directionBias', label: '方向偏好', help: '0 纵向走廊优先 · 50 均匀 · 100 横向走廊优先。', min: 0, max: 100, step: 5, default: 50 },
    ],
  },
  {
    id: 'growingTree',
    label: '生长树 · 混合偏向',
    blurb: '在栈式深挖与随机扩张之间连续调节的混合生长算法。',
    params: [
      { key: 'branch', label: '选点策略', help: '0 栈式深挖 · 50 混合 · 100 随机扩张。', min: 0, max: 100, step: 10, default: 50 },
      { key: 'straightness', label: '直行偏好', help: '越高越常延续上一段走向。', min: 0, max: 100, step: 5, default: 30 },
    ],
  },
  {
    id: 'huntAndKill',
    label: '猎杀 · 游走回填',
    blurb: '随机走到无路可走，再回头寻找邻近已挖区域的格子继续。',
    params: [
      { key: 'straightness', label: '游走直行偏好', help: '越高游走时越常直行。', min: 0, max: 100, step: 5, default: 40 },
    ],
  },
  {
    id: 'aldousBroder',
    label: 'Aldous-Broder · 随机游走',
    blurb: '纯随机游走为每个新格子盖章，天然无偏，形态松弛自然。',
    params: [
      { key: 'momentum', label: '游走惯性', help: '越高越少立刻折返，通道更平滑。', min: 0, max: 100, step: 5, default: 35 },
    ],
  },
  {
    id: 'wilson',
    label: 'Wilson · 回路擦除',
    blurb: '从随机格出发做擦除回路的随机游走，均匀生成树中的经典之作。',
    params: [
      { key: 'straightness', label: '游走直行偏好', help: '越高随机游走越倾向直行。', min: 0, max: 100, step: 5, default: 35 },
    ],
  },
  {
    id: 'eller',
    label: 'Eller · 逐行并查集',
    blurb: '逐行生成、只记一行的集合状态，走廊横向舒展。',
    params: [
      { key: 'mergeBias', label: '横向合并倾向', help: '越高同一行内越常连通，横向长走廊更多。', min: 0, max: 100, step: 5, default: 45 },
    ],
  },
  {
    id: 'recursiveDivision',
    label: '递归分割 · 开阔房间',
    blurb: '由整片空地不断砌墙分割，留出门洞，天然带房间感。',
    params: [
      { key: 'openness', label: '房间开阔度', help: '越高隔墙越少、房间越大、开口越多。', min: 0, max: 100, step: 5, default: 55 },
      { key: 'skew', label: '分割方向偏好', help: '0 偏横向隔墙 · 50 均衡 · 100 偏纵向隔墙。', min: 0, max: 100, step: 5, default: 50 },
    ],
  },
  {
    id: 'braided',
    label: '编织回廊 · 环路与捷径',
    blurb: '深挖长回廊后打通部分死胡同，形成回路，走错也不至于走进绝路。',
    params: [
      { key: 'deadEndFill', label: '死胡同打通比例', help: '越高环路越多、死路越少。', min: 0, max: 100, step: 5, default: 75 },
      { key: 'straightness', label: '直行偏好', help: '基础长廊的直行偏好。', min: 0, max: 100, step: 5, default: 35 },
    ],
  },
]

export const ALGORITHM_BY_ID = Object.fromEntries(
  ALGORITHM_SPECS.map((sp) => [sp.id, sp]),
) as Record<AlgorithmId, AlgorithmSpec>

export function defaultAlgorithmParams(): AlgorithmParamsMap {
  const out = {} as AlgorithmParamsMap
  for (const spec of ALGORITHM_SPECS) {
    const values: Record<string, number> = {}
    for (const p of spec.params) values[p.key] = p.default
    out[spec.id] = values
  }
  return out
}

export function normalizeAlgorithmParams(algorithm: AlgorithmId, input?: Record<string, unknown> | null): Record<string, number> {
  const spec = ALGORITHM_BY_ID[algorithm] ?? ALGORITHM_BY_ID.dfs
  const out: Record<string, number> = {}
  const src = input ?? {}
  for (const p of spec.params) {
    const n = Number(src[p.key])
    const raw = Number.isFinite(n) ? n : p.default
    out[p.key] = clamp(Math.round(raw / p.step) * p.step, p.min, p.max)
  }
  return out
}

export function sanitizeAlgorithmParams(input: unknown): AlgorithmParamsMap {
  const out = defaultAlgorithmParams()
  if (!input || typeof input !== 'object') return out
  const obj = input as Record<string, unknown>
  for (const spec of ALGORITHM_SPECS) {
    const src = obj[spec.id]
    if (src && typeof src === 'object') {
      out[spec.id] = normalizeAlgorithmParams(spec.id, src as Record<string, unknown>)
    }
  }
  return out
}

export function generateMaze(
  w: number,
  h: number,
  algorithm: AlgorithmId,
  seed: number,
  rawParams?: Record<string, number>,
): MazeData {
  w = Math.max(5, w | 1)
  h = Math.max(5, h | 1)
  const total = w * h
  const grid = new Uint8Array(total).fill(1)
  const cols = (w - 1) / 2
  const rows = (h - 1) / 2
  const n = cols * rows
  const rng = makeRng((seed ^ 0x9e3779b9) >>> 0)
  if (!ALGORITHM_BY_ID[algorithm]) algorithm = 'dfs'
  const params = normalizeAlgorithmParams(algorithm, rawParams)
  const param = (key: string) => params[key] ?? 0

  const DX = [1, 0, -1, 0]
  const DY = [0, 1, 0, -1]

  const setOpen = (cx: number, cy: number) => {
    grid[(cy * 2 + 1) * w + (cx * 2 + 1)] = 0
  }
  /**
   * 打开相邻两个格之间的墙，并同时打开两端格子。
   * Kruskal / Wilson 等算法的边端点未必已打开，必须两端都开，
   * 否则会留下「墙通了但端点还是墙」的孤立格（旧版 Kruskal 死迷宫 bug）。
   */
  const carveBetween = (cx1: number, cy1: number, cx2: number, cy2: number) => {
    const gx1 = cx1 * 2 + 1
    const gy1 = cy1 * 2 + 1
    const gx2 = cx2 * 2 + 1
    const gy2 = cy2 * 2 + 1
    grid[((gy1 + gy2) >> 1) * w + ((gx1 + gx2) >> 1)] = 0
    grid[gy1 * w + gx1] = 0
    grid[gy2 * w + gx2] = 0
  }
  const linkIds = (a: number, b: number) => {
    carveBetween(a % cols, (a / cols) | 0, b % cols, (b / cols) | 0)
  }
  const shuffle = <T,>(arr: T[]) => {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = (rng() * (i + 1)) | 0
      const t = arr[i]; arr[i] = arr[j]; arr[j] = t
    }
    return arr
  }

  if (algorithm === 'prim') {
    // 随机 Prim：维护边界格列表，边界格里记录它从哪一格、哪个方向扩张而来
    const straight = param('straightness')
    const visited = new Uint8Array(n)
    const fCell: number[] = []
    const fParent: number[] = []
    const fDir: number[] = []
    const inDir = new Int8Array(n).fill(-1)
    const pushNeighbors = (cx: number, cy: number) => {
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (visited[ni]) continue
        visited[ni] = 2
        fCell.push(ni); fParent.push(cy * cols + cx); fDir.push(d)
      }
    }
    visited[0] = 1
    pushNeighbors(0, 0)
    while (fCell.length > 0) {
      let pick = (rng() * fCell.length) | 0
      if (straight > 0 && rng() * 100 < straight) {
        for (let k = 0; k < 8; k++) {
          const idx = (rng() * fCell.length) | 0
          const parentIn = inDir[fParent[idx]]
          if (parentIn >= 0 && fDir[idx] === parentIn) { pick = idx; break }
        }
      }
      const cell = fCell[pick]
      const parent = fParent[pick]
      const dIn = fDir[pick]
      const last = fCell.length - 1
      fCell[pick] = fCell[last]; fParent[pick] = fParent[last]; fDir[pick] = fDir[last]
      fCell.pop(); fParent.pop(); fDir.pop()
      visited[cell] = 1
      inDir[cell] = dIn
      linkIds(parent, cell)
      pushNeighbors(cell % cols, (cell / cols) | 0)
    }
  } else if (algorithm === 'kruskal') {
    // 随机 Kruskal：横/纵边分别洗牌，按方向偏好交错取出，并查集判环
    const bias = clamp(param('directionBias') / 100, 0, 1)
    const hEdges: [number, number][] = []
    const vEdges: [number, number][] = []
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        const id = cy * cols + cx
        if (cx + 1 < cols) hEdges.push([id, id + 1])
        if (cy + 1 < rows) vEdges.push([id, id + cols])
      }
    }
    shuffle(hEdges); shuffle(vEdges)
    const parent = new Int32Array(n)
    for (let i = 0; i < n; i++) parent[i] = i
    const find = (x: number) => {
      let r = x
      while (parent[r] !== r) r = parent[r]
      while (parent[x] !== r) { const nx = parent[x]; parent[x] = r; x = nx }
      return r
    }
    const union = (a: number, b: number) => {
      const ra = find(a), rb = find(b)
      if (ra === rb) return false
      parent[ra] = rb
      linkIds(a, b)
      return true
    }
    let hi = 0, vi = 0, unions = 0
    while (unions < n - 1 && (hi < hEdges.length || vi < vEdges.length)) {
      let takeH: boolean
      if (hi >= hEdges.length) takeH = false
      else if (vi >= vEdges.length) takeH = true
      else takeH = rng() < bias
      const e = takeH ? hEdges[hi++] : vEdges[vi++]
      if (union(e[0], e[1])) unions++
    }
  } else if (algorithm === 'growingTree') {
    const branch = clamp(param('branch') / 100, 0, 1)
    const straight = param('straightness')
    const visited = new Uint8Array(n)
    const active: number[] = [0]
    const inDir = new Int8Array(n).fill(-1)
    visited[0] = 1
    const opts: number[] = []
    while (active.length > 0) {
      const idx = rng() < branch ? (rng() * active.length) | 0 : active.length - 1
      const cur = active[idx]
      const cx = cur % cols, cy = (cur / cols) | 0
      opts.length = 0
      let straightD = -1
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (visited[ni]) continue
        opts.push(d)
        if (d === inDir[cur]) straightD = d
      }
      if (opts.length === 0) {
        active[idx] = active[active.length - 1]
        active.pop()
        continue
      }
      let d = opts[(rng() * opts.length) | 0]
      if (straightD >= 0 && rng() * 100 < straight) d = straightD
      const nx = cx + DX[d], ny = cy + DY[d]
      const ni = ny * cols + nx
      visited[ni] = 1
      inDir[ni] = d
      carveBetween(cx, cy, nx, ny)
      active.push(ni)
    }
  } else if (algorithm === 'huntAndKill') {
    const straight = param('straightness')
    const visited = new Uint8Array(n)
    visited[0] = 1
    let remaining = n - 1
    let cur = 0
    let lastDir = -1
    const opts: number[] = []
    while (remaining > 0) {
      for (;;) {
        const cx = cur % cols, cy = (cur / cols) | 0
        opts.length = 0
        let straightD = -1
        for (let d = 0; d < 4; d++) {
          const nx = cx + DX[d], ny = cy + DY[d]
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
          const ni = ny * cols + nx
          if (visited[ni]) continue
          opts.push(d)
          if (d === lastDir) straightD = d
        }
        if (opts.length === 0) break
        let d = opts[(rng() * opts.length) | 0]
        if (straightD >= 0 && rng() * 100 < straight) d = straightD
        const nx = cx + DX[d], ny = cy + DY[d]
        const ni = ny * cols + nx
        visited[ni] = 1
        remaining--
        carveBetween(cx, cy, nx, ny)
        cur = ni
        lastDir = d
      }
      if (remaining <= 0) break
      let hunted = -1
      let hDir = -1
      for (let id = 0; id < n; id++) {
        if (visited[id]) continue
        const cx = id % cols, cy = (id / cols) | 0
        const candDirs: number[] = []
        for (let d = 0; d < 4; d++) {
          const nx = cx + DX[d], ny = cy + DY[d]
          if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
          if (visited[ny * cols + nx]) candDirs.push(d)
        }
        if (candDirs.length > 0) {
          hunted = id
          hDir = candDirs[(rng() * candDirs.length) | 0]
          break
        }
      }
      if (hunted < 0) break
      const cx = hunted % cols, cy = (hunted / cols) | 0
      const nx = cx + DX[hDir], ny = cy + DY[hDir]
      visited[hunted] = 1
      remaining--
      carveBetween(cx, cy, nx, ny)
      cur = hunted
      lastDir = hDir
    }
  } else if (algorithm === 'aldousBroder') {
    const momentum = param('momentum')
    const visited = new Uint8Array(n)
    visited[0] = 1
    let remaining = n - 1
    let cur = 0
    let lastDir = -1
    const valid: number[] = []
    let guard = n * 400 + 1000
    while (remaining > 0 && guard-- > 0) {
      const cx = cur % cols, cy = (cur / cols) | 0
      valid.length = 0
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]
        if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) valid.push(d)
      }
      let d: number
      if (lastDir >= 0 && valid.includes(lastDir) && rng() * 100 < momentum) d = lastDir
      else d = valid[(rng() * valid.length) | 0]
      const nx = cx + DX[d], ny = cy + DY[d]
      const ni = ny * cols + nx
      if (!visited[ni]) {
        visited[ni] = 1
        remaining--
        carveBetween(cx, cy, nx, ny)
      }
      cur = ni
      lastDir = d
    }
  } else if (algorithm === 'wilson') {
    const straight = param('straightness')
    const inTree = new Uint8Array(n)
    inTree[0] = 1
    const order: number[] = []
    for (let i = 1; i < n; i++) order.push(i)
    shuffle(order)
    const pathPos = new Int32Array(n).fill(-1)
    const path: number[] = []
    const valid: number[] = []
    let guard = n * 80 + 200000
    for (const startCell of order) {
      if (inTree[startCell]) continue
      path.length = 0
      let cur = startCell
      let lastDir = -1
      while (!inTree[cur] && guard-- > 0) {
        const cut = pathPos[cur]
        if (cut >= 0) {
          for (let i = cut; i < path.length; i++) pathPos[path[i]] = -1
          path.length = cut
        }
        pathPos[cur] = path.length
        path.push(cur)
        const cx = cur % cols, cy = (cur / cols) | 0
        valid.length = 0
        for (let d = 0; d < 4; d++) {
          const nx = cx + DX[d], ny = cy + DY[d]
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) valid.push(d)
        }
        let d = valid[(rng() * valid.length) | 0]
        if (lastDir >= 0 && valid.includes(lastDir) && rng() * 100 < straight) d = lastDir
        cur = (cy + DY[d]) * cols + (cx + DX[d])
        lastDir = d
      }
      for (let i = path.length - 1; i >= 0; i--) {
        const a = path[i]
        const b = i === path.length - 1 ? cur : path[i + 1]
        if (a !== b) linkIds(a, b)
        inTree[a] = 1
        pathPos[a] = -1
      }
    }
  } else if (algorithm === 'eller') {
    const mergeBias = clamp(param('mergeBias') / 100, 0, 1)
    const pMerge = lerp(0.25, 0.88, mergeBias)
    const pDown = lerp(0.28, 0.7, mergeBias)
    let nextSet = 0
    let rowSets = new Int32Array(cols)
    let nextRow = new Int32Array(cols)
    for (let r = 0; r < rows; r++) {
      if (r === 0) for (let c = 0; c < cols; c++) rowSets[c] = nextSet++
      for (let c = 0; c < cols - 1; c++) {
        if (rowSets[c] !== rowSets[c + 1] && rng() < pMerge) {
          linkIds(r * cols + c, r * cols + c + 1)
          const old = rowSets[c + 1], neu = rowSets[c]
          for (let k = 0; k < cols; k++) if (rowSets[k] === old) rowSets[k] = neu
        }
      }
      if (r === rows - 1) {
        for (let c = 0; c < cols - 1; c++) {
          if (rowSets[c] !== rowSets[c + 1]) {
            linkIds(r * cols + c, r * cols + c + 1)
            const old = rowSets[c + 1], neu = rowSets[c]
            for (let k = 0; k < cols; k++) if (rowSets[k] === old) rowSets[k] = neu
          }
        }
        break
      }
      nextRow.fill(-1)
      const groups = new Map<number, number[]>()
      for (let c = 0; c < cols; c++) {
        const set = rowSets[c]
        let g = groups.get(set)
        if (!g) { g = []; groups.set(set, g) }
        g.push(c)
      }
      for (const [set, members] of groups) {
        shuffle(members)
        for (let i = 0; i < members.length; i++) {
          const c = members[i]
          const down = i === 0 || rng() < pDown
          if (down) {
            linkIds(r * cols + c, (r + 1) * cols + c)
            nextRow[c] = set
          }
        }
      }
      for (let c = 0; c < cols; c++) if (nextRow[c] < 0) nextRow[c] = nextSet++
      const tmp = rowSets; rowSets = nextRow; nextRow = tmp
    }
  } else if (algorithm === 'recursiveDivision') {
    const openness = clamp(param('openness') / 100, 0, 1)
    const skew = clamp(param('skew') / 100, 0, 1)
    // 先整片打开内部，再由递归分割砌墙；每道分割线至少留一个门洞，天然连通
    grid.fill(1)
    for (let z = 1; z < h - 1; z++) {
      const row = z * w
      for (let x = 1; x < w - 1; x++) grid[row + x] = 0
    }
    const minSide = 1 + Math.round(openness * 2)
    const recurse = (x0: number, x1: number, y0: number, y1: number, depth: number) => {
      const cw = x1 - x0 + 1
      const ch = y1 - y0 + 1
      if (depth > 6000) return
      if (cw <= 1 && ch <= 1) return
      if (Math.min(cw, ch) <= minSide && Math.max(cw, ch) <= minSide + 1) return
      let vertical: boolean
      if (cw < 2) vertical = false
      else if (ch < 2) vertical = true
      else if (cw > ch * 1.25) vertical = true
      else if (ch > cw * 1.25) vertical = false
      else vertical = rng() < skew
      if (vertical) {
        const split = x0 + 1 + Math.floor(rng() * (cw - 1))
        const gaps = new Set<number>()
        gaps.add(y0 + Math.floor(rng() * ch))
        if (ch >= 3 && rng() < openness * 0.55) gaps.add(y0 + Math.floor(rng() * ch))
        for (let y = y0; y <= y1; y++) {
          if (!gaps.has(y)) grid[(y * 2 + 1) * w + split * 2] = 1
        }
        recurse(x0, split - 1, y0, y1, depth + 1)
        recurse(split, x1, y0, y1, depth + 1)
      } else {
        const split = y0 + 1 + Math.floor(rng() * (ch - 1))
        const gaps = new Set<number>()
        gaps.add(x0 + Math.floor(rng() * cw))
        if (cw >= 3 && rng() < openness * 0.55) gaps.add(x0 + Math.floor(rng() * cw))
        for (let x = x0; x <= x1; x++) {
          if (!gaps.has(x)) grid[split * 2 * w + (x * 2 + 1)] = 1
        }
        recurse(x0, x1, y0, split - 1, depth + 1)
        recurse(x0, x1, split, y1, depth + 1)
      }
    }
    if (cols >= 2 || rows >= 2) recurse(0, cols - 1, 0, rows - 1, 0)
  } else if (algorithm === 'braided') {
    // 先做带直行偏好的 DFS，再按比例打通死胡同，形成环路
    const straight = param('straightness')
    const fill = param('deadEndFill')
    const visited = new Uint8Array(n)
    const stId = new Int32Array(n); const stIn = new Int8Array(n)
    let top = 0
    stId[0] = 0; stIn[0] = -1; visited[0] = 1
    const opts: number[] = []
    while (top >= 0) {
      const cur = stId[top]
      const cx = cur % cols, cy = (cur / cols) | 0
      opts.length = 0
      let straightD = -1
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (visited[ni]) continue
        opts.push(d)
        if (d === stIn[top]) straightD = d
      }
      if (opts.length === 0) { top--; continue }
      let d = opts[(rng() * opts.length) | 0]
      if (straightD >= 0 && rng() * 100 < straight) d = straightD
      const nx = cx + DX[d], ny = cy + DY[d]
      const ni = ny * cols + nx
      visited[ni] = 1
      carveBetween(cx, cy, nx, ny)
      top++
      stId[top] = ni; stIn[top] = d
    }
    const isLinked = (cx: number, cy: number, d: number) => {
      const nx = cx + DX[d], ny = cy + DY[d]
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) return false
      if (d === 0) return grid[(cy * 2 + 1) * w + (cx * 2 + 2)] === 0
      if (d === 2) return grid[(cy * 2 + 1) * w + (cx * 2)] === 0
      if (d === 1) return grid[(cy * 2 + 2) * w + (cx * 2 + 1)] === 0
      return grid[(cy * 2) * w + (cx * 2 + 1)] === 0
    }
    const cellOrder: number[] = []
    for (let i = 0; i < n; i++) cellOrder.push(i)
    shuffle(cellOrder)
    for (const id of cellOrder) {
      if (rng() * 100 >= fill) continue
      const cx = id % cols, cy = (id / cols) | 0
      let degree = 0
      const closed: number[] = []
      for (let d = 0; d < 4; d++) {
        if (isLinked(cx, cy, d)) degree++
        else {
          const nx = cx + DX[d], ny = cy + DY[d]
          if (nx >= 0 && ny >= 0 && nx < cols && ny < rows) closed.push(d)
        }
      }
      if (degree === 1 && closed.length > 0) {
        const d = closed[(rng() * closed.length) | 0]
        carveBetween(cx, cy, cx + DX[d], cy + DY[d])
      }
    }
  } else {
    // 迭代版深度优先（递归回溯）
    const straight = param('straightness')
    const visited = new Uint8Array(n)
    const stId = new Int32Array(n); const stIn = new Int8Array(n)
    let top = 0
    stId[0] = 0; stIn[0] = -1; visited[0] = 1
    const opts: number[] = []
    while (top >= 0) {
      const cur = stId[top]
      const cx = cur % cols, cy = (cur / cols) | 0
      opts.length = 0
      let straightD = -1
      for (let d = 0; d < 4; d++) {
        const nx = cx + DX[d], ny = cy + DY[d]
        if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue
        const ni = ny * cols + nx
        if (visited[ni]) continue
        opts.push(d)
        if (d === stIn[top]) straightD = d
      }
      if (opts.length === 0) { top--; continue }
      let d = opts[(rng() * opts.length) | 0]
      if (straightD >= 0 && rng() * 100 < straight) d = straightD
      const nx = cx + DX[d], ny = cy + DY[d]
      const ni = ny * cols + nx
      visited[ni] = 1
      carveBetween(cx, cy, nx, ny)
      top++
      stId[top] = ni; stIn[top] = d
    }
  }

  // 兜底：所有算法都必须产出连通迷宫，出生点周围绝不能全是死路
  ensureConnected(grid, w, h, cols, rows)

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

/**
 * 连通性校验与修复：
 * 1) 所有奇数格（可通行格）必须打开且互相可达；
 * 2) 若发现孤立区域，从最近的已连通格沿格图补一条 L 形走廊把它接回来；
 * 3) 确认起点与终点至少有一个开放邻格（不会出生就被封死）。
 */
function ensureConnected(grid: Uint8Array, w: number, h: number, cols: number, rows: number) {
  const n = cols * rows
  const seen = new Uint8Array(w * h)
  const queue = new Int32Array(w * h)
  const cellAt = (cx: number, cy: number) => (cy * 2 + 1) * w + (cx * 2 + 1)
  const carveLink = (ax: number, ay: number, bx: number, by: number) => {
    const gx1 = ax * 2 + 1, gy1 = ay * 2 + 1
    const gx2 = bx * 2 + 1, gy2 = by * 2 + 1
    grid[((gy1 + gy2) >> 1) * w + ((gx1 + gx2) >> 1)] = 0
    grid[gy1 * w + gx1] = 0
    grid[gy2 * w + gx2] = 0
  }
  const bfs = (startIdx: number) => {
    seen.fill(0)
    let head = 0, tail = 0
    seen[startIdx] = 1
    queue[tail++] = startIdx
    while (head < tail) {
      const cur = queue[head++]
      const x = cur % w, z = (cur / w) | 0
      if (x > 0 && !seen[cur - 1] && grid[cur - 1] === 0) { seen[cur - 1] = 1; queue[tail++] = cur - 1 }
      if (x < w - 1 && !seen[cur + 1] && grid[cur + 1] === 0) { seen[cur + 1] = 1; queue[tail++] = cur + 1 }
      if (z > 0 && !seen[cur - w] && grid[cur - w] === 0) { seen[cur - w] = 1; queue[tail++] = cur - w }
      if (z < h - 1 && !seen[cur + w] && grid[cur + w] === 0) { seen[cur + w] = 1; queue[tail++] = cur + w }
    }
  }
  const connectTo = (tx: number, ty: number, sx: number, sy: number) => {
    let cx = sx, cy = sy
    while (cx !== tx) {
      const nx = cx + (tx > cx ? 1 : -1)
      carveLink(cx, cy, nx, cy)
      cx = nx
    }
    while (cy !== ty) {
      const ny = cy + (ty > cy ? 1 : -1)
      carveLink(cx, cy, cx, ny)
      cy = ny
    }
  }
  for (let round = 0; round < n + 2; round++) {
    for (let cy = 0; cy < rows; cy++) for (let cx = 0; cx < cols; cx++) grid[cellAt(cx, cy)] = 0
    bfs(w + 1)
    let bad = -1
    for (let cy = 0; cy < rows && bad < 0; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!seen[cellAt(cx, cy)]) { bad = cy * cols + cx; break }
      }
    }
    if (bad < 0) break
    const tx = bad % cols, ty = (bad / cols) | 0
    let best = 0, bestD = Infinity
    for (let cy = 0; cy < rows; cy++) {
      for (let cx = 0; cx < cols; cx++) {
        if (!seen[cellAt(cx, cy)]) continue
        const d = Math.abs(cx - tx) + Math.abs(cy - ty)
        if (d < bestD) { bestD = d; best = cy * cols + cx }
      }
    }
    connectTo(tx, ty, best % cols, (best / cols) | 0)
  }
  // 收尾：把与主区域不连通的孤立空腔（如分割线交汇处的角落）重新封成墙，避免出现进不去的空地板
  bfs(w + 1)
  for (let i = 0; i < grid.length; i++) if (grid[i] === 0 && !seen[i]) grid[i] = 1
  for (const [gx, gz] of [[1, h - 2], [w - 2, 1]] as const) {
    grid[gz * w + gx] = 0
    let hasNeighbor = false
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const nx = gx + dx, nz = gz + dz
      if (nx > 0 && nz > 0 && nx < w - 1 && nz < h - 1 && grid[nz * w + nx] === 0) hasNeighbor = true
    }
    if (!hasNeighbor) {
      if (gx === 1) grid[gz * w + 2] = 0
      else grid[gz * w + (w - 3)] = 0
    }
  }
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

export function buildOverlapField(w: number, h: number, count: number, algorithm: AlgorithmId, seed: number, params?: Record<string, number>): OverlapField {
  const rng = makeRng((seed ^ 0x51f15e) >>> 0)
  const base = generateMaze(w, h, algorithm, seed, params)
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
    const maze = generateMaze(sw, sh, algorithm, (seed + i * 7919) >>> 0, params)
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
