import * as React from 'react'
import {
  ArrowDownToLine, BookOpen, Clock3, Database, Gauge, Info, Keyboard, Monitor, Moon, MousePointer2, Palette,
  RotateCcw, RotateCw, Server, Settings2, ShieldCheck, Sparkles, Sun, Trash2, Trophy, UserRound, Wifi, ZoomIn, Eye, SlidersHorizontal, Check,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet } from '@/lib/net'
import {
  CATEGORY_KEYS, CATEGORY_META, CONTROL_SECTIONS, INTERFACE_SECTIONS, VISUAL_SECTIONS,
  categoryOfKey, isRankedKey, summaryStats,
} from '@/lib/config'
import { cn } from '@/lib/utils'
import { defaultUiSettings, downloadJson, exportWorldBundle } from '@/lib/storage'
import { DAY_START_HOUR, NIGHT_START_HOUR, useThemePreference } from '@/lib/theme'
import { PageShell } from '@/components/bits'
import { ConfigForm } from '@/components/ConfigForm'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '@/components/ui/overlay'
import { useToast } from '@/components/ui/toast'
import type { ControlConfig, InterfaceConfig, MazeConfig, ThemePreference, VisualConfig } from '@/lib/types'

type SettingsTab = 'general' | 'visual' | 'control' | 'interface'

