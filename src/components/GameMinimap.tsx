import * as React from 'react'
import type { EngineSnapshot, PreviousMapInfo } from '@/lib/engine'
import type { MazeConfig } from '@/lib/types'
import { clamp, hexToRgb01 } from '@/lib/utils'

/**
 * 小地图绘制：
 * - 全局式：整张迷宫（地图边长超过 99 时自动退化为罗盘式，避免不可读）
 * - 罗盘式：以玩家为圆心、半径 R 的圆形窗口，北向朝上，玩家箭头随朝向旋转
 * - 迷雾：visited 记录玩家靠近过的格子；全局式开启「仅显示已探索」时隐藏未到达区域
 */

type MiniMode = 'global' | 'compass'

interface MiniLayout {
  mode: MiniMode
  cs: number
  ox: number
  oz: number
  R: number
}

const GLOBAL_MAX_SIDE = 99

export function minimapModeFor(snap: EngineSnapshot | null, cfg: MazeConfig, pickMode = false): MiniMode {
  if (pickMode) return 'global'
  if (cfg.minimapMode === 'compass') return 'compass'
  const w = snap?.map.w ?? cfg.width
  const h = snap?.map.h ?? cfg.height
  return Math.max(w, h) <= GLOBAL_MAX_SIDE ? 'global' : 'compass'
}

function layoutFor(S: number, snap: EngineSnapshot, cfg: MazeConfig, pickMode: boolean): MiniLayout {
  const map = snap.map
  const mode = minimapModeFor(snap, cfg, pickMode)
  if (mode === 'global') {
    const pad = Math.max(3, S * 0.035)
    // 无限世界：为「上一段地图」留出底部缩略图带
    const hasPrev = !!(map.previous && cfg.minimapShowPrevious)
    const mainH = hasPrev ? S * 0.72 : S
    const cs = Math.max(0.4, Math.min((S - pad * 2) / map.w, (mainH - pad * 2) / map.h))
    return { mode, cs, ox: (S - map.w * cs) / 2, oz: (mainH - map.h * cs) / 2, R: 0 }
  }
  const R = clamp(Math.round(cfg.minimapRadius), 3, 9)
  return { mode, cs: (S / 2 - 3) / (R + 0.5), ox: 0, oz: 0, R }
}

/** 绘制上一段已建好的迷宫缩略图（无限世界） */
function drawPreviousThumb(
  ctx: CanvasRenderingContext2D,
  prev: PreviousMapInfo,
  x: number, y: number, w: number, h: number,
  wallColor: string,
  label: string,
) {
  ctx.save()
  ctx.fillStyle = 'rgba(7,8,11,0.86)'
  rr(ctx, x, y, w, h, 3)
  ctx.fill()
  ctx.strokeStyle = 'rgba(255,255,255,0.18)'
  ctx.lineWidth = 1
  rr(ctx, x + 0.5, y + 0.5, w - 1, h - 1, 3)
  ctx.stroke()
  const pad = Math.max(2, Math.min(w, h) * 0.06)
  const cs = Math.min((w - pad * 2) / prev.w, (h - pad * 2) / prev.h)
  const ox = x + (w - prev.w * cs) / 2
  const oy = y + (h - prev.h * cs) / 2
  // 裁剪到缩略图内部
  ctx.save()
  ctx.beginPath()
  ctx.rect(x + 1.5, y + 1.5, w - 3, h - 3)
  ctx.clip()
  const eps = Math.max(0.2, cs * 0.12)
  for (let z = 0; z < prev.h; z++) {
    const row = z * prev.w
    for (let away = 0; away < prev.w; away++) {
      const idx = row + away
      const d = prev.grid[idx]
      if (d === 1) continue
      const px = ox + away * cs
      const pz = oy + z * cs
      const vis = !!prev.visited[idx]
      ctx.fillStyle = vis ? 'rgba(255,255,255,0.14)' : 'rgba(255,255,255,0.05)'
      ctx.fillRect(px, pz, cs + eps, cs + eps)
    }
  }
  const wallVis = new Path2D()
  const wallDim = new Path2D()
  for (let z = 0; z < prev.h; z++) {
    const row = z * prev.w
    for (let cx = 0; cx < prev.w; cx++) {
      if (prev.grid[row + cx] !== 1) continue
      const vis = !!prev.visited[row + cx]
      ;(vis ? wallVis : wallDim).rect(ox + cx * cs, oy + z * cs, cs + eps, cs + eps)
    }
  }
  ctx.fillStyle = rgba(wallColor, 0.62)
  ctx.fill(wallVis)
  ctx.fillStyle = rgba(wallColor, 0.22)
  ctx.fill(wallDim)
  // 起点 / 出口小点
  ctx.fillStyle = 'rgba(126,227,176,0.95)'
  ctx.beginPath()
  ctx.arc(ox + (prev.start[0] + 0.5) * cs, oy + (prev.start[1] + 0.5) * cs, Math.max(1.2, cs * 0.5), 0, Math.PI * 2)
  ctx.fill()
  ctx.fillStyle = '#ffc06e'
  ctx.fillRect(ox + (prev.exit[0] + 0.4) * cs, oy + (prev.exit[1] + 0.4) * cs, Math.max(1.6, cs * 0.8), Math.max(1.6, cs * 0.8))
  ctx.restore()
  if (label) {
    ctx.font = `600 ${Math.max(7, Math.round(h * 0.16))}px "Geist Variable", ui-sans-serif, system-ui, sans-serif`
    ctx.textAlign = 'left'
    ctx.textBaseline = 'top'
    const tw = ctx.measureText(label).width
    ctx.fillStyle = 'rgba(7,8,11,0.72)'
    rr(ctx, x + 2, y + 2, tw + 6, Math.max(10, h * 0.2), 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.62)'
    ctx.fillText(label, x + 5, y + 3)
  }
  ctx.restore()
}

