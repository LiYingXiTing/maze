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
  const { currentWorld, resolvedCurrent, worlds, runs, setCurrentWorldId, push } = app
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const mode = MODES[currentWorld.mode]

  const best = React.useMemo(() => {
    const fp = pluginFingerprint(currentWorld.plugins)
    const fps = new Set(['time', 'contest'].map((s) => fingerprintConfig(currentWorld.mode, s as 'time' | 'contest', resolvedCurrent, fp)))
    const rel = runs.filter((r) => r.status === 'finished' && fps.has(r.fingerprint))
    const times = rel.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = rel.filter((r) => r.score !== undefined).map((r) => r.score as number)
    return { time: times.length ? Math.min(...times) : null, score: scores.length ? Math.max(...scores) : null, count: rel.length }
  }, [runs, currentWorld, resolvedCurrent])

  const stats = React.useMemo(() => summaryStats(currentWorld.mode, resolvedCurrent), [currentWorld.mode, resolvedCurrent])
  const netLabel = net.room ? `房间 ${net.room.code}` : net.connected ? '联机在线' : '局域网'

  const entries = [
    { key: 'worlds', icon: Layers, label: '世界', meta: `${worlds.length} 个世界`, onClick: () => push({ name: 'worlds' }) },
    { key: 'records', icon: History, label: '记录', meta: best.count ? `${best.count} 次完赛` : '尚无记录', onClick: () => push({ name: 'records' }) },
    { key: 'net', icon: net.connected || net.room ? Wifi : WifiOff, label: '联机', meta: netLabel, onClick: () => push({ name: 'play', opts: { openMultiplayer: true } }) },
    { key: 'settings', icon: Settings2, label: '设置', meta: '配置 · 手感', onClick: () => push({ name: 'settings' }) },
  ]

  return (
    <div className="relative h-dvh w-full overflow-hidden bg-background text-foreground">
      <MazeBackdrop
        wallColor={resolvedCurrent.wallColor}
        floorColor={resolvedCurrent.floorColor}
        skyColor={resolvedCurrent.skyColor}
        speed={app.ui.backgroundSpeed}
        direction={app.ui.backgroundDirection}
        paused={app.ui.backgroundPaused}
        zoom={app.ui.backgroundZoom}
      />
      {/* 左侧压暗：文字与迷宫拉开，右边留出瞭望的空档 */}
      {/* 只在文字一侧铺一层薄雾，右下留给迷宫本身 */}
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(to_top,rgba(6,7,10,0.78)_0%,rgba(6,7,10,0.5)_30%,rgba(6,7,10,0.12)_52%,rgba(6,7,10,0)_70%)] wide:bg-[linear-gradient(100deg,rgba(6,7,10,0.45)_0%,rgba(6,7,10,0.18)_40%,rgba(6,7,10,0)_64%)]" />

      <div className="relative z-10 flex h-dvh flex-col">
        {/* 顶栏：一枚砖块、一行状态，没有胶囊 */}
        <header className="safe-top flex h-13 shrink-0 items-center gap-3 px-4 wide:h-12 wide:px-6">
          <div className="flex items-center gap-2.5">
            <span className="grid size-7 place-items-center border border-foreground/20">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="square">
                <path d="M4 4h16v16H4z" opacity=".3" />
                <path d="M8 4v8h4V8h4v6h4M4 16h4" />
              </svg>
            </span>
            <div className="leading-none">
              <div className="text-[13px] font-semibold tracking-[0.02em]">迷宫世界</div>
              <div className="cap mt-1">Maze · Worlds</div>
            </div>
          </div>
          <div className="ml-auto flex items-center gap-1">
            <span className={cn('mono mr-1 hidden items-center gap-1.5 text-[10px] tracking-[0.16em] uppercase sm:flex', net.connected || net.room ? 'text-[var(--jade)]' : 'text-muted-foreground')}>
              <span className={cn('size-1.5 rounded-full', net.connected || net.room ? 'bg-[var(--jade)]' : 'bg-muted-foreground/50')} />
              {netLabel}
            </span>
            <button
              type="button"
              onClick={() => push({ name: 'settings' })}
              aria-label="设置"
              className="press grid size-11 place-items-center rounded-[3px] text-muted-foreground active:bg-accent"
            >
              <Settings2 className="size-[18px]" />
            </button>
          </div>
        </header>

        <main className="flex min-h-0 flex-1 flex-col wide:flex-row">
          {/* 左：当前世界与唯一的主操作 */}
          <section className="relative isolate flex min-h-0 flex-1 flex-col justify-end px-4 pb-5 wide:justify-center wide:px-8 wide:pb-0">
            <div className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(125%_70%_at_0%_96%,rgba(6,7,10,0.88),rgba(6,7,10,0.38)_56%,rgba(6,7,10,0)_80%)] wide:bg-[radial-gradient(92%_88%_at_-6%_50%,rgba(6,7,10,0.86),rgba(6,7,10,0.45)_52%,rgba(6,7,10,0)_78%)]" />
            <div className="animate-fade-up flex items-center gap-2.5">
              <span className="h-px w-6 bg-[var(--ember)]" />
              <span className="mono text-[10px] tracking-[0.2em] text-[var(--ember)] uppercase">
                {mode.en} · {mode.depth}
              </span>
            </div>

            <button
              type="button"
              onClick={() => push({ name: 'play' })}
              className="group mt-1.5 flex max-w-full items-center gap-3 text-left"
              aria-label={`进入世界 ${currentWorld.name}`}
            >
              <h1 className="font-display-cn max-w-[19ch] truncate text-[clamp(1.75rem,7vw,2.4rem)] leading-[1.08] wide:text-[clamp(2rem,3.2vw,2.6rem)]">
                {currentWorld.name}
              </h1>
              <ArrowRight className="mt-1 size-5 shrink-0 text-foreground/25 transition-transform group-active:translate-x-1" />
            </button>

            <p className="mt-1.5 hidden max-w-[34ch] text-[13px] leading-relaxed text-foreground/55 sm:block">
              {currentWorld.description}
            </p>

            <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[12px] text-foreground/60">
              <ModeBadge mode={currentWorld.mode} />
              {stats.slice(0, 3).map((s) => (
                <span key={s.label} className="tabular">
                  <span className="text-foreground/35">{s.label}</span> {s.value}
                </span>
              ))}
              <span className="tabular text-foreground/40">
                {best.time !== null ? `最佳 ${formatTime(best.time)}` : '未计时'}
              </span>
            </div>

            <div className="mt-4 flex items-center gap-2">
              <button
                type="button"
                onClick={() => push({ name: 'play' })}
                className="press flex h-12 flex-1 items-center gap-3 border border-primary bg-primary px-4 text-left text-primary-foreground wide:h-14 wide:max-w-[300px]"
              >
                <Play className="size-4 shrink-0 fill-current" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[15px] leading-none font-semibold">走进去</span>
                  <span className="mono mt-1 block truncate text-[10px] tracking-[0.12em] uppercase opacity-55">
                    {resolvedCurrent.width}×{resolvedCurrent.height} · {mode.en}
                  </span>
                </span>
                <ArrowRight className="size-4 shrink-0 opacity-55" />
              </button>
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                className="press flex h-12 shrink-0 items-center gap-2 border border-foreground/15 px-3.5 text-[13px] text-foreground/75 active:bg-accent wide:h-14"
              >
                <Library className="size-4 opacity-70" />
                <span className="hidden sm:inline">换世界</span>
              </button>
            </div>

            {/* 配色就是世界的一部分：三个色块 */}
            <div className="mt-3 flex items-center gap-2 text-[11px] text-foreground/35">
              <span className="flex items-center gap-1">
                {[resolvedCurrent.wallColor, resolvedCurrent.floorColor, resolvedCurrent.skyColor].map((c) => (
                  <span key={c} className="size-2.5 border border-foreground/15" style={{ background: c }} />
                ))}
              </span>
              <span className="mono tracking-[0.14em] uppercase">
                {app.worlds.length} worlds / 9 modes
              </span>
            </div>
          </section>

          {/* 右：四条入口。横屏是竖排导轨，竖屏变成 2×2 */}
          <nav className="grid shrink-0 grid-cols-2 gap-px border-t border-foreground/10 bg-foreground/[0.04] wide:w-[268px] wide:grid-cols-1 wide:border-t-0 wide:border-l">
            {entries.map((e) => (
              <button
                key={e.key}
                type="button"
                onClick={e.onClick}
                className="press flex min-h-14 items-center gap-3 bg-[#08090c]/92 px-4 text-left active:bg-accent wide:min-h-0 wide:flex-1 wide:bg-[#08090c]/88 wide:px-5 wide:backdrop-blur-md"
              >
                <e.icon className="size-[18px] shrink-0 text-foreground/45" />
                <span className="min-w-0 flex-1">
                  <span className="block text-[14px] leading-tight font-medium">{e.label}</span>
                  <span className="mt-1 block truncate text-[11px] text-muted-foreground">{e.meta}</span>
                </span>
                <ChevronRight className="size-4 shrink-0 text-foreground/20" />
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
                  'press flex min-h-16 w-full items-center gap-3 border-b border-border/60 px-2.5 py-2 text-left last:border-b-0',
                  active ? 'bg-accent/50' : 'active:bg-accent/40',
                )}
              >
                <span className="grid size-9 shrink-0 place-items-center border border-border text-foreground/70">
                  <WorldGlyph icon={w.icon} className="size-4" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[14px] font-medium">{w.name}</span>
                    <ModeBadge mode={w.mode} />
                  </span>
                  <span className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{w.description}</span>
                </span>
                {active && <Check className="size-4 shrink-0 text-[var(--ember)]" />}
              </button>
            )
          })}
        </div>
        <div className="flex items-center gap-2 border-t border-border p-2.5">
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
