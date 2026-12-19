import * as React from 'react'
import {
  ArrowRight, Check, ChevronDown, Edit3, History, Layers, Play, Plus,
  RotateCcw, RotateCw, Settings2, SlidersHorizontal, Trophy, Users, WifiOff, ZoomIn, Library,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet } from '@/lib/net'
import { MODES, fingerprintConfig, summaryStats } from '@/lib/config'
import { formatTime, cn } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { MazeBackdrop } from '@/components/Backdrop'
import { ModeBadge, WorldIconTile } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Slider } from '@/components/ui/slider'
import { Sheet } from '@/components/ui/overlay'

function BackgroundControls({ ui, updateUi, className }: { ui: ReturnType<typeof useApp>['ui']; updateUi: ReturnType<typeof useApp>['updateUi']; className?: string }) {
  const zoomSteps = [0.85, 0.95, 1, 1.12, 1.26, 1.42]
  const cycleZoom = () => {
    const i = zoomSteps.findIndex((z) => Math.abs(z - ui.backgroundZoom) < 0.02)
    updateUi({ backgroundZoom: zoomSteps[(i + 1 + zoomSteps.length) % zoomSteps.length] })
  }
  return (
    <div className={cn('glass flex items-center gap-2 rounded-full border border-white/10 px-3 py-1.5 text-white/80 shadow-xl', className)}>
      <div className="flex items-center gap-2">
        <RotateCw className="size-3.5 shrink-0 text-white/45" />
        <span className="text-[11px] whitespace-nowrap text-white/50">背景转速</span>
        <div className="w-[86px]">
          <Slider
            value={ui.backgroundSpeed}
            min={0} max={100} step={1}
            onValueChange={(v) => updateUi({ backgroundSpeed: v })}
            aria-label="背景旋转速度"
            className="[&::-webkit-slider-runnable-track]:bg-[linear-gradient(to_right,#f2a65a_0%,#f2a65a_var(--pct),rgba(255,255,255,0.18)_var(--pct))]"
          />
        </div>
        <span className="w-7 text-right text-[11px] text-white/45 tabular">{ui.backgroundSpeed}</span>
      </div>
      <span className="h-4 w-px bg-white/10" />
      <button
        type="button"
        onClick={() => updateUi({ backgroundDirection: ui.backgroundDirection === 1 ? -1 : 1 })}
        className="tap inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        title="切换旋转方向"
      >
        {ui.backgroundDirection === 1 ? <RotateCw className="size-3.5" /> : <RotateCcw className="size-3.5" />}
        {ui.backgroundDirection === 1 ? '顺时针' : '逆时针'}
      </button>
      <button
        type="button"
        onClick={cycleZoom}
        className="tap inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        title="切换背景缩放"
      >
        <ZoomIn className="size-3.5" />
        {Math.round(ui.backgroundZoom * 100)}%
      </button>
    </div>
  )
}

