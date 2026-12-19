import * as React from 'react'
import {
  Check, Clock3, CopyPlus, Download, FileJson, Pencil, Play, Plus, Sparkles, Trash2, Upload, Trophy, Layers,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import type { World } from '@/lib/types'
import { MODES, fingerprintConfig, summaryStats, validateWorldImport } from '@/lib/config'
import { cn, formatTime, uid } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { duplicateWorld, exportWorldBundle, downloadJson, normalizeImportedPlugins } from '@/lib/storage'
import { PageShell, SectionTitle, ModeBadge, WorldIconTile, EmptyState } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter, ConfirmDialog } from '@/components/ui/overlay'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'
import { resolveConfig } from '@/lib/config'

function worldColors(world: World, globalCfg: ReturnType<typeof useApp>['globalConfig']) {
  const r = resolveConfig(world.config, globalCfg)
  return { wall: r.wallColor, floor: r.floorColor, sky: r.skyColor, cfg: r }
}

export function WorldsScreen() {
  const app = useApp()
  const toast = useToast()
  const { worlds, globalConfig, runs, currentWorldId, setCurrentWorldId, saveWorld, deleteWorld, push, pop } = app
  const [importOpen, setImportOpen] = React.useState(false)
  const [importText, setImportText] = React.useState('')
  const [importError, setImportError] = React.useState('')
  const [deleteTarget, setDeleteTarget] = React.useState<World | null>(null)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const handleExport = (w: World) => {
    const bundle = exportWorldBundle(w, globalConfig)
    const safe = w.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    downloadJson(`maze-world-${safe}.json`, bundle)
    toast('已导出整个世界 · 继承项已展开为固定值，文件自包含', { title: w.name, tone: 'success' })
  }

  const handleFile = (file: File | null) => {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      setImportText(String(reader.result || ''))
      setImportError('')
    }
    reader.onerror = () => setImportError('文件读取失败')
    reader.readAsText(file)
  }

  const doImport = () => {
    setImportError('')
    if (!importText.trim()) { setImportError('请粘贴世界 JSON，或先选择一个 .json 文件'); return }
    let parsed: unknown
    try { parsed = JSON.parse(importText) } catch { setImportError('JSON 解析失败，请检查内容是否完整'); return }
    const result = validateWorldImport(parsed)
    if (!result.ok) { setImportError(result.error); return }
    const now = Date.now()
    const world: World = {
      id: uid('w-'),
      name: result.data.name,
      description: result.data.description || '从文件导入的自包含世界。',
      icon: result.data.icon || 'maze',
      mode: result.data.mode,
      config: result.data.config,
      plugins: normalizeImportedPlugins(result.data.plugins),
      createdAt: now,
      updatedAt: now,
    }
    saveWorld(world)
    setImportOpen(false)
    setImportText('')
    toast(`「${world.name}」已导入，全部配置已固定，不依赖全局默认值`, { tone: 'success' })
    setCurrentWorldId(world.id)
  }

  return (
    <PageShell
      title="世界管理"
      subtitle={`共 ${worlds.length} 个世界 · 每个世界都是自包含的，可以整体导出与导入`}
      onBack={pop}
      wide
      actions={
        <>
          <Button variant="outline" size="sm" onClick={() => { setImportError(''); setImportOpen(true) }}>
            <Upload className="size-3.5" /><span className="hidden sm:inline">导入世界</span><span className="sm:hidden">导入</span>
          </Button>
          <Button size="sm" onClick={() => push({ name: 'world-edit' })}>
            <Plus className="size-3.5" />新建世界
          </Button>
        </>
      }
    >
      <div className="mb-5 flex flex-col gap-2 rounded-xl border bg-card/50 p-3.5 text-[12px] leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Layers className="mt-0.5 size-4 shrink-0 text-foreground/60" />
          <span>
            <span className="font-medium text-foreground/85">世界 = 玩法 + 配置 + 插件。</span>
            未显式覆盖的字段沿用「全局配置」；导出时会把全部继承项展开成固定值，所以导入后的世界完全自包含。
          </span>
        </div>
        <Button variant="ghost" size="xs" onClick={() => push({ name: 'settings', tab: 'config' })} className="shrink-0 self-start text-muted-foreground sm:self-auto">
          管理全局配置
        </Button>
      </div>

      {worlds.length === 0 ? (
        <EmptyState
          icon={<Sparkles className="size-5" />}
          title="还没有世界"
          description="新建一个世界，或者导入朋友分享的世界文件。"
          action={<Button onClick={() => push({ name: 'world-edit' })}><Plus className="size-4" />新建世界</Button>}
        />
      ) : (
        <>
          <SectionTitle hint="点击卡片右上角操作 · 设置当前世界后主界面会同步变化">全部世界</SectionTitle>
          <div className="grid gap-3.5 sm:grid-cols-2 xl:grid-cols-3">
            {worlds.map((w) => {
              const colors = worldColors(w, globalConfig)
              const stats = summaryStats(w.mode, colors.cfg)
              const isCurrent = w.id === currentWorldId
              const mode = MODES[w.mode]
              const fp = pluginFingerprint(w.plugins)
              const fps = new Set(['time', 'contest'].map((s) => fingerprintConfig(w.mode, s as 'time' | 'contest', colors.cfg, fp)))
              const rel = runs.filter((r) => r.status === 'finished' && fps.has(r.fingerprint))
              const times = rel.map((r) => r.timeMs)
              const scores = rel.filter((r) => r.score !== undefined).map((r) => r.score as number)
              const bestTime = times.length ? Math.min(...times) : null
              const bestScore = scores.length ? Math.max(...scores) : null
              return (
                <article
                  key={w.id}
                  className={cn(
                    'group relative flex flex-col overflow-hidden rounded-xl border bg-card/70 transition-all duration-200 hover:border-foreground/20 hover:shadow-lg',
                    isCurrent && 'border-[#f2a65a]/35 shadow-[0_0_0_1px_rgba(242,166,90,0.08),0_18px_50px_-30px_rgba(242,166,90,0.35)]',
                  )}
                >
                  {/* 顶部色板横幅 */}
                  <div
                    className="relative h-[62px] shrink-0 overflow-hidden"
                    style={{ background: `linear-gradient(125deg, ${colors.sky} 0%, ${colors.floor} 55%, ${colors.sky} 100%)` }}
                  >
                    <div
                      className="absolute inset-0 opacity-45 transition-transform duration-500 group-hover:scale-105"
                      style={{
                        backgroundImage: `repeating-linear-gradient(90deg, ${colors.wall}30 0 2px, transparent 2px 17px), repeating-linear-gradient(0deg, ${colors.wall}22 0 2px, transparent 2px 17px)`,
                        maskImage: 'linear-gradient(100deg, black 0%, rgba(0,0,0,0.5) 55%, transparent 100%)',
                        WebkitMaskImage: 'linear-gradient(100deg, black 0%, rgba(0,0,0,0.5) 55%, transparent 100%)',
                      }}
                    />
                    <div
                      className="absolute -top-10 -right-6 size-36 rounded-full opacity-40 blur-2xl"
                      style={{ background: mode.accent }}
                    />
                    <div className="absolute top-2.5 left-3 flex items-center gap-1.5">
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#f2a65a] px-2 py-0.5 text-[10px] font-semibold text-[#1a1208] shadow">
                          <Check className="size-2.5" strokeWidth={3} />当前世界
                        </span>
                      ) : (
                        <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5 font-mono text-[9px] tracking-wider text-white/55 backdrop-blur">
                          WORLD {w.id.slice(-4).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="absolute top-2.5 right-2.5 flex gap-1">
                      <Button variant="ghost" size="icon-sm" className="size-6 text-white/60 hover:bg-white/10 hover:text-white" onClick={() => push({ name: 'world-edit', worldId: w.id })} aria-label={`编辑 ${w.name}`} title="编辑">
                        <Pencil className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="size-6 text-white/60 hover:bg-white/10 hover:text-white" onClick={() => { saveWorld(duplicateWorld(w)); toast(`已复制为「${w.name} · 副本」`, { tone: 'success' }) }} aria-label={`复制 ${w.name}`} title="复制">
                        <CopyPlus className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="size-6 text-white/60 hover:bg-white/10 hover:text-white" onClick={() => handleExport(w)} aria-label={`导出 ${w.name}`} title="导出整个世界">
                        <Download className="size-3" />
                      </Button>
                      <Button variant="ghost" size="icon-sm" className="size-6 text-white/60 hover:bg-red-400/15 hover:text-red-300" onClick={() => setDeleteTarget(w)} aria-label={`删除 ${w.name}`} title="删除">
                        <Trash2 className="size-3" />
                      </Button>
                    </div>
                  </div>

                  <div className="relative flex flex-1 flex-col px-4 pt-8 pb-4">
                    <div className="absolute -top-6 left-4">
                      <WorldIconTile icon={w.icon} accent={mode.accent} size="lg" className="bg-card shadow-lg backdrop-blur" />
                    </div>
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="truncate text-[16px] font-semibold tracking-tight">{w.name}</h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <ModeBadge mode={w.mode} />
                          {w.plugins && w.plugins.filter((p) => p.enabled).length > 0 && (
                            <Badge variant="secondary" className="font-normal">插件 ×{w.plugins.filter((p) => p.enabled).length}</Badge>
                          )}
                        </div>
                      </div>
                    </div>
                    <p className="mt-2.5 line-clamp-2 min-h-[36px] text-[12px] leading-relaxed text-muted-foreground">{w.description || '这个世界的作者还没有写下描述。'}</p>

                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {stats.slice(0, 4).map((s) => (
                        <span key={s.label} className="rounded-md border border-border/70 bg-background/30 px-1.5 py-0.5 text-[10.5px] text-muted-foreground">
                          {s.label} <span className="text-foreground/80">{s.value}</span>
                        </span>
                      ))}
                    </div>

                    <div className="mt-3.5 flex items-center gap-2 rounded-lg border border-border/70 bg-background/30 px-2.5 py-2 text-[11px]">
                      <Clock3 className="size-3.5 shrink-0 text-muted-foreground" />
                      {bestTime !== null ? (
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate text-muted-foreground">最佳 <span className="font-medium text-foreground tabular">{formatTime(bestTime)}</span></span>
                          {bestScore !== null && (
                            <span className="inline-flex shrink-0 items-center gap-1 text-muted-foreground"><Trophy className="size-3" /><span className="font-medium text-foreground tabular">{bestScore.toLocaleString()}</span></span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">尚无计时纪录</span>
                      )}
                    </div>

                    <div className="mt-auto flex items-center gap-2 pt-4">
                      <Button
                        size="sm"
                        variant={isCurrent ? 'secondary' : 'default'}
                        className="flex-1"
                        onClick={() => { if (!isCurrent) setCurrentWorldId(w.id); push({ name: 'play' }) }}
                      >
                        <Play className="size-3.5 fill-current" />{isCurrent ? '进入准备' : '设为当前并进入'}
                      </Button>
                      {!isCurrent && (
                        <Button variant="outline" size="sm" onClick={() => { setCurrentWorldId(w.id); toast(`已切换到「${w.name}」`, { tone: 'success' }) }}>
                          设为当前
                        </Button>
                      )}
                    </div>
                  </div>
                </article>
              )
            })}

            {/* 新建卡片 */}
            <button
              type="button"
              onClick={() => push({ name: 'world-edit' })}
              className="group flex min-h-[280px] flex-col items-center justify-center gap-3 rounded-xl border border-dashed p-6 text-center transition-colors hover:border-foreground/25 hover:bg-accent/25"
            >
              <span className="inline-flex size-11 items-center justify-center rounded-xl border bg-muted/40 text-muted-foreground transition-colors group-hover:bg-background group-hover:text-foreground">
                <Plus className="size-5" />
              </span>
              <span>
                <span className="block text-[13px] font-medium">新建世界</span>
                <span className="mt-1 block text-[11px] text-muted-foreground">从九种玩法中挑选起点，再逐项雕琢</span>
              </span>
            </button>
          </div>
        </>
      )}

      {/* 导入世界 */}
      <Dialog open={importOpen} onClose={() => setImportOpen(false)} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>导入世界</DialogTitle>
          <DialogDescription>
            选择导出的 <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">.json</code> 文件，或直接粘贴内容。导入后的所有配置都会固定下来，不依赖当前的全局配置。
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="space-y-3">
          <input
            ref={fileRef} type="file" accept=".json,application/json" className="hidden"
            onChange={(e) => { handleFile(e.target.files?.[0] ?? null); e.target.value = '' }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg border border-dashed px-3 py-4 text-[12px] text-muted-foreground transition-colors hover:border-foreground/25 hover:bg-accent/30 hover:text-foreground"
          >
            <FileJson className="size-4" />选择一个世界文件（maze-world-*.json）
          </button>
          <Textarea
            value={importText}
            onChange={(e) => { setImportText(e.target.value); setImportError('') }}
            placeholder='{ "format": "maze-world", "version": 1, "world": { ... } }'
            className="scrollbar-thin h-44 resize-none font-mono text-[11px] leading-relaxed"
            spellCheck={false}
          />
          {importError && <div className="rounded-md border border-red-400/25 bg-red-400/[0.06] px-2.5 py-2 text-[12px] text-red-300">{importError}</div>}
        </DialogBody>
        <DialogFooter>
          <Button variant="outline" onClick={() => setImportOpen(false)}>取消</Button>
          <Button onClick={doImport}><Upload className="size-4" />导入并设为当前</Button>
        </DialogFooter>
      </Dialog>

      <ConfirmDialog
        open={!!deleteTarget}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return
          const name = deleteTarget.name
          deleteWorld(deleteTarget.id)
          toast(`「${name}」已删除；按配置归档的历史成绩仍然保留`, { tone: 'default' })
        }}
        title={`删除世界「${deleteTarget?.name ?? ''}」？`}
        description="世界本身会被移除且无法恢复。由于成绩按「配置指纹」归档，历史成绩会保留；建议先导出备份。"
        confirmText="删除世界"
        destructive
      />
    </PageShell>
  )
}
