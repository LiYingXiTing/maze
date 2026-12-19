import * as React from 'react'
import { mixHex } from '@/lib/utils'

/**
 * 主界面背景：一座铺满整个平面的环面迷宫（可无缝平铺，视觉上无限），
 * 俯视视角缓慢旋转并轻微漂移。速度、方向、缩放均可配置。
 */

const COLS = 31
const ROWS = 23
const P = COLS * 2
const Q = ROWS * 2

interface TorusMaze {
  grid: Uint8Array
  periodX: number
  periodY: number
}

function buildTorusMaze(): TorusMaze {
  const grid = new Uint8Array(P * Q).fill(1)
  const visited = new Uint8Array(COLS * ROWS)
  // 确定性伪随机，保证每次进入主界面看到同一座熟悉的迷宫
  let seed = 20260719
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const stack: number[] = [0]
  visited[0] = 1
  const gx0 = 1, gy0 = 1
  grid[gy0 * P + gx0] = 0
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
    if (opts.length === 0) { stack.pop(); continue }
    const [dx, dy] = opts[Math.floor(rnd() * opts.length)]
    const nx = (cx + dx + COLS) % COLS
    const ny = (cy + dy + ROWS) % ROWS
    visited[ny * COLS + nx] = 1
    const gx = cx * 2 + 1
    const gy = cy * 2 + 1
    // 打通当前格与邻居之间的墙（包含环绕边）
    const wx = (gx + dx + P) % P
    const wy = (gy + dy + Q) % Q
    grid[wy * P + wx] = 0
    grid[(ny * 2 + 1) * P + (nx * 2 + 1)] = 0
    stack.push(ny * COLS + nx)
  }
  return { grid, periodX: P, periodY: Q }
}

let torusCache: TorusMaze | null = null
function getTorus() {
  if (!torusCache) torusCache = buildTorusMaze()
  return torusCache
}

function buildTile(wallColor: string, floorColor: string, skyColor: string, dpr: number): HTMLCanvasElement {
  const torus = getTorus()
  const cell = Math.round(38 * dpr)
  const c = document.createElement('canvas')
  c.width = torus.periodX * cell
  c.height = torus.periodY * cell
  const ctx = c.getContext('2d')!
  const baseFloor = mixHex(skyColor, floorColor, 0.58)
  const floorA = mixHex(baseFloor, '#ffffff', 0.025)
  const floorB = mixHex(baseFloor, '#000000', 0.12)
  ctx.fillStyle = baseFloor
  ctx.fillRect(0, 0, c.width, c.height)
  // 地板：细小的板块明暗与网格线
  for (let z = 0; z < torus.periodY; z++) {
    for (let x = 0; x < torus.periodX; x++) {
      const h = ((x * 73856093) ^ (z * 19349663)) >>> 0
      ctx.fillStyle = h % 3 === 0 ? floorA : h % 3 === 1 ? floorB : baseFloor
      ctx.fillRect(x * cell + 1, z * cell + 1, cell - 2, cell - 2)
    }
  }
  ctx.strokeStyle = 'rgba(255,255,255,0.035)'
  ctx.lineWidth = Math.max(1, dpr * 0.6)
  ctx.beginPath()
  for (let x = 0; x <= torus.periodX; x++) { ctx.moveTo(x * cell, 0); ctx.lineTo(x * cell, c.height) }
  for (let z = 0; z <= torus.periodY; z++) { ctx.moveTo(0, z * cell); ctx.lineTo(c.width, z * cell) }
  ctx.stroke()

  const topColor = mixHex(wallColor, floorColor, 0.14)
  const hiColor = mixHex(wallColor, '#ffffff', 0.22)
  const loColor = mixHex(wallColor, '#05060a', 0.58)
  const midColor = mixHex(topColor, '#000000', 0.18)
  const pad = 1.5 * dpr
  const rad = 3 * dpr
  const rr = (x: number, y: number, w: number, h: number, r: number) => {
    ctx.beginPath()
    ctx.moveTo(x + r, y)
    ctx.arcTo(x + w, y, x + w, y + h, r)
    ctx.arcTo(x + w, y + h, x, y + h, r)
    ctx.arcTo(x, y + h, x, y, r)
    ctx.arcTo(x, y, x + w, y, r)
    ctx.closePath()
  }
  for (let z = 0; z < torus.periodY; z++) {
    for (let x = 0; x < torus.periodX; x++) {
      if (torus.grid[z * torus.periodX + x] !== 1) continue
      const px = x * cell
      const py = z * cell
      // 底部投影（限制在本格内，保证平铺无缝）
      ctx.fillStyle = 'rgba(0,0,0,0.36)'
      rr(px + pad + 3 * dpr, py + pad + 3.5 * dpr, cell - pad * 2 - 2 * dpr, cell - pad * 2 - 2 * dpr, rad)
      ctx.fill()
      // 主体
      ctx.fillStyle = midColor
      rr(px + pad, py + pad, cell - pad * 2, cell - pad * 2, rad)
      ctx.fill()
      // 顶面受光（向上一格厚度收缩）
      ctx.fillStyle = topColor
      rr(px + pad + 0.8 * dpr, py + pad + 0.6 * dpr, cell - pad * 2 - 3.6 * dpr, cell - pad * 2 - 3.8 * dpr, rad * 0.85)
      ctx.fill()
      // 高光边
      ctx.strokeStyle = hiColor
      ctx.globalAlpha = 0.5
      ctx.lineWidth = Math.max(1, dpr * 0.8)
      ctx.beginPath()
      ctx.moveTo(px + pad + rad, py + pad + 1.2 * dpr)
      ctx.lineTo(px + cell - pad - rad, py + pad + 1.2 * dpr)
      ctx.stroke()
      ctx.globalAlpha = 1
      // 右下暗边
      ctx.fillStyle = loColor
      ctx.globalAlpha = 0.55
      rr(px + pad + 0.8 * dpr, py + cell - pad - 4 * dpr, cell - pad * 2 - 3.6 * dpr, 3 * dpr, 1.5 * dpr)
      ctx.fill()
      ctx.globalAlpha = 1
      // 石面细节
      const h = ((x * 73856093) ^ (z * 19349663)) >>> 0
      ctx.fillStyle = 'rgba(0,0,0,0.10)'
      ctx.fillRect(px + cell * (0.25 + ((h >> 4) & 3) * 0.1), py + cell * 0.32, cell * 0.16, 1.2 * dpr)
      ctx.fillStyle = 'rgba(255,255,255,0.09)'
      ctx.fillRect(px + cell * 0.55, py + cell * (0.5 + ((h >> 8) & 3) * 0.06), cell * 0.14, 1.1 * dpr)
    }
  }
  return c
}

