import * as React from 'react'
import {
  AlertTriangle, Check, ChevronDown, Code2, Pencil, Play, Plus, RotateCcw, Save, Sparkles, Trash2, X, Plug, Info,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import type { ConfigOverrides, MazeConfig, ModeId, World, WorldPlugin } from '@/lib/types'
import {
  DEFAULT_CONFIG, MODES, MODE_ORDER, configDigest, resolveConfig, summaryStats,
} from '@/lib/config'
import { cn, uid } from '@/lib/utils'
import { PLUGIN_TEMPLATE, compilePlugins } from '@/lib/plugins'
import { newWorld } from '@/lib/storage'
import { PageShell, ModeBadge, WorldIconTile, SectionTitle } from '@/components/bits'
import { WORLD_ICON_KEYS, WorldGlyph, MODE_ICONS } from '@/components/icons'
import { ConfigForm } from '@/components/ConfigForm'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input, Label, Textarea } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ConfirmDialog } from '@/components/ui/overlay'
import { useToast } from '@/components/ui/toast'

function makeDraft(worldId: string | undefined, mode: ModeId | undefined, worlds: World[], currentId: string): { draft: World; isNew: boolean } {
  if (worldId) {
    const found = worlds.find((w) => w.id === worldId)
    if (found) return { draft: structuredClone(found), isNew: false }
  }
  const base = newWorld(mode ?? 'basic')
  base.name = '未命名世界'
  base.description = ''
  if (mode) base.icon = mode === 'custom' ? 'sparkles' : mode === 'overlap' ? 'orbit' : mode === 'layers' ? 'layers' : mode === 'escape' ? 'ghost' : 'maze'
  void currentId
  return { draft: base, isNew: true }
}

function countOverrides(cfg: ConfigOverrides) {
  return Object.entries(cfg).filter(([, v]) => v !== undefined).length
}

