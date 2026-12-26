import * as React from 'react'
import {
  Activity, CalendarClock, ChevronRight, Clock3, Fingerprint, History, Medal, ScrollText, Timer, Trophy, XCircle, CheckCircle2, Sparkles, Play, Layers, Coffee,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import type { GameRun, ModeId, ScoreLine, SessionMode } from '@/lib/types'
import { MODES, MODE_ORDER, SESSIONS, summaryStats, fingerprintConfig } from '@/lib/config'
import { cn, formatDate, formatTime } from '@/lib/utils'
import { PageShell, SectionTitle, ModeBadge, EmptyState, modeVars } from '@/components/bits'
import { MODE_ICONS } from '@/components/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Sheet } from '@/components/ui/overlay'
import { Select } from '@/components/ui/select'

interface Group {
  fingerprint: string
  runs: GameRun[]
  latest: GameRun
  cfg: GameRun['config']
  mode: ModeId
  sessionMode: SessionMode
  bestTime: number | null
  bestScore: number | null
  finished: number
  failed: number
}

function groupRuns(runs: GameRun[]): Group[] {
  const map = new Map<string, GameRun[]>()
  for (const r of runs) {
    const arr = map.get(r.fingerprint)
    if (arr) arr.push(r)
    else map.set(r.fingerprint, [r])
  }
  const groups: Group[] = []
  for (const [fingerprint, list] of map) {
    const sorted = [...list].sort((a, b) => b.playedAt - a.playedAt)
    const latest = sorted[0]
    const finished = list.filter((r) => r.status === 'finished')
    const times = finished.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = finished.filter((r) => r.score !== undefined).map((r) => r.score as number)
    groups.push({
      fingerprint,
      runs: sorted,
      latest,
      cfg: latest.config,
      mode: latest.mode,
      sessionMode: latest.sessionMode,
      bestTime: times.length ? Math.min(...times) : null,
      bestScore: scores.length ? Math.max(...scores) : null,
      finished: finished.length,
      failed: list.length - finished.length,
    })
  }
  return groups.sort((a, b) => b.latest.playedAt - a.latest.playedAt)
}

function pointsText(p: number) {
  return `${p > 0 ? '+' : p < 0 ? '−' : ''}${Math.abs(p).toLocaleString()}`
}

function ScoreLines({ lines, total }: { lines: ScoreLine[]; total: number }) {
  const kindStyle: Record<NonNullable<ScoreLine['kind']>, string> = {
    base: 'text-foreground',
    bonus: 'text-success',
    penalty: 'text-destructive',
    multiplier: 'text-brand',
    plugin: 'text-violet-600 dark:text-violet-300',
  }
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="grid grid-cols-[1fr_auto] gap-2 border-b bg-muted/35 px-3 py-2 text-[10px] tracking-wider text-muted-foreground">
        <span>计分项</span><span className="text-right">分值</span>
      </div>
      {lines.map((l, i) => (
        <div key={i} className="grid grid-cols-[1fr_auto] items-start gap-2 border-b px-3 py-2 text-[12px] last:border-b-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5 font-medium">
              {l.kind === 'plugin' && <Sparkles className="size-3 text-violet-600 dark:text-violet-300" />}
              {l.label}
              {l.kind === 'penalty' && <Badge variant="destructive" className="h-4 px-1 text-[9px] font-normal">扣分</Badge>}
            </div>
            {l.detail && <div className="mt-0.5 text-[11px] text-muted-foreground">{l.detail}</div>}
          </div>
          <div className={cn('text-right font-medium tabular', kindStyle[l.kind ?? 'base'])}>{pointsText(l.points)}</div>
        </div>
      ))}
      <div className="flex items-center justify-between bg-muted/40 px-3 py-2.5">
        <span className="text-[12px] font-medium">总分</span>
        <span className="text-[18px] font-semibold tabular">{total.toLocaleString()}</span>
      </div>
    </div>
  )
}