export function SettingsScreen({ initialTab = 'general' }: { initialTab?: SettingsTab }) {
  const app = useApp()
  const net = useNet()
  const toast = useToast()
  const {
    ui, updateUi, playerSettings, updatePlayerSettings, resetPlayerSettings, currentConfig,
    worlds, runs, clearRuns, pop,
  } = app
  const [tab, setTab] = React.useState<SettingsTab>(initialTab)
  const [clearRunsOpen, setClearRunsOpen] = React.useState(false)
  const [resetUiOpen, setResetUiOpen] = React.useState(false)
  const [resetPlayerOpen, setResetPlayerOpen] = React.useState(false)
  const resolvedTheme = useThemePreference(ui.theme)

  const updateField = (key: keyof MazeConfig, value: unknown) => {
    const cat = categoryOfKey(key)
    if (cat === 'visual') updatePlayerSettings({ visual: { [key]: value } as Partial<VisualConfig> })
    else if (cat === 'control') updatePlayerSettings({ control: { [key]: value } as Partial<ControlConfig> })
    else if (cat === 'interface') updatePlayerSettings({ interface: { [key]: value } as Partial<InterfaceConfig> })
  }

  const exportBackup = () => {
    const data = {
      format: 'maze-backup',
      version: 2,
      exportedAt: new Date().toISOString(),
      playerSettings,
      worlds: worlds.map((w) => exportWorldBundle(w)),
      runs,
    }
    downloadJson(`maze-worlds-backup-${new Date().toISOString().slice(0, 10)}.json`, data)
    toast('已导出备份文件（全部世界、玩家配置与历史记录）', { tone: 'success' })
  }

  const tabs: { id: SettingsTab; icon: React.ComponentType<{ className?: string }>; label: string; sub: string }[] = [
    { id: 'general', icon: Settings2, label: '通用与界面', sub: '主题 · 背景 · 联机 · 数据' },
    { id: 'visual', icon: Eye, label: '视觉', sub: '配色 · 视野 · 摇晃 · 双指缩放' },
    { id: 'control', icon: SlidersHorizontal, label: '控制', sub: '灵敏度 · 疾跑' },
    { id: 'interface', icon: Gauge, label: '界面与小地图', sub: '准心 · 小地图 · 实体显示' },
  ]
  const summaryStatsList = React.useMemo(() => summaryStats(app.currentWorld.mode, currentConfig), [app.currentWorld.mode, currentConfig])

  return (
    <PageShell
      title="设置"
      subtitle="世界配置归世界，视觉 / 控制 / 界面属于玩家；是否计入指纹由平衡评审决定"
      onBack={pop}
      wide
    >
      <div className="wide:grid wide:grid-cols-[180px_minmax(0,1fr)] wide:items-start wide:gap-4">
        <div className="wide:sticky wide:top-0">
          <div className="grid w-full grid-cols-2 gap-1 rounded-xl bg-muted/70 p-1 wide:flex wide:flex-col">
            {tabs.map((t) => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn(
                    'press relative flex min-h-11 flex-1 items-center gap-2 rounded-lg border border-transparent px-2.5 py-2 text-left transition-all wide:w-full',
                    active ? 'bg-background shadow-sm dark:border-input dark:bg-input/30' : 'text-muted-foreground active:bg-accent',
                  )}
                >
                  <t.icon className={cn('size-4 shrink-0', active ? 'text-foreground' : 'text-muted-foreground/70')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-[13px] leading-tight whitespace-nowrap', active ? 'font-medium text-foreground' : 'text-foreground/75')}>{t.label}</span>
                    <span className="mt-0.5 hidden truncate text-[10px] text-muted-foreground wide:block">{t.sub}</span>
                  </span>
                </button>
              )
            })}
          </div>
          <div className="mt-2 hidden flex-col gap-1 text-[10.5px] text-muted-foreground wide:flex">
            <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-success" />所有修改即时生效并保存</span>
            <span className="text-muted-foreground/70">影响平衡项计入指纹、对局中锁定 · 其余仅本机实时生效</span>
          </div>
        </div>

        <div className="mt-3 min-w-0 wide:mt-0">
          {tab === 'general' && (
            <div className="grid items-start gap-3 wide:grid-cols-2">
              {/* 外观主题 */}
              <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 wide:col-span-2">
                <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Sun className="size-4 text-brand" />外观主题</h2>
                  <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-[10.5px] font-medium text-muted-foreground">
                    <span className={cn('size-1.5 rounded-full', resolvedTheme === 'dark' ? 'bg-indigo-400' : 'bg-amber-400')} />
                    当前 · {resolvedTheme === 'dark' ? '黑夜' : '白天'}
                    {ui.theme === 'system' ? ' · 跟随系统' : ui.theme === 'time' ? ' · 跟随时间' : ''}
                  </span>
                </div>
                <p className="mb-3 max-w-[560px] text-[12px] leading-relaxed text-muted-foreground">
                  界面提供白天与黑夜两套配色。跟随时间会按现实时间自动切换（{DAY_START_HOUR}:00–{NIGHT_START_HOUR}:00 为白天，其余为黑夜）；跟随系统则与设备的浅色 / 深色外观保持一致。
                </p>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {([
                    { value: 'system', label: '跟随系统', hint: '同步设备外观', icon: Monitor },
                    { value: 'light', label: '固定白天', hint: '始终浅色界面', icon: Sun },
                    { value: 'dark', label: '固定黑夜', hint: '始终深色界面', icon: Moon },
                    { value: 'time', label: '跟随时间', hint: `${DAY_START_HOUR}–${NIGHT_START_HOUR} 点白天`, icon: Clock3 },
                  ] as { value: ThemePreference; label: string; hint: string; icon: React.ComponentType<{ className?: string }> }[]).map((t) => {
                    const active = ui.theme === t.value
                    return (
                      <button
                        key={t.value}
                        type="button"
                        aria-pressed={active}
                        onClick={() => updateUi({ theme: t.value })}
                        className={cn(
                          'press relative flex min-h-[68px] items-center gap-2.5 rounded-xl border px-3 py-2.5 text-left transition-all',
                          active
                            ? 'border-foreground/20 bg-accent text-foreground shadow-sm'
                            : 'border-border/70 bg-card/60 text-foreground/80 hover:bg-accent/50 active:bg-accent',
                        )}
                      >
                        <span className={cn('grid size-8 shrink-0 place-items-center rounded-lg', active ? 'bg-background text-foreground shadow-sm' : 'bg-muted text-muted-foreground')}>
                          <t.icon className="size-4" />
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-[13px] leading-tight font-medium">{t.label}</span>
                          <span className="mt-0.5 block truncate text-[10.5px] text-muted-foreground">{t.hint}</span>
                        </span>
                        {active && <Check className="absolute top-2 right-2 size-3.5 text-foreground" strokeWidth={2.5} />}
                      </button>
                    )
                  })}
                </div>
              </section>

              {/* 主界面背景 */}
              <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 wide:col-span-2">
                <div className="mb-2.5 flex items-center justify-between gap-2">
                  <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Palette className="size-4 text-brand" />主界面背景</h2>
                  <Button variant="ghost" className="tap press h-9 shrink-0 px-2 text-[12px] text-muted-foreground" onClick={() => updateUi({ backgroundSpeed: 34, backgroundDirection: 1, backgroundPaused: false, backgroundZoom: 1 })}>
                    <RotateCcw className="size-3.5" />恢复默认
                  </Button>
                </div>
                <p className="mb-3 max-w-[520px] text-[12px] leading-relaxed text-muted-foreground">
                  一个没有边界的迷宫：你站在某面墙顶向外瞭望，整座迷宫在地平线上慢慢转。配色取自当前世界的视觉配置，这里控制转速、方向与视野。
                </p>
                <div className="grid items-start gap-3 sm:grid-cols-2 wide:grid-cols-3">
                  <div className="space-y-2 rounded-lg bg-muted/50 p-3">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="flex items-center gap-1.5 font-medium"><RotateCw className="size-3.5 text-muted-foreground" />旋转速度</span>
                      <span className="text-muted-foreground tabular">{ui.backgroundSpeed} / 100</span>
                    </div>
                    <Slider value={ui.backgroundSpeed} min={0} max={100} step={1} onValueChange={(v) => updateUi({ backgroundSpeed: v })} aria-label="背景旋转速度" />
                    <div className="hidden justify-between text-[10px] text-muted-foreground/60 sm:flex"><span>静止</span><span>缓慢</span><span>快速</span></div>
                  </div>
                  <div className="space-y-2 rounded-lg bg-muted/50 p-3">
                    <div className="text-[12px] font-medium">旋转方向</div>
                    <Segmented
                      value={ui.backgroundDirection === 1 ? 'cw' : 'ccw'}
                      onValueChange={(v) => updateUi({ backgroundDirection: v === 'cw' ? 1 : -1 })}
                      options={[{ value: 'cw', label: '顺时针' }, { value: 'ccw', label: '逆时针' }]}
                      className="w-full max-w-[320px] [&>button]:flex-1"
                    />
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-[11px] text-muted-foreground">暂停转动</span>
                      <Switch checked={ui.backgroundPaused} onCheckedChange={(v) => updateUi({ backgroundPaused: v })} aria-label="暂停背景旋转" />
                    </div>
                  </div>
                  <div className="space-y-2 rounded-lg bg-muted/50 p-3">
                    <div className="flex items-center justify-between text-[12px]">
                      <span className="flex items-center gap-1.5 font-medium"><ZoomIn className="size-3.5 text-muted-foreground" />背景缩放</span>
                      <span className="text-muted-foreground tabular">{Math.round(ui.backgroundZoom * 100)}%</span>
                    </div>
                    <Slider value={ui.backgroundZoom} min={0.8} max={1.5} step={0.05} onValueChange={(v) => updateUi({ backgroundZoom: Math.round(v * 100) / 100 })} aria-label="背景缩放" />
                    <div className="hidden justify-between text-[10px] text-muted-foreground/60 sm:flex"><span>更密</span><span>标准</span><span>更近</span></div>
                  </div>
                </div>
              </section>

              {/* 联机身份 */}
              <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Wifi className="size-4 text-success" />联机身份</h2>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">昵称与服务器地址会随邀请一起使用；联机是可选项，不影响单人玩法。</p>
                <div className="mt-4 grid gap-3">
                  <div className="space-y-1.5">
                    <Label className="text-[11.5px] text-muted-foreground"><UserRound className="size-3.5" />昵称</Label>
                    <div className="flex gap-2">
                      <Input value={ui.nickname} maxLength={16} onChange={(e) => updateUi({ nickname: e.target.value })} placeholder="输入昵称" className="h-11 lg:h-8" />
                      <Button variant="outline" size="sm" onClick={() => updateUi({ nickname: defaultUiSettings().nickname })}>随机</Button>
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-[11.5px] text-muted-foreground"><Server className="size-3.5" />局域网服务端地址</Label>
                    <Input value={ui.serverUrl} onChange={(e) => updateUi({ serverUrl: e.target.value })} placeholder={net.resolvedUrl} className="h-11 font-mono text-[11.5px] lg:h-8" />
                    <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] text-muted-foreground">
                      <span>留空则自动使用本机地址：<code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px] text-foreground/75">{net.resolvedUrl}</code></span>
                      <span className="inline-flex items-center gap-1.5">
                        {net.status === 'connected' ? <><span className="size-1.5 rounded-full bg-success" />已连接服务端</> : net.status === 'connecting' ? '连接中…' : <><span className="size-1.5 rounded-full bg-muted-foreground/40" />未连接</>}
                      </span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-dashed bg-background/25 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                    服务端单独交付在项目的 <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">server/</code> 目录：<code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">cd server &amp;&amp; npm install &amp;&amp; npm start</code>，默认监听 <code className="font-mono text-[10px]">8787</code> 端口。
                  </div>
                </div>
              </section>

              {/* 数据管理 */}
              <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
                <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Database className="size-4 text-brand" />数据管理</h2>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">所有数据保存在当前浏览器本地。世界配置自包含，可跨设备迁移；历史记录按「影响平衡的配置」指纹归档。</p>
                <div className="mt-4 grid grid-cols-3 gap-2">
                  <div className="rounded-lg bg-muted/50 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">世界</div>
                    <div className="mt-0.5 text-[17px] font-semibold tabular">{worlds.length}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">计时对局</div>
                    <div className="mt-0.5 text-[17px] font-semibold tabular">{runs.length}</div>
                  </div>
                  <div className="rounded-lg bg-muted/50 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">当前世界</div>
                    <div className="mt-0.5 truncate text-[12px] font-semibold">{app.currentWorld.name}</div>
                  </div>
                </div>
                <div className="mt-3.5 flex flex-wrap gap-2">
                  <Button variant="outline" size="sm" onClick={exportBackup}><ArrowDownToLine className="size-3.5" />导出全部数据</Button>
                  <Button variant="outline" size="sm" onClick={() => setResetPlayerOpen(true)}><RotateCcw className="size-3.5" />重置视觉与操控</Button>
                  <Button variant="outline" size="sm" onClick={() => setResetUiOpen(true)}><RotateCcw className="size-3.5" />重置背景偏好</Button>
                  <Button variant="ghost" size="sm" className="text-destructive hover:bg-destructive/10" disabled={runs.length === 0} onClick={() => setClearRunsOpen(true)}>
                    <Trash2 className="size-3.5" />清空历史记录
                  </Button>
                </div>
                <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted-foreground/70">
                  「导出全部数据」会下载一个包含玩家配置、全部世界（世界配置已完整固定）与历史记录的 JSON 备份文件。
                </p>
              </section>

              {/* 机制速查 */}
              <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10 wide:col-span-2">
                <h2 className="flex items-center gap-2 text-[14px] font-semibold"><BookOpen className="size-4 text-brand" />机制速查</h2>
                <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                  {[
                    { icon: <Clock3 className="size-4" />, title: '计时从第一步开始', desc: '只有当你真正离开起点、开始走动时，计时才开始。暂停时不计时。' },
                    { icon: <Sparkles className="size-4" />, title: '一异即分', desc: '玩法、对局模式、插件，以及任一「影响平衡」的配置（世界配置中的生成/迷雾/玩法项，玩家的疾跑与小地图等）不同，即形成新赛道。' },
                    { icon: <Trophy className="size-4" />, title: '三种对局模式', desc: '娱乐：不计时、不计分、不留档。竞速：只记用时。竞赛：同时记录用时与可追溯的计分明细。' },
                    { icon: <ShieldCheck className="size-4" />, title: '世界是自包含的', desc: '每个世界完整保存自己的世界配置；导出即固定，导入即用。' },
                  ].map((item) => (
                    <div key={item.title} className="rounded-lg border border-border/70 bg-muted/40 p-3">
                      <div className="flex items-center gap-2 text-[12.5px] font-medium"><span className="text-brand">{item.icon}</span>{item.title}</div>
                      <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{item.desc}</p>
                    </div>
                  ))}
                </div>
                <div className="mt-3 rounded-lg border border-dashed px-3 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  <b className="font-medium text-foreground/80">配置是这样分工的：</b>世界配置（生成、迷雾、玩法元素与规则）属于世界；视觉、控制、界面属于玩家本机。但「是否计入一异即分」只由平衡度评审决定，与分类无关：影响平衡的项（生成/迷雾能见度/玩法元素、疾跑倍率与触发、小地图显示与传送等）共同组成指纹并在对局中锁定；不计指纹的项（灵敏度、FOV、双指缩放、配色、视角摇晃、准心、雾气观感等）属个体适配，随时可改、游戏内实时生效。评审流程见仓库 <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">docs/agents/config-balance.md</code>。
                </div>
              </section>
            </div>
          )}

          {(tab === 'visual' || tab === 'control' || tab === 'interface') && (
            <div className="grid items-start gap-4 wide:grid-cols-[minmax(0,1fr)_248px]">
              <div className="min-w-0 space-y-4">
                <div className="rounded-xl border border-dashed border-border bg-card/50 px-3 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
                  <Info className="mr-1 inline size-3.5 align-[-2px]" />
                  {(() => {
                    const keys = CATEGORY_KEYS[tab]
                    const ranked = keys.filter((k) => isRankedKey(k)).length
                    const local = keys.length - ranked
                    return `${CATEGORY_META.find((c) => c.id === tab)?.description} 本页 ${ranked} 项影响平衡（计入「一异即分」指纹，对局中锁定），${local} 项不计指纹（仅本机、即时生效）。`
                  })()}
                </div>
                <ConfigForm
                  key={tab}
                  mode={app.currentWorld.mode}
                  value={{}}
                  effective={currentConfig}
                  onChange={updateField}
                  sections={tab === 'visual' ? VISUAL_SECTIONS : tab === 'control' ? CONTROL_SECTIONS : INTERFACE_SECTIONS}
                  defaultOpen={[tab === 'visual' ? 'visual' : tab === 'control' ? 'control' : 'minimap']}
                  allowCollapse={false}
                  sectionLayout="chips"
                />
              </div>
              <aside className="min-w-0 space-y-3 wide:sticky wide:top-0">
                <div className="rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
                  <div className="text-[12px] font-medium">当前玩家配置速览</div>
                  <div className="mt-2.5 grid grid-cols-2 gap-2">
                    {[
                      { label: '视野', value: `${currentConfig.fov}°${currentConfig.pinchFovEnabled ? ' · 双指' : ''}` },
                      { label: '准心', value: currentConfig.crosshairEnabled ? '显示' : '关闭' },
                      { label: '视角摇晃', value: currentConfig.viewBob <= 0 ? '关闭' : `${currentConfig.viewBob}%` },
                      { label: '灵敏度', value: `×${currentConfig.sensitivity.toFixed(2)}` },
                      { label: '疾跑', value: currentConfig.sprintMultiplier <= 1 ? '关闭' : `×${currentConfig.sprintMultiplier.toFixed(2)}` },
                      { label: '小地图', value: currentConfig.minimapEnabled ? (currentConfig.minimapMode === 'compass' ? `罗盘 ${currentConfig.minimapRadius}` : '全局') : '关闭' },
                      { label: '配色', value: `${currentConfig.wallColor} / ${currentConfig.skyColor}` },
                    ].map((s) => (
                      <div key={s.label} className="rounded-lg border border-border/70 bg-muted/40 px-2.5 py-2">
                        <div className="text-[10px] text-muted-foreground">{s.label}</div>
                        <div className="mt-0.5 truncate text-[12px] font-medium">{s.value}</div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="rounded-xl bg-card p-3.5 ring-1 ring-foreground/10">
                  <div className="text-[12px] font-medium">当前世界摘要</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {summaryStatsList.slice(0, 4).map((s) => (
                      <span key={s.label} className="rounded-full border bg-background/30 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                        {s.label} <span className="text-foreground/80">{s.value}</span>
                      </span>
                    ))}
                  </div>
                  <p className="mt-2 text-[10.5px] leading-relaxed text-muted-foreground/70">
                    世界配置请在世界编辑页修改；准备页也支持「临时调整世界配置」开一局而不写回世界。
                  </p>
                </div>
                <div className="rounded-xl border border-dashed border-border p-3 text-[11px] leading-relaxed text-muted-foreground">
                  <b className="font-medium text-foreground/80">游戏内也能改：</b>暂停时打开「画面与控制」，或点击游戏顶部的滑杆按钮，即可实时调整不计指纹的本机项；影响平衡的项按开局时配置锁定。
                </div>
              </aside>
            </div>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={clearRunsOpen}
        onClose={() => setClearRunsOpen(false)}
        onConfirm={() => { clearRuns(); toast('历史记录已清空', { tone: 'default' }) }}
        title="清空全部历史记录？"
        description={`将删除本机保存的 ${runs.length} 条计时记录与计分详情。世界与玩家配置不受影响，此操作无法撤销。`}
        confirmText="清空记录"
        destructive
      />
      <ConfirmDialog
        open={resetUiOpen}
        onClose={() => setResetUiOpen(false)}
        onConfirm={() => {
          const d = defaultUiSettings()
          updateUi({ backgroundSpeed: d.backgroundSpeed, backgroundDirection: d.backgroundDirection, backgroundPaused: false, backgroundZoom: d.backgroundZoom })
          toast('主界面背景偏好已恢复默认', { tone: 'success' })
        }}
        title="重置背景偏好？"
        description="背景转速、方向与缩放会恢复默认；昵称、服务器地址、视觉/控制/界面配置、世界与历史记录都会保留。"
        confirmText="重置偏好"
      />
      <ConfirmDialog
        open={resetPlayerOpen}
        onClose={() => setResetPlayerOpen(false)}
        onConfirm={() => {
          resetPlayerSettings()
          toast('视觉、控制与界面配置已恢复默认', { tone: 'success' })
        }}
        title="重置视觉与操控配置？"
        description="配色、视野、双指缩放、视角摇晃、准心、灵敏度、疾跑模式与小地图设置会恢复默认；世界与历史记录不受影响。"
        confirmText="恢复默认"
      />
    </PageShell>
  )
}