function rgba(hex: string, a: number) {
  const [r, g, b] = hexToRgb01(hex)
  return `rgba(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)},${a})`
}

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rad = Math.min(r, w / 2, h / 2)
  ctx.beginPath()
  ctx.moveTo(x + rad, y)
  ctx.arcTo(x + w, y, x + w, y + h, rad)
  ctx.arcTo(x + w, y + h, x, y + h, rad)
  ctx.arcTo(x, y + h, x, y, rad)
  ctx.arcTo(x, y, x + w, y, rad)
  ctx.closePath()
}

let offscreen: HTMLCanvasElement | null = null
function getOffscreen(size: number) {
  if (!offscreen) offscreen = document.createElement('canvas')
  if (offscreen.width !== size || offscreen.height !== size) {
    offscreen.width = size
    offscreen.height = size
  }
  return offscreen
}

/** 超大迷宫的全局小地图：逐像素采样到离屏画布再缩放贴回 */
function drawGlobalRaster(
  ctx: CanvasRenderingContext2D,
  S: number,
  w: number,
  h: number,
  grid: Uint8Array,
  visited: Uint8Array,
  cfg: MazeConfig,
  L: MiniLayout,
  maskExp: boolean,
) {
  const off = getOffscreen(S)
  const octx = off.getContext('2d')
  if (!octx) return
  const img = octx.createImageData(S, S)
  const data = img.data
  const [wr, wg, wb] = hexToRgb01(cfg.wallColor)
  const R = Math.round(wr * 255)
  const G = Math.round(wg * 255)
  const B = Math.round(wb * 255)
  // 0 = 背景, 1 = 地面, 2 = 已见墙, 3 = 未见墙
  const cellType = new Uint8Array(w * h)
  for (let z = 0; z < h; z++) {
    const row = z * w
    for (let x = 0; x < w; x++) {
      const idx = row + x
      const vis = !!visited[idx]
      if (maskExp && !vis) continue
      if (grid[idx] === 1) cellType[idx] = vis ? 2 : 3
      else cellType[idx] = 1
    }
  }
  const cs = L.cs
  const ox = L.ox
  const oz = L.oz
  for (let py = 0; py < S; py++) {
    const cz = Math.floor((py - oz) / cs)
    const zOk = cz >= 0 && cz < h
    const row = zOk ? cz * w : 0
    for (let px = 0; px < S; px++) {
      const cx = Math.floor((px - ox) / cs)
      const o = (py * S + px) * 4
      if (!zOk || cx < 0 || cx >= w) {
        data[o] = 7; data[o + 1] = 8; data[o + 2] = 11; data[o + 3] = 158
        continue
      }
      const t = cellType[row + cx]
      if (t === 1) {
        data[o] = 255; data[o + 1] = 255; data[o + 2] = 255; data[o + 3] = 26
      } else if (t === 2) {
        data[o] = R; data[o + 1] = G; data[o + 2] = B; data[o + 3] = 219
      } else if (t === 3) {
        data[o] = R; data[o + 1] = G; data[o + 2] = B; data[o + 3] = 87
      } else {
        data[o] = 7; data[o + 1] = 8; data[o + 2] = 11; data[o + 3] = 158
      }
    }
  }
  octx.putImageData(img, 0, 0)
  ctx.drawImage(off, 0, 0, S, S)
}