function StatChips({ run }: { run: GameRun }) {
  const s = run.stats
  if (!s) return null
  const items: string[] = []
  if (s.beansTotal > 0 || s.beansEaten > 0) items.push(`豆子 ${s.beansEaten}${s.beansTotal ? ` / ${s.beansTotal}` : ''}`)
  if (s.treasure > 0) items.push(`宝物 ${s.treasure}`)
  if (s.miscPickups > 0) items.push(`道具 ${s.miscPickups}`)
  if (s.pickaxeBreaks > 0) items.push(`破墙 ${s.pickaxeBreaks}`)
  if (s.armorLeft > 0) items.push(`剩余护甲 ${s.armorLeft}`)
  if (s.layersCount > 1) items.push(`${s.layersCount} 层`)
  if (s.overlap) items.push(`理智 ${Math.round(s.sanityLeft)}%`)
  if (s.resonances > 0) items.push(`世界切换 ${s.resonances} 次`)
  if ((s.overlapWorldsWon ?? 0) > 0) items.push(`其他世界胜利 ${s.overlapWorldsWon}`)
  if ((s.overlapWorldsLost ?? 0) > 0) items.push(`其他世界失败 ${s.overlapWorldsLost}`)
  if (s.stagesCleared > 0) items.push(`扩建 ${s.stagesCleared} 段`)
  if (s.teleports > 0) items.push(`传送 ${s.teleports} 次`)
  if (s.livesLeft !== 3 && s.livesLeft >= 0 && run.mode !== 'escape') items.push(`剩余生命 ${s.livesLeft}`)
  if (items.length === 0) return null
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((t) => <span key={t} className="rounded-full border bg-background/40 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">{t}</span>)}
    </div>
  )
}

