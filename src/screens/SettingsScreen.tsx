import * as React from 'react'
import {
  ArrowDownToLine, BookOpen, Clock3, Database, Gauge, History, Info, Keyboard, Layers, MousePointer2, Palette,
  RotateCcw, RotateCw, Save, Server, Settings2, ShieldCheck, Timer, Trash2, Trophy, UserRound, Wifi, ZoomIn, Check, Sparkles,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import { useNet } from '@/lib/net'
import {
  CONFIG_SECTIONS, DEFAULT_CONFIG, MODES, SESSIONS, fingerprintConfig, resolveConfig, summaryStats,
} from '@/lib/config'
import { cn, formatTime } from '@/lib/utils'
import { defaultUiSettings, downloadJson, exportWorldBundle, normalizeGlobalConfig } from '@/lib/storage'
import { PageShell, SectionTitle } from '@/components/bits'
import { ConfigForm, FogPreview } from '@/components/ConfigForm'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input, Label } from '@/components/ui/input'
import { Segmented } from '@/components/ui/segmented'
import { Slider } from '@/components/ui/slider'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '@/components/ui/overlay'
import { useToast } from '@/components/ui/toast'
import type { MazeConfig } from '@/lib/types'

export function SettingsScreen({ initialTab = 'general' }: { initialTab?: 'general' | 'config' }) {
  const app = useApp()
  const net = useNet()
  const toast = useToast()
  const { ui, updateUi, globalConfig, setGlobalConfig, worlds, runs, clearRuns, pop } = app
  const [tab, setTab] = React.useState<'general' | 'config'>(initialTab)
  const [draft, setDraft] = React.useState<MazeConfig>(() => structuredClone(globalConfig))
  const [discardOpen, setDiscardOpen] = React.useState(false)
  const [clearRunsOpen, setClearRunsOpen] = React.useState(false)
  const [resetUiOpen, setResetUiOpen] = React.useState(false)

  const normalizedDraft = React.useMemo(() => normalizeGlobalConfig(draft), [draft])
  const dirty = React.useMemo(() => JSON.stringify(normalizedDraft) !== JSON.stringify(globalConfig), [normalizedDraft, globalConfig])
  const effectiveDraft = React.useMemo(() => resolveConfig(normalizedDraft, normalizedDraft), [normalizedDraft])

  const saveGlobal = () => {
    setGlobalConfig(normalizedDraft)
    setDraft(normalizedDraft)
    toast('全局配置已保存 · 所有「沿用全局」的字段立即生效', { tone: 'success' })
  }

  const handleBack = () => {
    if (dirty) setDiscardOpen(true)
    else pop()
  }

  const setDraftField = (key: keyof MazeConfig, value: unknown) => {
    setDraft((d) => ({ ...d, [key]: value } as MazeConfig))
  }

  const exportBackup = () => {
    const data = {
      format: 'maze-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      globalConfig: normalizedDraft,
      worlds: worlds.map((w) => exportWorldBundle(w, normalizedDraft)),
      runs,
    }
    downloadJson(`maze-worlds-backup-${new Date().toISOString().slice(0, 10)}.json`, data)
    toast('已导出备份文件（全局配置、全部世界与历史记录）', { tone: 'success' })
  }

  return (
    <PageShell
      title="设置"
      subtitle="全局配置、主界面背景、操控与本地数据"
      onBack={handleBack}
      wide
      footer={
        <div className="safe-bottom relative z-20 shrink-0 border-t border-border/70 bg-background/85 px-4 py-3 backdrop-blur-xl wide:py-2">
          <div className="mx-auto flex max-w-[1120px] items-center gap-3">
            <div className="hidden min-w-0 flex-1 sm:block">
              <div className="truncate text-[13px] font-medium">{dirty ? '全局配置有未保存的修改' : '全局配置已是最新'}</div>
              <div className="truncate text-[11px] text-muted-foreground">
                {dirty ? '保存后，所有未覆盖该字段的世界会立即采用新值。' : '界面、背景与联机设置会即时保存。'}
              </div>
            </div>
            <Button size="lg" className="h-11 flex-1 lg:min-w-[210px] lg:flex-none" disabled={!dirty} onClick={saveGlobal}>
              <Save className="size-4" />保存全局配置
            </Button>
          </div>
        </div>
      }
    >
      {/* 页签：横屏是左侧竖排导轨，竖屏是顶部两格 */}
      <div className="wide:grid wide:grid-cols-[170px_minmax(0,1fr)] wide:items-start wide:gap-4">
        <div className="wide:sticky wide:top-0">
          <div className="flex w-full gap-px border border-border bg-border/50 wide:flex-col">
            {([
              { id: 'general', icon: Settings2, label: '界面与数据', sub: '背景 · 手感 · 数据' },
              { id: 'config', icon: Database, label: '全局配置', sub: '世界未覆盖的字段' },
            ] as const).map((t) => {
              const active = tab === t.id
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTab(t.id)}
                  className={cn('press relative flex min-h-11 flex-1 items-center gap-2 px-3 py-2.5 text-left wide:w-full', active ? 'bg-[#12141a]' : 'bg-background active:bg-accent')}
                >
                  <t.icon className={cn('size-4 shrink-0', active ? 'text-[var(--ember)]' : 'text-muted-foreground/60')} />
                  <span className="min-w-0 flex-1">
                    <span className={cn('block text-[13px] leading-tight', active ? 'font-medium' : 'text-foreground/70')}>{t.label}</span>
                    <span className="mt-0.5 hidden truncate text-[10px] text-muted-foreground/70 wide:block">{t.sub}</span>
                  </span>
                  {t.id === 'config' && dirty && <span className="size-1.5 shrink-0 rounded-full bg-[var(--ember)]" />}
                  {active && <span className="absolute inset-y-0 left-0 w-[2px] bg-[var(--ember)] wide:block" />}
                </button>
              )
            })}
          </div>
          <div className="mt-2 hidden flex-col gap-1 text-[10.5px] text-muted-foreground wide:flex">
            <span className="inline-flex items-center gap-1.5"><span className="size-1.5 rounded-full bg-[var(--jade)]" />界面设置即时保存</span>
            <span className="text-muted-foreground/60">全局配置需手动保存</span>
          </div>
        </div>
        <div className="mt-3 min-w-0 wide:mt-0">

      {tab === 'general' && (
        <div className="grid items-start gap-3 wide:grid-cols-2">
          {/* 主界面背景 */}
          <section className="rounded-[3px] border bg-card/65 p-4 wide:col-span-2">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Palette className="size-4 text-[#f2a65a]" />主界面背景</h2>
                <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
                  一个没有边界的迷宫：你站在某面墙顶向外瞭望，整座迷宫在地平线上慢慢转。配色取自当前世界，这里控制转速、方向与视野。
                </p>
              </div>
              <Button variant="ghost" className="press h-11 shrink-0 px-2 text-muted-foreground lg:h-7" onClick={() => updateUi({ backgroundSpeed: 34, backgroundDirection: 1, backgroundPaused: false, backgroundZoom: 1 })}>
                <RotateCcw className="size-3" />恢复默认
              </Button>
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-2 rounded-[3px] bg-background/40 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-1.5 font-medium"><RotateCw className="size-3.5 text-muted-foreground" />旋转速度</span>
                  <span className="text-muted-foreground tabular">{ui.backgroundSpeed} / 100</span>
                </div>
                <Slider value={ui.backgroundSpeed} min={0} max={100} step={1} onValueChange={(v) => updateUi({ backgroundSpeed: v })} aria-label="背景旋转速度" />
                <div className="flex justify-between text-[10px] text-muted-foreground/60"><span>静止</span><span>缓慢</span><span>快速</span></div>
              </div>
              <div className="space-y-2 rounded-[3px] bg-background/40 p-3">
                <div className="text-[12px] font-medium">旋转方向</div>
                <Segmented
                  value={ui.backgroundDirection === 1 ? 'cw' : 'ccw'}
                  onValueChange={(v) => updateUi({ backgroundDirection: v === 'cw' ? 1 : -1 })}
                  options={[{ value: 'cw', label: '顺时针' }, { value: 'ccw', label: '逆时针' }]}
                  className="w-full [&>button]:flex-1"
                />
                <div className="flex items-center justify-between pt-1">
                  <span className="text-[11px] text-muted-foreground">暂停转动</span>
                  <Switch checked={ui.backgroundPaused} onCheckedChange={(v) => updateUi({ backgroundPaused: v })} aria-label="暂停背景旋转" />
                </div>
              </div>
              <div className="space-y-2 rounded-[3px] bg-background/40 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-1.5 font-medium"><ZoomIn className="size-3.5 text-muted-foreground" />背景缩放</span>
                  <span className="text-muted-foreground tabular">{Math.round(ui.backgroundZoom * 100)}%</span>
                </div>
                <Slider value={ui.backgroundZoom} min={0.8} max={1.5} step={0.05} onValueChange={(v) => updateUi({ backgroundZoom: Math.round(v * 100) / 100 })} aria-label="背景缩放" />
                <div className="flex justify-between text-[10px] text-muted-foreground/60"><span>更密</span><span>标准</span><span>更近</span></div>
              </div>
              <div className="relative hidden overflow-hidden rounded-[3px] border bg-[#0a0b0f] p-3 lg:block">
                <div
                  className="absolute inset-0 opacity-50"
                  style={{
                    backgroundImage: `repeating-linear-gradient(90deg, ${effectiveDraft.wallColor}40 0 2px, transparent 2px 12px), repeating-linear-gradient(0deg, ${effectiveDraft.wallColor}30 0 2px, transparent 2px 12px)`,
                    transform: `rotate(${ui.backgroundDirection * (ui.backgroundSpeed / 100) * 22}deg) scale(${1.1 + (ui.backgroundZoom - 1) * 1.5})`,
                    transition: 'transform 0.3s ease',
                  }}
                />
                <div className="relative flex h-full flex-col justify-end">
                  <span className="font-mono text-[9px] tracking-[0.18em] text-white/50">LIVE SENSE</span>
                  <span className="text-[11px] text-white/75">速度 / 方向 / 缩放实时预览</span>
                </div>
              </div>
            </div>
          </section>

          {/* 操控 */}
          <section className="rounded-[3px] border bg-card/65 p-4">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Gauge className="size-4 text-[#f2a65a]" />操控手感</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">鼠标锁定视角与触屏拖动视角共用同一灵敏度。</p>
            <div className="mt-4 space-y-3">
              <div className="space-y-2 rounded-[3px] bg-background/40 p-3">
                <div className="flex items-center justify-between text-[12px]">
                  <span className="flex items-center gap-1.5 font-medium"><MousePointer2 className="size-3.5 text-muted-foreground" />视角灵敏度</span>
                  <span className="text-muted-foreground tabular">× {ui.sensitivity.toFixed(2)}</span>
                </div>
                <Slider value={ui.sensitivity} min={0.4} max={2.2} step={0.05} onValueChange={(v) => updateUi({ sensitivity: Math.round(v * 100) / 100 })} aria-label="视角灵敏度" />
                <div className="flex justify-between text-[10px] text-muted-foreground/60"><span>沉稳</span><span>标准</span><span>灵敏</span></div>
              </div>
              <div className="grid gap-2 rounded-[3px] bg-background/40 p-3 text-[11.5px] leading-relaxed text-muted-foreground">
                <div className="flex items-start gap-2"><Keyboard className="mt-0.5 size-3.5 shrink-0" /><span><b className="font-medium text-foreground/80">电脑：</b>WASD / 方向键移动，点击画面锁定鼠标或按住拖动看向，Shift 疾跑，E 交互（梯子 / 镐子），Q 标记路标，X 抹去路标，T 路标传送，R 相位共鸣，Z / C 翻滚（六自由度），Esc 暂停。</span></div>
                <div className="flex items-start gap-2"><MousePointer2 className="mt-0.5 size-3.5 shrink-0" /><span><b className="font-medium text-foreground/80">手机：</b>左下摇杆移动，在画面上拖动看向；右下按钮负责疾跑、路标、镐子与攀爬；小地图可直接点击传送（若已开启）。</span></div>
              </div>
            </div>
          </section>

          {/* 联机身份 */}
          <section className="rounded-[3px] border bg-card/65 p-4">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Wifi className="size-4 text-emerald-300" />联机身份</h2>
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
                    {net.status === 'connected' ? <><span className="size-1.5 rounded-full bg-emerald-400" />已连接服务端</> : net.status === 'connecting' ? '连接中…' : <><span className="size-1.5 rounded-full bg-white/25" />未连接</>}
                  </span>
                </div>
              </div>
              <div className="rounded-[3px] border border-dashed bg-background/25 px-3 py-2.5 text-[11px] leading-relaxed text-muted-foreground">
                服务端单独交付在项目的 <code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">server/</code> 目录：<code className="rounded bg-muted px-1 py-0.5 font-mono text-[10px]">cd server &amp;&amp; npm install &amp;&amp; npm start</code>，默认监听 <code className="font-mono text-[10px]">8787</code> 端口。
              </div>
            </div>
          </section>

          {/* 数据管理 */}
          <section className="rounded-[3px] border bg-card/65 p-4">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Database className="size-4 text-[#f2a65a]" />数据管理</h2>
            <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">所有数据保存在当前浏览器本地。世界文件可跨设备迁移；历史记录按配置归档，不随世界删除而丢失。</p>
            <div className="mt-4 grid grid-cols-3 gap-2">
              <div className="rounded-[3px] bg-background/40 px-2.5 py-2">
                <div className="text-[10px] text-muted-foreground">世界</div>
                <div className="mt-0.5 text-[17px] font-semibold tabular">{worlds.length}</div>
              </div>
              <div className="rounded-[3px] bg-background/40 px-2.5 py-2">
                <div className="text-[10px] text-muted-foreground">计时对局</div>
                <div className="mt-0.5 text-[17px] font-semibold tabular">{runs.length}</div>
              </div>
              <div className="rounded-[3px] bg-background/40 px-2.5 py-2">
                <div className="text-[10px] text-muted-foreground">全局覆盖</div>
                <div className="mt-0.5 text-[17px] font-semibold tabular">{Object.keys(DEFAULT_CONFIG).length}<span className="text-[11px] font-normal text-muted-foreground"> 项字段</span></div>
              </div>
            </div>
            <div className="mt-3.5 flex flex-wrap gap-2">
              <Button variant="outline" size="sm" onClick={exportBackup}><ArrowDownToLine className="size-3.5" />导出全部数据</Button>
              <Button variant="outline" size="sm" onClick={() => setResetUiOpen(true)}><RotateCcw className="size-3.5" />重置界面偏好</Button>
              <Button variant="ghost" size="sm" className="text-red-300/85 hover:bg-red-400/10 hover:text-red-300" disabled={runs.length === 0} onClick={() => setClearRunsOpen(true)}>
                <Trash2 className="size-3.5" />清空历史记录
              </Button>
            </div>
            <p className="mt-2.5 text-[10.5px] leading-relaxed text-muted-foreground/70">
              「导出全部数据」会下载一个包含全局配置、全部世界（配置已展开）与历史记录的 JSON 备份文件，可用于留档或手动恢复。
            </p>
          </section>

          {/* 机制速查 */}
          <section className="rounded-[3px] border bg-card/65 p-4 wide:col-span-2">
            <h2 className="flex items-center gap-2 text-[14px] font-semibold"><BookOpen className="size-4 text-[#f2a65a]" />机制速查</h2>
            <div className="mt-3 grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              {[
                { icon: <Clock3 className="size-4" />, title: '计时从第一步开始', desc: '只有当你真正离开起点、开始走动时，计时才开始。暂停时不计时。' },
                { icon: <Sparkles className="size-4" />, title: '一异即分', desc: '玩法、对局模式或任意配置项不同——哪怕只是换了一种墙色——都会形成独立的记录组与赛道。' },
                { icon: <Trophy className="size-4" />, title: '三种对局模式', desc: '娱乐：不计时、不计分、不留档。竞速：只记用时。竞赛：同时记录用时与可追溯的计分明细。' },
                { icon: <ShieldCheck className="size-4" />, title: '世界是自包含的', desc: '未覆盖字段沿用全局配置；导出世界时会把所有继承项展开为固定值，导入即用、不依赖本机设置。' },
              ].map((item) => (
                <div key={item.title} className="rounded-[3px] border bg-background/30 p-3">
                  <div className="flex items-center gap-2 text-[12.5px] font-medium"><span className="text-[#f2a65a]">{item.icon}</span>{item.title}</div>
                  <p className="mt-1.5 text-[11.5px] leading-relaxed text-muted-foreground">{item.desc}</p>
                </div>
              ))}
            </div>
            <div className="mt-3 rounded-[3px] border border-dashed px-3 py-2.5 text-[11.5px] leading-relaxed text-muted-foreground">
              <b className="font-medium text-foreground/80">迷雾的三段设计：</b>开局初段强调「迷雾感」，中段短暂打开能见度让你确认方向，后段逐步收紧视野、压暗环境并让提灯闪烁，进入「恐怖氛围」。迷雾强度 0 表示完全关闭。
            </div>
          </section>
        </div>
      )}

      {tab === 'config' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_312px] lg:items-start">
          <div className="min-w-0 space-y-4">
            <div className="rounded-[3px] border bg-card/65 p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0 flex-1">
                  <h2 className="flex items-center gap-2 text-[14px] font-semibold"><Database className="size-4 text-[#f2a65a]" />全局配置</h2>
                  <p className="mt-1.5 max-w-2xl text-[12px] leading-relaxed text-muted-foreground">
                    全局配置是每个世界的兜底值，<b className="font-medium text-foreground/80">仅当世界某一项明确为「沿用全局」时才生效</b>。世界一旦覆盖了某项，之后全局怎么改都不会影响它。
                  </p>
                </div>
                {dirty && <Badge variant="brand" className="shrink-0 font-normal"><span className="size-1.5 rounded-full bg-[#f2a65a]" />有未保存修改</Badge>}
              </div>
            </div>
            <ConfigForm
              mode="custom"
              value={draft}
              effective={effectiveDraft}
              onChange={setDraftField}
              sections={CONFIG_SECTIONS}
              defaultOpen={['maze', 'visual']}
            />
          </div>
          <aside className="min-w-0 space-y-3 lg:sticky lg:top-5">
            <div className="rounded-[3px] border bg-card/65 p-3.5">
              <div className="text-[12px] font-medium">当前全局值速览</div>
              <div className="mt-2.5 grid grid-cols-2 gap-2">
                {[
                  { label: '基础尺寸', value: `${effectiveDraft.width}×${effectiveDraft.height}` },
                  { label: '生成算法', value: effectiveDraft.algorithm === 'dfs' ? '深度优先' : effectiveDraft.algorithm === 'prim' ? '随机 Prim' : 'Kruskal' },
                  { label: '迷雾', value: effectiveDraft.fogStrength === 0 ? '关闭' : `${effectiveDraft.fogStrength} 级` },
                  { label: '视野', value: `${effectiveDraft.fov}°` },
                  { label: '疾跑', value: effectiveDraft.sprintMultiplier <= 1 ? '关闭' : `× ${effectiveDraft.sprintMultiplier.toFixed(2)}` },
                  { label: '小地图', value: effectiveDraft.minimapEnabled ? (effectiveDraft.minimapMode === 'compass' ? `罗盘 ${effectiveDraft.minimapRadius}` : '全局') : '关闭' },
                ].map((s) => (
                  <div key={s.label} className="rounded-[3px] border bg-background/30 px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">{s.label}</div>
                    <div className="mt-0.5 truncate text-[12px] font-medium">{s.value}</div>
                  </div>
                ))}
              </div>
            </div>
            <div className="rounded-[3px] border bg-card/65 p-3.5">
              <div className="text-[12px] font-medium">迷雾阶段预览</div>
              <p className="mt-1 mb-2.5 text-[11px] leading-relaxed text-muted-foreground">按当前全局迷雾强度估算的实际能见距离（格）。</p>
              <FogPreview cfg={effectiveDraft} />
            </div>
            <div className="rounded-[3px] border border-dashed p-3 text-[11px] leading-relaxed text-muted-foreground">
              <Info className="mr-1 inline size-3.5 align-[-2px]" />
              修改并保存后，所有没有覆盖该字段的世界都会立即使用新值；已经固定的字段保持不变。
            </div>
          </aside>
        </div>
      )}

        </div>
      </div>

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => { setDraft(structuredClone(globalConfig)); pop() }}
        title="放弃未保存的全局配置修改？"
        description="离开后，本次对全局配置的改动会丢失。界面与背景设置已经即时保存，不受影响。"
        confirmText="放弃修改"
        destructive
      />
      <ConfirmDialog
        open={clearRunsOpen}
        onClose={() => setClearRunsOpen(false)}
        onConfirm={() => { clearRuns(); toast('历史记录已清空', { tone: 'default' }) }}
        title="清空全部历史记录？"
        description={`将删除本机保存的 ${runs.length} 条计时记录与计分详情。世界与全局配置不受影响，此操作无法撤销。`}
        confirmText="清空记录"
        destructive
      />
      <ConfirmDialog
        open={resetUiOpen}
        onClose={() => setResetUiOpen(false)}
        onConfirm={() => {
          const d = defaultUiSettings()
          updateUi({ backgroundSpeed: d.backgroundSpeed, backgroundDirection: d.backgroundDirection, backgroundPaused: false, backgroundZoom: d.backgroundZoom, sensitivity: d.sensitivity })
          toast('界面偏好已恢复默认（昵称与服务器地址保留）', { tone: 'success' })
        }}
        title="重置界面偏好？"
        description="背景转速、方向、缩放与视角灵敏度会恢复默认；昵称、服务器地址、世界与历史记录都会保留。"
        confirmText="重置偏好"
      />
    </PageShell>
  )
}