export function HomeScreen() {
  const app = useApp()
  const net = useNet()
  const { currentWorld, resolvedCurrent, worlds, runs, ui, updateUi, setCurrentWorldId, push } = app
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const mode = MODES[currentWorld.mode]

  const best = React.useMemo(() => {
    const fp = pluginFingerprint(currentWorld.plugins)
    const fingerprints = new Set(['time', 'contest'].map((s) => fingerprintConfig(currentWorld.mode, s as 'time' | 'contest', resolvedCurrent, fp)))
    const rel = runs.filter((r) => r.status === 'finished' && fingerprints.has(r.fingerprint))
    const times = rel.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = rel.filter((r) => r.score !== undefined).map((r) => r.score as number)
    return {
      time: times.length ? Math.min(...times) : null,
      score: scores.length ? Math.max(...scores) : null,
      count: rel.length,
    }
  }, [runs, currentWorld, resolvedCurrent])

  const stats = React.useMemo(() => summaryStats(currentWorld.mode, resolvedCurrent), [currentWorld.mode, resolvedCurrent])
  const primaryStats = stats.slice(0, 4)

  const netLabel = net.room
    ? `房间 ${net.room.code} · ${net.room.players.length} 人`
    : net.connected ? '联机在线' : '局域网联机'

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-[#08090c] text-white">
      <MazeBackdrop
        wallColor={resolvedCurrent.wallColor}
        floorColor={resolvedCurrent.floorColor}
        skyColor={resolvedCurrent.skyColor}
        speed={ui.backgroundSpeed}
        direction={ui.backgroundDirection}
        paused={ui.backgroundPaused}
        zoom={ui.backgroundZoom}
      />

      <div className="relative z-10 flex h-dvh flex-col">
        {/* 顶栏：手机上只留两个 44 命中区的入口，文字导航交给 md+ */}
        <header className="safe-top flex h-14 shrink-0 items-center gap-1 px-3 sm:px-6 lg:h-16 lg:px-10">
          <button type="button" onClick={() => push({ name: 'home' })} className="tap flex h-11 items-center gap-2.5 rounded-xl pr-2 pl-1.5 outline-none">
            <span className="grid size-8 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white shadow-inner backdrop-blur">
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16v16H4z" opacity=".35" />
                <path d="M8 4v8h4V8h4v6h4" />
                <path d="M4 16h4" />
              </svg>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-tight">迷宫世界</span>
              <span className="mt-1 hidden font-mono text-[9px] tracking-[0.24em] text-white/40 sm:block">MAZE / WORLDS</span>
            </span>
          </button>

          <nav className="ml-4 hidden items-center gap-1 md:flex">
            {[
              { label: '进入世界', onClick: () => push({ name: 'play' }) },
              { label: '世界管理', onClick: () => push({ name: 'worlds' }) },
              { label: '历史记录', onClick: () => push({ name: 'records' }) },
              { label: '设置', onClick: () => push({ name: 'settings' }) },
            ].map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className="tap rounded-full px-3.5 py-1.5 text-[13px] text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-0.5">
            {/* 手机：只留图标，避免把「局域网联机」挤成两行 */}
            <button
              type="button"
              onClick={() => push({ name: 'play', opts: { openMultiplayer: true } })}
              aria-label={netLabel}
              className="tap press grid size-11 place-items-center rounded-full text-white/75 active:bg-white/10 md:hidden"
            >
              <span className="relative grid place-items-center">
                {net.room || net.connected
                  ? <span className="size-2 rounded-full bg-emerald-400 shadow-[0_0_0_3px_rgba(52,211,153,0.18)]" />
                  : <WifiOff className="size-[19px] opacity-70" />}
              </span>
            </button>
            <Button
              type="button"
              variant="ghost"
              onClick={() => push({ name: 'play', opts: { openMultiplayer: true } })}
              className="glass tap hidden h-9 items-center gap-2 rounded-full border border-white/10 px-3 text-[12px] text-white/75 md:inline-flex"
            >
              {net.room ? (
                <>
                  <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-70" /><span className="relative inline-flex size-1.5 rounded-full bg-emerald-400" /></span>
                  <span className="max-w-[110px] truncate">{netLabel}</span>
                </>
              ) : net.connected ? (
                <><span className="size-1.5 rounded-full bg-emerald-400" /><span>联机在线</span></>
              ) : (
                <><WifiOff className="size-3.5 opacity-60" /><span>局域网联机</span></>
              )}
            </Button>
            <button
              type="button"
              onClick={() => push({ name: 'settings' })}
              aria-label="设置"
              className="tap press grid size-11 place-items-center rounded-full text-white/65 active:bg-white/10"
            >
              <Settings2 className="size-[19px]" />
            </button>
          </div>
        </header>

        <main className="scrollbar-none min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {/* 手机：单列 hero → 世界卡 → 两个入口；桌面：两栏，卡片跨两行 */}
          <div className="mx-auto flex min-h-full w-full max-w-[1360px] flex-col gap-4 px-4 pt-2 pb-8 sm:px-7 lg:grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,430px)] lg:grid-rows-[auto_auto] lg:items-center lg:gap-x-14 lg:gap-y-6 lg:px-12 lg:pt-0 lg:pb-20">
            {/* Hero：手机压到两行，桌面保留原来的气势 */}
            <section className="min-w-0 lg:col-start-1 lg:row-start-1 lg:self-end">
              <div className="animate-fade-up inline-flex items-center gap-2.5">
                <span className="h-px w-7 bg-[#f2a65a]/80" />
                <span className="font-mono text-[10px] tracking-[0.2em] text-[#f2a65a]/95">3D 第一人称迷宫 · 9 种玩法</span>
              </div>

              <h1 className="animate-fade-up delay-1 font-display-cn mt-3 text-[28px] leading-[1.18] text-balance sm:text-[clamp(2.6rem,6vw,3.4rem)] lg:mt-4 lg:text-[clamp(3.4rem,4.6vw,4.6rem)] lg:leading-[1.04]">
                走进回廊，
                <span className="text-white/92">找到出口</span>
                <span className="ml-1.5 inline-block size-[0.16em] rounded-full bg-[#f2a65a] align-baseline" />
              </h1>

              <p className="animate-fade-up delay-2 mt-3 hidden max-w-[33rem] text-[15px] leading-[1.8] text-white/55 sm:block">
                九种玩法、可自由拆装的规则，以及随时可以推翻重来的世界配置——每一面墙，都由你定义。
              </p>
            </section>

            {/* 当前世界 + 主操作 */}
            <aside className="animate-fade-up delay-2 min-w-0 lg:col-start-2 lg:row-span-2 lg:row-start-1 lg:self-center">
              <div className="glass-strong relative overflow-hidden rounded-2xl border border-white/12 p-4 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] sm:p-5">
                <div
                  className="pointer-events-none absolute -top-24 -right-16 size-56 rounded-full opacity-25 blur-3xl"
                  style={{ background: `radial-gradient(circle, ${mode.accent}, transparent 68%)` }}
                />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.16em] text-white/45">
                    <span className="size-1.5 rounded-full bg-[#f2a65a]" />
                    当前世界
                  </div>
                  <button
                    type="button"
                    onClick={() => push({ name: 'world-edit', worldId: currentWorld.id })}
                    aria-label="编辑当前世界"
                    className="press -mr-1.5 grid size-11 place-items-center rounded-full text-white/50 active:bg-white/10"
                  >
                    <Edit3 className="size-4" />
                  </button>
                </div>

                <div className="relative mt-3 flex items-start gap-3">
                  <WorldIconTile icon={currentWorld.icon} accent={mode.accent} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <h2 className="truncate text-[21px] leading-tight font-semibold">{currentWorld.name}</h2>
                      <ModeBadge mode={currentWorld.mode} />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[13px] leading-relaxed text-white/50">{currentWorld.description}</p>
                  </div>
                </div>

                <div className="relative mt-3.5 flex gap-2">
                  {primaryStats.slice(0, 2).map((s) => (
                    <div key={s.label} className="min-w-0 flex-1 rounded-xl border border-white/[0.07] bg-white/[0.035] px-3 py-2">
                      <div className="text-[11px] text-white/40">{s.label}</div>
                      <div className="mt-0.5 truncate text-[13px] font-medium text-white/90 tabular">{s.value}</div>
                    </div>
                  ))}
                </div>
                {primaryStats.length > 2 && (
                  <div className="relative mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 px-0.5 text-[11.5px] text-white/40">
                    {primaryStats.slice(2).map((s) => (
                      <span key={s.label} className="tabular">
                        {s.label} <span className="text-white/65">{s.value}</span>
                      </span>
                    ))}
                  </div>
                )}

                <div className="relative mt-2 flex items-center gap-2.5 rounded-xl border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
                  <Trophy className="size-4 shrink-0 text-[#f2a65a]/85" />
                  {best.time !== null ? (
                    <>
                      <div className="min-w-0 flex-1">
                        <div className="text-[11px] text-white/40">本项目最佳</div>
                        <div className="text-[15px] leading-tight font-semibold tabular">
                          {formatTime(best.time)}
                          {best.score !== null && <span className="ml-2 text-[12px] font-normal text-white/50">{best.score.toLocaleString()} 分</span>}
                        </div>
                      </div>
                    </>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] text-white/70">还没有计时纪录</div>
                      <div className="mt-0.5 text-[11.5px] text-white/40">竞速或竞赛模式下完成一局即归档</div>
                    </div>
                  )}
                </div>

                {/* 主操作：整个页面上唯一的实心按钮，56 高 */}
                <button
                  type="button"
                  onClick={() => push({ name: 'play' })}
                  className="press relative mt-3.5 flex h-14 w-full items-center gap-3 overflow-hidden rounded-xl bg-[#f4f1ea] px-3.5 text-left text-[#111216] shadow-[0_18px_44px_-18px_rgba(255,235,205,0.5)]"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#111216] text-[#f4f1ea]">
                    <Play className="size-4 translate-x-px fill-current" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-tight font-semibold">进入世界</span>
                    <span className="mt-0.5 block truncate text-[11.5px] text-black/55">
                      {currentWorld.name} · {mode.name} · {resolvedCurrent.width}×{resolvedCurrent.height}
                    </span>
                  </span>
                  <ArrowRight className="size-[18px] shrink-0 text-black/45" />
                </button>

                <div className="relative mt-2.5 flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-[11px] text-white/35">
                    {[resolvedCurrent.wallColor, resolvedCurrent.floorColor, resolvedCurrent.skyColor].map((c, i) => (
                      <span key={i} className="size-2.5 rounded-full border border-white/20" style={{ background: c }} />
                    ))}
                    <span className="ml-1 tabular">{best.count > 0 ? `${best.count} 次有效记录` : '尚无记录'}</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="press -mr-2 inline-flex h-11 items-center gap-1 rounded-full px-2.5 text-[12px] text-white/60 active:bg-white/10"
                  >
                    <Library className="size-3.5" />更换世界
                    <ChevronDown className="size-3.5 opacity-60" />
                  </button>
                </div>
              </div>
            </aside>

            {/* 次级入口：手机上只要两个，联机已经在顶栏 */}
            <div className="animate-fade-up delay-3 flex gap-2 lg:col-start-1 lg:row-start-2 lg:self-start">
              <button
                type="button"
                onClick={() => push({ name: 'worlds' })}
                className="glass press flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 text-[13.5px] font-medium text-white/85 active:bg-white/10"
              >
                <Layers className="size-[17px] opacity-70" />世界管理
              </button>
              <button
                type="button"
                onClick={() => push({ name: 'records' })}
                className="glass press flex h-12 flex-1 items-center justify-center gap-2 rounded-xl border border-white/12 text-[13.5px] font-medium text-white/85 active:bg-white/10"
              >
                <History className="size-[17px] opacity-70" />历史记录
              </button>
            </div>
          </div>
        </main>

        {/* 桌面端底部：背景控制移出手机首屏，桌面仍可调 */}
        <div className="pointer-events-none absolute bottom-6 left-10 z-20 hidden lg:block">
          <BackgroundControls ui={ui} updateUi={updateUi} className="pointer-events-auto" />
        </div>
        <div className="pointer-events-none absolute right-10 bottom-6 z-20 hidden items-center gap-2 font-mono text-[10px] tracking-[0.18em] text-white/30 lg:flex">
          <span>09 MODES</span><span className="text-white/15">/</span><span>∞ WORLDS</span>
        </div>
      </div>

      {/* 世界切换器 */}
      <Sheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="切换当前世界"
        description="选中的世界会成为主界面背景与「进入世界」的默认起点。"
        side="auto"
      >
        <div className="scrollbar-thin min-h-0 flex-1 overflow-y-auto p-3">
          <div className="space-y-1.5">
            {worlds.map((w) => {
              const active = w.id === currentWorld.id
              return (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => { setCurrentWorldId(w.id); setPickerOpen(false) }}
                  className={cn(
                    'flex min-h-14 w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors',
                    active ? 'border-foreground/25 bg-accent/60' : 'border-transparent hover:bg-accent/40',
                  )}
                >
                  <WorldIconTile icon={w.icon} accent={MODES[w.mode].accent} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-medium">{w.name}</span>
                      <ModeBadge mode={w.mode} />
                    </span>
                    <span className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{w.description}</span>
                  </span>
                  {active && <Check className="size-4 shrink-0 text-[#f2a65a]" />}
                </button>
              )
            })}
          </div>
        </div>
        <div className="flex items-center gap-2 border-t p-3">
          <Button variant="outline" className="h-11 flex-1" onClick={() => { setPickerOpen(false); push({ name: 'worlds' }) }}>
            <SlidersHorizontal className="size-4" />管理全部世界
          </Button>
          <Button className="h-11 flex-1" onClick={() => { setPickerOpen(false); push({ name: 'world-edit', mode: 'basic' }) }}>
            <Plus className="size-4" />新建世界
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