export function RecordsScreen({ focusFingerprint }: { focusFingerprint?: string }) {
  const { runs, push, pop } = useApp()
  const [sessionFilter, setSessionFilter] = React.useState<'all' | 'time' | 'contest'>('all')
  const [modeFilter, setModeFilter] = React.useState<'all' | ModeId>('all')
  const [openFp, setOpenFp] = React.useState<string | null>(null)
  const [selectedRunId, setSelectedRunId] = React.useState<string | null>(null)

  // 从首页/准备页跳转：自动打开对应配置组
  React.useEffect(() => {
    if (focusFingerprint) {
      setOpenFp(focusFingerprint)
      setModeFilter('all'); setSessionFilter('all')
    }
  }, [focusFingerprint])

  const timedRuns = React.useMemo(() => runs.filter((r) => r.sessionMode !== 'casual'), [runs])
  const filtered = React.useMemo(
    () => timedRuns.filter((r) => (sessionFilter === 'all' || r.sessionMode === sessionFilter) && (modeFilter === 'all' || r.mode === modeFilter)),
    [timedRuns, sessionFilter, modeFilter],
  )
  const groups = React.useMemo(() => groupRuns(filtered), [filtered])
  const openGroup = React.useMemo(() => groups.find((g) => g.fingerprint === openFp) ?? null, [groups, openFp])
  const selectedRun = React.useMemo(() => {
    if (!openGroup) return null
    return openGroup.runs.find((r) => r.id === selectedRunId) ?? openGroup.runs[0] ?? null
  }, [openGroup, selectedRunId])

  const modesPresent = React.useMemo(() => {
    const set = new Set(timedRuns.map((r) => r.mode))
    return MODE_ORDER.filter((m) => set.has(m))
  }, [timedRuns])

  const overall = React.useMemo(() => {
    const finished = timedRuns.filter((r) => r.status === 'finished')
    const times = finished.map((r) => r.timeMs)
    const scores = finished.filter((r) => r.score !== undefined).map((r) => r.score as number)
    return {
      configs: new Set(timedRuns.map((r) => r.fingerprint)).size,
      total: timedRuns.length,
      fastest: times.length ? Math.min(...times) : null,
      highest: scores.length ? Math.max(...scores) : null,
    }
  }, [timedRuns])

  const openGroupDetail = (fp: string) => {
    setOpenFp(fp)
    setSelectedRunId(null)
  }

  const modeOptions = [{ value: 'all', label: '全部玩法' }, ...modesPresent.map((m) => ({ value: m, label: MODES[m].name }))]

  return (
    <PageShell
      title="历史记录"
      subtitle="按配置指纹分组"
      onBack={pop}
      wide
      actions={
        <Button variant="outline" size="sm" className="h-11 lg:h-7" onClick={() => push({ name: 'play' })}>
          <Play className="size-3.5" />去走一局
        </Button>
      }
    >
      {/* 总览：有记录才有意义，空态先给行动 */}
      {timedRuns.length > 0 && (<div className="mb-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        {[
          { icon: <History className="size-4" />, label: '计时记录', value: `${overall.total} 局`, hint: `${overall.configs} 个配置组` },
          { icon: <Timer className="size-4" />, label: '全局最快', value: overall.fastest !== null ? formatTime(overall.fastest) : '—', hint: '任意玩法 · 任意配置' },
          { icon: <Trophy className="size-4" />, label: '全局最高分', value: overall.highest !== null ? overall.highest.toLocaleString() : '—', hint: '仅竞赛模式' },
          { icon: <Activity className="size-4" />, label: '已归档配置', value: String(overall.configs), hint: timedRuns.length ? `最近 ${formatDate(timedRuns[0]?.playedAt ?? Date.now())}` : '尚无记录' },
        ].map((c) => (
          <div key={c.label} className="min-w-0 rounded-xl bg-card p-3 ring-1 ring-foreground/10">
            <div className="truncate text-[10.5px] text-muted-foreground">{c.label}</div>
            <div className="mt-1 truncate text-[17px] leading-tight font-semibold tabular">{c.value}</div>
          </div>
        ))}
      </div>)}

      {/* 筛选 */}
      {timedRuns.length > 0 && (<div className="mb-4 flex items-center gap-2">
        <div className="scrollbar-none inline-flex min-w-0 items-center gap-1 overflow-x-auto rounded-lg bg-muted p-[3px]">
          {([
            { id: 'all', label: '全部', icon: <Layers className="size-3.5" /> },
            { id: 'time', label: '竞速', icon: <Timer className="size-3.5" /> },
            { id: 'contest', label: '竞赛', icon: <Trophy className="size-3.5" /> },
          ] as const).map((t) => (
            <button
              key={t.id} type="button" onClick={() => setSessionFilter(t.id)}
              className={cn('inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-[12.5px] font-medium transition-all', sessionFilter === t.id ? 'bg-background text-foreground shadow-sm dark:bg-input/30' : 'text-muted-foreground')}
            >
              {t.icon}{t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-muted-foreground">玩法</span>
          <Select value={modeFilter} onValueChange={(v) => setModeFilter(v as 'all' | ModeId)} options={modeOptions} className="w-[132px]" />
        </div>
      </div>)}

      {groups.length === 0 ? (
        <EmptyState
          icon={<History className="size-5" />}
          title={timedRuns.length === 0 ? '还没有计时记录' : '这个筛选下没有记录'}
          description={timedRuns.length === 0
            ? '娱乐模式不计时也不计分。选择「竞速模式」或「竞赛模式」走完一局，成绩就会按配置指纹自动归档到这里。'
            : '换一个对局模式或玩法筛选看看。'}
          action={<Button className="h-11 px-5" onClick={() => push({ name: 'play' })}><Play className="size-4" />去走一局</Button>}
        />
      ) : (
        <>
          <SectionTitle hint={`${groups.length} 个配置组 · 按最近游玩排序`}>配置组</SectionTitle>
          <div className="grid gap-3 lg:grid-cols-2">
            {groups.map((g) => {
              const m = MODES[g.mode]
              const Icon = MODE_ICONS[g.mode]
              const stats = summaryStats(g.mode, g.cfg).slice(0, 4)
              return (
                <button
                  key={g.fingerprint}
                  type="button"
                  onClick={() => openGroupDetail(g.fingerprint)}
                  className="group relative flex flex-col overflow-hidden rounded-2xl bg-card text-left ring-1 ring-foreground/10 transition-all hover:shadow-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
                >
                  <span className="absolute inset-y-0 left-0 w-[3px]" style={modeVars(m.accent)} />
                  <div className="flex items-start gap-3 p-4 pl-5">
                    <span className="mode-ink inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-border/70" style={{ ...modeVars(m.accent), background: 'color-mix(in oklab, var(--mode-accent) 10%, transparent)' }}>
                      <Icon className="size-5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="truncate text-[14px] font-semibold tracking-tight">{g.latest.worldName}</span>
                        <ModeBadge mode={g.mode} />
                        <Badge variant="outline" className="font-normal">{SESSIONS[g.sessionMode].name}</Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
                        <span>最近 {formatDate(g.latest.playedAt)}</span>
                        <span className="text-muted-foreground/40">·</span>
                        <span>{g.finished} 次完成{g.failed > 0 ? ` / ${g.failed} 次失败` : ''}</span>
                      </div>
                    </div>
                    <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground/40 transition-transform group-hover:translate-x-0.5 group-hover:text-foreground" />
                  </div>
                  <div className="mx-4 mb-3 flex flex-wrap gap-1.5 border-t border-dashed pt-3">
                    {stats.map((s) => (
                      <span key={s.label} className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">{s.label} <span className="text-foreground/80">{s.value}</span></span>
                    ))}
                  </div>
                  <div className="mt-auto grid grid-cols-3 gap-px border-t bg-border/60">
                    <div className="bg-card px-3 py-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 className="size-3" />最佳用时</div>
                      <div className="mt-0.5 text-[15px] font-semibold tabular">{g.bestTime !== null ? formatTime(g.bestTime) : '—'}</div>
                    </div>
                    <div className="bg-card px-3 py-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Trophy className="size-3" />最高分</div>
                      <div className="mt-0.5 text-[15px] font-semibold tabular">{g.bestScore !== null ? g.bestScore.toLocaleString() : g.sessionMode === 'time' ? '不计分' : '—'}</div>
                    </div>
                    <div className="bg-card px-3 py-2.5">
                      <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Fingerprint className="size-3" />配置指纹</div>
                      <div className="mt-0.5 font-mono text-[12px] text-foreground/75">{g.fingerprint.slice(0, 8)}</div>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>
        </>
      )}

      {/* 配置组详情 */}
      <Sheet
        open={!!openGroup}
        onClose={() => setOpenFp(null)}
        title={openGroup ? `${openGroup.latest.worldName} · 配置组` : ''}
        description={openGroup ? `${MODES[openGroup.mode].name} · ${SESSIONS[openGroup.sessionMode].name} · ${openGroup.runs.length} 局` : ''}
        side="auto"
      >
        {openGroup && selectedRun && (
          <div className="scrollbar-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
            {/* 配置摘要 */}
            <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <ModeBadge mode={openGroup.mode} showEn />
                  <Badge variant="outline" className="font-normal">{SESSIONS[openGroup.sessionMode].name}</Badge>
                </div>
                <div className="flex items-center gap-1.5">
                  {[openGroup.cfg.wallColor, openGroup.cfg.floorColor, openGroup.cfg.skyColor].map((c, i) => (
                    <span key={i} className="size-3 rounded-full border border-border" style={{ background: c }} />
                  ))}
                </div>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg border border-border/70 bg-card px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">最佳用时</div>
                  <div className="mt-0.5 text-[16px] font-semibold tabular">{openGroup.bestTime !== null ? formatTime(openGroup.bestTime) : '—'}</div>
                </div>
                <div className="rounded-lg border border-border/70 bg-card px-2.5 py-2">
                  <div className="text-[10px] text-muted-foreground">最高分</div>
                  <div className="mt-0.5 text-[16px] font-semibold tabular">{openGroup.bestScore !== null ? openGroup.bestScore.toLocaleString() : '—'}</div>
                </div>
              </div>
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {summaryStats(openGroup.mode, openGroup.cfg).map((s) => (
                  <span key={s.label} className="rounded-full bg-muted px-2 py-0.5 text-[10.5px] text-muted-foreground">{s.label} <span className="text-foreground/80">{s.value}</span></span>
                ))}
              </div>
              <div className="mt-2.5 border-t border-dashed pt-2 font-mono text-[10px] break-all text-muted-foreground/70">fingerprint · {openGroup.fingerprint}</div>
            </div>

            {/* 本组对局 */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[12px] font-medium text-muted-foreground">本组对局（{openGroup.runs.length}）</h3>
                <span className="text-[10.5px] text-muted-foreground/70">点选查看单局计分详情</span>
              </div>
              <div className="space-y-1.5">
                {openGroup.runs.map((r, i) => {
                  const active = r.id === selectedRun.id
                  const isBestTime = r.status === 'finished' && r.timeMs === openGroup.bestTime
                  const isBestScore = r.status === 'finished' && r.score !== undefined && r.score === openGroup.bestScore
                  return (
                    <button
                      key={r.id} type="button" onClick={() => setSelectedRunId(r.id)}
                      className={cn(
                        'flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                        active ? 'border-foreground/20 bg-accent shadow-sm' : 'border-border/70 bg-card/60 hover:bg-accent/50',
                      )}
                    >
                      <span className="w-6 shrink-0 text-center font-mono text-[10px] text-muted-foreground">#{openGroup.runs.length - i}</span>
                      {r.status === 'finished'
                        ? <CheckCircle2 className="size-3.5 shrink-0 text-success" />
                        : <XCircle className="size-3.5 shrink-0 text-destructive" />}
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-x-2 text-[12.5px] font-medium">
                          <span className="tabular">{formatTime(r.timeMs)}</span>
                          {r.score !== undefined && <span className="text-brand tabular">{r.score.toLocaleString()} 分</span>}
                          {isBestTime && <Badge variant="secondary" className="h-4 px-1 text-[9px] font-normal"><Medal className="size-2.5" />最快</Badge>}
                          {isBestScore && openGroup.sessionMode === 'contest' && <Badge variant="secondary" className="h-4 px-1 text-[9px] font-normal"><Trophy className="size-2.5" />最高</Badge>}
                        </span>
                        <span className="mt-0.5 block text-[10.5px] text-muted-foreground">
                          {r.status === 'failed' ? `未完赛${r.reason ? ` · ${r.reason}` : ''} · ` : ''}{formatDate(r.playedAt)}{r.players && r.players > 1 ? ` · ${r.players} 人联机` : ''}
                        </span>
                      </span>
                      <ChevronRight className={cn('size-3.5 shrink-0 text-muted-foreground/40', active && 'text-foreground')} />
                    </button>
                  )
                })}
              </div>
            </div>

            {/* 单局计分详情 */}
            <div>
              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[12px] font-medium text-muted-foreground">单局详情 · {formatDate(selectedRun.playedAt)}</h3>
                <span className="font-mono text-[10px] text-muted-foreground/70">seed {selectedRun.seed}</span>
              </div>
              {selectedRun.status === 'failed' ? (
                <div className="rounded-lg rounded-lg border border-destructive/25 bg-destructive/10 p-3">
                  <div className="flex items-center gap-2 text-[12.5px] font-medium text-destructive"><XCircle className="size-4" />本局未完成{selectedRun.reason ? `：${selectedRun.reason}` : ''}</div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">失败的对局不计算分数，但会保留在历史中作为尝试记录。用时 {formatTime(selectedRun.timeMs)}。</p>
                </div>
              ) : openGroup.sessionMode === 'contest' && selectedRun.breakdown ? (
                <ScoreLines lines={selectedRun.breakdown.lines} total={selectedRun.breakdown.total} />
              ) : (
                <div className="flex items-center justify-between rounded-lg border bg-background/35 px-3 py-3">
                  <div>
                    <div className="text-[12px] font-medium">竞速模式 · 仅记录用时</div>
                    <div className="mt-0.5 text-[11px] text-muted-foreground">不计分。切换到竞赛模式后，同样配置会进入另一条计分赛道。</div>
                  </div>
                  <div className="shrink-0 text-right">
                    <div className="text-[10px] text-muted-foreground">用时</div>
                    <div className="text-[18px] font-semibold tabular">{formatTime(selectedRun.timeMs)}</div>
                  </div>
                </div>
              )}
              {selectedRun.status === 'finished' && <div className="mt-2.5"><StatChips run={selectedRun} /></div>}
            </div>

            {/* 配置快照 */}
            <details className="group rounded-lg border border-border/70 bg-muted/30 px-3 py-2">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-[12px] font-medium text-foreground/80">
                <ScrollText className="size-3.5" />本局生效的完整配置快照
                <ChevronRight className="ml-auto size-3.5 transition-transform group-open:rotate-90" />
              </summary>
              <div className="mt-2 space-y-1 border-t pt-2 font-mono text-[10.5px] leading-relaxed text-muted-foreground">
                {Object.entries(flattenConfig(openGroup.cfg)).map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-3"><span>{k}</span><span className="break-all text-right text-foreground/75">{v}</span></div>
                ))}
              </div>
            </details>
          </div>
        )}
      </Sheet>
    </PageShell>
  )
}

function flattenConfig(cfg: GameRun['config']): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [k, v] of Object.entries(cfg)) {
    if (k === 'layers' && Array.isArray(v)) {
      out.layers = v.map((l: { width: number; height: number }) => `${l.width}×${l.height}`).join(' / ')
    } else if (typeof v === 'object' && v !== null) {
      out[k] = JSON.stringify(v)
    } else {
      out[k] = String(v)
    }
  }
  return out
}

void fingerprintConfig
void Coffee
void CalendarClock