export interface BackdropProps {
  wallColor: string
  floorColor: string
  skyColor: string
  speed: number
  direction: 1 | -1
  paused: boolean
  zoom: number
}

export function MazeBackdrop({ wallColor, floorColor, skyColor, speed, direction, paused, zoom }: BackdropProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const stateRef = React.useRef({ speed, direction, paused, zoom })
  stateRef.current = { speed, direction, paused, zoom }
  const tileRef = React.useRef<HTMLCanvasElement | null>(null)
  const paletteRef = React.useRef('')

  React.useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let raf = 0
    let last = performance.now()
    let time = 0
    let dpr = Math.min(window.devicePixelRatio || 1, 2)
    let pattern: CanvasPattern | null = null
    let tileDpr = dpr

    const ensureTile = () => {
      const key = `${wallColor}|${floorColor}|${skyColor}|${tileDpr}`
      if (paletteRef.current !== key || !tileRef.current) {
        paletteRef.current = key
        tileRef.current = buildTile(wallColor, floorColor, skyColor, tileDpr)
        pattern = null
      }
      if (!pattern) pattern = ctx.createPattern(tileRef.current, 'repeat')
    }
    const resize = () => {
      const newDpr = Math.min(window.devicePixelRatio || 1, 2)
      if (newDpr !== dpr) { dpr = newDpr; tileDpr = newDpr; paletteRef.current = '' }
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      pattern = null
    }
    resize()
    const ro = new ResizeObserver(resize)
    ro.observe(canvas)

    const draw = (dt: number) => {
      const st = stateRef.current
      const tile = tileRef.current
      if (!tile) return
      const w = canvas.width, h = canvas.height
      ctx.setTransform(1, 0, 0, 1, 0, 0)
      ctx.fillStyle = mixHex(skyColor, floorColor, 0.4)
      ctx.fillRect(0, 0, w, h)
      if (!st.paused) {
        time += dt
      }
      const cellPx = Math.round(38 * tileDpr)
      const angle = direction * ((0.012 + (st.speed / 100) * 0.13) * time)
      const zoomNow = st.zoom * (1 + Math.sin(time * 0.07) * 0.025)
      const driftX = Math.sin(time * 0.085) * 1.6 + Math.sin(time * 0.031 + 1.3) * 0.8
      const driftY = Math.cos(time * 0.071) * 1.25 + Math.cos(time * 0.027) * 0.6
      const diag = Math.hypot(w, h) * 0.62 / zoomNow
      ctx.save()
      // 以设备像素为单位，使图案 1:1 清晰；中心略向右上偏移，给左侧主标题留出呼吸
      const cx = w * (w > 900 ? 0.57 : 0.5)
      const cy = h * (h > 700 ? 0.45 : 0.42)
      ctx.translate(cx, cy)
      ctx.rotate(angle)
      ctx.scale(zoomNow, zoomNow)
      ctx.translate(-driftX * cellPx, -driftY * cellPx)
      if (!pattern) pattern = ctx.createPattern(tile, 'repeat')
      if (pattern) {
        ctx.fillStyle = pattern
        ctx.fillRect(-diag * 1.6, -diag * 1.6, diag * 3.2, diag * 3.2)
      }
      ctx.restore()
    }

    ensureTile()
    draw(0)
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const st = stateRef.current
      ensureTile()
      // 暂停且未改变设置时跳过重复绘制
      if (!st.paused || true) draw(dt)
    }
    raf = requestAnimationFrame(frame)
    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
    }
  }, [wallColor, floorColor, skyColor])

  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden="true">
      <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" />
      {/* 压暗与暖光，让背景有空气感 */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_75%_65%_at_67%_42%,transparent_0%,rgba(6,7,10,0.18)_55%,rgba(6,7,10,0.82)_100%)]" />
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_40%_38%_at_67%_42%,rgba(242,166,90,0.10)_0%,transparent_70%)]" />
      <div className="absolute inset-0 bg-gradient-to-r from-[#08090c]/92 via-[#08090c]/55 to-transparent" />
      <div className="absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-[#08090c]/80 to-transparent" />
      <div className="absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-[#08090c]/85 to-transparent" />
      {/* 细微噪点，去除渐变色带 */}
      <div
        className="absolute inset-0 opacity-[0.05] mix-blend-overlay"
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E")`,
        }}
      />
    </div>
  )
}
