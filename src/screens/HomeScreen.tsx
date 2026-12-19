import * as React from 'react'
import {
  ArrowRight, ArrowUpRight, Check, ChevronDown, Clock3, Edit3, History, Layers, Minus, Pause, Play, Plus,
  RotateCcw, RotateCw, Settings2, SlidersHorizontal, Trophy, Users, Wifi, WifiOff, ZoomIn, Library, Sparkles,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet } from '@/lib/net'
import { MODES, fingerprintConfig, summaryStats } from '@/lib/config'
import { formatTime, cn } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { MazeBackdrop } from '@/components/Backdrop'
import { ModeBadge, WorldIconTile } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Slider } from '@/components/ui/slider'
import { Sheet } from '@/components/ui/overlay'

function BackgroundControls({ ui, updateUi, className }: { ui: ReturnType<typeof useApp>['ui']; updateUi: ReturnType<typeof useApp>['updateUi']; className?: string }) {
  const zoomSteps = [0.85, 0.95, 1, 1.12, 1.26, 1.42]
  const cycleZoom = () => {
    const i = zoomSteps.findIndex((z) => Math.abs(z - ui.backgroundZoom) < 0.02)
    updateUi({ backgroundZoom: zoomSteps[(i + 1 + zoomSteps.length) % zoomSteps.length] })
  }
  return (
    <div className={cn('glass flex items-center gap-2 rounded-2xl border border-white/10 px-3 py-2 text-white/80 shadow-xl sm:rounded-full', className)}>
      <div className="flex items-center gap-2">
        <RotateCw className="size-3.5 shrink-0 text-white/45" />
        <span className="hidden text-[11px] whitespace-nowrap text-white/50 sm:inline">背景转速</span>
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
        className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        title="切换旋转方向"
      >
        {ui.backgroundDirection === 1 ? <RotateCw className="size-3.5" /> : <RotateCcw className="size-3.5" />}
        {ui.backgroundDirection === 1 ? '顺时针' : '逆时针'}
      </button>
      <button
        type="button"
        onClick={cycleZoom}
        className="inline-flex h-7 items-center gap-1 rounded-full px-2 text-[11px] text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        title="切换背景缩放"
      >
        <ZoomIn className="size-3.5" />
        {Math.round(ui.backgroundZoom * 100)}%
      </button>
      <button
        type="button"
        onClick={() => updateUi({ backgroundPaused: !ui.backgroundPaused })}
        className="inline-flex size-7 items-center justify-center rounded-full text-white/70 transition-colors hover:bg-white/10 hover:text-white"
        aria-label={ui.backgroundPaused ? '继续旋转' : '暂停旋转'}
        title={ui.backgroundPaused ? '继续旋转' : '暂停旋转'}
      >
        {ui.backgroundPaused ? <Play className="size-3.5 fill-current" /> : <Pause className="size-3.5" />}
      </button>
    </div>
  )
}

