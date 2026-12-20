import * as React from 'react'
import {
  ArrowRight, Check, ChevronRight, History, Layers, Library, Play,
  Settings2, Wifi, WifiOff,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet } from '@/lib/net'
import { MODES, fingerprintConfig, summaryStats } from '@/lib/config'
import { formatTime, cn } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { MazeBackdrop } from '@/components/Backdrop'
import { ModeBadge } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/overlay'
import { WorldGlyph } from '@/components/icons'

export function HomeScreen() {
  const app = useApp()
  const net = useNet()
  const { currentWorld, currentConfig, worlds, runs, setCurrentWorldId, push } = app
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const mode = MODES[currentWorld.mode]

  const best = React.useMemo(() => {
    const fp = pluginFingerprint(currentWorld.plugins)
    const fps = new Set(['time', 'contest'].map((s) => fingerprintConfig(currentWorld.mode, s as 'time' | 'contest', currentConfig, fp)))
    const rel = runs.filter((r) => r.status === 'finished' && fps.has(r.fingerprint))
    const times = rel.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = rel.filter((r) => r.score !== undefined).map((r) => r.score as number)
    return { time: times.length ? Math.min(...times) : null, score: scores.length ? Math.max(...scores) : null, count: rel.length }
  }, [runs, currentWorld, currentConfig])

  const stats = React.useMemo(() => summaryStats(currentWorld.mode, currentConfig), [currentWorld.mode, currentConfig])
  const netLabel = net.room ? `房间 ${net.room.code}` : net.connected ? '联机在线' : '局域网'

  const entries = [
    { key: 'worlds', icon: Layers, label: '世界', meta: `${worlds.length} 个世界`, onClick: () => push({ name: 'worlds' }) },
    { key: 'records', icon: History, label: '记录', meta: best.count ? `${best.count} 次完赛` : '尚无记录', onClick: () => push({ name: 'records' }) },
    { key: 'net', icon: net.connected || net.room ? Wifi : WifiOff, label: '联机', meta: netLabel, onClick: () => push({ name: 'play', opts: { openMultiplayer: true } }) },
    { key: 'settings', icon: Settings2, label: '设置', meta: '主题 · 配置 · 手感', onClick: () => push({ name: 'settings' }) },
  ]

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <MazeBackdrop
        wallColor={currentConfig.wallColor}
        floorColor={currentConfig.floorColor}
        skyColor={currentConfig.skyColor}
        speed={app.ui.backgroundSpeed}
        direction={app.ui.backgroundDirection}
        paused={app.ui.backgroundPaused}
        zoom={app.ui.backgroundZoom}
      />
      {/* 跟随主题的柔和遮罩：只把文字区托起来，右侧留出瞭望的空档 */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,color-mix(in_oklab,var(--background)_88%,transparent)_0%,color-mix(in_oklab,var(--background)_55%,transparent)_30%,color-mix(in_oklab,var(--background)_12%,transparent)_54%,transparent_72%)] wide:bg-[linear-gradient(100deg,color-mix(in_oklab,var(--background)_70%,transparent)_0%,color-mix(in_oklab,var(--background)_28%,transparent)_44%,transparent_68%)]" />

      <div className="relative z-10 flex h-dvh flex-col">
        {/* 顶栏：磨砂条 + 一枚品牌砖块 */}
        <header className="safe-top flex h-14 shrink-0 items-center gap-3 border-b border-border/60 bg-background/75 px-4 backdrop-blur-xl wide:h-12 wide:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-8 place-items-center rounded-lg bg-primary text-primary-foreground">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square">
                <path d="M4 4h16v16H4z" opacity=".3" />
                <path d="M8 4v8h4V8h4v6h4M4 16h4" />
              </svg>
            </span>
            <div className="leading-none">
              <div className="text-[14px] font-semibold tracking-tight">迷宫世界</div>
              <div className="mono mt-1 text-[9px] tracking-[0.16em] text-muted-foreground uppercase">Maze · Worlds</div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <span className={cn('mono mr-1 hidden items-center gap-1.5 text-[10px] tracking-[0.12em] uppercase sm:flex', net.connected || net.room ? 'text-success' : 'text-muted-foreground')}>
              <span className={cn('size-1.5 rounded-full', net.connected || net.room ? 'bg-success' : 'bg-muted-foreground/50')} />
              {netLabel}
            </span>
            <button
              type="button"
              onClick={() => push({ name: 'settings' })}
              aria-label="设置"
              className="press grid size-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:bg-accent"
            >
              <Settings2 className="size-[18px]" />
            </button>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col wide:flex-row">
          {/* 左：当前世界与唯一的主操作（卡片浮在迷宫背景上） */}
          <section className="relative isolate flex min-h-0 flex-1 flex-col justify-end px-3 pt-3 pb-3 wide:justify-center wide:px-6 wide:pb-0">
            <div className="animate-fade-up rounded-2xl bg-card/85 p-4 shadow-sm ring-1 ring-foreground/10 backdrop-blur-xl sm:p-5 wide:max-w-[460px]">
              <div className="flex items-center gap-2.5">
                <span className="h-[3px] w-5 rounded-full bg-brand" />
                <span className="mode-ink mono text-[10px] font-medium tracking-[0.14em] uppercase" style={{ ['--mode-accent' as string]: mode.accent }}>
                  {mode.en} · {mode.depth}
                </span>
              </div>

              <button
                type="button"
                onClick={() => push({ name: 'play' })}
                className="group mt-2 flex max-w-full items-center gap-3 text-left"
                aria-label={`进入世界 ${currentWorld.name}`}
              >
                <h1 className="font-display-cn max-w-[19ch] truncate text-[clamp(1.75rem,7vw,2.4rem)] leading-[1.08] wide:text-[clamp(2rem,3.2vw,2.6rem)]">
                  {currentWorld.name}
                </h1>
                <ArrowRight className="mt-1 size-5 shrink-0 text-muted-foreground/60 transition-transform group-active:translate-x-1" />
              </button>

              <p className="mt-2 hidden max-w-[34ch] text-[13px] leading-relaxed text-muted-foreground sm:block">
                {currentWorld.description}
              </p>

              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-muted-foreground">
                <ModeBadge mode={currentWorld.mode} />
                {stats.slice(0, 3).map((s) => (
                  <span key={s.label} className="tabular">
                    <span className="text-muted-foreground/70">{s.label}</span> <span className="text-foreground/85">{s.value}</span>
                  </span>
                ))}
                <span className="tabular">
                  {best.time !== null ? `最佳 ${formatTime(best.time)}` : '未计时'}
                </span>
              </div>

              <div className="mt-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => push({ name: 'play' })}
                  className="press flex h-12 flex-1 items-center gap-3 rounded-lg bg-primary px-4 text-left text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 active:bg-primary/80 wide:h-12 wide:max-w-[300px]"
                >
                  <Play className="size-4 shrink-0 fill-current" />
                  <span className="min-w-0 flex-1">
                    <span className="block text-[15px] leading-none font-semibold">走进去</span>
                    <span className="mono mt-1 block truncate text-[10px] tracking-[0.1em] uppercase opacity-65">
                      {currentConfig.width}×{currentConfig.height} · {mode.en}
                    </span>
                  </span>
                  <ArrowRight className="size-4 shrink-0 opacity-65" />
                </button>
                <button
                  type="button"
                  onClick={() => setPickerOpen(true)}
                  className="press flex h-12 shrink-0 items-center gap-2 rounded-lg border border-border bg-background/60 px-3.5 text-[13px] font-medium text-foreground transition-colors hover:bg-muted active:bg-accent dark:border-input dark:bg-input/30"
                >
                  <Library className="size-4 text-muted-foreground" />
                  <span className="hidden sm:inline">换世界</span>
                </button>
              </div>

              {/* 配色就是世界的一部分：三个色块 */}
              <div className="mt-3 flex items-center gap-2 text-[11px] text-muted-foreground">
                <span className="flex items-center gap-1">
                  {[currentConfig.wallColor, currentConfig.floorColor, currentConfig.skyColor].map((c) => (
                    <span key={c} className="size-3 rounded-full border border-border" style={{ background: c }} />
                  ))}
                </span>
                <span className="mono tracking-[0.1em] uppercase">
                  {app.worlds.length} worlds / 9 modes
                </span>
              </div>
            </div>
          </section>

          {/* 右：四条入口。横屏是竖排导轨，竖屏变成 2×2 */}
          <nav className="grid shrink-0 auto-rows-fr grid-cols-2 gap-2 border-t border-border/60 bg-background/75 p-2.5 backdrop-blur-xl wide:w-[276px] wide:grid-cols-1 wide:border-t-0 wide:border-l wide:p-3">
            {entries.map((e) => (
              <button
                key={e.key}
                type="button"
                onClick={e.onClick}
                className="press flex min-h-14 items-center gap-3 rounded-xl bg-card/85 px-3.5 py-3 text-left ring-1 ring-foreground/10 transition-colors active:bg-accent wide:min-h-0 wide:px-4"
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted/70 text-muted-foreground">
                  <e.icon className="size-[18px]" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] leading-tight font-medium">{e.label}</span>
                  <span className="mt-0.5 block truncate text-[11px] text-muted-foreground">{e.meta}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-muted-foreground/50" />
              </button>
            ))}
          </nav>
        </main>
      </div>

      {/* 换世界 */}
      <Sheet
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        title="换一个世界"
        description="世界自带全部配置；选中它会连带改变主界面的背景。"
      >
        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto p-2">
          {worlds.map((w) => {
            const active = w.id === currentWorld.id
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => { setCurrentWorldId(w.id); setPickerOpen(false) }}
                className={cn(
                  'press flex min-h-16 w-full items-center gap-3 rounded-xl border-b border-border/60 px-2.5 py-2 text-left last:border-b-0',
                  active ? 'bg-accent/70' : 'active:bg-accent/50',
                )}
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-lg border border-border bg-muted/50 text-foreground/70">
                  <WorldGlyph icon={w.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-medium">{w.name}</span>
                    <ModeBadge mode={w.mode} />
                  </span>
                  <span className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{w.description}</span>
                </span>
                {active && <Check className="size-4 shrink-0 text-brand" />}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-3">
          <Button variant="outline" className="flex-1" onClick={() => { setPickerOpen(false); push({ name: 'worlds' }) }}>
            管理全部
          </Button>
          <Button className="flex-1" onClick={() => { setPickerOpen(false); push({ name: 'world-edit', mode: 'basic' }) }}>
            新建世界
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