export function WorldEditScreen({ worldId, mode }: { worldId?: string; mode?: ModeId }) {
  const app = useApp()
  const toast = useToast()
  const { worlds, globalConfig, saveWorld, deleteWorld, setCurrentWorldId, push, pop } = app
  const init = React.useMemo(() => makeDraft(worldId, mode, worlds, app.currentWorldId), []) // 只在进入页面时初始化一次
  const [draft, setDraft] = React.useState<World>(init.draft)
  const isNew = init.isNew
  const initialJson = React.useRef(JSON.stringify(init.draft))

  const effective = React.useMemo(() => resolveConfig(draft.config, globalConfig), [draft.config, globalConfig])

  const stats = React.useMemo(() => summaryStats(draft.mode, effective), [draft.mode, effective])
  const overrideCount = countOverrides(draft.config)
  const dirty = JSON.stringify(draft) !== initialJson.current

  const [discardOpen, setDiscardOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [clearOpen, setClearOpen] = React.useState(false)

  /* ----- plugin editor ----- */
  const [editorOpen, setEditorOpen] = React.useState(false)
  const [editingId, setEditingId] = React.useState<string | null>(null)
  const [code, setCode] = React.useState('')
  const [pluginError, setPluginError] = React.useState('')

  const plugins = draft.plugins ?? []
  const setPlugins = (next: WorldPlugin[]) => setDraft((d) => ({ ...d, plugins: next }))

  const openNewPlugin = () => {
    setEditingId(null)
    setCode(PLUGIN_TEMPLATE)
    setPluginError('')
    setEditorOpen(true)
  }
  const openEditPlugin = (p: WorldPlugin) => {
    setEditingId(p.id)
    setCode(p.code)
    setPluginError('')
    setEditorOpen(true)
  }
  const validateAndSavePlugin = () => {
    setPluginError('')
    const temp: WorldPlugin = { id: editingId ?? 'draft-plugin', name: 'draft', code, enabled: true }
    const { compiled, errors } = compilePlugins([temp])
    if (errors.length > 0 || compiled.length === 0) {
      setPluginError(errors[0]?.message ?? '插件没有返回合法的对象')
      return
    }
    const inst = compiled[0]
    const plugin: WorldPlugin = {
      id: editingId ?? (inst.id && inst.id !== 'draft-plugin' ? inst.id : uid('plugin-')),
      name: inst.name || '未命名插件',
      description: inst.description,
      code,
      enabled: true,
    }
    const exists = plugins.some((p) => p.id === plugin.id)
    setPlugins(exists ? plugins.map((p) => (p.id === plugin.id ? plugin : p)) : [...plugins, plugin])
    setEditorOpen(false)
    toast(`插件「${plugin.name}」已通过编译并加入世界`, { tone: 'plugin' })
  }

  const setConfig = (key: keyof MazeConfig, value: unknown) => {
    setDraft((d) => {
      const next: ConfigOverrides = { ...d.config }
      if (value === undefined) delete next[key]
      else (next as Record<string, unknown>)[key] = value
      return { ...d, config: next }
    })
  }

  const handleSave = () => {
    const name = draft.name.trim() || '未命名世界'
    const saved: World = {
      ...draft,
      name: name.slice(0, 24),
      description: draft.description.trim().slice(0, 140),
      updatedAt: Date.now(),
      createdAt: isNew ? Date.now() : draft.createdAt,
      plugins: (draft.plugins ?? []).map((p) => ({ ...p })),
    }
    saveWorld(saved)
    if (isNew) setCurrentWorldId(saved.id)
    initialJson.current = JSON.stringify(saved)
    toast(isNew ? `世界「${saved.name}」已创建` : `世界「${saved.name}」已保存`, {
      tone: 'success',
      title: overrideCount > 0 ? `${overrideCount} 项覆盖，其余沿用全局` : '全部字段沿用全局配置',
    })
    pop()
  }

  const handleBack = () => {
    if (dirty) setDiscardOpen(true)
    else pop()
  }

  const changeMode = (id: ModeId) => setDraft((d) => ({ ...d, mode: id }))

  return (
    <PageShell
      title={isNew ? '新建世界' : `编辑 · ${draft.name || '未命名世界'}`}
      subtitle={isNew ? '选择玩法与图标，再调整任意配置项' : `${MODES[draft.mode].name} · 修改后保存即可生效`}
      onBack={handleBack}
      wide
      actions={
        <>
          {dirty && <span className="hidden items-center gap-1.5 text-[11px] text-muted-foreground sm:inline-flex"><span className="size-1.5 rounded-full bg-[#f2a65a]" />未保存</span>}
          {/* 手机上底部已有唯一主操作，顶栏重复按钮只在桌面出现 */}
          <Button size="sm" onClick={handleSave} className="hidden sm:inline-flex"><Save className="size-3.5" />{isNew ? '创建世界' : '保存'}</Button>
        </>
      }
      footer={
        <div className="safe-bottom relative z-20 shrink-0 border-t border-border/70 bg-background/85 px-4 py-3 backdrop-blur-xl">
          <div className="mx-auto flex max-w-[1320px] items-center gap-3">
            <div className="hidden min-w-0 flex-1 sm:block">
              <div className="truncate text-[13px] font-medium">{draft.name || '未命名世界'} · {MODES[draft.mode].name}</div>
              <div className="truncate text-[11px] text-muted-foreground">{overrideCount > 0 ? `${overrideCount} 项覆盖` : '全部沿用全局'} · {configDigest(effective)}</div>
            </div>
            <Button size="lg" className="h-11 flex-1 sm:min-w-[220px] sm:flex-none" onClick={handleSave}>
              <Save className="size-4" />{isNew ? '创建世界' : '保存世界'}
            </Button>
          </div>
        </div>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_312px] lg:items-start lg:gap-6">
        <div className="min-w-0 space-y-5">
          {/* 基本信息 */}
          <section className="rounded-[3px] border bg-card/65 p-4">
            <SectionTitle hint={isNew ? '之后仍可随时回来修改' : undefined}>基本信息</SectionTitle>
            <div className="grid gap-4 sm:grid-cols-[1fr_auto]">
              <div className="space-y-3">
                <div>
                  <Label htmlFor="world-name" className="mb-1.5 text-[12px] text-muted-foreground">世界名称</Label>
                  <Input
                    id="world-name" value={draft.name} maxLength={24}
                    onChange={(e) => setDraft((d) => ({ ...d, name: e.target.value }))}
                    placeholder="给这个世界起个名字"
                    className="h-9 text-[14px] font-medium"
                  />
                </div>
                <div>
                  <Label htmlFor="world-desc" className="mb-1.5 text-[12px] text-muted-foreground">一句话描述</Label>
                  <Textarea
                    id="world-desc" value={draft.description} maxLength={140}
                    onChange={(e) => setDraft((d) => ({ ...d, description: e.target.value }))}
                    placeholder="它会带给走入者什么样的感觉？"
                    className="min-h-[62px] resize-none text-[13px] leading-relaxed"
                  />
                  <div className="mt-1 text-right text-[10.5px] text-muted-foreground/60">{draft.description.length} / 140</div>
                </div>
              </div>
              <div>
                <Label className="mb-1.5 text-[12px] text-muted-foreground">世界图标</Label>
                <div className="grid w-fit grid-cols-3 gap-1.5">
                  {WORLD_ICON_KEYS.map((key) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDraft((d) => ({ ...d, icon: key }))}
                      className={cn(
                        'grid size-11 place-items-center rounded-[3px] border transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                        draft.icon === key ? 'border-foreground/35 bg-accent text-foreground' : 'border-transparent bg-muted/40 text-muted-foreground hover:bg-accent/60 hover:text-foreground',
                      )}
                      aria-label={`图标 ${key}`}
                      aria-pressed={draft.icon === key}
                    >
                      <WorldGlyph icon={key} className="size-4" />
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="mt-4 border-t pt-4">
              <Label className="mb-2 text-[12px] text-muted-foreground">玩法类型</Label>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {MODE_ORDER.map((id) => {
                  const m = MODES[id]
                  const Icon = MODE_ICONS[id]
                  const active = draft.mode === id
                  return (
                    <button
                      key={id}
                      type="button"
                      onClick={() => changeMode(id)}
                      className={cn(
                        'flex items-center gap-2 rounded-[3px] border px-2.5 py-2 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
                        active ? 'border-foreground/30 bg-accent/70' : 'border-border/70 bg-background/25 hover:bg-accent/35',
                      )}
                      aria-pressed={active}
                    >
                      <Icon className="size-4 shrink-0" style={{ color: m.accent }} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[12.5px] font-medium">{m.name}</span>
                        <span className="block truncate text-[10px] text-muted-foreground">{m.tagline}</span>
                      </span>
                      {active && <Check className="size-3.5 shrink-0 text-[#f2a65a]" />}
                    </button>
                  )
                })}
              </div>
              <p className="mt-2.5 text-[11.5px] leading-relaxed text-muted-foreground">{MODES[draft.mode].description}</p>
            </div>
          </section>

          {/* 配置 */}
          <section>
            <SectionTitle hint={overrideCount > 0 ? `已覆盖 ${overrideCount} / ${Object.keys(DEFAULT_CONFIG).length} 项` : '未覆盖任何字段 · 全部沿用全局配置'}>
              世界配置
              <span className="ml-2 font-normal text-muted-foreground">任何改动（包括颜色）都会形成独立的计时赛道</span>
            </SectionTitle>
            <ConfigForm
              key={draft.mode}
              mode={draft.mode}
              value={draft.config}
              effective={effective}
              onChange={setConfig}
              inheritMode
              defaultOpen={draft.mode === 'custom' ? ['custom', 'maze'] : ['maze', 'visual']}
            />
            <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[3px] border border-dashed px-3 py-2 text-[11px] text-muted-foreground">
              <span>未覆盖的字段沿用全局配置；导出世界时会自动展开为固定值。</span>
              {overrideCount > 0 && (
                <Button variant="ghost" size="xs" onClick={() => setClearOpen(true)} className="h-6 text-muted-foreground hover:text-foreground">
                  <RotateCcw className="size-3" />清空全部覆盖
                </Button>
              )}
            </div>
          </section>

          {/* 世界插件 */}
          {draft.mode === 'custom' && (
            <section className="rounded-[3px] border bg-card/65 p-4">
              <SectionTitle hint="自定义玩法 = 世界级插件宿主">世界插件</SectionTitle>
              <p className="-mt-1 mb-3 text-[12px] leading-relaxed text-muted-foreground">
                用一段 JavaScript 扩展这个自定义世界：监听开局、每帧、事件与结算，修改计分，或调用受控的宿主能力。插件随世界一起保存与导出。
              </p>
              {plugins.length > 0 && (
                <div className="mb-3 space-y-2">
                  {plugins.map((p) => (
                    <div key={p.id} className="flex items-start gap-2.5 rounded-[3px] border bg-background/35 p-2.5">
                      <span className="mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-[2px] border bg-muted/40 text-violet-300"><Plug className="size-3.5" /></span>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[13px] font-medium">{p.name}</span>
                          <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-[9.5px] text-muted-foreground">{p.id}</code>
                          {!p.enabled && <Badge variant="ghost" className="font-normal">已停用</Badge>}
                        </div>
                        {p.description && <p className="mt-1 text-[11.5px] leading-relaxed text-muted-foreground">{p.description}</p>}
                        <div className="mt-2 flex items-center gap-1.5">
                          <Button variant="outline" size="xs" onClick={() => openEditPlugin(p)}><Code2 className="size-3" />编辑代码</Button>
                          <Button variant="ghost" size="xs" className="text-muted-foreground hover:text-red-300" onClick={() => setPlugins(plugins.filter((x) => x.id !== p.id))}>
                            <Trash2 className="size-3" />移除
                          </Button>
                        </div>
                      </div>
                      <Switch
                        checked={p.enabled}
                        onCheckedChange={(v) => setPlugins(plugins.map((x) => (x.id === p.id ? { ...x, enabled: v } : x)))}
                        aria-label={`${p.enabled ? '停用' : '启用'}插件 ${p.name}`}
                      />
                    </div>
                  ))}
                </div>
              )}

              {editorOpen ? (
                <div className="rounded-[3px] border bg-background/60 p-3">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2 text-[12px] font-medium"><Code2 className="size-3.5" />{editingId ? '编辑插件代码' : '新建插件'}</div>
                    <div className="flex items-center gap-1.5">
                      <Button variant="ghost" size="xs" onClick={() => setCode(PLUGIN_TEMPLATE)}><Sparkles className="size-3" />填入示例</Button>
                      <Button variant="ghost" size="xs" onClick={() => setEditorOpen(false)}><X className="size-3" />关闭</Button>
                    </div>
                  </div>
                  <Textarea
                    value={code}
                    onChange={(e) => { setCode(e.target.value); setPluginError('') }}
                    spellCheck={false}
                    className="scrollbar-thin h-64 resize-y font-mono text-[11px] leading-[1.7]"
                    aria-label="插件代码"
                  />
                  {pluginError && (
                    <div className="mt-2 flex items-start gap-2 rounded-[2px] border border-red-400/25 bg-red-400/[0.06] px-2.5 py-2 text-[11.5px] leading-relaxed text-red-300">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" />{pluginError}
                    </div>
                  )}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                    <div className="text-[10.5px] text-muted-foreground">
                      代码需 <code className="font-mono">return</code> 一个插件对象；可用钩子 <code className="font-mono">onStart / onTick / onEvent / onFinish / score</code>
                    </div>
                    <Button size="sm" onClick={validateAndSavePlugin}><Check className="size-3.5" />验证并保存插件</Button>
                  </div>
                </div>
              ) : (
                <Button variant="outline" size="sm" onClick={openNewPlugin}><Plus className="size-3.5" />添加世界插件</Button>
              )}

              <details className="group mt-3 rounded-[3px] border border-border/70 bg-background/25 px-3 py-2 text-[11.5px] text-muted-foreground">
                <summary className="flex cursor-pointer list-none items-center gap-1.5 font-medium text-foreground/75">
                  <Info className="size-3.5" />插件接口速览
                  <ChevronDown className="ml-auto size-3.5 transition-transform group-open:rotate-180" />
                </summary>
                <div className="mt-2 space-y-1.5 leading-relaxed">
                  <p><code className="rounded bg-muted px-1 font-mono text-[10px] text-foreground/80">live</code> 对象提供只读状态：<code className="font-mono">timeMs</code>、<code className="font-mono">progress</code>、<code className="font-mono">sanity</code>、<code className="font-mono">player</code>、<code className="font-mono">stats</code>。</p>
                  <p>受控能力：<code className="font-mono">live.toast(text, tone)</code>、<code className="font-mono">live.addPoints(label, points, detail?)</code>（会进入计分详情，标记为插件项）、<code className="font-mono">live.reveal(radius)</code>、<code className="font-mono">live.teleport(x, z)</code>、<code className="font-mono">live.addEffect(id, seconds)</code>、<code className="font-mono">live.getFlag / setFlag</code>。</p>
                  <p><code className="font-mono">score(live)</code> 返回 <code className="font-mono">{'{ label, detail?, points }'}</code> 数组；插件异常会被隔离停用，不会中断游戏。</p>
                </div>
              </details>
            </section>
          )}
        </div>

        {/* 右侧预览 */}
        <aside className="min-w-0 space-y-3 lg:sticky lg:top-5">
          <div className="overflow-hidden rounded-[3px] border bg-card/70">
            <div
              className="relative h-20 overflow-hidden"
              style={{ background: `linear-gradient(125deg, ${effective.skyColor} 0%, ${effective.floorColor} 55%, ${effective.skyColor} 100%)` }}
            >
              <div
                className="absolute inset-0 opacity-45"
                style={{
                  backgroundImage: `repeating-linear-gradient(90deg, ${effective.wallColor}33 0 2px, transparent 2px 15px), repeating-linear-gradient(0deg, ${effective.wallColor}25 0 2px, transparent 2px 15px)`,
                  maskImage: 'linear-gradient(to left, black, transparent)',
                  WebkitMaskImage: 'linear-gradient(to left, black, transparent)',
                }}
              />
              <div className="absolute -top-8 right-0 size-32 rounded-full opacity-35 blur-2xl" style={{ background: MODES[draft.mode].accent }} />
              <span className="absolute top-2.5 left-3 font-mono text-[9px] tracking-[0.18em] text-white/50">LIVE PREVIEW</span>
            </div>
            <div className="relative px-4 pt-8 pb-4">
              <div className="absolute -top-5 left-4">
                <WorldIconTile icon={draft.icon} accent={MODES[draft.mode].accent} size="lg" className="bg-card shadow-lg" />
              </div>
              <div className="flex items-center gap-2">
                <h3 className="truncate text-[16px] font-semibold tracking-tight">{draft.name || '未命名世界'}</h3>
                {dirty && <span className="size-1.5 shrink-0 rounded-full bg-[#f2a65a]" title="有未保存的修改" />}
              </div>
              <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                <ModeBadge mode={draft.mode} />
                <Badge variant="ghost" className="px-1.5 font-normal">{MODES[draft.mode].depth}</Badge>
              </div>
              <p className="mt-2.5 line-clamp-2 min-h-[34px] text-[12px] leading-relaxed text-muted-foreground">
                {draft.description || '还没有描述。写下一句话，让这个世界有第一印象。'}
              </p>
              <div className="mt-3.5 grid grid-cols-2 gap-px overflow-hidden rounded-[3px] border bg-border/60">
                {stats.slice(0, 4).map((s) => (
                  <div key={s.label} className="bg-card px-2.5 py-2">
                    <div className="text-[10px] text-muted-foreground">{s.label}</div>
                    <div className="mt-0.5 truncate text-[12px] font-medium">{s.value}</div>
                  </div>
                ))}
              </div>
              {stats.length > 4 && (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {stats.slice(4).map((s) => (
                    <span key={s.label} className="rounded-[2px] bg-muted/60 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                      {s.label} <span className="text-foreground/80">{s.value}</span>
                    </span>
                  ))}
                </div>
              )}
              <div className="mt-3 flex items-center justify-between border-t pt-3 text-[11px] text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  配色
                  <span className="ml-1 inline-flex gap-1">
                    {[effective.wallColor, effective.floorColor, effective.skyColor].map((c, i) => (
                      <span key={i} className="size-3 rounded-full border border-white/15" style={{ background: c }} />
                    ))}
                  </span>
                </span>
                <span className="font-mono text-[10px]">{effective.width}×{effective.height}</span>
              </div>
            </div>
          </div>

          <div className="rounded-[3px] border bg-card/65 p-3.5">
            <div className="text-[12px] font-medium">继承关系</div>
            <div className="mt-2.5 space-y-2 text-[11.5px]">
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">本世界覆盖</span>
                <span className="font-medium tabular">{overrideCount} 项</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted-foreground">沿用全局配置</span>
                <span className="font-medium tabular">{Object.keys(DEFAULT_CONFIG).length - overrideCount} 项</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div className="h-full rounded-full bg-[#f2a65a] transition-all" style={{ width: `${(overrideCount / Object.keys(DEFAULT_CONFIG).length) * 100}%` }} />
              </div>
              <p className="text-[10.5px] leading-relaxed text-muted-foreground/75">
                全局配置只有在世界某项「沿用全局」时才生效。导出的世界会把继承项展开成固定值。
              </p>
            </div>
            {overrideCount > 0 && (
              <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => setClearOpen(true)}>
                <RotateCcw className="size-3.5" />全部恢复为沿用全局
              </Button>
            )}
          </div>

          {!isNew && (
            <div className="rounded-[3px] border border-dashed p-3">
              <div className="text-[12px] font-medium">存档与操作</div>
              <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">创建于 {new Date(draft.createdAt).toLocaleDateString('zh-CN')} · 上次保存 {new Date(draft.updatedAt).toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</p>
              <div className="mt-2.5 flex flex-wrap gap-2">
                <Button variant="ghost" size="sm" className="text-red-300/85 hover:bg-red-400/10 hover:text-red-300" onClick={() => setDeleteOpen(true)}>
                  <Trash2 className="size-3.5" />删除这个世界
                </Button>
              </div>
            </div>
          )}
        </aside>
      </div>

      <ConfirmDialog
        open={discardOpen}
        onClose={() => setDiscardOpen(false)}
        onConfirm={() => { initialJson.current = JSON.stringify(draft); pop() }}
        title="放弃未保存的修改？"
        description="你对这个世界所做的配置与文字改动都不会被保存。"
        confirmText="放弃修改"
        destructive
      />
      <ConfirmDialog
        open={clearOpen}
        onClose={() => setClearOpen(false)}
        onConfirm={() => setDraft((d) => ({ ...d, config: {} }))}
        title="清空全部覆盖？"
        description="所有配置项都会恢复为「沿用全局配置」。自定义元素组合也会一并清除，但玩法类型、名称与插件会保留。"
        confirmText="清空覆盖"
      />
      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => {
          deleteWorld(draft.id)
          toast(`「${draft.name}」已删除`, { tone: 'default' })
          pop()
        }}
        title={`删除世界「${draft.name}」？`}
        description="此操作无法撤销。按配置归档的历史成绩会保留，但世界本身将不再出现在列表中。"
        confirmText="永久删除"
        destructive
      />
    </PageShell>
  )
}

