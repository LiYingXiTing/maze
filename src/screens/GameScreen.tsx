import * as React from 'react'
import {
  ArrowDown, ChevronUp, Compass, Eraser, Eye, EyeOff, Flag, Gauge, Ghost, Heart, Home, Keyboard, Layers,
  MapPin, Pause, Pickaxe, Play, RefreshCw, RotateCcw, RotateCw, Shield, SlidersHorizontal, Sparkles, Star, Target,
  Timer, Trophy, Undo2, Users, X, Zap,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { newSeed, useNet } from '@/lib/net'
import { MODES, SESSIONS, CONTROL_SECTIONS, INTERFACE_SECTIONS, VISUAL_SECTIONS, applyRankedPlayerSettings, categoryOfKey, combineConfig, featuresFor, fingerprintConfig, sanityTierRank, worldConfigOf } from '@/lib/config'
import { pluginFingerprint } from '@/lib/plugins'
import { clamp, cn, formatTime, uid } from '@/lib/utils'
import { ConfigForm } from '@/components/ConfigForm'
import {
  MARK_SYMBOLS, MazeEngine,
  type EngineAction, type EngineEvent, type EngineResult, type EngineSnapshot, type MapMark,
} from '@/lib/engine'
import type { ControlConfig, GameRun, GameStartPayload, InterfaceConfig, MazeConfig, RunStats, ScoreLine, SprintControl, VisualConfig } from '@/lib/types'
import { MODE_ICONS } from '@/components/icons'
import { GameMinimap, minimapModeFor } from '@/components/GameMinimap'
import { modeVars } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Kbd } from '@/components/ui/progress'
import { Sheet, Dialog, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter } from '@/components/ui/overlay'
import { useClearToasts, useToast } from '@/components/ui/toast'

type Features = ReturnType<typeof featuresFor>

/**
 * 对局内操作按钮的按压处理：
 * 触屏多点触控下，当一根手指按住摇杆 / 拖动画面时，浏览器不会为第二根手指合成的 tap 派发 click。
 * 因此所有对局中需要随时可点的按钮都改为在 pointerdown 立即触发；
 * 鼠标与键盘（click.detail === 0）仍走正常路径，指针产生的后续 click 会被忽略，避免重复触发。
 */
function pressProps(onPress?: () => void, disabled?: boolean) {
  return {
    onPointerDown: (e: React.PointerEvent) => {
      if (disabled) return
      if (e.pointerType === 'mouse' && e.button !== 0) return
      if (e.pointerType !== 'mouse') e.preventDefault()
      e.stopPropagation()
      onPress?.()
    },
    onClick: (e: React.MouseEvent) => {
      if (disabled) return
      if (e.detail === 0) onPress?.()
    },
  }
}

/* ------------------------------------------------------------------ */
/*  entry                                                              */
/* ------------------------------------------------------------------ */

export function GameScreen({ payload }: { payload: GameStartPayload }) {
  const [run, setRun] = React.useState({ payload, nonce: 0 })
  const retry = React.useCallback(() => {
    setRun((r) => ({ payload: { ...r.payload, seed: newSeed() }, nonce: r.nonce + 1 }))
  }, [])
  /** 暂停中修改了配置（含锁定项）：写入新配置并直接新开一局 */
  const restartWith = React.useCallback((patch: Partial<MazeConfig>) => {
    setRun((r) => ({
      payload: { ...r.payload, seed: newSeed(), config: { ...r.payload.config, ...patch } as MazeConfig },
      nonce: r.nonce + 1,
    }))
  }, [])
  return <GameSession key={run.nonce} payload={run.payload} onRetry={retry} onRestartWith={restartWith} />
}

/* ------------------------------------------------------------------ */
/*  session                                                            */
/* ------------------------------------------------------------------ */

