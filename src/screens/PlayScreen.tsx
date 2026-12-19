import * as React from 'react'
import {
  ArrowRight, Check, ChevronDown, Clock3, Coffee, Copy, Crown, Edit3, Gamepad2, Globe2, LogOut, Play, Plus,
  Radio, RefreshCw, Server, ShieldCheck, Sparkles, Timer, Trophy, Users, Wifi, WifiOff, X, Loader2, Link2,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet, newSeed } from '@/lib/net'
import type { LobbyGameInput } from '@/lib/net'
import {
  GHOST_STRENGTH_LABELS, MODES, MODE_ORDER, SESSIONS, SESSION_ORDER, summaryStats, fingerprintConfig, configDigest,
  featuresFor, customFeatureLabels, deriveLayers,
} from '@/lib/config'
import type { ModeId, SessionMode } from '@/lib/types'
import { cn, copyText, formatTime } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { PageShell, SectionTitle, ModeBadge, WorldIconTile, EmptyState } from '@/components/bits'
import { MODE_ICONS } from '@/components/icons'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Segmented } from '@/components/ui/segmented'
import { Sheet } from '@/components/ui/overlay'
import { useToast } from '@/components/ui/toast'

const SESSION_ICONS: Record<SessionMode, React.ReactNode> = {
  casual: <Coffee className="size-4" />,
  time: <Timer className="size-4" />,
  contest: <Trophy className="size-4" />,
}