function drawMinimap(canvas: HTMLCanvasElement, snap: EngineSnapshot, cfg: MazeConfig, pickMode: boolean) {
  const rect = canvas.getBoundingClientRect()
  const S = Math.max(48, Math.round(rect.width || 128))
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5)
  const bw = Math.max(1, Math.round(S * dpr))
  if (canvas.width !== bw || canvas.height !== bw) {
    canvas.width = bw
    canvas.height = bw
  }
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.clearRect(0, 0, S, S)

  const map = snap.map
  const w = map.w
  const h = map.h
  const grid = map.grid
  const visited = map.visited
  const L = layoutFor(S, snap, cfg, pickMode)
  const now = performance.now() / 1000
  // 选点模式（定点传送）同样只展示已经探索过的区域
  const maskExp = L.mode === 'global' && (pickMode || cfg.minimapExploredOnly)

  const projX = (x: number) => (L.mode === 'global' ? L.ox + x * L.cs : S / 2 + (x - map.player.x) * L.cs)
  const projZ = (z: number) => (L.mode === 'global' ? L.oz + z * L.cs : S / 2 + (z - map.player.z) * L.cs)
  const isVisitedCell = (cx: number, cz: number) => {
    if (cx < 0 || cz < 0 || cx >= w || cz >= h) return false
    return !!visited[cz * w + cx]
  }

  ctx.save()
  if (L.mode === 'compass') {
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S / 2 - 1.5, 0, Math.PI * 2)
    ctx.clip()
  }

  // 背景
  ctx.fillStyle = 'rgba(7,8,11,0.62)'
  ctx.fillRect(0, 0, S, S)

  // 批量绘制墙体 / 地面
  const wallVis = new Path2D()
  const wallDim = new Path2D()
  const floorVis = new Path2D()

  if (L.mode === 'global') {
    const eps = Math.max(0.35, L.cs * 0.14)
    if (w > 150 || h > 150) {
      // 超大迷宫（例如 999×999）的全局地图：按屏幕像素采样，避免逐格绘制卡顿
      drawGlobalRaster(ctx, S, map.w, map.h, grid, visited, cfg, L, maskExp)
    } else {
      for (let z = 0; z < h; z++) {
        const row = z * w
        const y0 = L.oz + z * L.cs
        for (let x = 0; x < w; x++) {
          const idx = row + x
          const vis = !!visited[idx]
          if (maskExp && !vis) continue
          const x0 = L.ox + x * L.cs
          if (grid[idx] === 1) (vis ? wallVis : wallDim).rect(x0, y0, L.cs + eps, L.cs + eps)
          else floorVis.rect(x0, y0, L.cs + eps, L.cs + eps)
        }
      }
      ctx.fillStyle = 'rgba(255,255,255,0.10)'
      ctx.fill(floorVis)
      ctx.fillStyle = rgba(cfg.wallColor, 0.86)
      ctx.fill(wallVis)
      ctx.fillStyle = rgba(cfg.wallColor, 0.34)
      ctx.fill(wallDim)
    }
  } else {
    const cx = S / 2
    const cz = S / 2
    const range = Math.ceil(L.R + 2)
    const minX = Math.max(0, Math.floor(map.player.x - range))
    const maxX = Math.min(w - 1, Math.floor(map.player.x + range))
    const minZ = Math.max(0, Math.floor(map.player.z - range))
    const maxZ = Math.min(h - 1, Math.floor(map.player.z + range))
    const eps = Math.max(0.35, L.cs * 0.07)
    for (let z = minZ; z <= maxZ; z++) {
      const y0 = cz + (z + 0.5 - map.player.z) * L.cs - L.cs / 2
      if (y0 > S || y0 + L.cs < 0) continue
      for (let x = minX; x <= maxX; x++) {
        const x0 = cx + (x + 0.5 - map.player.x) * L.cs - L.cs / 2
        if (x0 > S || x0 + L.cs < 0) continue
        const idx = z * w + x
        const vis = !!visited[idx]
        if (grid[idx] === 1) (vis ? wallVis : wallDim).rect(x0, y0, L.cs + eps, L.cs + eps)
        else if (vis) floorVis.rect(x0, y0, L.cs + eps, L.cs + eps)
      }
    }
    ctx.fillStyle = 'rgba(255,255,255,0.11)'
    ctx.fill(floorVis)
    ctx.fillStyle = rgba(cfg.wallColor, 0.9)
    ctx.fill(wallVis)
    ctx.fillStyle = rgba(cfg.wallColor, 0.34)
    ctx.fill(wallDim)
  }

  // 起点与终点
  const startVisible = !maskExp || isVisitedCell(map.start[0], map.start[1])
  if (startVisible) {
    const sx = projX(map.start[0] + 0.5)
    const sz = projZ(map.start[1] + 0.5)
    const r = clamp(L.cs * 0.34, 2.2, 4)
    ctx.beginPath()
    ctx.arc(sx, sz, r, 0, Math.PI * 2)
    ctx.fillStyle = 'rgba(126,227,176,0.9)'
    ctx.fill()
  }
  const exitVisible = !maskExp || isVisitedCell(map.exit[0], map.exit[1])
  if (exitVisible) {
    const ex = projX(map.exit[0] + 0.5)
    const ez = projZ(map.exit[1] + 0.5)
    const pulse = 0.82 + 0.18 * Math.sin(now * 3.4)
    const r = clamp(L.cs * 0.55, 3.2, 6) * pulse
    ctx.save()
    ctx.translate(ex, ez)
    ctx.rotate(Math.PI / 4)
    ctx.fillStyle = 'rgba(255,180,94,0.28)'
    ctx.fillRect(-r * 1.7, -r * 1.7, r * 3.4, r * 3.4)
    ctx.fillStyle = '#ffc06e'
    ctx.fillRect(-r, -r, r * 2, r * 2)
    ctx.restore()
  }

  // 实体：每一类实体都有独立开关（引擎已过滤，这里再按配置兜底）
  {
    const unit = L.mode === 'global' ? clamp(L.cs * 0.42, 1.35, 2.6) : 1
    for (const e of map.entities) {
      const allowed =
        (e.type === 'bean' && cfg.minimapShowBeans) ||
        (e.type === 'item' && cfg.minimapShowItems) ||
        (e.type === 'ghost' && cfg.minimapShowGhosts) ||
        (e.type === 'chaser' && cfg.minimapShowChasers) ||
        (e.type === 'ladder' && cfg.minimapShowLadders) ||
        (e.type === 'player' && cfg.minimapShowPlayers)
      if (!allowed) continue
      const px = projX(e.x)
      const pz = projZ(e.z)
      if (L.mode === 'global' && (px < -2 || pz < -2 || px > S + 2 || pz > S + 2)) continue
      if (maskExp && !isVisitedCell(Math.floor(e.x), Math.floor(e.z))) continue
      switch (e.type) {
        case 'bean': {
          ctx.beginPath()
          ctx.arc(px, pz, 1.5 * unit, 0, Math.PI * 2)
          ctx.fillStyle = '#ffd166'
          ctx.fill()
          break
        }
        case 'item': {
          const s = 3.6 * unit + 1
          ctx.fillStyle = e.color
          rr(ctx, px - s / 2, pz - s / 2, s, s, s * 0.3)
          ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,0.35)'
          ctx.lineWidth = 0.75
          ctx.stroke()
          break
        }
        case 'ghost': {
          ctx.beginPath()
          ctx.arc(px, pz, 2.7 * unit, 0, Math.PI * 2)
          ctx.fillStyle = e.color || '#ff7da0'
          ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'
          ctx.lineWidth = 0.8
          ctx.stroke()
          break
        }
        case 'chaser': {
          const pulse = 0.8 + 0.25 * Math.sin(now * 8 + (e.x + e.z) * 1.7)
          ctx.beginPath()
          ctx.arc(px, pz, 3 * unit * pulse, 0, Math.PI * 2)
          ctx.fillStyle = '#ff4a3d'
          ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,0.45)'
          ctx.lineWidth = 0.8
          ctx.stroke()
          break
        }
        case 'ladder': {
          const s = 5 * unit + 0.6
          ctx.fillStyle = 'rgba(121,226,208,0.22)'
          rr(ctx, px - s / 2, pz - s / 2, s, s, 1.2)
          ctx.fill()
          ctx.fillStyle = '#79e2d0'
          rr(ctx, px - s / 2 + 0.8, pz - s / 2 + 0.8, s - 1.6, s - 1.6, 0.9)
          ctx.fill()
          break
        }
        case 'player': {
          ctx.beginPath()
          ctx.arc(px, pz, 2.8 * unit, 0, Math.PI * 2)
          ctx.fillStyle = '#7fe8ff'
          ctx.fill()
          ctx.strokeStyle = 'rgba(0,0,0,0.5)'
          ctx.lineWidth = 0.8
          ctx.stroke()
          break
        }
        default:
          break
      }
    }
  }

  // 路标
  if (cfg.minimapShowWaypoints) {
    for (const m of map.marks) {
      const mx = projX(m.openX + 0.5)
      const mz = projZ(m.openZ + 0.5)
      if (L.mode === 'global' && (mx < -4 || mz < -4 || mx > S + 4 || mz > S + 4)) continue
      const size = L.mode === 'global' ? clamp(L.cs * 2.1, 9, 13) : 12
      const label = m.symbol
      ctx.fillStyle = 'rgba(12,12,14,0.9)'
      rr(ctx, mx - size / 2 - 0.6, mz - size / 2 - 0.6, size + 1.2, size + 1.2, 3)
      ctx.fill()
      ctx.fillStyle = '#ffcf7a'
      rr(ctx, mx - size / 2, mz - size / 2, size, size, 2.5)
      ctx.fill()
      if (label) {
        ctx.fillStyle = '#1b1305'
        ctx.font = `700 ${Math.round(size * 0.68)}px "Geist Variable", ui-sans-serif, system-ui, sans-serif`
        ctx.textAlign = 'center'
        ctx.textBaseline = 'middle'
        ctx.fillText(label, mx, mz + size * 0.04)
      }
    }
  }

  // 无限世界：上一段地图（全局式占底部一条，罗盘式以角标缩略图叠在圆内底部）
  if (map.previous && cfg.minimapShowPrevious) {
    if (L.mode === 'global') {
      const py = S * 0.728
      drawPreviousThumb(ctx, map.previous, 4, py, S - 8, S - py - 4, cfg.wallColor, '上一段 · 已建成')
    } else {
      const inset = Math.max(40, S * 0.27)
      drawPreviousThumb(ctx, map.previous, S / 2 - inset / 2, S - inset - S * 0.085, inset, inset, cfg.wallColor, '上一段')
    }
  }

  // 玩家自己
  {
    const px = projX(map.player.x)
    const pz = projZ(map.player.z)
    const s = L.mode === 'global' ? clamp(L.cs * 1.05, 5.5, 8.5) : 7.5
    const ang = Math.atan2(map.player.dirX, -map.player.dirZ)
    ctx.save()
    ctx.translate(px, pz)
    // 视野扇形
    ctx.beginPath()
    ctx.moveTo(0, 0)
    ctx.arc(0, 0, s * 2.6, ang - 0.55 - Math.PI / 2, ang + 0.55 - Math.PI / 2)
    ctx.closePath()
    ctx.fillStyle = 'rgba(139,233,255,0.16)'
    ctx.fill()
    ctx.rotate(ang)
    ctx.beginPath()
    ctx.moveTo(0, -s)
    ctx.lineTo(s * 0.72, s * 0.78)
    ctx.lineTo(0, s * 0.36)
    ctx.lineTo(-s * 0.72, s * 0.78)
    ctx.closePath()
    ctx.fillStyle = '#a5f0ff'
    ctx.fill()
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'
    ctx.lineWidth = 1.2
    ctx.lineJoin = 'round'
    ctx.stroke()
    ctx.restore()
  }

  ctx.restore()

  // 罗盘外圈
  if (L.mode === 'compass') {
    ctx.strokeStyle = 'rgba(255,255,255,0.2)'
    ctx.lineWidth = 1.25
    ctx.beginPath()
    ctx.arc(S / 2, S / 2, S / 2 - 1.75, 0, Math.PI * 2)
    ctx.stroke()
    // 四个刻度
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'
    ctx.lineWidth = 1
    for (let i = 0; i < 4; i++) {
      const a = (i * Math.PI) / 2
      const r1 = S / 2 - 5
      const r2 = S / 2 - 2.5
      ctx.beginPath()
      ctx.moveTo(S / 2 + Math.cos(a) * r1, S / 2 + Math.sin(a) * r1)
      ctx.lineTo(S / 2 + Math.cos(a) * r2, S / 2 + Math.sin(a) * r2)
      ctx.stroke()
    }
  }
}