export function HomeScreen() {
  const app = useApp()
  const net = useNet()
  const { currentWorld, resolvedCurrent, worlds, runs, ui, updateUi, setCurrentWorldId, push, startGame } = app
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
  const extraStats = stats.slice(4, 7)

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
        {/* 顶栏 */}
        <header className="safe-top flex h-14 shrink-0 items-center justify-between gap-3 px-4 sm:px-6 lg:h-16 lg:px-10">
          <button type="button" onClick={() => push({ name: 'home' })} className="group flex items-center gap-2.5 outline-none">
            <span className="grid size-8 place-items-center rounded-lg border border-white/15 bg-white/[0.06] text-white shadow-inner backdrop-blur">
              <svg viewBox="0 0 24 24" className="size-[18px]" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 4h16v16H4z" opacity=".35" />
                <path d="M8 4v8h4V8h4v6h4" />
                <path d="M4 16h4" />
              </svg>
            </span>
            <span className="flex flex-col leading-none">
              <span className="text-[15px] font-semibold tracking-tight">迷宫世界</span>
              <span className="mt-1 font-mono text-[9px] tracking-[0.24em] text-white/40">MAZE / WORLDS</span>
            </span>
          </button>

          <nav className="hidden items-center gap-1 md:flex">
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
                className="rounded-full px-3.5 py-1.5 text-[13px] text-white/60 transition-colors hover:bg-white/[0.07] hover:text-white"
              >
                {item.label}
              </button>
            ))}
          </nav>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => push({ name: 'play', opts: { openMultiplayer: true } })}
              className="glass inline-flex h-8 items-center gap-2 rounded-full border border-white/10 px-3 text-[12px] text-white/75 transition-colors hover:border-white/20 hover:text-white"
            >
              {net.room ? (
                <>
                  <span className="relative flex size-1.5"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-70" /><span className="relative inline-flex size-1.5 rounded-full bg-emerald-400" /></span>
                  <span className="max-w-[110px] truncate">房间 {net.room.code} · {net.room.players.length} 人</span>
                </>
              ) : net.connected ? (
                <><span className="size-1.5 rounded-full bg-emerald-400" /><span>联机在线</span></>
              ) : (
                <><WifiOff className="size-3.5 opacity-60" /><span>局域网联机</span></>
              )}
            </button>
            <Button
              variant="ghost" size="icon"
              className="rounded-full text-white/65 hover:bg-white/10 hover:text-white"
              onClick={() => push({ name: 'settings' })} aria-label="设置"
            >
              <Settings2 className="size-[17px]" />
            </Button>
          </div>
        </header>

        <main className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto flex min-h-full w-full max-w-[1360px] flex-col justify-center px-5 pt-3 pb-8 sm:px-7 lg:grid lg:grid-cols-[minmax(0,1.12fr)_minmax(0,430px)] lg:items-center lg:gap-14 lg:px-12 lg:pt-0 lg:pb-20 xl:gap-20">
            {/* 左侧 Hero */}
            <section className="min-w-0">
              <div className="animate-fade-up inline-flex items-center gap-2.5">
                <span className="h-px w-7 bg-[#f2a65a]/80" />
                <span className="font-mono text-[10px] tracking-[0.22em] text-[#f2a65a]/95 sm:text-[11px]">3D FIRST-PERSON MAZE · 9 MODES</span>
              </div>

              <h1 className="animate-fade-up delay-1 mt-4 text-[clamp(3.15rem,9.4vw,4.1rem)] leading-[1.02] font-semibold tracking-[-0.055em] text-balance sm:text-[clamp(4rem,8vw,5.2rem)] lg:mt-5 lg:text-[clamp(4rem,5.6vw,5.9rem)] lg:leading-[0.98]">
                走进回廊，
                <br />
                <span className="text-white/92">找到出口</span>
                <span className="ml-1 inline-block size-[0.17em] rounded-full bg-[#f2a65a] align-baseline" />
              </h1>

              <p className="animate-fade-up delay-2 mt-5 max-w-[33rem] text-[14px] leading-[1.8] text-white/58 sm:text-[15px]">
                穿行于可以被重新发明的回廊。九种玩法、可自由拆装的规则，以及随时可以推翻重来的世界配置——每一面墙，都由你定义。
              </p>

              <div className="animate-fade-up delay-3 mt-7 flex flex-col gap-3 sm:mt-8">
                <button
                  type="button"
                  onClick={() => push({ name: 'play' })}
                  className="group relative flex h-[58px] w-full max-w-[360px] items-center gap-3 overflow-hidden rounded-xl bg-[#f4f1ea] px-3.5 text-left text-[#111216] shadow-[0_22px_60px_-20px_rgba(255,235,205,0.45)] transition-all duration-200 hover:-translate-y-0.5 hover:bg-white active:translate-y-0"
                >
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[#111216] text-[#f4f1ea]">
                    <Play className="size-4 translate-x-px fill-current" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-tight font-semibold">进入世界</span>
                    <span className="mt-0.5 block truncate text-[11px] text-black/55">
                      {currentWorld.name} · {mode.name} · {resolvedCurrent.width}×{resolvedCurrent.height}
                    </span>
                  </span>
                  <ArrowRight className="size-[18px] shrink-0 text-black/45 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-black" />
                </button>

                <div className="flex w-full max-w-[360px] flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => push({ name: 'worlds' })}
                    className="glass inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-white/12 px-3 text-[13px] font-medium text-white/82 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                  >
                    <Layers className="size-4 opacity-70" />世界管理
                  </button>
                  <button
                    type="button"
                    onClick={() => push({ name: 'records' })}
                    className="glass inline-flex h-10 flex-1 items-center justify-center gap-2 rounded-lg border border-white/12 px-3 text-[13px] font-medium text-white/82 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white"
                  >
                    <History className="size-4 opacity-70" />历史记录
                  </button>
                  <button
                    type="button"
                    onClick={() => push({ name: 'play', opts: { openMultiplayer: true } })}
                    className="glass inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-white/12 px-3 text-[13px] font-medium text-white/82 transition-colors hover:border-white/25 hover:bg-white/[0.09] hover:text-white sm:hidden"
                    aria-label="加入房间"
                  >
                    <Users className="size-4 opacity-70" />联机
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => push({ name: 'play', opts: { openMultiplayer: true } })}
                  className="group mt-0.5 inline-flex w-fit items-center gap-1.5 text-[12px] text-white/45 transition-colors hover:text-white/85"
                >
                  <Users className="size-3.5" />
                  已有邀请码？加入局域网房间
                  <ArrowUpRight className="size-3.5 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5" />
                </button>
              </div>

              {/* 移动端背景控制 */}
              <BackgroundControls ui={ui} updateUi={updateUi} className="mt-7 w-full lg:hidden" />
            </section>

            {/* 右侧当前世界卡片 */}
            <aside className="animate-fade-up delay-3 mt-8 min-w-0 lg:mt-0">
              <div className="glass-strong relative overflow-hidden rounded-2xl border border-white/12 p-4 shadow-[0_30px_80px_-30px_rgba(0,0,0,0.9)] sm:p-5">
                <div
                  className="pointer-events-none absolute -top-24 -right-16 size-56 rounded-full opacity-25 blur-3xl"
                  style={{ background: `radial-gradient(circle, ${mode.accent}, transparent 68%)` }}
                />
                <div className="relative flex items-center justify-between">
                  <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.2em] text-white/45">
                    <span className="size-1.5 rounded-full bg-[#f2a65a]" />
                    当前世界 / CURRENT WORLD
                  </div>
                  <Button
                    variant="ghost" size="icon-sm"
                    className="text-white/50 hover:bg-white/10 hover:text-white"
                    onClick={() => push({ name: 'world-edit', worldId: currentWorld.id })}
                    aria-label="编辑当前世界"
                  >
                    <Edit3 className="size-3.5" />
                  </Button>
                </div>

                <div className="relative mt-4 flex items-start gap-3">
                  <WorldIconTile icon={currentWorld.icon} accent={mode.accent} size="lg" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
                      <h2 className="truncate text-[22px] leading-tight font-semibold tracking-tight">{currentWorld.name}</h2>
                      <ModeBadge mode={currentWorld.mode} />
                    </div>
                    <p className="mt-1.5 line-clamp-2 text-[12.5px] leading-relaxed text-white/50">{currentWorld.description}</p>
                  </div>
                </div>

                <div className="relative mt-4 grid grid-cols-2 gap-2">
                  {primaryStats.map((s) => (
                    <div key={s.label} className="rounded-lg border border-white/[0.07] bg-white/[0.035] px-3 py-2.5">
                      <div className="text-[10px] tracking-wider text-white/38">{s.label}</div>
                      <div className="mt-1 truncate text-[13px] font-medium text-white/90 tabular">{s.value}</div>
                    </div>
                  ))}
                </div>

                {extraStats.length > 0 && (
                  <div className="relative mt-2 flex flex-wrap gap-1.5">
                    {extraStats.map((s) => (
                      <span key={s.label} className="rounded-md border border-white/[0.07] bg-white/[0.025] px-2 py-1 text-[11px] text-white/55">
                        <span className="text-white/35">{s.label}</span> {s.value}
                      </span>
                    ))}
                  </div>
                )}

                <div className="relative mt-3 flex items-center gap-3 rounded-lg border border-white/[0.07] bg-white/[0.03] px-3 py-2.5">
                  <Trophy className="size-4 shrink-0 text-[#f2a65a]/85" />
                  {best.time !== null ? (
                    <div className="flex min-w-0 flex-1 items-center justify-between gap-3">
                      <div className="min-w-0">
                        <div className="text-[10px] text-white/38">最佳用时</div>
                        <div className="text-[15px] leading-tight font-semibold tabular">{formatTime(best.time)}</div>
                      </div>
                      {best.score !== null && (
                        <div className="text-right">
                          <div className="text-[10px] text-white/38">最高分</div>
                          <div className="text-[15px] leading-tight font-semibold tabular">{best.score.toLocaleString()}</div>
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="min-w-0 flex-1">
                      <div className="text-[12px] text-white/70">还没有计时纪录</div>
                      <div className="mt-0.5 text-[10.5px] text-white/38">选择竞速或竞赛模式，成绩会按配置自动归档</div>
                    </div>
                  )}
                </div>

                <div className="relative mt-4 flex items-center gap-2">
                  <Button
                    variant="outline"
                    className="h-9 flex-1 border-white/15 bg-white/[0.04] text-white hover:bg-white/[0.1] hover:text-white dark:bg-white/[0.04]"
                    onClick={() => setPickerOpen(true)}
                  >
                    <Library className="size-4" />更换世界
                    <ChevronDown className="size-3.5 opacity-60" />
                  </Button>
                  <Button
                    className="h-9 flex-1 bg-[#f4f1ea] text-[#111216] hover:bg-white"
                    onClick={() => push({ name: 'play' })}
                  >
                    <Play className="size-3.5 fill-current" />准备进入
                  </Button>
                </div>

                <div className="relative mt-3.5 flex items-center justify-between text-[10.5px] text-white/35">
                  <div className="flex items-center gap-1.5">
                    {[resolvedCurrent.wallColor, resolvedCurrent.floorColor, resolvedCurrent.skyColor].map((c, i) => (
                      <span key={i} className="size-2.5 rounded-full border border-white/20" style={{ background: c }} />
                    ))}
                    <span className="ml-1">世界自包含 · 可导出</span>
                  </div>
                  <span className="tabular">{best.count > 0 ? `${best.count} 次有效记录` : '尚无记录'}</span>
                </div>
              </div>
            </aside>
          </div>
        </main>

        {/* 桌面端底部背景控制 */}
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
                    'flex w-full items-center gap-3 rounded-lg border p-2.5 text-left transition-colors',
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
          <Button variant="outline" className="flex-1" onClick={() => { setPickerOpen(false); push({ name: 'worlds' }) }}>
            <SlidersHorizontal className="size-4" />管理全部世界
          </Button>
          <Button className="flex-1" onClick={() => { setPickerOpen(false); push({ name: 'world-edit', mode: 'basic' }) }}>
            <Plus className="size-4" />新建世界
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
