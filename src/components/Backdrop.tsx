import * as React from 'react'
import { mixHex } from '@/lib/utils'

/**
 * 主界面背景：站在迷宫的一面墙上，向外瞭望。
 *
 * 视角不是俯视——相机大约位于墙顶上方一身高处，视线略微下压，
 * 于是近处的墙顶、墙面上被灯火擦亮的一道边、以及向远处层层退去的回廊
 * 一起压到地平线上。整座迷宫在环面上无缝平铺，所以它看起来没有边界；
 * 转的是视线，不是布景。
 */

const COLS = 41
const ROWS = 31
const P = COLS * 2
const Q = ROWS * 2

const WALL_H = 1.15
const EYE_H = WALL_H + 1.5    // 站在墙顶，再往上一个人的高度
const CELL = 1

let gridCache: Uint8Array | null = null

function mazeGrid() {
  if (gridCache) return gridCache
  const grid = new Uint8Array(P * Q).fill(1)
  const visited = new Uint8Array(COLS * ROWS)
  let seed = 20260719
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  grid[1 * P + 1] = 0
  visited[0] = 1
  const stack = [0]
  const dirs: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1]]
  while (stack.length) {
    const cur = stack[stack.length - 1]
    const cx = cur % COLS
    const cy = Math.floor(cur / COLS)
    const opts: [number, number][] = []
    for (const [dx, dy] of dirs) {
      const nx = (cx + dx + COLS) % COLS
      const ny = (cy + dy + ROWS) % ROWS
      if (!visited[ny * COLS + nx]) opts.push([dx, dy])
    }
    if (!opts.length) { stack.pop(); continue }
    const [dx, dy] = opts[Math.floor(rnd() * opts.length)]
    const nx = (cx + dx + COLS) % COLS
    const ny = (cy + dy + ROWS) % ROWS
    visited[ny * COLS + nx] = 1
    const gx = cx * 2 + 1
    const gy = cy * 2 + 1
    grid[((gy + dy + Q) % Q) * P + ((gx + dx + P) % P)] = 0
    grid[(ny * 2 + 1) * P + (nx * 2 + 1)] = 0
    stack.push(ny * COLS + nx)
  }
  gridCache = grid
  return grid
}

export interface BackdropProps {
  wallColor: string
  floorColor: string
  skyColor: string
  /** 0–100 */
  speed: number
  direction: 1 | -1
  paused: boolean
  zoom: number
}