function GameSession({ payload, onRetry, onRestartWith }: { payload: GameStartPayload; onRetry: () => void; onRestartWith: (patch: Partial<MazeConfig>) => void }) {
  const app = useApp()
  const net = useNet()
  const toast = useToast()
  const clearToasts = useClearToasts()
  const { addRun, pop, runs: initialRuns, playerSettings, updatePlayerSettings } = app

  // 世界配置来自本局负载（含准备页的临时调整）。
  // 影响平衡的玩家配置（疾跑、小地图等）以开局负载为准（联机时即房主下发的值，保证同局同赛道），对局中锁定；
  // 仅本机适配 / 观感项（灵敏度、FOV、配色、视角摇晃）实时取自玩家配置，可随时修改。
  const worldCfg = React.useMemo(() => worldConfigOf(payload.config), [payload.config])
  const runPlayerSettings = React.useMemo(
    () => applyRankedPlayerSettings(playerSettings, payload.config),
    [playerSettings, payload.config],
  )
  const cfg = React.useMemo(() => combineConfig(worldCfg, runPlayerSettings), [worldCfg, runPlayerSettings])
  const cfgRef = React.useRef(cfg)
  cfgRef.current = cfg
  const mode = payload.mode
  const sessionMode = payload.sessionMode
  const features = React.useMemo(() => featuresFor(mode, cfg), [mode, cfg])
  const modeMeta = MODES[mode]
  const sessionMeta = SESSIONS[sessionMode]
  const ModeIcon = MODE_ICONS[mode]
  const online = !!payload.roomCode

  const fp = React.useMemo(
    () => fingerprintConfig(mode, sessionMode, cfg, pluginFingerprint(payload.plugins)),
    [mode, sessionMode, cfg, payload.plugins],
  )

  // 进入对局前的个人最佳（用于结算页的「新纪录」标记），只在挂载时读取一次
  const prevBestRef = React.useRef<{ time: number | null; score: number | null } | null>(null)
  if (prevBestRef.current === null) {
    const mine = initialRuns.filter((r) => r.fingerprint === fp && r.status === 'finished')
    const times = mine.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = mine.filter((r) => typeof r.score === 'number').map((r) => r.score as number)
    prevBestRef.current = {
      time: times.length ? Math.min(...times) : null,
      score: scores.length ? Math.max(...scores) : null,
    }
  }
  const prevBest = prevBestRef.current

  const canvasRef = React.useRef<HTMLCanvasElement>(null)
  const engineRef = React.useRef<MazeEngine | null>(null)
  const netRef = React.useRef(net)
  netRef.current = net
  const toastRef = React.useRef(toast)
  toastRef.current = toast
  const addRunRef = React.useRef(addRun)
  addRunRef.current = addRun
  const updatePlayerSettingsRef = React.useRef(updatePlayerSettings)
  updatePlayerSettingsRef.current = updatePlayerSettings

  const [snap, setSnap] = React.useState<EngineSnapshot | null>(null)
  const [result, setResult] = React.useState<EngineResult | null>(null)
  const [paused, setPaused] = React.useState(false)
  const [helpOpen, setHelpOpen] = React.useState(false)
  const [glitchTick, setGlitchTick] = React.useState(0)
  const [markOpen, setMarkOpen] = React.useState(false)
  const [wpOpen, setWpOpen] = React.useState(false)
  const [playersOpen, setPlayersOpen] = React.useState(false)
  const [settingsOpen, setSettingsOpen] = React.useState(false)
  const [settingsTab, setSettingsTab] = React.useState<'visual' | 'control' | 'interface'>('visual')
  const [switchOpen, setSwitchOpen] = React.useState(false)
  const [switchChoices, setSwitchChoices] = React.useState<{ index: number; name: string; anchors: string[] }[]>([])
  const [pauseDraft, setPauseDraft] = React.useState<Partial<MazeConfig>>({})
  const [monologue, setMonologue] = React.useState<{ id: number; text: string; key: boolean } | null>(null)
  const [blink, setBlink] = React.useState<{ id: number; dur: number } | null>(null)
  const [blackout, setBlackout] = React.useState(false)
  const monoIdRef = React.useRef(0)
  const monoTimeoutRef = React.useRef<number | null>(null)
  const blinkTimeoutRef = React.useRef<number | null>(null)
  const [telePick, setTelePick] = React.useState(false)
  const [wpTargets, setWpTargets] = React.useState<{ current: MapMark; targets: MapMark[] } | null>(null)
  const [symbol, setSymbol] = React.useState('A')
  const [sprint, setSprint] = React.useState(false)
  const [showIntro, setShowIntro] = React.useState(true)
  const [fatalError, setFatalError] = React.useState<string | null>(null)
  const savedRef = React.useRef(false)
  const dockRef = React.useRef<HTMLDivElement>(null)

  const overlayStateRef = React.useRef({ paused, markOpen, wpOpen, telePick, helpOpen, playersOpen, settingsOpen, switchOpen, finished: !!result })
  overlayStateRef.current = { paused, markOpen, wpOpen, telePick, helpOpen, playersOpen, settingsOpen, switchOpen, finished: !!result }

  // 对局中：Toast 抬高到操作栏上方；把操作栏实际高度写给 CSS，按钮换行时也不会遮挡
  React.useEffect(() => {
    document.body.classList.add('in-game')
    const dock = dockRef.current
    const root = document.documentElement
    const apply = () => {
      if (dock) root.style.setProperty('--game-dock-h', `${Math.ceil(dock.getBoundingClientRect().height)}px`)
    }
    apply()
    const ro = dock ? new ResizeObserver(apply) : null
    if (dock && ro) ro.observe(dock)
    return () => {
      ro?.disconnect()
      document.body.classList.remove('in-game')
      root.style.removeProperty('--game-dock-h')
    }
  }, [])

  React.useEffect(() => () => {
    if (monoTimeoutRef.current) window.clearTimeout(monoTimeoutRef.current)
    if (blinkTimeoutRef.current) window.clearTimeout(blinkTimeoutRef.current)
  }, [])

  /* ---------------------------- engine ---------------------------- */

  function openWaypointPicker() {
    const e = engineRef.current
    if (!e) return
    if (!cfg.waypointsEnabled || !cfg.waypointTeleportEnabled) {
      toastRef.current('当前世界未开启路标传送', { tone: 'warning' })
      return
    }
    const info = e.getWaypointTargets()
    if (!info) {
      toastRef.current('靠近一处路标，才能从那里传送到内容相同的其他路标', { tone: 'warning' })
      return
    }
    if (info.targets.length === 0) {
      toastRef.current(`附近没有其他内容为「${info.current.symbol}」的路标`, { tone: 'warning' })
      return
    }
    setWpTargets(info)
    setWpOpen(true)
  }

  React.useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let engine: MazeEngine
    try {
      engine = new MazeEngine({
        canvas,
        payload,
        sensitivity: cfg.sensitivity,
        sendNetState: (s) => { netRef.current.sendState({ ...s }) },
        callbacks: {
          onState: (s) => setSnap(s),
          onFinish: (r) => {
            setResult(r)
            if (payload.sessionMode === 'casual') return
            if (savedRef.current) return
            savedRef.current = true
            const scored = payload.sessionMode === 'contest' && r.success
            const run: GameRun = {
              id: uid('run-'),
              worldId: payload.worldId,
              worldName: payload.worldName,
              mode: payload.mode,
              sessionMode: payload.sessionMode,
              fingerprint: fp,
              config: cfgRef.current,
              seed: payload.seed,
              status: r.success ? 'finished' : 'failed',
              reason: r.reason,
              timeMs: Math.round(r.timeMs),
              score: scored ? r.score : undefined,
              breakdown: scored ? r.breakdown : undefined,
              stats: r.stats,
              playedAt: Date.now(),
              players: payload.players,
            }
            addRunRef.current(run)
          },
          onEvent: (e: EngineEvent) => {
            if (e.type === 'toast') {
              // 路标/传送面板打开时，结果直接回显在面板状态里；全局提示不压在面板上
              const cur = overlayStateRef.current
              if (cur.markOpen || cur.wpOpen || cur.telePick || cur.playersOpen) return
              const tone = e.tone === 'plugin' ? 'plugin' : e.tone ?? 'default'
              toastRef.current(e.message, { tone })
            } else if (e.type === 'net') {
              netRef.current.sendEvent(e.payload)
            } else if (e.type === 'glitch') {
              setGlitchTick((n) => n + 1)
            } else if (e.type === 'monologue') {
              const id = ++monoIdRef.current
              setMonologue({ id, text: e.text, key: e.key })
              if (monoTimeoutRef.current) window.clearTimeout(monoTimeoutRef.current)
              monoTimeoutRef.current = window.setTimeout(() => {
                setMonologue((m) => (m?.id === id ? null : m))
              }, e.key ? 3600 : 3000)
            } else if (e.type === 'blink') {
              const id = Date.now() + Math.random()
              const dur = Math.max(40, e.durationMs)
              setBlink({ id, dur })
              if (blinkTimeoutRef.current) window.clearTimeout(blinkTimeoutRef.current)
              blinkTimeoutRef.current = window.setTimeout(() => {
                setBlink((b) => (b?.id === id ? null : b))
              }, dur + 80)
            } else if (e.type === 'blackout') {
              setBlackout(e.on)
            }
          },
          onFovChange: (fov) => updatePlayerSettingsRef.current({ visual: { fov } }),
          onAction: (a: EngineAction) => {
            const cur = overlayStateRef.current
            if (a === 'pause') {
              if (cur.paused || cur.finished || cur.markOpen || cur.wpOpen || cur.telePick || cur.helpOpen || cur.playersOpen || cur.settingsOpen) return
              engineRef.current?.setPaused(true)
              setPaused(true)
            } else if (a === 'mark') {
              if (cur.paused || cur.finished) return
              if (!cfg.waypointsEnabled) {
                toastRef.current('这个世界的路标已被关闭', { tone: 'warning' })
                return
              }
              setMarkOpen(true)
            } else if (a === 'waypointTeleport') {
              if (cur.paused || cur.finished) return
              openWaypointPicker()
            } else if (a === 'teleFixed') {
              if (!cur.finished) setTelePick(true)
            } else if (a === 'switchWorld') {
              if (cur.paused || cur.finished) return
              const eng = engineRef.current
              if (!eng) return
              const choices = eng.getOverlapChoices()
              if (choices.length <= 1) return
              setSwitchChoices(choices)
              setSwitchOpen(true)
            }
          },
        },
      })
    } catch (err) {
      setFatalError(err instanceof Error ? err.message : String(err))
      return
    }
    engineRef.current = engine
    // 开发模式下暴露引擎，便于自动化测试与调试（生产构建不包含）
    const env = (import.meta as unknown as { env?: { DEV?: boolean } }).env
    if (env?.DEV) (window as unknown as Record<string, unknown>).__mazeGame = engine
    engine.start()
    return () => {
      engineRef.current = null
      if (env?.DEV && (window as unknown as Record<string, unknown>).__mazeGame === engine) {
        delete (window as unknown as Record<string, unknown>).__mazeGame
      }
      engine.dispose()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 玩家配置（视觉 / 控制 / 界面）实时应用到引擎
  React.useEffect(() => {
    engineRef.current?.applyLiveConfig(cfg)
  }, [cfg])
  React.useEffect(() => {
    if (cfg.sprintControl !== 'button' || cfg.sprintMultiplier <= 1) setSprint(false)
  }, [cfg.sprintControl, cfg.sprintMultiplier])
  /** 暂停面板：所有画面与控制项（含影响平衡的锁定项）先记入草稿，应用后直接新开一局 */
  const updateDraftField = React.useCallback((key: keyof MazeConfig, value: unknown) => {
    setPauseDraft((prev) => ({ ...prev, [key]: value }))
  }, [])
  const pauseEffective = React.useMemo(() => ({ ...cfg, ...pauseDraft }) as MazeConfig, [cfg, pauseDraft])
  const pauseDirtyKeys = React.useMemo(
    () => Object.keys(pauseDraft).filter((k) => JSON.stringify((cfg as unknown as Record<string, unknown>)[k]) !== JSON.stringify((pauseDraft as Record<string, unknown>)[k])),
    [pauseDraft, cfg],
  )
  const applyPauseDraftAndRestart = React.useCallback(() => {
    const patch: { visual?: Partial<VisualConfig>; control?: Partial<ControlConfig>; interface?: Partial<InterfaceConfig> } = {}
    const fullPatch: Record<string, unknown> = {}
    for (const k of pauseDirtyKeys) {
      const v = (pauseDraft as Record<string, unknown>)[k]
      fullPatch[k] = v
      const cat = categoryOfKey(k as keyof MazeConfig)
      if (cat === 'visual') patch.visual = { ...(patch.visual ?? {}), [k]: v } as Partial<VisualConfig>
      else if (cat === 'control') patch.control = { ...(patch.control ?? {}), [k]: v } as Partial<ControlConfig>
      else if (cat === 'interface') patch.interface = { ...(patch.interface ?? {}), [k]: v } as Partial<InterfaceConfig>
    }
    if (patch.visual || patch.control || patch.interface) updatePlayerSettings(patch)
    setPauseDraft({})
    setPaused(false)
    setSettingsOpen(false)
    onRestartWith(fullPatch as Partial<MazeConfig>)
  }, [pauseDirtyKeys, pauseDraft, updatePlayerSettings, onRestartWith])

  // 联机：同步远端玩家位置 / 远端事件
  React.useEffect(() => {
    const sync = () => {
      const e = engineRef.current
      if (!e) return
      const list = netRef.current.getRemotes().map((r) => ({
        id: r.id, name: r.name, x: r.x, z: r.z, y: r.y, layer: r.layer, stage: r.stage, yaw: r.yaw, quat: r.quat,
      }))
      e.setRemotePlayers(list)
    }
    const un1 = netRef.current.onRemoteState(() => sync())
    const un2 = netRef.current.onRemoteEvent((msg) => {
      const ev = msg.event || {}
      const type = String(ev.type || '')
      const e = engineRef.current
      if (!e) return
      if (type === 'bean' || type === 'item') {
        if (ev.id) e.netRemoveEntity(String(ev.id))
      } else if (type === 'finish') {
        if (netRef.current.selfId && msg.id !== netRef.current.selfId) {
          toastRef.current(`${msg.name ?? '另一位旅人'} 抵达了出口`, { tone: 'success' })
        }
      }
    })
    sync()
    return () => { un1(); un2() }
  }, [])

  // 弹层打开时暂停模拟（不影响渲染）
  const modalOpen = markOpen || wpOpen || telePick || playersOpen || switchOpen
  React.useEffect(() => {
    engineRef.current?.setModalPaused(modalOpen)
  }, [modalOpen])
  React.useEffect(() => {
    if (modalOpen) clearToasts()
  }, [modalOpen, clearToasts])

  // 暂停或结算时清掉尚未消失的提示，弹层上不再叠着旧 Toast
  React.useEffect(() => {
    if (paused || result) clearToasts()
  }, [paused, result, clearToasts])

  // 开场提示 5 秒后淡出
  React.useEffect(() => {
    const t = window.setTimeout(() => setShowIntro(false), 5200)
    return () => window.clearTimeout(t)
  }, [])
  React.useEffect(() => {
    if (snap && snap.timeMs > 400) setShowIntro(false)
  }, [snap])

  /* --------------------------- controls --------------------------- */

  const pauseGame = () => {
    if (overlayStateRef.current.finished) return
    engineRef.current?.setPaused(true)
    setPauseDraft({})
    setPaused(true)
  }
  const resumeGame = () => {
    engineRef.current?.setPaused(false)
    setPaused(false)
    setHelpOpen(false)
    setSettingsOpen(false)
    setPauseDraft({})
  }
  const openInGameSettings = () => {
    engineRef.current?.setPaused(true)
    setPauseDraft({})
    setPaused(true)
    setSettingsTab('visual')
    setSettingsOpen(true)
  }
  const exitGame = () => {
    pop()
  }
  const toggleSprint = () => {
    setSprint((v) => {
      const next = !v
      engineRef.current?.setSprintToggle(next)
      return next
    })
  }

  React.useEffect(() => {
    if (!paused) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !helpOpen && !markOpen && !wpOpen && !telePick) {
        e.preventDefault()
        engineRef.current?.setPaused(false)
        setPaused(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [paused, helpOpen, markOpen, wpOpen, telePick])

  const handleMinimapPick = (x: number, z: number) => {
    const e = engineRef.current
    if (!e || paused || result) return
    e.teleportTo(x, z, 'minimap')
  }
  const handleTeleFixedPick = (x: number, z: number) => {
    const e = engineRef.current
    if (!e) return
    const ok = e.teleportTo(x, z, 'item')
    if (ok) setTelePick(false)
    else toast('无法传送到那里', { tone: 'warning' })
  }
  const rejectPick = (msg: string) => toast(msg, { tone: 'warning' })

  /* ---------------------------- derived --------------------------- */

  const timeMs = snap?.timeMs ?? 0
  const miniEnabled = cfg.minimapEnabled && !!snap
  const miniMode = minimapModeFor(snap, cfg, false)
  const miniTeleportable = cfg.minimapEnabled && cfg.minimapTeleportEnabled
  const sanityRank = snap?.overlap ? sanityTierRank(snap.overlap.tier) : -1
  const sanityTone = !snap?.overlap
    ? null
    : sanityRank <= 3
      ? { border: 'border-destructive/40', text: 'text-destructive', bar: 'bg-destructive' }
      : sanityRank === 4
        ? { border: 'border-warning/40', text: 'text-warning', bar: 'bg-warning' }
        : sanityRank === 5
          ? { border: 'border-amber-400/40', text: 'text-amber-600 dark:text-amber-300', bar: 'bg-amber-500' }
          : { border: 'border-violet-500/35', text: 'text-violet-600 dark:text-violet-200', bar: 'bg-violet-500' }
  const currentWorldName = snap?.overlap ? (snap.overlap.worlds[snap.overlap.current]?.name ?? '') : ''

  if (fatalError) {
    return (
      <div className="fixed inset-0 z-30 flex items-center justify-center bg-background p-6 text-foreground">
        <div className="w-full max-w-sm rounded-2xl bg-card p-6 text-center ring-1 ring-foreground/10">
          <div className="mx-auto mb-4 grid size-12 place-items-center rounded-xl bg-destructive/15 text-destructive">
            <Eye className="size-6" />
          </div>
          <h2 className="text-lg font-semibold">无法进入这个世界</h2>
          <p className="mt-2 text-sm leading-relaxed text-foreground/60">
            3D 场景初始化失败：{fatalError}。请确认浏览器已启用 WebGL 与硬件加速，然后重试。
          </p>
          <Button className="mt-5 w-full" onClick={() => pop()}>返回准备页</Button>
        </div>
      </div>
    )
  }

  return (
    <div className="maze-game fixed inset-0 z-30 overflow-hidden bg-black text-foreground select-none">
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full touch-none" aria-label="迷宫场景" />

      {/* 氛围叠加层 */}
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_center,transparent_52%,rgba(0,0,0,0.5)_100%)]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-black/55 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-36 bg-gradient-to-t from-black/50 to-transparent" />
      {glitchTick > 0 && <div key={glitchTick} className="animate-glitch pointer-events-none absolute inset-0 bg-white" />}

      {/* 闭眼 / 被动切换黑屏；眨眼动画为纯视觉过渡 */}
      <div
        aria-hidden="true"
        data-eye-overlay=""
        className="pointer-events-none absolute inset-0 z-[48] bg-black"
        style={{ opacity: blackout ? 1 : 0, transition: blackout ? 'opacity 60ms linear' : 'opacity 160ms ease-out' }}
      />
      {blink && (
        <div
          key={blink.id}
          aria-hidden="true"
          data-blink-overlay=""
          className="maze-blink pointer-events-none absolute inset-0 z-[49] bg-black"
          style={{ animationDuration: `${blink.dur}ms` }}
        />
      )}

      {/* 内心独白 */}
      {monologue && !result && (
        <div className="pointer-events-none absolute inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+6.5rem)] z-[24] flex justify-center px-6">
          <div
            key={monologue.id}
            className={cn(
              'animate-fade-up max-w-[min(92vw,460px)] rounded-xl border px-4 py-2 text-center text-[13px] leading-relaxed backdrop-blur-md',
              monologue.key
                ? 'border-violet-400/40 bg-violet-950/60 text-violet-50 italic shadow-lg'
                : 'border-border/70 bg-popover/80 text-foreground/80',
            )}
          >
            “{monologue.text}”
          </div>
        </div>
      )}

      {/* 准心（本机显示项，不计指纹，可随时开关） */}
      {cfg.crosshairEnabled && !paused && !result && (
        <div data-crosshair="" aria-hidden="true" className="pointer-events-none absolute inset-0 z-[6] grid place-items-center">
          <svg viewBox="0 0 28 28" className="size-8 text-foreground/90 drop-shadow-[0_0_2px_rgba(0,0,0,0.95)]">
            {/* 深色描边打底，亮墙与暗墙上都清晰 */}
            <circle cx="14" cy="14" r="2.2" fill="#000" fillOpacity="0.5" />
            <path d="M14 3v6.5M14 18.5V25M3 14h6.5M18.5 14H25" stroke="#000" strokeOpacity="0.5" strokeWidth="3" strokeLinecap="round" />
            <circle cx="14" cy="14" r="1.35" fill="currentColor" />
            <path d="M14 3v6.5M14 18.5V25M3 14h6.5M18.5 14H25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </div>
      )}

      {/* ------------------------------ HUD ------------------------------ */}
      <div className="pointer-events-none absolute inset-x-0 top-0 z-10 flex items-start justify-between gap-2 p-3 pr-[max(0.75rem,env(safe-area-inset-right))] pl-[max(0.75rem,env(safe-area-inset-left))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex min-w-0 flex-1 flex-col items-start gap-2">
          {/* 主信息：世界 / 玩法 / 计时 / 得分 */}
          <div className="flex max-w-full flex-wrap items-center gap-2">
            <div className="glass-strong flex items-center gap-2.5 rounded-xl border border-border py-2 pr-3.5 pl-2.5 shadow-xl">
              <span className="mode-ink grid size-9 shrink-0 place-items-center rounded-lg" style={{ ...modeVars(modeMeta.accent), background: 'color-mix(in oklab, var(--mode-accent) 16%, transparent)' }}>
                <ModeIcon className="size-[18px]" />
              </span>
              <div className="min-w-0">
                <div className="flex max-w-[150px] items-center gap-1 text-[11px] leading-none text-foreground/55">
                  <span className="truncate">{payload.worldName}</span>
                  <span className="shrink-0 text-foreground/25">·</span>
                  <span className="shrink-0">{modeMeta.name}</span>
                </div>
                <div className="mt-1 flex items-center gap-2">
                  {sessionMeta.timed ? (
                    <>
                      <span className="font-mono text-[22px] leading-none font-semibold tracking-tight tabular-nums">{formatTime(timeMs)}</span>
                      {snap && snap.timeMs <= 0 && (
                        <span className="text-[10px] leading-none whitespace-nowrap text-foreground/45">走一步开始</span>
                      )}
                    </>
                  ) : (
                    <span className="text-sm leading-none font-medium text-foreground/75">不计时 · 不记录</span>
                  )}
                </div>
              </div>
            </div>
            {sessionMeta.scored && (
              <div className="glass-strong flex items-center gap-2 rounded-xl border border-brand/25 px-3 py-2 shadow-xl">
                <Trophy className="size-4 shrink-0 text-brand" />
                <div>
                  <div className="text-[10px] leading-none text-foreground/45">得分</div>
                  <div className="mt-0.5 font-mono text-base leading-none font-semibold text-brand tabular-nums">{snap?.liveScore.total ?? 0}</div>
                </div>
              </div>
            )}
          </div>

          {/* 状态标签 */}
          {snap && snap.started && (
            <div className="flex max-w-full flex-wrap items-center gap-1.5">
              {snap.layerCount > 1 && (
                <Chip icon={<Layers className="size-3" />} tone="sky">第 {snap.layerIndex + 1} / {snap.layerCount} 层</Chip>
              )}
              {snap.totalStages !== 1 && (
                <Chip icon={<RefreshCw className="size-3" />} tone="violet">
                  {features.infinite
                    ? `第 ${snap.stage} 段${snap.totalStages > 0 ? ` / ${snap.totalStages}` : ' / ∞'}`
                    : `第 ${snap.stage} 段${snap.totalStages > 0 ? ` / ${snap.totalStages}` : ' / ∞'}`}
                </Chip>
              )}
              {(features.chasers || features.pacGhosts) && (
                <Chip icon={<Heart className="size-3" />} tone={snap.stats.livesLeft <= 1 ? 'red' : 'rose'}>
                  生命 {Math.max(0, snap.stats.livesLeft)}
                </Chip>
              )}
              {features.chasers && snap.graceRemaining > 0 && (
                <Chip icon={<Timer className="size-3" />} tone="amber" pulse>
                  鬼将在 {Math.ceil(snap.graceRemaining)}s 后苏醒
                </Chip>
              )}
              {snap.armor > 0 && <Chip icon={<Shield className="size-3" />} tone="emerald">护甲 ×{snap.armor}</Chip>}
              {snap.pickaxes > 0 && <Chip icon={<Pickaxe className="size-3" />} tone="amber">镐子 ×{snap.pickaxes}</Chip>}
              {snap.overlap && sanityTone && (
                <span className={cn('panel flex items-center gap-1.5 rounded-full border-border px-2 py-0.5 text-[11px] leading-none whitespace-nowrap', sanityTone.border, sanityTone.text)}>
                  <Gauge className="size-3" />
                  <span>{snap.overlap.tierLabel} · {currentWorldName} · 理智 {Math.round(snap.overlap.sanity)}%</span>
                  <span className="h-1.5 w-10 overflow-hidden rounded-full bg-foreground/10">
                    <span className={cn('block h-full rounded-full transition-[width] duration-300', sanityTone.bar)} style={{ width: `${clamp(snap.overlap.sanity, 0, 100)}%` }} />
                  </span>
                </span>
              )}
              {online && (
                <Chip icon={<Users className="size-3" />} tone="sky">同行 {Math.max(0, snap.remoteCount)} 人</Chip>
              )}
            </div>
          )}

          {/* 道具效果 */}
          {snap && snap.effects.length > 0 && (
            <div className="flex max-w-[94%] flex-wrap items-center gap-1.5 sm:max-w-md">
              {snap.effects.map((e) => (
                <div
                  key={e.id}
                  className="glass-strong flex items-center gap-1.5 rounded-full border py-1 pr-2 pl-1.5 text-[11px] leading-none"
                  style={{ borderColor: `${e.color}55`, background: `${e.color}1a` }}
                >
                  <span className="grid size-5 place-items-center rounded-full text-[11px] font-bold" style={{ background: `${e.color}33`, color: e.color }}>{e.symbol}</span>
                  <span className="text-foreground/85">{e.name}</span>
                  <span className="font-mono text-[10px] text-foreground/50 tabular-nums">{e.remaining >= 900 ? '∞' : `${Math.ceil(e.remaining)}s`}</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* 右上：暂停 + 小地图 */}
        <div className="flex shrink-0 flex-col items-end gap-3">
          <div className="pointer-events-auto flex items-center gap-2">
            {online && (
              <div className="glass-strong hidden items-center gap-1.5 rounded-xl border border-border px-3 py-2 text-[11px] text-foreground/70 sm:flex">
                <Users className="size-3.5 text-sky-600 dark:text-sky-300" />房间 {payload.roomCode} · {payload.players ?? 1} 人
              </div>
            )}
            <button
              type="button"
              {...pressProps(openInGameSettings)}
              aria-label="画面与控制"
              title="画面与控制"
              className="glass-strong grid size-11 touch-none place-items-center rounded-xl border border-border text-foreground/85 shadow-xl transition hover:bg-accent active:scale-95"
            >
              <SlidersHorizontal className="size-[18px]" />
            </button>
            <button
              type="button"
              {...pressProps(pauseGame)}
              aria-label="暂停"
              title="暂停 (Esc)"
              className="glass-strong grid size-11 touch-none place-items-center rounded-xl border border-border text-foreground/85 shadow-xl transition hover:bg-accent active:scale-95"
            >
              <Pause className="size-5" />
            </button>
          </div>
          {miniEnabled && snap && (
            <div className="pointer-events-auto relative">
              <div
                className={cn(
                  'relative overflow-hidden border border-border bg-zinc-950/80 shadow-xl backdrop-blur-md',
                  miniMode === 'compass' ? 'size-24 rounded-full lg:size-36 lg:size-40' : 'size-28 rounded-xl lg:size-40 lg:size-44',
                )}
              >
                <GameMinimap
                  snap={snap}
                  cfg={cfg}
                  onPick={miniTeleportable && !paused && !result && !modalOpen ? handleMinimapPick : undefined}
                  onReject={rejectPick}
                  className="size-full"
                />
              </div>
              <div
                className={cn(
                  'glass pointer-events-none absolute left-1/2 hidden -translate-x-1/2 rounded-full border border-border px-2 py-0.5 text-[9px] leading-3 tracking-wide whitespace-nowrap text-foreground/60 sm:block',
                  miniMode === 'compass' ? '-bottom-2' : 'bottom-1.5',
                )}
              >
                {miniMode === 'compass'
                  ? `罗盘 R${Math.round(cfg.minimapRadius)}${cfg.minimapMode === 'global' ? ' · 地图过大' : ''}`
                  : cfg.minimapExploredOnly ? '全局 · 仅已探索' : '全局'}
              </div>
              {miniTeleportable && !result && (
                <span className="pointer-events-none absolute -top-1.5 -left-1.5 grid size-5 place-items-center rounded-full border border-background/40 bg-brand text-brand-foreground shadow">
                  <MapPin className="size-3" />
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* 开场提示 */}
      {showIntro && snap && !paused && !result && (
        <div className="pointer-events-none absolute top-1/2 left-1/2 z-10 w-full max-w-[min(92vw,520px)] -translate-x-1/2 -translate-y-1/2 px-4">
          <div className="animate-fade-up mx-auto flex w-fit items-center gap-2 rounded-full border border-border bg-popover/85 px-4 py-2 text-center text-[12px] leading-relaxed text-foreground/80 shadow-sm backdrop-blur-md">
            {features.sixDof ? <RotateCw className="size-3.5 shrink-0 text-foreground/50" /> : <Compass className="size-3.5 shrink-0 text-foreground/50" />}
            <span className="game-touch-only text-balance">
              按住左侧区域拖动移动 · 滑动画面环顾四周 · {sessionMeta.timed ? '迈出第一步后开始计时' : '慢慢走，不赶时间'}
            </span>
            <span className="game-desktop-only">
              拖动画面环顾四周 · {cfg.sprintMultiplier > 1 ? 'Shift 加速 · ' : ''}{sessionMeta.timed ? '迈出第一步后开始计时' : '慢慢走，不赶时间'}
            </span>
          </div>
        </div>
      )}

      {/* ---------------------------- 触屏摇杆 ---------------------------- */}
      <TouchJoystick
        key={paused || result || modalOpen ? 'rest' : 'run'}
        disabled={paused || !!result || modalOpen}
        sprintControl={cfg.sprintControl}
        onChange={(x, y) => engineRef.current?.setVirtualMove(x, y)}
        onRelease={() => { engineRef.current?.setVirtualMove(0, 0) }}
        onSprint={(v) => engineRef.current?.setSprintToggle(v)}
      />

      {/* ---------------------------- 桌面提示 ---------------------------- */}
      <div className="game-desktop-only pointer-events-none absolute bottom-4 left-4 z-10 items-center gap-1.5 rounded-full border border-border bg-popover/75 px-3 py-1.5 text-[11px] whitespace-nowrap text-foreground/65 backdrop-blur-md">
        <Kbd>W</Kbd><Kbd>A</Kbd><Kbd>S</Kbd><Kbd>D</Kbd><span className="text-foreground/35">移动</span>
        <span className="mx-0.5 text-foreground/15">·</span>
        <span>拖动视角</span>
        <span className="mx-0.5 text-foreground/15">·</span>
        <Kbd>Shift</Kbd><span className="text-foreground/35">疾跑</span>
        {features.overlap && (<><span className="mx-0.5 text-foreground/15">·</span><Kbd>R</Kbd><span className="text-foreground/35">切换世界</span></>)}
        <span className="mx-0.5 text-foreground/15">·</span>
        <Kbd>Esc</Kbd><span className="text-foreground/35">暂停</span>
      </div>

      {/* ---------------------------- 操作栏（移动端拇指区：底部居中，不占右下角视角区） ---------------------------- */}
      <div className="pointer-events-none absolute inset-x-0 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-20 flex justify-center px-2">
        <div ref={dockRef} className="glass-strong pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-border p-1.5 shadow-2xl">
          {features.sixDof && (
            <>
              <RollButton label="向左翻滚 (Z)" short="左倾" onHold={(v) => engineRef.current?.setRollInput(v ? -1 : 0)}>
                <RotateCcw className="size-5" />
              </RollButton>
              <RollButton label="向右翻滚 (C)" short="右倾" onHold={(v) => engineRef.current?.setRollInput(v ? 1 : 0)}>
                <RotateCw className="size-5" />
              </RollButton>
            </>
          )}
          {features.overlap && snap?.overlap && (
            <RoundBtn
              label={
                snap.overlap.activeSwitch === 'choose'
                  ? '切换世界 · 选择一座其他世界 (R)'
                  : snap.overlap.activeSwitch === 'random'
                    ? '切换世界 · 随机（可能仍是当前世界）(R)'
                    : '切换世界（当前理智无法主动切换）'
              }
              short="换界"
              active={snap.overlap.activeSwitch !== 'none'}
              onClick={() => engineRef.current?.activeSwitch()}
            >
              <Sparkles className="size-5" />
            </RoundBtn>
          )}
          {cfg.waypointsEnabled && cfg.waypointTeleportEnabled && snap?.nearWaypoint && (
            <RoundBtn label={`路标传送 · 从「${snap.nearWaypoint.symbol}」出发 (T)`} short="传送" active onClick={() => openWaypointPicker()} badge="T">
              <MapPin className="size-5" />
            </RoundBtn>
          )}
          {cfg.waypointsEnabled && (
            <RoundBtn
              label={`墙面路标 (Q)${snap?.aimedWall ? ' · 已对准可标记墙面' : ''}`} short="标记"
              active={!!snap?.aimedWall}
              onClick={() => setMarkOpen(true)}
              badge={snap && snap.marksCount > 0 ? String(snap.marksCount) : undefined}
            >
              <Flag className="size-5" />
            </RoundBtn>
          )}
          {features.infinite && snap?.canReturnPrev && (
            <RoundBtn label="返回上一段" short="上一段" onClick={() => { engineRef.current?.returnToPreviousStage() }}>
              <Undo2 className="size-5" />
            </RoundBtn>
          )}
          {payload.roomCode && cfg.playerTeleportEnabled && snap && snap.remotes.length > 0 && (
            <RoundBtn label="玩家间传送" short="同行" active={playersOpen} onClick={() => setPlayersOpen(true)}>
              <Users className="size-5" />
            </RoundBtn>
          )}
          {cfg.sprintMultiplier > 1 && cfg.sprintControl === 'button' && (
            <RoundBtn label={`疾跑 ×${cfg.sprintMultiplier}`} short="疾跑" active={sprint} onClick={toggleSprint}>
              <Zap className="size-5" />
            </RoundBtn>
          )}
          {snap && (snap.nearLadder || snap.pickaxes > 0) && (
            <button
              type="button"
              {...pressProps(() => engineRef.current?.interact())}
              aria-label="交互 (E)"
              className="pointer-events-auto relative flex h-[52px] min-w-[52px] touch-none flex-col items-center justify-center gap-0.5 rounded-xl border border-foreground/20 bg-foreground/10 px-2.5 text-foreground shadow-lg backdrop-blur-md transition active:scale-95"
            >
              {snap.nearLadder ? (
                <>
                  {snap.nearLadder.dir === 'up' ? <ChevronUp className="size-5" /> : <ArrowDown className="size-5" />}
                  <span className="text-[10px] leading-none font-medium whitespace-nowrap text-foreground/90">
                    {snap.nearLadder.dir === 'up' ? '上行' : '下行'} · {snap.nearLadder.toLayer + 1} 层
                  </span>
                </>
              ) : (
                <>
                  <Pickaxe className="size-5" />
                  <span className="text-[10px] leading-none font-medium text-foreground/90">镐子 ×{snap.pickaxes}</span>
                </>
              )}
              <span className="game-desktop-only absolute -top-1.5 -left-1.5 rounded-md border border-border bg-popover px-1 font-mono text-[9px] leading-4 text-muted-foreground">E</span>
            </button>
          )}
        </div>
      </div>

      {/* ---------------------------- 眨眼 / 闭眼 / 睁眼（纯视觉） ---------------------------- */}
      {cfg.blinkButtonsEnabled && !paused && !result && (
        <div className="pointer-events-none absolute top-1/2 left-[max(0.75rem,env(safe-area-inset-left))] z-20 flex -translate-y-1/2 flex-col gap-1.5">
          <button
            type="button"
            {...pressProps(() => engineRef.current?.triggerBlink())}
            aria-label="眨眼"
            title="眨眼"
            className="glass-strong pointer-events-auto flex h-10 touch-none items-center gap-1.5 rounded-full border border-border pr-3 pl-2.5 text-[11px] text-foreground/85 shadow-lg transition active:scale-95"
          >
            <Eye className="size-4" /><span>眨眼</span>
          </button>
          <button
            type="button"
            {...pressProps(() => engineRef.current?.closeEye())}
            aria-label="闭眼"
            title="闭眼"
            className="glass-strong pointer-events-auto flex h-10 touch-none items-center gap-1.5 rounded-full border border-border pr-3 pl-2.5 text-[11px] text-foreground/85 shadow-lg transition active:scale-95"
          >
            <EyeOff className="size-4" /><span>闭眼</span>
          </button>
          <button
            type="button"
            {...pressProps(() => engineRef.current?.openEye())}
            aria-label="睁眼"
            title="睁眼"
            className="glass-strong pointer-events-auto flex h-10 touch-none items-center gap-1.5 rounded-full border border-border pr-3 pl-2.5 text-[11px] text-foreground/85 shadow-lg transition active:scale-95"
          >
            <Eye className="size-4" /><span>睁眼</span>
          </button>
        </div>
      )}

      {/* ------------------------------ 暂停 ------------------------------ */}
      {paused && !result && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-popover/85 p-4 backdrop-blur-md">
          <div className="animate-fade-up w-full max-w-md overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10">
            <div className="flex items-center justify-between gap-3 border-b border-border px-5 py-4">
              <div className="flex items-center gap-3">
                <span className="mode-ink grid size-10 place-items-center rounded-lg" style={{ ...modeVars(modeMeta.accent), background: 'color-mix(in oklab, var(--mode-accent) 16%, transparent)' }}>
                  <Pause className="size-5" />
                </span>
                <div>
                  <div className="text-base font-semibold tracking-tight">已暂停</div>
                  <div className="mt-0.5 text-xs text-foreground/50">{payload.worldName} · {modeMeta.name} · {sessionMeta.name}</div>
                </div>
              </div>
              <button
                type="button"
                onClick={resumeGame}
                aria-label="继续游戏"
                className="grid size-9 place-items-center rounded-lg text-foreground/60 transition hover:bg-accent hover:text-foreground"
              >
                <X className="size-5" />
              </button>
            </div>
            <div className="scrollbar-thin max-h-[74dvh] overflow-y-auto p-5">
              <div className="grid grid-cols-3 gap-2">
                <StatTile label={sessionMeta.timed ? '已用时' : '用时'} value={sessionMeta.timed ? formatTime(timeMs, false) : '不计时'} />
                {snap?.overlap ? (
                  <>
                    <StatTile label="当前世界" value={currentWorldName || '—'} />
                    <StatTile label={`理智 · ${snap.overlap.tierLabel}`} value={`${Math.round(snap.overlap.sanity)}%`} />
                  </>
                ) : (
                  <>
                    <StatTile label="层数" value={snap ? `${snap.layerIndex + 1} / ${snap.layerCount}` : '—'} />
                    <StatTile
                      label={sessionMeta.scored ? '当前得分' : '对局模式'}
                      value={sessionMeta.scored ? String(snap?.liveScore.total ?? 0) : sessionMeta.name.replace('模式', '')}
                    />
                  </>
                )}
              </div>
              <div className="mt-4 grid gap-2">
                <Button className="h-11 w-full" onClick={resumeGame}>
                  <Play className="size-4" />继续游戏
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  {!online && (
                    <Button variant="outline" className="h-10" onClick={() => { setPaused(false); setSettingsOpen(false); setHelpOpen(false); onRetry() }}>
                      <RefreshCw className="size-4" />重开一局
                    </Button>
                  )}
                  <Button variant="outline" className={cn('h-10', online && 'col-span-2')} onClick={exitGame}>
                    <Home className="size-4" />{online ? '退出到房间' : '退出到准备页'}
                  </Button>
                </div>
                <button
                  type="button"
                  onClick={() => { setHelpOpen(false); setSettingsOpen((v) => !v) }}
                  className="mt-1 flex w-full items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-left text-sm text-foreground/75 transition hover:bg-accent"
                >
                  <span className="flex items-center gap-2"><SlidersHorizontal className="size-4 text-foreground/50" />画面与控制<span className="text-[11px] text-foreground/40">可修改全部画面与控制项 · 应用后新开一局</span></span>
                  <ChevronUp className={cn('size-4 text-foreground/40 transition-transform', !settingsOpen && 'rotate-180')} />
                </button>
                {settingsOpen && (
                  <div className="rounded-lg border border-border bg-muted/30 p-2.5">
                    <div className="mb-2 grid grid-cols-3 gap-1.5">
                      {([
                        ['visual', '视觉', VISUAL_SECTIONS, 'visual'],
                        ['control', '控制', CONTROL_SECTIONS, 'control'],
                        ['interface', '界面', INTERFACE_SECTIONS, 'minimap'],
                      ] as const).map(([id, label, sections, open]) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setSettingsTab(id)}
                          aria-pressed={settingsTab === id}
                          className={cn('press h-9 rounded-lg border text-[12px] transition-colors', settingsTab === id ? 'border-foreground/20 bg-accent font-medium text-foreground' : 'border-border/70 bg-card/60 text-muted-foreground hover:bg-accent/60')}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <div className="scrollbar-thin max-h-[46dvh] overflow-y-auto rounded-xl border border-border bg-background/80 p-2.5 text-foreground">
                      <ConfigForm
                        key={settingsTab}
                        mode={mode}
                        value={pauseDraft}
                        effective={pauseEffective}
                        onChange={updateDraftField}
                        sections={settingsTab === 'visual' ? VISUAL_SECTIONS : settingsTab === 'control' ? CONTROL_SECTIONS : INTERFACE_SECTIONS}
                        defaultOpen={[settingsTab === 'visual' ? 'visual' : settingsTab === 'control' ? 'control' : 'minimap']}
                        allowCollapse={false}
                        sectionLayout="chips"
                      />
                    </div>
                    {pauseDirtyKeys.length > 0 ? (
                      <div className="mt-2.5 rounded-lg border border-amber-400/40 bg-amber-400/10 p-2.5">
                        <div className="text-[11.5px] leading-relaxed text-foreground/80">
                          已修改 <b className="font-semibold">{pauseDirtyKeys.length}</b> 项（含影响平衡的配置）。修改需新开一局才会生效，本局进度不保留。
                        </div>
                        <div className="mt-2 grid grid-cols-2 gap-2">
                          <Button className="h-9 text-[12px]" onClick={applyPauseDraftAndRestart}>
                            <RefreshCw className="size-3.5" />应用并新开一局
                          </Button>
                          <Button variant="outline" className="h-9 text-[12px]" onClick={resumeGame}>
                            <RotateCcw className="size-3.5" />恢复修改并回到游戏
                          </Button>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-2 text-[10.5px] leading-relaxed text-foreground/45">这里可以修改任意画面与控制项（包括通常锁定的影响平衡项）。修改后点「应用并新开一局」直接按新配置开始新对局；点「恢复修改并回到游戏」则丢弃修改继续当前对局。世界配置的临时调整请在准备页「临时调整」中进行。</p>
                    )}
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => { setSettingsOpen(false); setHelpOpen((v) => !v) }}
                  className="flex w-full items-center justify-between rounded-lg border border-border bg-muted/40 px-3.5 py-2.5 text-left text-sm text-foreground/75 transition hover:bg-accent"
                >
                  <span className="flex items-center gap-2"><Keyboard className="size-4 text-foreground/50" />操作说明</span>
                  <ChevronUp className={cn('size-4 text-foreground/40 transition-transform', !helpOpen && 'rotate-180')} />
                </button>
                {helpOpen && <ControlsHelp features={features} cfg={cfg} online={online} />}
              </div>
              <p className="mt-4 text-center text-[11px] leading-relaxed text-foreground/35">
                退出后本局进度不会保留{sessionMeta.timed ? '，也不会记录成绩' : ''}。「重开一局」会换一张新迷宫，配置不变。
              </p>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------ 结算 ------------------------------ */}
      {result && (() => {
        const success = result.success
        const showScore = sessionMode === 'contest' && success
        const newBestTime = success && sessionMode !== 'casual' && (prevBest.time === null || result.timeMs < prevBest.time)
        const newBestScore = showScore && (prevBest.score === null || result.score > prevBest.score)
        const chips = statChips(result.stats, features)
        return (
          <div className="absolute inset-0 z-40 overflow-y-auto bg-popover/90 backdrop-blur-md">
            <div className="flex min-h-full items-center justify-center p-4 py-8">
              <div className="animate-fade-up w-full max-w-lg overflow-hidden rounded-2xl bg-popover text-popover-foreground shadow-2xl ring-1 ring-foreground/10">
                <div className="relative overflow-hidden border-b border-border px-5 pt-5 pb-4">
                  <div
                    className="pointer-events-none absolute -top-16 -right-10 size-48 rounded-full opacity-25 blur-3xl"
                    style={{ background: success ? modeMeta.accent : '#ef4444' }}
                  />
                  <div className="relative flex items-start gap-3">
                    <span className={cn('grid size-11 shrink-0 place-items-center rounded-xl', success ? 'bg-brand/15 text-brand' : 'bg-destructive/15 text-destructive')}>
                      {success ? <Trophy className="size-5" /> : <Ghost className="size-5" />}
                    </span>
                    <div className="min-w-0">
                      <div className="text-lg leading-tight font-semibold tracking-tight">{success ? '走出迷宫' : '倒在了回廊里'}</div>
                      <div className="mt-1 text-xs leading-relaxed text-foreground/50">
                        {payload.worldName} · {modeMeta.name} · {sessionMeta.name}{online ? ` · 联机 ${payload.players ?? 1} 人` : ''}
                      </div>
                      {!success && result.reason && (
                        <div className="mt-2 rounded-lg border border-destructive/25 bg-destructive/10 px-2.5 py-1.5 text-xs leading-relaxed text-destructive">
                          {result.reason}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="scrollbar-thin max-h-[60dvh] overflow-y-auto p-5">
                  <div className={cn('grid gap-2', showScore ? 'grid-cols-2' : 'grid-cols-1')}>
                    {sessionMeta.timed && (
                      <div className="relative rounded-lg border border-border bg-muted/50 px-4 py-3">
                        <div className="flex items-center justify-between gap-2 text-[10px] tracking-wide text-foreground/40">
                          <span>{success ? '通关用时' : '坚持用时'}</span>
                          {newBestTime && (
                            <span className="flex items-center gap-0.5 rounded-full bg-brand/15 px-1.5 py-0.5 font-medium whitespace-nowrap text-brand">
                              <Star className="size-2.5" />新纪录
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-3xl leading-none font-semibold tracking-tight text-foreground tabular-nums">{formatTime(result.timeMs)}</div>
                      </div>
                    )}
                    {showScore && (
                      <div className="relative rounded-lg border border-brand/25 bg-brand/[0.08] px-4 py-3">
                        <div className="flex items-center justify-between gap-2 text-[10px] tracking-wide text-brand/60">
                          <span>最终得分</span>
                          {newBestScore && (
                            <span className="flex items-center gap-0.5 rounded-full bg-brand/15 px-1.5 py-0.5 font-medium whitespace-nowrap text-brand">
                              <Star className="size-2.5" />新纪录
                            </span>
                          )}
                        </div>
                        <div className="mt-1 font-mono text-3xl leading-none font-semibold tracking-tight text-brand tabular-nums">{result.score}</div>
                      </div>
                    )}
                  </div>

                  {sessionMode === 'casual' && (
                    <div className="rounded-lg border border-border bg-muted/40 px-4 py-3 text-xs leading-relaxed text-foreground/55">
                      娱乐模式不计时、不计分，也不会写入历史记录。想留下成绩，可以在准备页切换到竞速或竞赛模式。
                    </div>
                  )}
                  {sessionMode === 'time' && (
                    <p className="mt-2 text-[11px] leading-relaxed text-foreground/40">
                      {success
                        ? '竞速模式只记录用时。每次完成或失败都会按本局影响平衡的配置与指纹归档，可在「历史记录」中回看。'
                        : '竞速模式只记录用时，本局未完成——失败记录同样会归档，但不计入最佳用时。'}
                    </p>
                  )}

                  {showScore && result.breakdown.lines.length > 0 && (
                    <div className="mt-4">
                      <div className="mb-2 flex items-center justify-between gap-2">
                        <span className="text-xs font-medium tracking-wide text-foreground/60">计分明细</span>
                        <span className="text-[11px] text-foreground/35">抵达 + 用时 + 玩法 + 环境系数</span>
                      </div>
                      <div className="overflow-hidden rounded-lg border border-border">
                        {result.breakdown.lines.map((line, i) => (
                          <ScoreRow key={`${line.label}-${i}`} line={line} />
                        ))}
                        <div className="flex items-center justify-between gap-3 border-t border-border bg-muted/50 px-3 py-2.5">
                          <span className="text-sm font-semibold text-foreground/85">总分</span>
                          <span className="font-mono text-base font-semibold text-brand tabular-nums">{result.breakdown.total}</span>
                        </div>
                      </div>
                    </div>
                  )}

                  {chips.length > 0 && (
                    <div className="mt-4 flex flex-wrap gap-1.5">
                      {chips.map((c) => (
                        <span key={c} className="rounded-lg border border-border bg-muted/50 px-2.5 py-1 text-[11px] text-foreground/65">{c}</span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="flex flex-col gap-2 border-t border-border bg-muted/30 p-4 sm:flex-row">
                  {!online && (
                    <Button className="h-11 flex-1" onClick={() => onRetry()}>
                      <RefreshCw className="size-4" />再走一局 · 新种子
                    </Button>
                  )}
                  <Button variant="outline" className={cn('h-11', online ? 'flex-1' : 'sm:w-36')} onClick={exitGame}>
                    {online ? <><Users className="size-4" />返回房间</> : <><Home className="size-4" />返回准备页</>}
                  </Button>
                </div>
                {online && (
                  <p className="px-4 pb-4 text-center text-[11px] leading-relaxed text-foreground/35">
                    {sessionMode === 'casual' ? '娱乐模式不记录成绩。' : '本局成绩已按配置指纹记录。'}回到房间后，房主可以再次开始下一局。
                  </p>
                )}
              </div>
            </div>
          </div>
        )
      })()}

      {/* ------------------------------ 路标面板 ------------------------------ */}
      <Sheet
        open={markOpen}
        onClose={() => setMarkOpen(false)}
        title="墙面路标"
        description="对准 3 格以内的一面墙，留下大写字母或八方向箭头。"
      >
        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pt-3 pb-5 sm:px-5">
          {(() => {
            const aimed = snap?.aimedWall ?? null
            const aimedMark = snap?.aimedMark ?? null
            const erased = snap?.aimedErased ?? 0
            const limit = cfg.waypointEraseLimit
            const blocked = !!aimed && !aimedMark && erased > 0 && erased >= limit
            return (
              <>
                <div className={cn('rounded-xl border px-3.5 py-3', aimed ? 'border-success/30 bg-success/[0.08]' : 'border-border bg-muted/40')}>
                  <div className="flex items-center gap-2 text-sm">
                    {aimed ? <Target className="size-4 text-success" /> : <Eye className="size-4 text-muted-foreground" />}
                    <span className={aimed ? 'text-foreground' : 'text-muted-foreground'}>
                      {aimed ? `已对准墙面 · 格子 (${aimed.wx}, ${aimed.wz})` : '还没有对准墙面'}
                    </span>
                  </div>
                  <div className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                    {aimed
                      ? aimedMark
                        ? `这面墙上已有路标「${aimedMark.symbol}」，选择新符号后可以替换。此位置已抹去 ${erased} / ${limit} 次。`
                        : blocked
                          ? `这面墙已被抹去 ${erased} 次，达到上限（${limit}），不能再留下路标。`
                          : `选择下方符号后留下标记。此位置还可被抹去 ${Math.max(0, limit - erased)} 次。`
                      : '走到墙边（3 格以内）并面向墙壁，再选择符号留下标记。'}
                  </div>
                </div>

                <div className="mt-4">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-xs font-medium tracking-wide text-muted-foreground">选择符号</span>
                    <span className="font-mono text-[11px] text-muted-foreground">A–Z · 八方向</span>
                  </div>
                  <div className="grid grid-cols-9 gap-1.5">
                    {MARK_SYMBOLS.map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setSymbol(s)}
                        aria-label={`符号 ${s}`}
                        aria-pressed={symbol === s}
                        className={cn(
                          'grid aspect-square place-items-center rounded-lg border text-sm font-semibold transition',
                          symbol === s
                            ? 'border-foreground/30 bg-accent text-foreground shadow-sm'
                            : 'border-border bg-muted/40 text-foreground/80 hover:bg-accent',
                        )}
                      >
                        {s}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mt-4 grid gap-2">
                  <Button className="h-10" disabled={!aimed || blocked} onClick={() => { engineRef.current?.placeWaypoint(symbol) }}>
                    <Flag className="size-4" />{aimedMark ? `替换为「${symbol}」` : `在墙面留下「${symbol}」`}
                  </Button>
                  <Button variant="outline" className="h-10" disabled={!aimed || !aimedMark} onClick={() => { engineRef.current?.eraseWaypoint() }}>
                    <Eraser className="size-4" />抹去这面墙上的路标{aimedMark ? `（「${aimedMark.symbol}」）` : ''}
                  </Button>
                </div>

                <div className="mt-4 rounded-lg border border-border bg-muted/30 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-xs leading-relaxed text-muted-foreground">
                      {!cfg.waypointTeleportEnabled
                        ? '路标传送未开启，仅可留作记号与方向指引。'
                        : snap?.nearWaypoint
                          ? <>你正站在路标「{snap.nearWaypoint.symbol}」旁，可传送到本层其他内容相同的路标。</>
                          : '路标传送已开启：走到一处路标旁，即可传送到内容相同的其他路标。'}
                    </div>
                    {cfg.waypointTeleportEnabled && snap?.nearWaypoint && (
                      <Button size="sm" variant="outline" className="shrink-0" onClick={() => { setMarkOpen(false); openWaypointPicker() }}>
                        <MapPin className="size-3.5" />传送
                      </Button>
                    )}
                  </div>
                </div>

                <p className="mt-3 text-[11px] leading-relaxed text-muted-foreground">
                  同一位置被抹去的次数达到上限（当前世界为 {cfg.waypointEraseLimit} 次，最高 28 次）后，不可再在该墙面留下标记。
                </p>
              </>
            )
          })()}
        </div>
      </Sheet>

      {/* ------------------------------ 路标传送 ------------------------------ */}
      <Sheet
        open={wpOpen}
        onClose={() => setWpOpen(false)}
        title="路标传送"
        description={wpTargets ? `从路标「${wpTargets.current.symbol}」出发，传送到本层内容相同的其他路标。` : undefined}
      >
        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pt-3 pb-5 sm:px-5">
          {wpTargets && wpTargets.targets.length > 0 ? (
            <div className="space-y-2">
              {wpTargets.targets.map((t) => {
                const dist = Math.hypot(t.openX + 0.5 - (snap?.map.player.x ?? 0), t.openZ + 0.5 - (snap?.map.player.z ?? 0))
                return (
                  <button
                    key={t.key}
                    type="button"
                    onClick={() => { engineRef.current?.teleportToWaypoint(t); setWpOpen(false) }}
                    className="flex w-full items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-left transition hover:bg-accent"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-brand/15 text-base font-bold text-brand">{t.symbol}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm text-foreground">格子 ({t.openX}, {t.openZ})</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">墙面 ({t.wx}, {t.wz})</span>
                    </span>
                    <span className="shrink-0 font-mono text-xs text-muted-foreground">{dist.toFixed(1)} 格外</span>
                    <MapPin className="size-4 shrink-0 text-brand" />
                  </button>
                )
              })}
              <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
                传送计入「传送次数」，在竞赛模式中会影响得分。
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              附近没有可以抵达的相同路标。
            </div>
          )}
        </div>
      </Sheet>

      {/* ------------------------------ 玩家间传送 ------------------------------ */}
      <Sheet
        open={playersOpen}
        onClose={() => setPlayersOpen(false)}
        title="玩家间传送"
        description="选择一位同行者，传送到对方身边附近的空地（计入传送次数）。"
      >
        <div className="scrollbar-thin flex-1 overflow-y-auto px-4 pt-3 pb-5 sm:px-5">
          {snap && snap.remotes.length > 0 ? (
            <div className="space-y-2">
              {snap.remotes.map((rp) => {
                const samePlace = rp.layer === snap.layerIndex && rp.stage === snap.stage - 1
                const dist = Math.hypot(rp.x - snap.map.player.x, rp.z - snap.map.player.z)
                return (
                  <button
                    key={rp.id}
                    type="button"
                    onClick={() => { if (engineRef.current?.teleportToPlayer(rp.id)) setPlayersOpen(false) }}
                    className="flex w-full items-center gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5 text-left transition hover:bg-accent"
                  >
                    <span className="grid size-9 shrink-0 place-items-center rounded-full bg-sky-500/15 text-[13px] font-semibold text-sky-700 dark:text-sky-200">
                      {(rp.name || '旅').slice(0, 1)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm text-foreground">{rp.name}</span>
                      <span className="mt-0.5 block text-[11px] text-muted-foreground">
                        {samePlace ? `同层 · ${dist.toFixed(1)} 格外` : `第 ${rp.layer + 1} 层 · 第 ${rp.stage + 1} 段（不在同一处）`}
                      </span>
                    </span>
                    <Users className="size-4 shrink-0 text-sky-600 dark:text-sky-300" />
                  </button>
                )
              })}
              <p className="pt-1 text-[11px] leading-relaxed text-muted-foreground">
                传送会落在对方身边的空地；对方换层或进入另一段时无法直接传送。
              </p>
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-border px-4 py-8 text-center text-sm text-muted-foreground">
              当前没有可以传送的同行者。
            </div>
          )}
        </div>
      </Sheet>

      {/* ------------------------------ 定点传送 ------------------------------ */}
      <Dialog open={switchOpen} onClose={() => setSwitchOpen(false)} className="max-w-[430px]">
      <DialogHeader>
        <DialogTitle className="flex items-center gap-2"><Sparkles className="size-4 text-brand" />切换到另一座世界</DialogTitle>
        <DialogDescription>
          理智满溢时可以选定除当前世界外的一座世界切换。锚点只有你在那座世界曾留下的路标，随机选中其一；没有路标也不会有任何特殊提示。
        </DialogDescription>
      </DialogHeader>
      <DialogBody>
        <div className="space-y-2 py-1">
          {switchChoices.map((c) => (
            <button
              key={c.index}
              type="button"
              onClick={() => {
                setSwitchOpen(false)
                engineRef.current?.switchWorldTo(c.index)
              }}
              className="press flex w-full items-center justify-between gap-3 rounded-xl border border-border bg-card/70 px-3.5 py-3 text-left transition hover:bg-accent"
            >
              <span className="text-sm font-medium">{c.name}</span>
              <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                {c.anchors.length > 0 ? (
                  <>
                    <Flag className="size-3.5" />
                    {c.anchors.slice(0, 6).map((sym, i) => (
                      <span key={i} className="grid size-5 place-items-center rounded-md bg-muted text-[10px] font-semibold text-foreground/75">{sym}</span>
                    ))}
                  </>
                ) : (
                  <span>没有路标</span>
                )}
              </span>
            </button>
          ))}
        </div>
      </DialogBody>
      <DialogFooter>
        <Button variant="outline" onClick={() => setSwitchOpen(false)}>暂不切换</Button>
      </DialogFooter>
    </Dialog>

    <Dialog open={telePick} onClose={() => setTelePick(false)} className="max-w-[430px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2"><MapPin className="size-4 text-brand" />定点传送</DialogTitle>
          <DialogDescription>在地图上选择一处<strong className="font-medium text-foreground/80">已经探索过</strong>的可通行格子，立即传送过去。追猎者不会因此停下。</DialogDescription>
        </DialogHeader>
        <DialogBody>
          {snap && (
            <div className="mx-auto my-2 aspect-square w-full max-w-[330px] overflow-hidden rounded-xl border border-border bg-[#0a0b0f] shadow-inner">
              <GameMinimap snap={snap} cfg={cfg} pickMode onPick={handleTeleFixedPick} onReject={rejectPick} className="size-full" />
            </div>
          )}
          <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground">
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#a5f0ff]" />你</span>
            <span className="flex items-center gap-1"><span className="size-2 rotate-45 bg-[#ffc06e]" />终点</span>
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-[#7ee3b0]" />起点</span>
            <span className="flex items-center gap-1"><span className="size-2 rounded-full bg-rose-400" />幽灵 / 鬼</span>
            <span className="flex items-center gap-1"><span className="size-2 rounded-sm bg-amber-300" />路标</span>
          </div>
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setTelePick(false)}>放弃传送</Button>
        </DialogFooter>
      </Dialog>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  small presentational pieces                                        */
/* ------------------------------------------------------------------ */

const CHIP_TONES = {
  neutral: 'border-border text-foreground/75',
  amber: 'border-brand/35 text-brand',
  red: 'border-destructive/35 text-destructive',
  rose: 'border-rose-500/35 text-rose-700 dark:border-rose-400/30 dark:text-rose-100',
  emerald: 'border-success/35 text-success',
  sky: 'border-sky-500/35 text-sky-700 dark:border-sky-400/30 dark:text-sky-100',
  violet: 'border-violet-500/35 text-violet-700 dark:border-violet-400/30 dark:text-violet-100',
} as const

function Chip({ icon, children, tone = 'neutral', pulse }: {
  icon?: React.ReactNode
  children: React.ReactNode
  tone?: keyof typeof CHIP_TONES
  pulse?: boolean
}) {
  return (
    <span className={cn('panel flex items-center gap-1.5 rounded-full border-border px-2 py-0.5 text-[11px] leading-none whitespace-nowrap', CHIP_TONES[tone], pulse && 'animate-pulse')}>
      {icon}
      {children}
    </span>
  )
}

function StatTile({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-border bg-muted/40 px-3 py-2.5">
      <div className="text-[10px] tracking-wide text-foreground/40">{label}</div>
      <div className="mt-1 truncate font-mono text-sm font-semibold text-foreground/90 tabular-nums">{value}</div>
    </div>
  )
}

function RoundBtn({ children, label, short, onClick, active, badge, disabled }: {
  children: React.ReactNode
  label: string
  /** 触屏没有 tooltip，按钮上直接给一个短标签 */
  short?: string
  onClick?: () => void
  active?: boolean
  badge?: React.ReactNode
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      {...pressProps(onClick, disabled)}
      className={cn(
        'pointer-events-auto relative flex size-[52px] touch-none flex-col items-center justify-center gap-0.5 rounded-xl border shadow-lg backdrop-blur-md transition active:scale-95 disabled:opacity-35',
        active ? 'border-brand/50 bg-brand/20 text-brand' : 'border-border bg-popover/70 text-foreground/85',
      )}
    >
      {children}
      {short && <span className="text-[10px] leading-none opacity-75">{short}</span>}
      {badge !== undefined && (
        <span className="pointer-events-none absolute -top-1.5 -right-1.5 grid h-5 min-w-5 place-items-center rounded-full border border-background/60 bg-brand px-1 font-mono text-[10px] leading-none font-bold text-brand-foreground">
          {badge}
        </span>
      )}
    </button>
  )
}

function RollButton({ label, short, children, onHold }: {
  label: string
  short?: string
  children: React.ReactNode
  onHold: (down: boolean) => void
}) {
  const [down, setDown] = React.useState(false)
  const set = (v: boolean) => {
    setDown(v)
    onHold(v)
  }
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onPointerDown={(e) => {
        if (e.pointerType === 'mouse' && e.button !== 0) return
        e.preventDefault()
        e.stopPropagation()
        try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
        set(true)
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
      onLostPointerCapture={() => { if (down) set(false) }}
      className={cn(
        'pointer-events-auto flex size-[52px] touch-none flex-col items-center justify-center gap-0.5 rounded-xl border shadow-lg backdrop-blur-md transition active:scale-95',
        down ? 'border-brand/50 bg-brand/20 text-brand' : 'border-border bg-popover/70 text-foreground/85',
      )}
    >
      {children}
      {short && <span className="text-[10px] leading-none opacity-75">{short}</span>}
    </button>
  )
}

/**
 * 浮动摇杆：左下方一整块是触控区，平时完全隐藏；
 * 手指落在区域内的任意位置，底盘就在落点处出现，拖动即移动，松手即停并隐藏。
 * sprintControl:
 *  - progressive：手柄照常在底盘内推动，推得越深引擎渐进提速（72%→100% 线性进入疾跑）
 *  - detach：手柄可被推离底盘范围外，外侧出现一个「疾跑球」技能区，推进去瞬间开启疾跑
 */
function TouchJoystick({ disabled, sprintControl, onChange, onRelease, onSprint }: {
  disabled: boolean
  sprintControl: SprintControl
  onChange: (x: number, y: number) => void
  onRelease: () => void
  onSprint?: (active: boolean) => void
}) {
  const [joy, setJoy] = React.useState<{ id: number; ox: number; oy: number; kx: number; ky: number; sprint: boolean } | null>(null)
  const joyRef = React.useRef(joy)
  joyRef.current = joy
  const changeRef = React.useRef(onChange)
  changeRef.current = onChange
  const releaseRef = React.useRef(onRelease)
  releaseRef.current = onRelease
  const sprintRef = React.useRef(onSprint)
  sprintRef.current = onSprint
  const controlRef = React.useRef(sprintControl)
  controlRef.current = sprintControl

  const HALF = 58
  const MAX = 38
  const DETACH_ENTER = 62 // 手柄离底盘中心超过该距离即进入疾跑球
  const DETACH_EXIT = 54
  const DETACH_MAX = 84

  const end = React.useCallback(() => {
    if (!joyRef.current) return
    const wasSprint = joyRef.current.sprint
    joyRef.current = null
    setJoy(null)
    if (wasSprint) sprintRef.current?.(false)
    releaseRef.current()
  }, [])

  // 暂停 / 弹层 / 结算时强制收杆
  React.useEffect(() => {
    if (disabled) end()
  }, [disabled, end])
  React.useEffect(() => () => {
    if (joyRef.current) {
      const wasSprint = joyRef.current.sprint
      joyRef.current = null
      if (wasSprint) sprintRef.current?.(false)
      releaseRef.current()
    }
  }, [])

  const track = (clientX: number, clientY: number, origin: { id: number; ox: number; oy: number }) => {
    const rawDx = clientX - origin.ox
    const rawDy = clientY - origin.oy
    const rawLen = Math.hypot(rawDx, rawDy)
    const detach = controlRef.current === 'detach'
    const travelLimit = detach ? DETACH_MAX : MAX
    let dx = rawDx
    let dy = rawDy
    if (rawLen > travelLimit) {
      dx = (rawDx / rawLen) * travelLimit
      dy = (rawDy / rawLen) * travelLimit
    }
    // 移动量按标准行程 MAX 归一化；离体模式下推出底盘外仍保持满推
    const mvx = Math.max(-1, Math.min(1, dx / MAX))
    const mvy = Math.max(-1, Math.min(1, -dy / MAX))
    let sprint = false
    if (detach) {
      const prev = joyRef.current?.sprint ?? false
      sprint = prev ? rawLen >= DETACH_EXIT : rawLen >= DETACH_ENTER
      if (joyRef.current && prev !== sprint) sprintRef.current?.(sprint)
    }
    const next = { ...origin, kx: dx, ky: dy, sprint }
    joyRef.current = next
    setJoy(next)
    changeRef.current(mvx, mvy)
  }

  const orbAngle = joy ? Math.atan2(joy.ky, joy.kx) : 0
  const hasDir = joy ? Math.hypot(joy.kx, joy.ky) > 2 : false
  const orbX = joy ? joy.ox + Math.cos(hasDir ? orbAngle : Math.PI / 2) * 73 : 0
  const orbY = joy ? joy.oy + Math.sin(hasDir ? orbAngle : Math.PI / 2) * 73 : 0

  return (
    <>
      <div
        role="application"
        aria-label="移动摇杆区域"
        className="game-touch-zone absolute bottom-0 left-0 z-10 select-none"
        onPointerDown={(e) => {
          if (disabled) return
          if (e.pointerType === 'mouse' && e.button !== 0) return
          // 已有一根手指在控制摇杆时，忽略额外落在触控区的手指，避免抢走/重置移动
          if (joyRef.current) return
          e.preventDefault()
          e.stopPropagation()
          // 底盘出现在手指落点；做视口内的最小收边，保证圆盘与外侧疾跑球都可见
          const margin = sprintControl === 'detach' ? HALF + 24 : HALF + 6
          const ox = clamp(e.clientX, margin, window.innerWidth - margin)
          const oy = clamp(e.clientY, margin, window.innerHeight - margin)
          try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
          track(e.clientX, e.clientY, { id: e.pointerId, ox, oy })
        }}
        onPointerMove={(e) => {
          const j = joyRef.current
          if (!j || j.id !== e.pointerId) return
          e.preventDefault()
          track(e.clientX, e.clientY, { id: j.id, ox: j.ox, oy: j.oy })
        }}
        onPointerUp={(e) => { if (joyRef.current?.id === e.pointerId) end() }}
        onPointerCancel={(e) => { if (joyRef.current?.id === e.pointerId) end() }}
        onLostPointerCapture={(e) => { if (joyRef.current?.id === e.pointerId) end() }}
      />
      {joy && sprintControl === 'detach' && (
        <div
          data-sprint-orb=""
          aria-hidden="true"
          className={cn(
            'pointer-events-none fixed z-20 grid size-[38px] place-items-center rounded-full border transition-colors',
            joy.sprint
              ? 'border-brand/70 bg-brand/30 text-brand shadow-[0_0_18px_rgba(245,180,90,0.45)]'
              : 'border-border bg-popover/70 text-foreground/60 backdrop-blur-md',
          )}
          style={{ left: orbX, top: orbY, transform: 'translate(-50%, -50%)' }}
        >
          <Zap className="size-4" />
        </div>
      )}
      {joy && (
        <div
          data-joystick-base=""
          aria-hidden="true"
          className="pointer-events-none fixed z-20 size-[116px] touch-none"
          style={{ left: joy.ox, top: joy.oy, transform: 'translate(-50%, -50%)' }}
        >
          <div className={cn(
            'absolute inset-0 rounded-full border bg-popover/75 shadow-2xl backdrop-blur-md',
            joy.sprint ? 'border-brand/50' : 'border-border',
          )} />
          <div className="absolute inset-3 rounded-full border border-border" />
          <div className="absolute top-1/2 left-1/2 size-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/25" />
          <div
            className={cn(
              'absolute top-1/2 left-1/2 grid size-12 place-items-center rounded-full border shadow-lg backdrop-blur-sm',
              joy.sprint ? 'border-brand/60 bg-brand/30' : 'border-border bg-foreground/25',
            )}
            style={{ transform: `translate(calc(-50% + ${joy.kx}px), calc(-50% + ${joy.ky}px))` }}
          >
            <span className="size-3 rounded-full bg-foreground/70" />
          </div>
        </div>
      )}
    </>
  )
}

function ControlsHelp({ features, cfg, online }: { features: Features; cfg: MazeConfig; online: boolean }) {
  const rows: [React.ReactNode, string][] = [
    [<><Kbd>W</Kbd><Kbd>A</Kbd><Kbd>S</Kbd><Kbd>D</Kbd> / 摇杆</>, '移动（按住左下区域拖动；六自由度下严格沿视线方向）'],
    ['拖动画面 / 触屏滑动 / 鼠标点击锁定', '转动视角'],
    ['双指同时在屏', '支持多点触控：一根手指移动 / 环顾时，另一根手指仍可点标记、暂停、疾跑、小地图等按钮'],
    ...(cfg.pinchFovEnabled
      ? [['画面上双指捏合 / 张开', `快速调整视野 FOV（当前 ${cfg.fov}°，55°–115°），可在「视觉」中关闭`] as [React.ReactNode, string]]
      : []),
    cfg.sprintMultiplier <= 1
      ? [<><Kbd>Shift</Kbd> / 疾跑键</>, '疾跑（本世界已关闭）']
      : cfg.sprintControl === 'progressive'
        ? [<>摇杆推深</>, `摇杆越推越深，速度从走路渐进到疾跑（×${cfg.sprintMultiplier}）；满推为全速疾跑`]
        : cfg.sprintControl === 'detach'
          ? [<>摇杆离体</>, `把手柄推离底盘范围、进入外侧「疾跑球」瞬间开启疾跑（×${cfg.sprintMultiplier}），松回则退出`]
          : [<><Kbd>Shift</Kbd> / 疾跑键</>, `点击底部疾跑键或按 Shift 切换疾跑（×${cfg.sprintMultiplier}）`],
    [<><Kbd>E</Kbd> / 交互键</>, '爬梯子 / 对墙使用镐子'],
    [<><Kbd>Q</Kbd> / 标记键</>, '对准 3 格内的墙面留下路标'],
    [<span><Kbd>X</Kbd></span>, '抹去当前对准墙面上的路标'],
  ]
  if (cfg.waypointsEnabled && cfg.waypointTeleportEnabled) {
    rows.push([<><Kbd>T</Kbd> / 传送键</>, '在路标旁传送至内容相同的其他路标'])
  }
  if (features.infinite) rows.push(['底部「上一段」', '返回上一段已建好的回廊；小地图会标出上一段的位置'])
  if (cfg.playerTeleportEnabled) rows.push(['底部「同行」', '联机时传送到其他玩家身边的空地（计入传送次数）'])
  if (features.overlap) rows.push([<span><Kbd>R</Kbd></span>, '主动切换世界：满理智/超限时选择一座其他世界；高理智时随机切换（可能仍是当前世界）'])
  if (features.sixDof) rows.push([<><Kbd>Z</Kbd><Kbd>C</Kbd> / 翻滚键</>, '向左 / 向右滚转；抬高视角即可飞越墙顶'])
  if (cfg.minimapEnabled && cfg.minimapTeleportEnabled) rows.push(['点击小地图', '传送到所选的可通行格子'])
  rows.push([<span><Kbd>Esc</Kbd></span>, '暂停 / 继续'])
  return (
    <div className="mt-2 space-y-2 rounded-lg border border-border bg-muted/30 p-3">
      {rows.map(([k, v], i) => (
        <div key={i} className="flex items-start justify-between gap-3 text-xs">
          <span className="flex shrink-0 flex-wrap items-center gap-1 text-foreground/75">{k}</span>
          <span className="text-right leading-relaxed text-foreground/45">{v}</span>
        </div>
      ))}
      {online && (
        <p className="border-t border-border pt-2 text-[11px] leading-relaxed text-foreground/40">
          联机对局：同一房间的玩家用同一个种子进入同一座迷宫，各自计时；走过的豆子与道具会在彼此的世界里消失。
        </p>
      )}
    </div>
  )
}

function ScoreRow({ line }: { line: ScoreLine }) {
  const negative = line.kind === 'penalty' || line.points < 0
  const color = negative
    ? 'text-destructive'
    : line.kind === 'multiplier'
      ? 'text-brand'
      : line.kind === 'plugin'
        ? 'text-violet-600 dark:text-violet-300'
        : line.kind === 'base'
          ? 'text-foreground/85'
          : 'text-emerald-300'
  return (
    <div className="flex items-center justify-between gap-3 border-b border-border px-3 py-2 last:border-b-0">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[13px] leading-tight text-foreground/80">
          {line.kind === 'plugin' && <Sparkles className="size-3 shrink-0 text-violet-600 dark:text-violet-300" />}
          <span className="truncate">{line.label}</span>
        </div>
        {line.detail && <div className="mt-0.5 truncate text-[11px] leading-snug text-foreground/35">{line.detail}</div>}
      </div>
      <div className={cn('shrink-0 font-mono text-sm font-medium tabular-nums', color)}>
        {line.points > 0 ? `+${line.points}` : String(line.points)}
      </div>
    </div>
  )
}

function statChips(stats: RunStats, features: Features): string[] {
  const out: string[] = []
  if (stats.beansTotal > 0) out.push(`豆子 ${stats.beansEaten} / ${stats.beansTotal}`)
  if ((features.chasers || features.pacGhosts) && Number.isFinite(stats.livesLeft)) out.push(`剩余生命 ${Math.max(0, stats.livesLeft)}`)
  if (stats.treasure > 0) out.push(`宝物 ${stats.treasure}`)
  if (stats.miscPickups > 0) out.push(`道具 ${stats.miscPickups}`)
  if (stats.pickaxeBreaks > 0) out.push(`破墙 ${stats.pickaxeBreaks}`)
  if (stats.layersCount > 1) out.push(`${stats.layersCount} 层`)
  if (features.overlap) out.push(`理智 ${Math.round(stats.sanityLeft)}%`)
  if (stats.resonances > 0) out.push(`世界切换 ${stats.resonances} 次`)
  if (stats.stagesCleared > 0) out.push(`扩建 ${stats.stagesCleared} 段`)
  if (stats.teleports > 0) out.push(`传送 ${stats.teleports} 次`)
  return out
}