export interface GameMinimapProps {
  snap: EngineSnapshot
  cfg: MazeConfig
  className?: string
  /** 定点传送等「选点」模式：始终显示全局地图，点击任何可通行格触发 onPick */
  pickMode?: boolean
  /** 点击一个可通行格时回调（格子中心坐标） */
  onPick?: (x: number, z: number) => void
  /** 点击被拒绝时的原因 */
  onReject?: (message: string) => void
}

export function GameMinimap({ snap, cfg, className, pickMode = false, onPick, onReject }: GameMinimapProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const interactive = pickMode || !!onPick

  React.useEffect(() => {
    const c = canvasRef.current
    if (!c) return
    const redraw = () => drawMinimap(c, snap, cfg, pickMode)
    redraw()
    let ro: ResizeObserver | null = null
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(redraw)
      ro.observe(c)
    }
    return () => ro?.disconnect()
  }, [snap, cfg, pickMode])

  // 用 pointerdown 而非 click：一根手指按住摇杆 / 拖动视角时，第二根手指点小地图不会被浏览器吞掉点击
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (e.pointerType !== 'mouse') e.preventDefault()
    e.stopPropagation()
    const c = canvasRef.current
    if (!c) return
    const rect = c.getBoundingClientRect()
    const S = rect.width || 1
    const mx = e.clientX - rect.left
    const my = e.clientY - rect.top
    const map = snap.map
    const w = map.w
    const h = map.h
    const L = layoutFor(Math.round(S), snap, cfg, pickMode)

    let cx: number
    let cz: number
    if (L.mode === 'global') {
      cx = Math.floor((mx - L.ox) / L.cs)
      cz = Math.floor((my - L.oz) / L.cs)
    } else {
      const r = Math.hypot(mx - S / 2, my - S / 2)
      if (r > S / 2 - 1) {
        onReject?.('超出小地图范围')
        return
      }
      cx = Math.floor(map.player.x + (mx - S / 2) / L.cs)
      cz = Math.floor(map.player.z + (my - S / 2) / L.cs)
      if (Math.hypot(cx + 0.5 - map.player.x, cz + 0.5 - map.player.z) > L.R + 0.8) {
        onReject?.(`超出罗盘半径（${L.R} 格）`)
        return
      }
    }
    if (cx < 0 || cz < 0 || cx >= w || cz >= h) {
      onReject?.('那里在迷宫之外')
      return
    }
    const idx = cz * w + cx
    if (pickMode) {
      if (!map.visited[idx]) {
        onReject?.('只能传送到已经探索过的区域')
        return
      }
      if (map.grid[idx] === 1) {
        onReject?.('那里是一堵墙')
        return
      }
      onPick?.(cx + 0.5, cz + 0.5)
      return
    }
    const exploredBlocked = L.mode === 'global' && cfg.minimapExploredOnly && !map.visited[idx]
    if (map.grid[idx] === 1) {
      onReject?.(exploredBlocked ? '那里还没有被探索过' : '那里是一堵墙')
      return
    }
    if (exploredBlocked) {
      onReject?.('那里还没有被探索过')
      return
    }
    onPick?.(cx + 0.5, cz + 0.5)
  }

  return (
    <canvas
      ref={canvasRef}
      onPointerDown={handlePointerDown}
      aria-label="小地图"
      className={className}
      style={{ cursor: interactive ? (pickMode ? 'crosshair' : 'pointer') : undefined, touchAction: interactive ? 'none' : undefined }}
    />
  )
}