export function PlayScreen({ opts }: { opts?: { openMultiplayer?: boolean } }) {
  const app = useApp()
  const net = useNet()
  const toast = useToast()
  const { currentWorld, worlds, globalConfig, resolvedCurrent, runs, ui, updateUi, push, pop, startGame, playDraft, setPlayDraft, setCurrentWorldId } = app

  // 草稿与当前世界对齐
  const draft = playDraft.worldId === currentWorld.id ? playDraft : { worldId: currentWorld.id, mode: currentWorld.mode, sessionMode: 'time' as SessionMode }
  React.useEffect(() => {
    if (playDraft.worldId !== currentWorld.id) setPlayDraft({ worldId: currentWorld.id, mode: currentWorld.mode, sessionMode: playDraft.sessionMode })
  }, [currentWorld.id, currentWorld.mode, playDraft.worldId, playDraft.sessionMode, setPlayDraft])

  const mode = draft.mode
  const sessionMode = draft.sessionMode
  const modeMeta = MODES[mode]
  const session = SESSIONS[sessionMode]
  const ModeIcon = MODE_ICONS[mode]
  const cfg = resolvedCurrent
  const features = featuresFor(mode, cfg)
  const pluginFp = pluginFingerprint(currentWorld.plugins)

  const [multiplayerOn, setMultiplayerOn] = React.useState(!!opts?.openMultiplayer || !!net.room)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [codeInput, setCodeInput] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const [joining, setJoining] = React.useState(false)
  const [starting, setStarting] = React.useState(false)
  const [showServer, setShowServer] = React.useState(false)
  const codeRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (opts?.openMultiplayer) {
      setMultiplayerOn(true)
      setTimeout(() => codeRef.current?.focus(), 350)
    }
  }, [opts?.openMultiplayer])

  // 上一局结束后回到准备页：房主自动把房间恢复为可加入、可开始
  React.useEffect(() => {
    if (net.room && net.room.started && net.isHost) net.restartRoom()
  }, [net.room, net.isHost])

  const record = React.useMemo(() => {
    const fp = fingerprintConfig(mode, sessionMode, cfg, pluginFp)
    const rel = runs.filter((r) => r.fingerprint === fp && r.status === 'finished')
    const times = rel.map((r) => r.timeMs).filter((n) => Number.isFinite(n))
    const scores = rel.filter((r) => r.score !== undefined).map((r) => r.score as number)
    return {
      fp,
      attempts: runs.filter((r) => r.fingerprint === fp).length,
      bestTime: times.length ? Math.min(...times) : null,
      bestScore: scores.length ? Math.max(...scores) : null,
    }
  }, [mode, sessionMode, cfg, pluginFp, runs])

  const stats = React.useMemo(() => summaryStats(mode, cfg), [mode, cfg])

  const gameInput = React.useMemo<LobbyGameInput>(() => ({
    worldId: currentWorld.id,
    worldName: currentWorld.name,
    mode,
    sessionMode,
    config: cfg,
    seed: newSeed(),
    plugins: currentWorld.plugins,
  }), [currentWorld, mode, sessionMode, cfg])

  const lockedByGuest = !!net.room && !net.isHost

  const handleStart = () => {
    if (starting) return
    if (multiplayerOn) {
      if (!net.room) {
        toast('请先创建房间，或输入邀请码加入房间', { tone: 'warning' })
        return
      }
      if (!net.isHost) return
      setStarting(true)
      net.startRoom(gameInput)
      window.setTimeout(() => setStarting(false), 2500)
      return
    }
    startGame({
      world: currentWorld,
      mode,
      sessionMode,
      config: cfg,
      seed: newSeed(),
      plugins: currentWorld.plugins,
    })
  }

  const handleCreate = async () => {
    if (creating) return
    setCreating(true)
    try {
      const room = await net.createRoom(gameInput)
      toast(`房间已创建 · 邀请码 ${room.code}`, { tone: 'success' })
    } catch (err) {
      toast(err instanceof Error ? err.message : '创建房间失败', { title: '无法创建房间', tone: 'danger' })
    } finally {
      setCreating(false)
    }
  }

  const handleJoin = async () => {
    const code = codeInput.trim().toUpperCase()
    if (code.length !== 6) {
      toast('请输入 6 位邀请码', { tone: 'warning' })
      codeRef.current?.focus()
      return
    }
    if (joining) return
    setJoining(true)
    try {
      const room = await net.joinRoom(code)
      toast(`已加入房间 ${room.code}`, { tone: 'success' })
      setCodeInput('')
    } catch (err) {
      toast(err instanceof Error ? err.message : '加入房间失败', { title: '无法加入', tone: 'danger' })
    } finally {
      setJoining(false)
    }
  }

  const copyInvite = async () => {
    if (!net.room) return
    await copyText(`【迷宫世界】来一起走迷宫！房间邀请码：${net.room.code}\n服务器：${net.resolvedUrl}\n打开游戏 →「进入世界」→ 开启「联机游戏」→ 输入邀请码加入。`)
    toast('邀请信息已复制，发给同一 Wi-Fi 下的朋友吧', { tone: 'success' })
  }

  const isRoomGuest = !!net.room && !net.isHost
  const room = net.room

  const cta = (() => {
    if (multiplayerOn) {
      if (!room) return { label: '请先创建或加入房间', disabled: true, icon: <Users className="size-4" /> }
      if (!net.isHost) return { label: '等待房主开始…', disabled: true, icon: <Loader2 className="size-4 animate-spin" /> }
      if (room.started) return { label: '房间正在重置…', disabled: true, icon: <Loader2 className="size-4 animate-spin" /> }
      return { label: starting ? '正在开启房间…' : `开始游戏 · ${room.players.length} 人在线`, disabled: starting, icon: <Play className="size-4 fill-current" /> }
    }
    return { label: `开始游戏 · ${modeMeta.name} / ${session.name}`, disabled: false, icon: <Play className="size-4 fill-current" /> }
  })()

  return (
    <PageShell
      title="准备进入"
      subtitle={`${currentWorld.name} · ${modeMeta.name} · ${session.name}`}
      onBack={pop}
      actions={
        <Button variant="outline" size="sm" className="h-11 sm:h-7" onClick={() => push({ name: 'world-edit', worldId: currentWorld.id })}>
          <Edit3 className="size-3.5" /><span className="hidden sm:inline">编辑世界</span><span className="sm:hidden">编辑</span>
        </Button>
      }
      footer={
        <div className="safe-bottom relative z-20 shrink-0 border-t border-border/70 bg-background/85 px-4 py-3 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1080px] items-center gap-3">
            <div className="hidden min-w-0 flex-1 sm:block">
              <div className="truncate text-[13px] font-medium">{modeMeta.name} · {session.name}{room ? ` · 房间 ${room.code}` : ''}</div>
              <div className="truncate text-[11px] text-muted-foreground">
                {room && !net.isHost ? (room.game ? `${room.game.worldName} · 由房主提供配置与种子` : '等待房主开始') : `${currentWorld.name} · ${cfg.width}×${cfg.height} · ${configDigest(cfg)}`}
              </div>
            </div>
            <Button size="lg" className="h-11 flex-1 text-[14px] sm:min-w-[250px] sm:flex-none" disabled={cta.disabled} onClick={handleStart}>
              {cta.icon}{cta.label}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_336px] lg:items-start lg:gap-6">
        {/* 左列 */}
        <div className="min-w-0 space-y-6">
          {/* 对局模式：先定是否计时/计分，再挑玩法 */}
          <section>
            <SectionTitle hint="是否计时、是否计分，由这里决定">对局模式</SectionTitle>
            <div className={cn('grid grid-cols-3 gap-1.5 sm:gap-2', lockedByGuest && 'pointer-events-none opacity-50')}>
              {SESSION_ORDER.map((id) => {
                const s = SESSIONS[id]
                const active = id === sessionMode
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlayDraft({ sessionMode: id })}
                    className={cn(
                      'press relative flex min-h-[86px] flex-col items-start gap-2 rounded-xl border px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      'sm:min-h-0 sm:flex-row sm:items-start sm:gap-2.5 sm:p-3',
                      active ? 'border-foreground/30 bg-accent/70' : 'border-border bg-card/55 active:bg-accent/35 sm:hover:bg-accent/35',
                    )}
                  >
                    <span className={cn('mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-md border', active ? 'bg-background text-foreground' : 'bg-muted/50 text-muted-foreground')}>
                      {SESSION_ICONS[id]}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-center gap-1.5 text-[13.5px] font-medium whitespace-nowrap">
                        {s.name}
                        {active && <span className="size-1.5 rounded-full bg-[#f2a65a]" />}
                      </span>
                      <span className="mt-1 hidden text-[11px] leading-relaxed text-muted-foreground sm:block">{s.description}</span>
                    </span>
                  </button>
                )
              })}
            </div>
          </section>

          {/* 玩法 */}
          <section>
            <SectionTitle hint="九种玩法 · 都建立在同一套行走与视角之上">选择玩法</SectionTitle>
            <div className={cn('grid grid-cols-1 gap-2 sm:grid-cols-3', lockedByGuest && 'pointer-events-none opacity-50')}>
              {MODE_ORDER.map((id) => {
                const m = MODES[id]
                const Icon = MODE_ICONS[id]
                const active = id === mode
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlayDraft({ mode: id })}
                    className={cn(
                      'group press relative flex min-h-14 items-center gap-3 overflow-hidden rounded-xl border px-3 py-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                      'sm:min-h-[104px] sm:flex-col sm:items-start sm:gap-2 sm:p-3',
                      active ? 'border-foreground/30 bg-accent/70 shadow-sm' : 'border-border bg-card/55 active:bg-accent/35 sm:hover:border-border sm:hover:bg-accent/35',
                    )}
                  >
                    <span
                      className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/8 bg-white/[0.03] transition-transform sm:size-8 sm:group-hover:scale-105"
                      style={{ color: m.accent, boxShadow: active ? `0 0 24px -10px ${m.accent}` : undefined }}
                    >
                      <Icon className="size-[18px] sm:size-[17px]" />
                    </span>
                    <span className="min-w-0 flex-1 sm:flex-none">
                      <span className="flex items-baseline gap-1.5">
                        <span className="text-[14.5px] font-medium sm:text-[13.5px]">{m.name}</span>
                        <span className="hidden font-mono text-[9px] tracking-wider text-muted-foreground/60 sm:inline">{m.en}</span>
                      </span>
                      <span className="mt-0.5 line-clamp-1 block text-[12px] text-muted-foreground sm:mt-1 sm:text-[11px]">{m.tagline}</span>
                    </span>
                    <span
                      className={cn(
                        'grid size-5 shrink-0 place-items-center rounded-full border transition-colors sm:absolute sm:top-2.5 sm:right-2.5 sm:size-4',
                        active ? 'border-transparent bg-[#f2a65a] text-black' : 'border-border text-transparent',
                      )}
                    >
                      <Check className="size-3" strokeWidth={3} />
                    </span>
                  </button>
                )
              })}
            </div>

            {/* 当前玩法说明 */}
            <div className="mt-3 rounded-xl border bg-card/60 p-4">
              <div className="flex items-start gap-3">
                <span
                  className="inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-white/8"
                  style={{ color: modeMeta.accent, background: `color-mix(in srgb, ${modeMeta.accent} 10%, transparent)` }}
                >
                  <ModeIcon className="size-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <h3 className="text-[15px] font-semibold tracking-tight">{modeMeta.name}</h3>
                    <span className="font-mono text-[10px] tracking-[0.14em] text-muted-foreground/70">{modeMeta.en}</span>
                    <Badge variant="ghost" className="ml-auto hidden sm:inline-flex">{modeMeta.duration}</Badge>
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted-foreground">{modeMeta.description}</p>
                </div>
              </div>
              <div className="mt-3 grid gap-1.5 border-t pt-3">
                {modeMeta.rules.map((r, i) => (
                  <div key={i} className="flex items-start gap-2 text-[12px] leading-relaxed text-foreground/75">
                    <span className="mt-[7px] size-1 shrink-0 rounded-full" style={{ background: modeMeta.accent }} />
                    {r}
                  </div>
                ))}
              </div>
            </div>
          </section>

          {/* 联机游戏 */}
          <section>
            <SectionTitle hint="局域网开房 · 输入邀请码加入 · 可选的联机开关">联机游戏</SectionTitle>
            <div className={cn('overflow-hidden rounded-xl border bg-card/60 transition-colors', multiplayerOn && 'border-emerald-400/25')}>
              <div className="flex items-center justify-between gap-3 p-3.5">
                <div className="flex min-w-0 items-center gap-3">
                  <span className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-lg border', multiplayerOn ? 'border-emerald-400/25 bg-emerald-400/10 text-emerald-300' : 'bg-muted/40 text-muted-foreground')}>
                    {multiplayerOn ? <Wifi className="size-4" /> : <WifiOff className="size-4" />}
                  </span>
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-[13px] font-medium">
                      与朋友一起走
                      {net.connected && <Badge variant="secondary" className="text-emerald-300">服务已连接</Badge>}
                    </div>
                    <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
                      房间由一位玩家创建并生成 6 位邀请码，其他人输入邀请码加入。任何玩法都可以联机。
                    </p>
                  </div>
                </div>
                <Switch checked={multiplayerOn} onCheckedChange={setMultiplayerOn} aria-label="开启联机游戏" />
              </div>

              {multiplayerOn && (
                <div className="border-t bg-background/35 p-3.5">
                  {/* 服务器与昵称 */}
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label className="text-[11px] text-muted-foreground">我的昵称</Label>
                      <Input
                        value={ui.nickname}
                        maxLength={16}
                        onChange={(e) => updateUi({ nickname: e.target.value })}
                        placeholder="输入昵称"
                        className="h-8"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label className="text-[11px] text-muted-foreground">服务器地址</Label>
                      <Input
                        value={ui.serverUrl}
                        onChange={(e) => updateUi({ serverUrl: e.target.value })}
                        placeholder={net.resolvedUrl}
                        className="h-8 font-mono text-[11px]"
                      />
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span className="inline-flex items-center gap-1.5">
                      <Server className="size-3" />
                      服务端需另行启动：<code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/80">cd server && npm start</code>
                    </span>
                    <span className="inline-flex items-center gap-1.5 font-mono text-[10px]">
                      {net.status === 'connected' ? <><span className="size-1.5 rounded-full bg-emerald-400" />{net.resolvedUrl}</> : net.status === 'connecting' ? <><Loader2 className="size-3 animate-spin" />正在连接…</> : <><span className="size-1.5 rounded-full bg-white/25" />未连接</>}
                    </span>
                  </div>
                  {net.error && net.status !== 'connected' && (
                    <div className="mt-2 rounded-md border border-red-400/20 bg-red-400/[0.06] px-2.5 py-2 text-[11px] leading-relaxed text-red-300/90">
                      {net.error}
                    </div>
                  )}

                  {room ? (
                    <div className="mt-3.5 rounded-xl border border-emerald-400/20 bg-emerald-400/[0.035] p-3.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2 text-[12px] font-medium text-emerald-300">
                          <Radio className="size-3.5" />房间大厅 · {net.isHost ? '你是房主' : '等待房主开始'}
                        </div>
                        <Button variant="ghost" size="xs" className="text-muted-foreground hover:text-foreground" onClick={() => net.leaveRoom()}>
                          <LogOut className="size-3.5" />离开房间
                        </Button>
                      </div>
                      <div className="mt-3 flex flex-wrap items-center gap-3">
                        <div className="rounded-lg border border-emerald-400/20 bg-background/60 px-3 py-2">
                          <div className="text-[10px] tracking-wider text-muted-foreground">邀请码</div>
                          <div className="font-mono text-[24px] leading-tight font-semibold tracking-[0.22em] text-foreground">{room.code}</div>
                        </div>
                        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
                          <div className="text-[12px] text-foreground/80">
                            {room.game ? `${room.game.worldName} · ${MODES[room.game.mode]?.name ?? room.game.mode} · ${SESSIONS[room.game.sessionMode]?.name ?? room.game.sessionMode}` : `${currentWorld.name} · ${modeMeta.name}`}
                          </div>
                          <div className="text-[11px] leading-relaxed text-muted-foreground">
                            {net.isHost
                              ? (room.started ? '上一局已结束，正在恢复大厅…' : '把邀请码告诉朋友，等他们加入后点击下方「开始游戏」。')
                              : '房主开始后，本页面会自动进入迷宫。请保持页面开启。'}
                          </div>
                          <button type="button" onClick={copyInvite} className="inline-flex w-fit items-center gap-1.5 rounded-md border border-border bg-background/50 px-2 py-1 text-[11px] text-foreground/80 transition-colors hover:bg-accent">
                            <Copy className="size-3" />复制邀请信息
                          </button>
                        </div>
                      </div>
                      <div className="mt-3 grid gap-1.5 sm:grid-cols-2">
                        {room.players.map((p) => (
                          <div key={p.id} className="flex items-center gap-2 rounded-lg border border-border/70 bg-background/40 px-2.5 py-1.5 text-[12px]">
                            <span className="grid size-6 place-items-center rounded-full bg-muted text-[10px] font-semibold text-foreground/80">
                              {(p.name || '旅').slice(0, 1).toUpperCase()}
                            </span>
                            <span className="min-w-0 flex-1 truncate">{p.name}</span>
                            {p.id === net.selfId && <span className="text-[10px] text-muted-foreground">你</span>}
                            {p.id === room.hostId && <Crown className="size-3.5 text-[#f2a65a]" aria-label="房主" />}
                          </div>
                        ))}
                      </div>
                      {!net.isHost && (
                        <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed px-3 py-2 text-[12px] text-muted-foreground">
                          <Loader2 className="size-3.5 animate-spin" />等待房主开始游戏… 开局后会自动跳转
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="mt-3.5 grid gap-3 md:grid-cols-2">
                      {/* 创建房间 */}
                      <div className="flex flex-col rounded-xl border bg-background/40 p-3.5">
                        <div className="flex items-center gap-2 text-[13px] font-medium">
                          <span className="grid size-6 place-items-center rounded-md bg-foreground text-background"><Plus className="size-3.5" /></span>
                          开房
                        </div>
                        <p className="mt-2 flex-1 text-[11.5px] leading-relaxed text-muted-foreground">
                          用当前的「{modeMeta.name} · {session.name}」配置创建房间并生成邀请码。你是房主，由你决定何时开始。
                        </p>
                        <Button className="mt-3 w-full" disabled={creating} onClick={handleCreate}>
                          {creating ? <Loader2 className="size-3.5 animate-spin" /> : <Sparkles className="size-3.5" />}
                          {creating ? '正在连接服务端…' : '创建房间'}
                        </Button>
                      </div>
                      {/* 加入房间 */}
                      <div className="flex flex-col rounded-xl border bg-background/40 p-3.5">
                        <div className="flex items-center gap-2 text-[13px] font-medium">
                          <span className="grid size-6 place-items-center rounded-md bg-muted text-foreground"><Link2 className="size-3.5" /></span>
                          加入房间
                        </div>
                        <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                          输入房主分享的 6 位邀请码。加入后沿用房主的世界配置与种子。
                        </p>
                        <div className="mt-3 flex gap-1.5">
                          <Input
                            ref={codeRef}
                            value={codeInput}
                            onChange={(e) => setCodeInput(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6))}
                            onKeyDown={(e) => { if (e.key === 'Enter') handleJoin() }}
                            placeholder="例如 K7M2QX"
                            autoCapitalize="characters"
                            autoCorrect="off"
                            spellCheck={false}
                            className="h-8 flex-1 text-center font-mono text-[14px] tracking-[0.22em] uppercase"
                            maxLength={6}
                            aria-label="邀请码"
                          />
                          <Button variant="outline" disabled={joining || codeInput.length !== 6} onClick={handleJoin} className="shrink-0">
                            {joining ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}加入
                          </Button>
                        </div>
                        <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted-foreground/70">
                          <ShieldCheck className="size-3" />同一 Wi-Fi 下，手机与电脑都可加入同一房间
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </section>
        </div>

        {/* 右列：世界摘要与纪录 */}
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-5">
          <div className="hidden overflow-hidden rounded-xl border bg-card/70 lg:block">
            <div className="border-b p-4">
              <div className="flex items-center justify-between">
                <span className="font-mono text-[10px] tracking-[0.18em] text-muted-foreground">本局世界 / WORLD</span>
                <Button variant="ghost" size="xs" onClick={() => setPickerOpen(true)} disabled={!!room}>
                  切换<ChevronDown className="size-3" />
                </Button>
              </div>
              <div className="mt-3 flex items-start gap-3">
                <WorldIconTile icon={currentWorld.icon} accent={modeMeta.accent} />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[16px] font-semibold tracking-tight">{currentWorld.name}</div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    <ModeBadge mode={mode} />
                    <Badge variant="ghost" className="px-1.5 font-normal">{modeMeta.depth}</Badge>
                  </div>
                </div>
              </div>
              <p className="mt-3 text-[12px] leading-relaxed text-muted-foreground">{currentWorld.description}</p>
            </div>
            <div className="grid grid-cols-2 gap-px bg-border/60">
              {stats.slice(0, 4).map((s) => (
                <div key={s.label} className="bg-card px-3 py-2.5">
                  <div className="text-[10px] text-muted-foreground">{s.label}</div>
                  <div className="mt-0.5 truncate text-[12px] font-medium">{s.value}</div>
                </div>
              ))}
            </div>
            {stats.length > 4 && (
              <div className="flex flex-wrap gap-1.5 border-t px-3.5 py-2.5">
                {stats.slice(4).map((s) => (
                  <span key={s.label} className="rounded-md bg-muted/60 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                    {s.label} <span className="text-foreground/80">{s.value}</span>
                  </span>
                ))}
              </div>
            )}
            <div className="flex items-center gap-2 border-t p-3">
              <Button variant="outline" size="sm" className="flex-1" onClick={() => push({ name: 'world-edit', worldId: currentWorld.id })}>
                <Edit3 className="size-3.5" />编辑配置
              </Button>
              <Button variant="ghost" size="sm" className="flex-1 text-muted-foreground" onClick={() => setPickerOpen(true)} disabled={!!room}>
                <RefreshCw className="size-3.5" />换个世界
              </Button>
            </div>
          </div>

          {/* 成绩与指纹 */}
          <div className="rounded-xl border bg-card/70 p-3.5">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-medium">本配置纪录</span>
              <Badge variant={sessionMode === 'casual' ? 'ghost' : 'secondary'} className="font-normal">
                {sessionMode === 'casual' ? '不记录' : sessionMode === 'time' ? '仅用时' : '用时 + 分数'}
              </Badge>
            </div>
            {sessionMode === 'casual' ? (
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                娱乐模式不计时、不计分，也不写入历史记录。想留下成绩，请选择竞速或竞赛模式。
              </p>
            ) : record.bestTime !== null ? (
              <div className="mt-3 grid grid-cols-2 gap-2">
                <div className="rounded-lg border bg-background/35 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Clock3 className="size-3" />最佳用时</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular">{formatTime(record.bestTime)}</div>
                </div>
                <div className="rounded-lg border bg-background/35 px-2.5 py-2">
                  <div className="flex items-center gap-1 text-[10px] text-muted-foreground"><Trophy className="size-3" />{sessionMode === 'contest' ? '最高分数' : '累计尝试'}</div>
                  <div className="mt-0.5 text-[15px] font-semibold tabular">
                    {sessionMode === 'contest' && record.bestScore !== null ? record.bestScore.toLocaleString() : `${record.attempts} 次`}
                  </div>
                </div>
              </div>
            ) : (
              <p className="mt-2 text-[11.5px] leading-relaxed text-muted-foreground">
                这个配置还没有成绩。计时从你从起点迈出第一步开始，任何配置差异（包括墙的颜色）都会单独归档。
              </p>
            )}
            <div className="mt-3 flex items-center justify-between gap-2 border-t pt-2.5 text-[10.5px] text-muted-foreground">
              <span>一异即分 · 配置指纹</span>
              <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-foreground/75" title={record.fp}>{record.fp.slice(0, 10)}</code>
            </div>
          </div>

          <div className="rounded-xl border border-dashed p-3 text-[11px] leading-relaxed text-muted-foreground">
            <span className="font-medium text-foreground/75">操作提示 · </span>
            电脑：WASD 移动、鼠标看向、Shift 疾跑、E 交互、Q 路标、Esc 暂停。手机：左侧摇杆移动，拖动屏幕看向，右侧按钮交互。
          </div>
        </aside>
      </div>

      {/* 世界切换 */}
      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="切换世界" description="选择本局使用的世界；配置随世界一同切换。" side="auto">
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
                    <span className="flex items-center gap-2"><span className="truncate text-[13px] font-medium">{w.name}</span><ModeBadge mode={w.mode} /></span>
                    <span className="mt-1 line-clamp-1 text-[11px] text-muted-foreground">{w.description}</span>
                  </span>
                  {active && <Check className="size-4 shrink-0 text-[#f2a65a]" />}
                </button>
              )
            })}
          </div>
        </div>
        <div className="border-t p-3">
          <Button variant="outline" className="w-full" onClick={() => { setPickerOpen(false); push({ name: 'worlds' }) }}>
            <Globe2 className="size-4" />前往世界管理
          </Button>
        </div>
      </Sheet>
    </PageShell>
  )
}