export function MazeBackdrop({ wallColor, floorColor, skyColor, speed, direction, paused, zoom }: BackdropProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const cfgRef = React.useRef({ wallColor, floorColor, skyColor, speed, direction, paused, zoom })
  cfgRef.current = { wallColor, floorColor, skyColor, speed, direction, paused, zoom }

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d', { alpha: false })
    if (!ctx) return

    let raf = 0
    let last = performance.now()
    let yaw = 0.6
    let t = 0
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let W = 1, H = 1
    let radius = 40
    let frameCost = 8

    const resize = () => {
      dpr = Math.min(window.devicePixelRatio || 1, 2)
      W = Math.max(1, Math.round(canvas.clientWidth * dpr))
      H = Math.max(1, Math.round(canvas.clientHeight * dpr))
      canvas.width = W
      canvas.height = H
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const grid = mazeGrid()

    const draw = (dt: number) => {
      const st = cfgRef.current
      if (!st.paused) {
        t += dt
        yaw += st.direction * (0.008 + (st.speed / 100) * 0.075) * dt
      }

      const wall = mixHex(st.skyColor, st.wallColor, 0.92)
      const skyTop = mixHex(st.skyColor, '#05060a', 0.35)
      const skyHorizon = mixHex(st.skyColor, st.wallColor, 0.13)
      const fogCol = mixHex(st.skyColor, st.wallColor, 0.5)
      const floorHorizon = mixHex(fogCol, st.floorColor, 0.42)
      const floorNear = mixHex(st.floorColor, '#04050a', 0.45)

      const topLit = mixHex(wall, '#fff8ec', 0.24)
      const faceLit = mixHex(wall, st.skyColor, 0.40)
      const faceSide = mixHex(wall, st.skyColor, 0.52)
      const edgeLit = mixHex(wall, '#ffffff', 0.42)

      // ---- 相机 ----
      const fovX = Math.PI * (82 / 180) / Math.max(0.6, st.zoom)   // zoom>1 → 视野更窄
      const f = (W / 2) / Math.tan(fovX / 2)
      const pitch = 0.245 + Math.sin(t * 0.09) * 0.005
      const sp = Math.sin(pitch), cp = Math.cos(pitch)
      const fx = Math.sin(yaw), fz = Math.cos(yaw)
      const rx = Math.cos(yaw), rz = -Math.sin(yaw)
      const cx0 = W / 2, cy0 = H / 2
      const horizonY = cy0 - f * Math.tan(pitch)   // 俯角把地平线抬到画面上方

      // ---- 天空 ----
      const skyGrad = ctx.createLinearGradient(0, 0, 0, Math.max(1, horizonY))
      skyGrad.addColorStop(0, skyTop)
      skyGrad.addColorStop(1, skyHorizon)
      ctx.fillStyle = skyGrad
      ctx.fillRect(0, 0, W, Math.max(1, horizonY + 1))

      // ---- 地面 ----
      const groundGrad = ctx.createLinearGradient(0, horizonY, 0, H)
      groundGrad.addColorStop(0, floorHorizon)
      groundGrad.addColorStop(0.35, mixHex(floorHorizon, floorNear, 0.65))
      groundGrad.addColorStop(1, floorNear)
      ctx.fillStyle = groundGrad
      ctx.fillRect(0, Math.max(0, horizonY - 1), W, H - horizonY + 2)

      // ---- 收集可见墙块 ----
      type Cube = { dx: number, dz: number, z: number, h: number }
      const cubes: Cube[] = []
      const camCellX = Math.floor(P / 2)
      const camCellZ = Math.floor(Q / 2)
      const tanHalf = Math.tan(fovX / 2)
      for (let dz = -radius; dz <= radius; dz++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const d2 = dx * dx + dz * dz
          if (d2 > radius * radius) continue
          const gx = ((camCellX + dx) % P + P) % P
          const gz = ((camCellZ + dz) % Q + Q) % Q
          if (grid[gz * P + gx] !== 1) continue
          const wx = dx * CELL + 0.5 * CELL - 0.5 * CELL  // 单元中心落在整数格
          const wz = dz * CELL + 0.5 * CELL - 0.5 * CELL
          const cz_ = wx * fx + wz * fz
          if (cz_ < 0.55) continue
          const cxr = wx * rx + wz * rz
          if (Math.abs(cxr) > cz_ * tanHalf + 1.6) continue
          // 远处的墙顶在屏幕上的高度不足一像素，不必画
          if (d2 > 900) continue
          cubes.push({ dx, dz, z: cz_, h: ((gx * 73856093) ^ (gz * 19349663)) % 23 === 0 ? WALL_H * 1.55 : WALL_H })
        }
      }
      cubes.sort((a, b) => b.z - a.z)

      const proj = (x: number, y: number, z: number) => {
        const xx = x * rx + z * rz
        const zz = x * fx + z * fz
        if (zz <= 0.12) return null
        const dy = y - EYE_H
        // 相机俯角 p：Yc = dy·cos p + z·sin p，Zc = z·cos p - dy·sin p
        const yy = dy * cp + zz * sp
        const z2 = zz * cp - dy * sp
        if (z2 <= 0.12) return null
        return [cx0 + (xx * f) / z2, cy0 - (yy * f) / z2] as const
      }

      const fogFor = (dist: number) => {
        // 在可视半径的 82% 之前就融进雾里，避免出现一刀切的地平线
        const k = Math.max(0, Math.min(1, dist / (radius * 0.82)))
        return Math.pow(k, 1.25)
      }

      const poly = (pts: (readonly [number, number] | null)[], fill: string, stroke?: string) => {
        if (pts.some((p) => !p)) return
        ctx.beginPath()
        const p0 = pts[0]!
        ctx.moveTo(p0[0], p0[1])
        for (let i = 1; i < pts.length; i++) {
          const p = pts[i]!
          ctx.lineTo(p[0], p[1])
        }
        ctx.closePath()
        ctx.fillStyle = fill
        ctx.fill()
        if (stroke) {
          ctx.strokeStyle = stroke
          ctx.lineWidth = Math.max(1, dpr * 0.9)
          ctx.stroke()
        }
      }

      for (const c of cubes) {
        const { dx, dz, h } = c
        const x0 = dx - 0.5, x1 = dx + 0.5
        const z0 = dz - 0.5, z1 = dz + 0.5
        const dist = Math.hypot(dx, dz)
        const fog = fogFor(dist)
        const mix = (col: string) => (fog > 0.005 ? mixHex(col, fogCol, fog) : col)

        // 顶面
        const tA = proj(x0, h, z0), tB = proj(x1, h, z0), tC = proj(x1, h, z1), tD = proj(x0, h, z1)
        if (tA && tB && tC && tD) poly([tA, tB, tC, tD], mix(topLit))

        // 面向相机的一侧（-z / +z / -x / +x）
        if (z0 > -0.499) {
          const a = proj(x0, 0, z0), b = proj(x0, h, z0), cc = proj(x1, h, z0), d = proj(x1, 0, z0)
          if (a && b && cc && d) {
            poly([a, b, cc, d], mix(faceLit))
            // 墙顶被灯火擦亮的一道光
            if (dist < radius * 0.75) {
              ctx.beginPath()
              ctx.moveTo(b[0], b[1]); ctx.lineTo(cc[0], cc[1])
              ctx.strokeStyle = mix(edgeLit)
              ctx.globalAlpha = 0.55
              ctx.lineWidth = Math.max(1, dpr * 1.1)
              ctx.stroke()
              ctx.globalAlpha = 1
            }
          }
        } else if (z1 < 0.499) {
          const a = proj(x0, 0, z1), b = proj(x0, h, z1), cc = proj(x1, h, z1), d = proj(x1, 0, z1)
          if (a && b && cc && d) poly([a, b, cc, d], mix(faceSide))
        }
        if (x0 > -0.499) {
          const a = proj(x0, 0, z0), b = proj(x0, h, z0), cc = proj(x0, h, z1), d = proj(x0, 0, z1)
          if (a && b && cc && d) poly([a, b, cc, d], mix(faceSide))
        } else if (x1 < 0.499) {
          const a = proj(x1, 0, z0), b = proj(x1, h, z0), cc = proj(x1, h, z1), d = proj(x1, 0, z1)
          if (a && b && cc && d) poly([a, b, cc, d], mix(faceSide))
        }
      }

      // 地平线：一段薄雾把最远一排墙缝进天空，再压一条极淡的暖光
      const hazeTop = horizonY - H * 0.07
      const hazeH = H * 0.16
      const haze = ctx.createLinearGradient(0, hazeTop, 0, hazeTop + hazeH)
      haze.addColorStop(0, 'rgba(8,9,12,0)')
      haze.addColorStop(0.42, `${fogCol}d9`)
      haze.addColorStop(0.62, `${fogCol}80`)
      haze.addColorStop(1, 'rgba(8,9,12,0)')
      ctx.fillStyle = haze
      ctx.fillRect(0, hazeTop, W, hazeH)

      const glow = ctx.createLinearGradient(0, horizonY - H * 0.14, 0, horizonY + H * 0.02)
      glow.addColorStop(0, 'rgba(233,162,87,0)')
      glow.addColorStop(0.85, 'rgba(233,162,87,0.16)')
      glow.addColorStop(1, 'rgba(233,162,87,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, horizonY - H * 0.14, W, H * 0.16)
    }

    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.06, (now - last) / 1000)
      last = now
      const t0 = performance.now()
      draw(dt)
      frameCost = frameCost * 0.9 + (performance.now() - t0) * 0.1
      // 帧成本过高时收窄可视半径，保证转动是顺的
      if (frameCost > 15 && radius > 26) radius -= 2
      else if (frameCost < 8 && radius < 40) radius += 1
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [])

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {/* 顶部一点夜空压强，底部让文字落脚 */}
      <div className="absolute inset-x-0 top-0 h-24 bg-gradient-to-b from-[#06070a]/70 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-40 bg-gradient-to-t from-[#06070a]/80 via-[#06070a]/30 to-transparent" />
    </div>
  )
}
