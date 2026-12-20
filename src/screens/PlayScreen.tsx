import * as React from 'react'
import {
  ArrowLeft, ArrowRight, Check, ChevronRight, Coffee, Copy, Crown, Globe2, Loader2, LogOut, Play, Plus,
  Radio, RotateCcw, Server, ShieldCheck, SlidersHorizontal, Timer, Trophy, Users, Wifi, WifiOff,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet, newSeed } from '@/lib/net'
import type { LobbyGameInput } from '@/lib/net'
import { MODES, MODE_ORDER, SESSIONS, SESSION_ORDER, combineConfig, configDigest, finalizeWorldConfig, fingerprintConfig, summaryStats } from '@/lib/config'
import type { SessionMode, World, WorldConfig } from '@/lib/types'
import { cn, copyText, formatTime } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { ModeBadge, modeVars } from '@/components/bits'
import { MODE_ICONS } from '@/components/icons'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Sheet } from '@/components/ui/overlay'
import { ConfigForm } from '@/components/ConfigForm'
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
  const { currentWorld, worlds, currentConfig, playerSettings, runs, ui, updateUi, push, pop, startGame, playDraft, setPlayDraft, setCurrentWorldId } = app

  const draft = playDraft.worldId === currentWorld.id ? playDraft : { worldId: currentWorld.id, mode: currentWorld.mode, sessionMode: 'time' as SessionMode }
  React.useEffect(() => {
    if (playDraft.worldId !== currentWorld.id) setPlayDraft({ worldId: currentWorld.id, mode: currentWorld.mode, sessionMode: playDraft.sessionMode })
  }, [currentWorld.id, currentWorld.mode, playDraft.worldId, playDraft.sessionMode, setPlayDraft])

  const mode = draft.mode
  const sessionMode = draft.sessionMode
  const modeMeta = MODES[mode]
  const session = SESSIONS[sessionMode]
  const ModeIcon = MODE_ICONS[mode]
  // 临时调整：只用于下一局，不写回世界
  const [tempWorld, setTempWorld] = React.useState<World | null>(null)
  const activeWorld = tempWorld && tempWorld.id === currentWorld.id ? tempWorld : currentWorld
  const cfg = React.useMemo(() => (activeWorld === currentWorld ? currentConfig : combineConfig(activeWorld.config, playerSettings)), [activeWorld, currentWorld, currentConfig, playerSettings])
  const [tempOpen, setTempOpen] = React.useState(false)
  const [tempWorldCfg, setTempWorldCfg] = React.useState<WorldConfig>(() => structuredClone(currentWorld.config))
  const effectiveTemp = React.useMemo(() => combineConfig(tempWorldCfg, playerSettings), [tempWorldCfg, playerSettings])
  React.useEffect(() => { setTempWorld(null) }, [currentWorld.id])
  const pluginFp = pluginFingerprint(activeWorld.plugins)

  const [multiplayerOn, setMultiplayerOn] = React.useState(!!opts?.openMultiplayer || !!net.room)
  const [lobbyOpen, setLobbyOpen] = React.useState(false)
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const [codeInput, setCodeInput] = React.useState('')
  const [creating, setCreating] = React.useState(false)
  const [joining, setJoining] = React.useState(false)
  const [starting, setStarting] = React.useState(false)
  const codeRef = React.useRef<HTMLInputElement>(null)

  React.useEffect(() => {
    if (opts?.openMultiplayer) {
      setMultiplayerOn(true)
      setLobbyOpen(true)
    }
  }, [opts?.openMultiplayer])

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
    worldId: activeWorld.id, worldName: activeWorld.name, mode, sessionMode, config: cfg, seed: newSeed(), plugins: activeWorld.plugins,
  }), [activeWorld, mode, sessionMode, cfg])

  const room = net.room
  const lockedByGuest = !!room && !net.isHost
  const solo = !multiplayerOn

  const handleStart = () => {
    if (starting) return
    if (multiplayerOn) {
      if (!room) { setLobbyOpen(true); toast('先创建一个房间，或输入邀请码加入', { tone: 'warning' }); return }
      if (!net.isHost) return
      setStarting(true)
      net.startRoom(gameInput)
      window.setTimeout(() => setTempWorld(null), 0)
      window.setTimeout(() => setStarting(false), 2500)
      return
    }
    startGame({ world: activeWorld, mode, sessionMode, config: cfg, seed: newSeed(), plugins: activeWorld.plugins })
    if (tempWorld) window.setTimeout(() => setTempWorld(null), 0)
  }

  const handleCreate = async () => {
    if (creating) return
    setCreating(true)
    try {
      const r = await net.createRoom(gameInput)
      toast(`房间已创建 · 邀请码 ${r.code}`, { tone: 'success' })
    } catch (err) {
      toast(err instanceof Error ? err.message : '创建房间失败', { title: '无法创建房间', tone: 'danger' })
    } finally { setCreating(false) }
  }

  const handleJoin = async () => {
    const code = codeInput.trim().toUpperCase()
    if (code.length !== 6) { toast('请输入 6 位邀请码', { tone: 'warning' }); codeRef.current?.focus(); return }
    if (joining) return
    setJoining(true)
    try {
      const r = await net.joinRoom(code)
      toast(`已加入房间 ${r.code}`, { tone: 'success' })
      setCodeInput('')
    } catch (err) {
      toast(err instanceof Error ? err.message : '加入房间失败', { title: '无法加入', tone: 'danger' })
    } finally { setJoining(false) }
  }

  const copyInvite = async () => {
    if (!room) return
    await copyText(`【迷宫世界】来一起走迷宫！房间邀请码：${room.code}\n服务器：${net.resolvedUrl}\n打开游戏 →「进入世界」→ 开启「联机」→ 输入邀请码加入。`)
    toast('邀请信息已复制', { tone: 'success' })
  }

  const openTemp = () => {
    setTempWorldCfg(structuredClone(currentWorld.config))
    setTempOpen(true)
  }
  const applyTemp = (startNow: boolean) => {
    const tw: World = { ...currentWorld, config: finalizeWorldConfig(tempWorldCfg) }
    setTempWorld(tw)
    setTempOpen(false)
    if (startNow) {
      startGame({ world: tw, mode, sessionMode, config: combineConfig(tw.config, playerSettings), seed: newSeed(), plugins: tw.plugins })
      window.setTimeout(() => setTempWorld(null), 0)
    }
  }

  const ctaLabel = multiplayerOn
    ? !room ? '创建或加入房间' : !net.isHost ? '等待房主开始' : room.started ? '房间正在重置…' : starting ? '正在开启…' : `开始 · ${room.players.length} 人`
    : '开始游戏'

  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      {/* 顶栏 */}
      <header className="safe-top relative z-20 flex h-12 shrink-0 items-center gap-2 border-b border-border/70 bg-background/85 px-2 backdrop-blur-xl wide:h-11">
        <button
          type="button"
          onClick={pop}
          aria-label="返回"
          className="press grid size-10 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:bg-accent"
        >
          <ArrowLeft className="size-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-2">
            <h1 className="text-[15px] leading-none font-semibold">准备进入</h1>
            <span className="mono truncate text-[10px] tracking-[0.14em] text-muted-foreground uppercase">
              {currentWorld.name} / {modeMeta.en}
            </span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => push({ name: 'world-edit', worldId: currentWorld.id })}
          className="press flex h-10 items-center gap-1.5 rounded-lg px-2.5 text-[12px] text-muted-foreground transition-colors hover:bg-accent hover:text-foreground active:bg-accent"
        >
          <Globe2 className="size-4" />编辑世界
        </button>
      </header>

      {/* 横屏：左右两栏，右边固定不放滚动；竖屏：单列滚动 */}
      <div className="scrollbar-none relative z-10 flex min-h-0 flex-1 flex-col overflow-y-auto wide:flex-row wide:overflow-hidden">
        {/* 玩法 */}
        <section className="shrink-0 px-3 pt-3 wide:min-h-0 wide:flex-1 wide:shrink wide:overflow-y-auto wide:pt-3 wide:pr-4">
          <div className="mb-2 flex items-baseline justify-between">
            <span className="cap">选择玩法 · 9</span>
            <span className="text-[11px] text-muted-foreground/70">{modeMeta.duration}</span>
          </div>
          <div className={cn('grid grid-cols-2 gap-1.5 sm:grid-cols-3', lockedByGuest && 'pointer-events-none opacity-45')}>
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
                    'press flex min-h-[52px] items-center gap-2.5 rounded-xl border px-2.5 py-1.5 text-left transition-colors wide:min-h-[48px]',
                    active ? 'border-foreground/20 bg-accent shadow-sm' : 'border-border/70 bg-card/70 active:bg-accent/60',
                  )}
                >
                  <span className={cn('mode-ink grid size-7 shrink-0 place-items-center rounded-md', active ? 'bg-background shadow-sm' : 'bg-muted/70')} style={modeVars(m.accent)}>
                    <Icon className="size-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className={cn('block truncate text-[13px] leading-tight', active ? 'font-medium text-foreground' : 'text-foreground/80')}>{m.name}</span>
                    <span className="mono mt-0.5 block truncate text-[9px] tracking-[0.1em] text-muted-foreground/70 uppercase">{m.en}</span>
                  </span>
                </button>
              )
            })}
          </div>

          {/* 当前玩法一句话 */}
          <div className="mt-2 flex items-start gap-2.5 wide:mt-2">
            <ModeIcon className="mode-ink mt-0.5 size-4 shrink-0" style={modeVars(modeMeta.accent)} />
            <p className="min-w-0 flex-1 text-[12px] leading-relaxed text-muted-foreground">
              <span className="text-foreground/85">{modeMeta.name}</span>
              <span className="mx-1.5 text-border">/</span>
              {modeMeta.tagline}
              <span className="hidden sm:inline">{modeMeta.rules[0] ? `　${modeMeta.rules[0]}` : ''}</span>
            </p>
          </div>
        </section>

        {/* 右侧：模式、世界、联机、开始 */}
        <aside className="mt-2 flex min-h-0 shrink-0 flex-col border-t border-border/70 wide:mt-0 wide:w-[304px] wide:border-t-0 wide:border-l wide:overflow-hidden">
          <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto">
          <div className="px-3 pt-3 pb-1">
            <div className="cap mb-1.5">对局模式</div>
            <div className={cn('grid gap-1.5', lockedByGuest && 'pointer-events-none opacity-45')}>
              {SESSION_ORDER.map((id) => {
                const s = SESSIONS[id]
                const active = id === sessionMode
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setPlayDraft({ sessionMode: id })}
                    className={cn('press flex min-h-[50px] items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left transition-colors', active ? 'border-foreground/20 bg-accent shadow-sm' : 'border-border/70 bg-card/70 active:bg-accent/60')}
                  >
                    <span className={cn('shrink-0', active ? 'text-brand' : 'text-muted-foreground/70')}>{SESSION_ICONS[id]}</span>
                    <span className="min-w-0 flex-1">
                      <span className={cn('block text-[13px] leading-tight', active ? 'font-medium text-foreground' : 'text-foreground/80')}>{s.name}</span>
                      <span className="block truncate text-[10.5px] text-muted-foreground">{s.timed ? (s.scored ? '计时 · 计分' : '只计时') : '不计时不计分'}</span>
                    </span>
                    {active && <Check className="size-3.5 shrink-0 text-foreground" strokeWidth={3} />}
                  </button>
                )
              })}
            </div>
          </div>

          {/* 世界摘要 */}
          <div className="px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setPickerOpen(true)}
                disabled={!!room}
                className="press flex min-w-0 flex-1 items-center gap-1.5 text-left text-foreground/80 disabled:opacity-60"
              >
                <span className="truncate">{currentWorld.name}</span>
                <ChevronRight className="size-3.5 shrink-0 opacity-50" />
              </button>
              <ModeBadge mode={mode} />
            </div>
            <div className="mt-1 flex items-center gap-2">
              <span className="mono min-w-0 flex-1 truncate text-[10px] tracking-[0.06em] text-muted-foreground/70">
                {configDigest(cfg)}
              </span>
              {tempWorld ? (
                <button
                  type="button"
                  onClick={() => setTempWorld(null)}
                  disabled={!!room}
                  className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-warning/40 bg-warning/10 px-2 py-0.5 text-[10px] font-medium text-warning disabled:opacity-50"
                  title="取消临时配置，恢复世界原配置"
                >
                  <RotateCcw className="size-2.5" />临时配置
                </button>
              ) : (
                <button
                  type="button"
                  onClick={openTemp}
                  disabled={!!room}
                  className="press inline-flex shrink-0 items-center gap-1 rounded-full border border-border bg-background px-2 py-0.5 text-[10px] text-muted-foreground disabled:opacity-50"
                >
                  <SlidersHorizontal className="size-2.5" />临时调整
                </button>
              )}
            </div>
          </div>

          {/* 联机 */}
          <div className="flex items-center gap-2 border-t border-border px-3 py-1.5">
            {multiplayerOn ? <Wifi className="size-4 shrink-0 text-success" /> : <WifiOff className="size-4 shrink-0 text-muted-foreground/60" />}
            <button
              type="button"
              onClick={() => { if (multiplayerOn) setLobbyOpen(true) }}
              className="min-w-0 flex-1 text-left"
            >
              <span className="block text-[12.5px]">联机</span>
              <span className="mono block truncate text-[9.5px] tracking-[0.1em] text-muted-foreground/70 uppercase">
                {room ? `房间 ${room.code} · ${room.players.length} 人` : net.connected ? '服务已连接' : '局域网 · 需服务端'}
              </span>
            </button>
            <Switch
              checked={multiplayerOn}
              onCheckedChange={(v) => { setMultiplayerOn(v); if (v) setLobbyOpen(true) }}
              aria-label="开启联机"
            />
          </div>

          {/* 纪录 */}
          <div className="border-t border-border px-3 py-2 text-[11px] leading-relaxed text-muted-foreground">
            {sessionMode === 'casual' ? (
              <span>娱乐模式不记录成绩。</span>
            ) : record.bestTime !== null ? (
              <span className="flex items-center gap-2">
                <span>最佳 <b className="mono text-foreground/90">{formatTime(record.bestTime)}</b></span>
                {sessionMode === 'contest' && record.bestScore !== null && (
                  <span className="text-muted-foreground/60">最高 <b className="mono text-foreground/80">{record.bestScore.toLocaleString()}</b></span>
                )}
                <span className="ml-auto text-muted-foreground/50">{record.attempts} 次</span>
              </span>
            ) : (
              <span>该配置还没有成绩 · 计时从迈出第一步开始</span>
            )}
          </div>

          </div>

          {/* 开始 */}
          <div className="shrink-0 border-t border-border/70 p-2.5">
            <button
              type="button"
              onClick={handleStart}
              disabled={(!solo && !room) || (!solo && !net.isHost) || starting}
              className="press flex h-12 w-full items-center gap-3 rounded-xl bg-primary px-3.5 text-left text-primary-foreground shadow-sm transition-colors hover:bg-primary/90 active:bg-primary/80 disabled:opacity-40"
            >
              {starting ? <Loader2 className="size-4 shrink-0 animate-spin" /> : <Play className="size-4 shrink-0 fill-current" />}
              <span className="min-w-0 flex-1">
                <span className="block text-[14px] leading-none font-semibold">{ctaLabel}</span>
                <span className="mono mt-1 block truncate text-[9.5px] tracking-[0.12em] uppercase opacity-55">
                  {modeMeta.en} · {session.name}
                </span>
              </span>
              <ArrowRight className="size-4 shrink-0 opacity-50" />
            </button>
          </div>
        </aside>
      </div>

      {/* 临时调整世界配置：只用于这一局，不写回世界 */}
      <Sheet open={tempOpen} onClose={() => setTempOpen(false)} title="临时调整世界配置" description="基于当前世界配置临时修改，只用于这一局，不会写回世界。开局指纹由世界配置与玩家配置中所有影响平衡的项共同决定；视觉、个体适配项仍可在游戏内实时修改。">
        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto p-3">
          <div className="mb-2 flex flex-wrap items-center gap-1.5 text-[11px] text-muted-foreground">
            <span className="rounded-full border border-border px-2 py-0.5">{currentWorld.name}</span>
            <span className="rounded-full border border-warning/35 bg-warning/10 px-2 py-0.5 text-warning">临时 · 不写回</span>
            <span className="ml-auto font-mono text-[10px]">{configDigest(effectiveTemp)}</span>
          </div>
          <ConfigForm
            key={`temp-${currentWorld.id}-${mode}`}
            mode={mode}
            value={tempWorldCfg}
            effective={effectiveTemp}
            onChange={(key, value) => setTempWorldCfg((prev) => ({ ...prev, [key]: value } as WorldConfig))}
            defaultOpen={['maze']}
            sectionLayout="chips"
          />
        </div>
        <div className="flex shrink-0 gap-2 border-t border-border p-2.5">
          <Button variant="outline" className="h-11 flex-1" onClick={() => setTempOpen(false)}>取消</Button>
          <Button className="h-11 flex-[1.4]" onClick={() => applyTemp(!multiplayerOn)}>
            <Play className="size-4" />{multiplayerOn ? '应用临时配置（联机）' : '以临时配置开局'}
          </Button>
        </div>
      </Sheet>

      {/* 联机大厅 */}
      <Sheet open={lobbyOpen} onClose={() => setLobbyOpen(false)} title="联机大厅" description="同一 Wi-Fi 下，一台设备开房，其余输邀请码加入。">
        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto p-3">
          <div className="grid gap-2">
            <label className="block">
              <span className="cap">昵称</span>
              <Input value={ui.nickname} maxLength={16} onChange={(e) => updateUi({ nickname: e.target.value })} placeholder="输入昵称" className="mt-1" />
            </label>
            <label className="block">
              <span className="cap">服务器</span>
              <Input value={ui.serverUrl} onChange={(e) => updateUi({ serverUrl: e.target.value })} placeholder={net.resolvedUrl} className="mt-1 font-mono text-[12px]" />
            </label>
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><Server className="size-3" />server 需单独启动</span>
            <span className="mono inline-flex items-center gap-1.5">
              {net.status === 'connected' ? <><span className="size-1.5 rounded-full bg-success" />已连接</> : net.status === 'connecting' ? <><Loader2 className="size-3 animate-spin" />连接中</> : <><span className="size-1.5 rounded-full bg-muted-foreground/40" />未连接</>}
            </span>
          </div>
          {net.error && net.status !== 'connected' && (
            <div className="mt-2 rounded-lg border border-destructive/30 bg-destructive/5 px-2.5 py-2 text-[11px] leading-relaxed text-destructive/90">{net.error}</div>
          )}

          {room ? (
            <div className="mt-3 border rounded-xl border border-success/25 bg-success/[0.06] p-3">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-[12px] text-success"><Radio className="size-3.5" />大厅 · {net.isHost ? '房主' : '等待房主'}</span>
                <button type="button" onClick={() => net.leaveRoom()} className="press flex h-9 items-center gap-1 rounded-lg px-2 text-[11px] text-muted-foreground hover:bg-accent active:bg-accent">
                  <LogOut className="size-3.5" />离开
                </button>
              </div>
              <div className="mt-2 flex items-center gap-3">
                <div>
                  <div className="cap">邀请码</div>
                  <div className="mono text-[26px] leading-tight font-semibold tracking-[0.2em]">{room.code}</div>
                </div>
                <button type="button" onClick={copyInvite} className="press flex h-9 items-center gap-1.5 rounded-lg border border-border bg-background px-2.5 text-[11px] font-medium text-foreground hover:bg-muted active:bg-accent dark:border-input dark:bg-input/30">
                  <Copy className="size-3.5" />复制邀请
                </button>
              </div>
              <div className="mt-2 grid gap-1">
                {room.players.map((p) => (
                  <div key={p.id} className="flex items-center gap-2 border-t border-border/60 py-1.5 text-[12px] first:border-t-0">
                    <span className="grid size-6 place-items-center rounded-md bg-secondary text-[10px] font-semibold">{(p.name || '旅').slice(0, 1).toUpperCase()}</span>
                    <span className="min-w-0 flex-1 truncate">{p.name}</span>
                    {p.id === net.selfId && <span className="text-[10px] text-muted-foreground">你</span>}
                    {p.id === room.hostId && <Crown className="size-3.5 text-brand" />}
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              <div className="rounded-xl border border-border/70 bg-card/50 p-3">
                <div className="flex items-center gap-2 text-[13px] font-medium"><Plus className="size-4" />开房</div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">以当前「{modeMeta.name} · {session.name}」创建房间。</p>
                <Button className="mt-2.5 w-full" disabled={creating} onClick={handleCreate}>
                  {creating ? <Loader2 className="size-3.5 animate-spin" /> : null}{creating ? '连接中…' : '创建房间'}
                </Button>
              </div>
              <div className="rounded-xl border border-border/70 bg-card/50 p-3">
                <div className="flex items-center gap-2 text-[13px] font-medium"><Users className="size-4" />加入</div>
                <p className="mt-1.5 text-[11px] leading-relaxed text-muted-foreground">输入 6 位邀请码，沿用房主的世界与种子。</p>
                <div className="mt-2.5 flex gap-1.5">
                  <Input
                    ref={codeRef}
                    value={codeInput}
                    onChange={(e) => setCodeInput(e.target.value.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6))}
                    onKeyDown={(e) => { if (e.key === 'Enter') handleJoin() }}
                    placeholder="K7M2QX"
                    autoCapitalize="characters"
                    autoCorrect="off"
                    spellCheck={false}
                    className="min-w-0 flex-1 text-center font-mono text-[15px] tracking-[0.22em] uppercase"
                    maxLength={6}
                    aria-label="邀请码"
                  />
                  <Button variant="outline" disabled={joining || codeInput.length !== 6} onClick={handleJoin}>
                    {joining ? <Loader2 className="size-3.5 animate-spin" /> : <ArrowRight className="size-3.5" />}
                  </Button>
                </div>
              </div>
            </div>
          )}
          <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted-foreground/70">
            <ShieldCheck className="size-3" />任何玩法都可以联机
          </div>
        </div>
        <div className="border-t border-border p-2.5">
          <Button className="w-full" onClick={() => setLobbyOpen(false)}>{room ? '回到准备页' : '稍后再说'}</Button>
        </div>
      </Sheet>

      {/* 换世界 */}
      <Sheet open={pickerOpen} onClose={() => setPickerOpen(false)} title="换世界" description="配置随世界一起切换。">
        <div className="scrollbar-none min-h-0 flex-1 overflow-y-auto p-2">
          {worlds.map((w) => {
            const active = w.id === currentWorld.id
            return (
              <button
                key={w.id}
                type="button"
                onClick={() => { setCurrentWorldId(w.id); setPickerOpen(false) }}
                className={cn('press flex min-h-14 w-full items-center gap-3 border-b border-border/60 px-2.5 py-2 text-left last:border-b-0', active ? 'bg-accent/50' : 'active:bg-accent/40')}
              >
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className="truncate text-[13.5px] font-medium">{w.name}</span>
                    <ModeBadge mode={w.mode} />
                  </span>
                  <span className="mt-0.5 line-clamp-1 text-[11px] text-muted-foreground">{w.description}</span>
                </span>
                {active && <Check className="size-4 shrink-0 text-brand" />}
              </button>
            )
          })}
        </div>
        <div className="border-t border-border p-2.5">
          <Button variant="outline" className="w-full" onClick={() => { setPickerOpen(false); push({ name: 'worlds' }) }}>
            前往世界管理
          </Button>
        </div>
      </Sheet>
    </div>
  )
}
