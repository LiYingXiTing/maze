import * as React from 'react'
import {
  Check, Clock3, CopyPlus, Download, FileJson, Pencil, Play, Plus, Sparkles, Trash2, Upload, Trophy, Layers,
} from 'lucide-react'
import { useApp } from '@/lib/app-context'
import type { World } from '@/lib/types'
import { MODES, combineConfig, fingerprintConfig, summaryStats, validateWorldImport } from '@/lib/config'
import { cn, formatTime, uid } from '@/lib/utils'
import { pluginFingerprint } from '@/lib/plugins'
import { duplicateWorld, exportWorldBundle, downloadJson, normalizeImportedPlugins } from '@/lib/storage'
import { PageShell, SectionTitle, ModeBadge, WorldIconTile, EmptyState } from '@/components/bits'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Dialog, DialogHeader, DialogTitle, DialogDescription, DialogBody, DialogFooter, ConfirmDialog } from '@/components/ui/overlay'
import { Textarea } from '@/components/ui/input'
import { useToast } from '@/components/ui/toast'

function worldColors(world: World, playerSettings: ReturnType<typeof useApp>['playerSettings']) {
  const r = combineConfig(world.config, playerSettings)
  return { wall: r.wallColor, floor: r.floorColor, sky: r.skyColor, cfg: r }
}

export function WorldsScreen() {
  const app = useApp()
  const toast = useToast()
  const { worlds, playerSettings, runs, currentWorldId, setCurrentWorldId, saveWorld, deleteWorld, push, pop } = app
  const [importOpen, setImportOpen] = React.useState(false)
  const [importText, setImportText] = React.useState('')
  const [importError, setImportError] = React.useState('')
  const [deleteTarget, setDeleteTarget] = React.useState<World | null>(null)
  const fileRef = React.useRef<HTMLInputElement>(null)

  const handleExport = (w: World) => {
    const bundle = exportWorldBundle(w)
    const safe = w.name.replace(/[^\w\u4e00-\u9fa5-]+/g, '_')
    downloadJson(`maze-world-${safe}.json`, bundle)
    toast('已导出整个世界 · 世界配置完整自包含', { title: w.name, tone: 'success' })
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
    toast(`「${world.name}」已导入，世界配置完整自包含`, { tone: 'success' })
    setCurrentWorldId(world.id)
  }

  return (
    <PageShell
      title="世界管理"
      subtitle={`共 ${worlds.length} 个世界`}
      onBack={pop}
      wide
      actions={
        <>
          {/* 320 下标题会被这两个按钮挤掉：手机上只留图标，文字从 sm 起显示 */}
          <Button variant="outline" size="icon-sm" className="size-11 lg:h-7 sm:w-auto sm:px-2" aria-label="导入世界" title="导入世界" onClick={() => { setImportError(''); setImportOpen(true) }}>
            <Upload className="size-4 lg:size-3.5" /><span className="hidden sm:inline">导入</span>
          </Button>
          <Button size="icon-sm" className="size-11 lg:h-7 sm:w-auto sm:px-2" aria-label="新建世界" title="新建世界" onClick={() => push({ name: 'world-edit' })}>
            <Plus className="size-4 lg:size-3.5" /><span className="hidden sm:inline">新建</span>
          </Button>
        </>
      }
    >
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
              const colors = worldColors(w, playerSettings)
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
                    'press relative flex flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-foreground/10 transition-all duration-200 active:bg-card/80 sm:hover:shadow-md',
                    isCurrent && 'ring-2 ring-foreground/25',
                  )}
                >
                  {/* 顶部色板横幅：只放身份标识与操作，不再叠图标 */}
                  <div
                    className="relative h-12 shrink-0 overflow-hidden"
                    style={{ background: `linear-gradient(125deg, ${colors.sky} 0%, ${colors.floor} 55%, ${colors.sky} 100%)` }}
                  >
                    <div className="absolute inset-0 bg-gradient-to-r from-black/35 via-black/10 to-transparent" />
                    <div
                      className="absolute inset-0 opacity-40 sm:transition-transform sm:duration-500 sm:group-hover:scale-105"
                      style={{
                        backgroundImage: `repeating-linear-gradient(90deg, ${colors.wall}30 0 2px, transparent 2px 17px), repeating-linear-gradient(0deg, ${colors.wall}22 0 2px, transparent 2px 17px)`,
                        maskImage: 'linear-gradient(100deg, black 0%, rgba(0,0,0,0.5) 55%, transparent 100%)',
                        WebkitMaskImage: 'linear-gradient(100deg, black 0%, rgba(0,0,0,0.5) 55%, transparent 100%)',
                      }}
                    />
                    <div className="absolute top-1/2 left-3 flex -translate-y-1/2 items-center gap-1.5">
                      {isCurrent ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-primary px-2.5 py-1 text-[10px] font-semibold text-primary-foreground shadow-sm">
                          <Check className="size-2.5" strokeWidth={3} />当前世界
                        </span>
                      ) : (
                        <span className="rounded-full border border-white/10 bg-black/25 px-2 py-0.5 font-mono text-[9px] tracking-wider text-white/55 backdrop-blur">
                          WORLD {w.id.slice(-4).toUpperCase()}
                        </span>
                      )}
                    </div>
                    <div className="absolute top-1/2 right-1 flex -translate-y-1/2">
                      <Button variant="ghost" className="press size-11 text-white/60 active:bg-white/15 hover:bg-white/10 hover:text-white" onClick={() => push({ name: 'world-edit', worldId: w.id })} aria-label={`编辑 ${w.name}`} title="编辑">
                        <Pencil className="size-4" />
                      </Button>
                      <Button variant="ghost" className="press size-11 text-white/60 active:bg-white/15 hover:bg-white/10 hover:text-white" onClick={() => { saveWorld(duplicateWorld(w)); toast(`已复制为「${w.name} · 副本」`, { tone: 'success' }) }} aria-label={`复制 ${w.name}`} title="复制">
                        <CopyPlus className="size-4" />
                      </Button>
                      <Button variant="ghost" className="press size-11 text-white/60 active:bg-white/15 hover:bg-white/10 hover:text-white" onClick={() => handleExport(w)} aria-label={`导出 ${w.name}`} title="导出整个世界">
                        <Download className="size-4" />
                      </Button>
                      <span className="mx-0.5 my-auto h-5 w-px bg-white/15" />
                      <Button variant="ghost" className="press size-11 text-white/60 active:bg-red-400/20 hover:bg-red-400/15 hover:text-red-300" onClick={() => setDeleteTarget(w)} aria-label={`删除 ${w.name}`} title="删除">
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>

                  <div className="flex flex-1 flex-col px-3.5 pt-3 pb-3.5">
                    <div className="flex items-start gap-3">
                      <WorldIconTile icon={w.icon} accent={mode.accent} size="lg" />
                      <div className="min-w-0 flex-1">
                        <h3 className="truncate text-[16px] leading-tight font-semibold">{w.name}</h3>
                        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                          <ModeBadge mode={w.mode} />
                          {w.plugins && w.plugins.filter((p) => p.enabled).length > 0 && (
                            <Badge variant="secondary" className="font-normal">插件 ×{w.plugins.filter((p) => p.enabled).length}</Badge>
                          )}
                        </div>
                      </div>
                    </div>

                    <p className="mt-2.5 line-clamp-2 text-[12.5px] leading-relaxed text-muted-foreground">{w.description || '这个世界的作者还没有写下描述。'}</p>

                    <div className="mt-2.5 flex flex-wrap gap-1.5">
                      {stats.slice(0, 4).map((s) => (
                        <span key={s.label} className="rounded-full border border-border/70 bg-muted/50 px-1.5 py-0.5 text-[11px] text-muted-foreground">
                          {s.label} <span className="text-foreground/80">{s.value}</span>
                        </span>
                      ))}
                    </div>

                    <div className="mt-2.5 flex items-center gap-2 text-[11.5px] text-muted-foreground">
                      <Clock3 className="size-3.5 shrink-0" />
                      {bestTime !== null ? (
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate">最佳 <span className="font-medium text-foreground tabular">{formatTime(bestTime)}</span></span>
                          {bestScore !== null && (
                            <span className="inline-flex shrink-0 items-center gap-1"><Trophy className="size-3" /><span className="font-medium text-foreground tabular">{bestScore.toLocaleString()}</span></span>
                          )}
                        </span>
                      ) : (
                        <span>尚无计时纪录</span>
                      )}
                    </div>

                    <div className="mt-auto pt-3">
                      <Button
                        className="press h-11 w-full text-[13.5px] lg:h-7 sm:text-[13px]"
                        variant="default"
                        onClick={() => { if (!isCurrent) setCurrentWorldId(w.id); push({ name: 'play' }) }}
                      >
                        <Play className="size-3.5 fill-current" />{isCurrent ? '进入准备' : '设为当前并进入'}
                      </Button>
                    </div>
                  </div>
                </article>
              )
            })}

            {/* 新建卡片 */}
            <button
              type="button"
              onClick={() => push({ name: 'world-edit' })}
              className="group press flex min-h-[72px] items-center justify-center gap-3 rounded-2xl border border-dashed border-border bg-card/40 p-4 transition-colors hover:border-foreground/25 hover:bg-accent/25 sm:min-h-[280px] sm:flex-col sm:p-6 sm:text-center"
            >
              <span className="inline-flex size-11 items-center justify-center rounded-lg border bg-muted/40 text-muted-foreground transition-colors group-hover:bg-background group-hover:text-foreground">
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
      <div className="mt-5 flex flex-col gap-2 rounded-xl bg-card p-3.5 ring-1 ring-foreground/10 text-[12px] leading-relaxed text-muted-foreground sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <Layers className="mt-0.5 size-4 shrink-0 text-foreground/60" />
          <span>
            <span className="font-medium text-foreground/85">世界 = 玩法 + 完整世界配置 + 插件。</span>
            世界配置完整自包含；「一异即分」由平衡度评审决定：世界配置中的平衡项与玩家配置中的疾跑、小地图等影响平衡项共同组成指纹，灵敏度/视觉等本机项不计入。
          </span>
        </div>
        <Button variant="ghost" className="press h-11 shrink-0 justify-start px-2 text-muted-foreground lg:h-7 sm:justify-center" onClick={() => push({ name: 'settings', tab: 'visual' })}>
          玩家视觉与控制设置
        </Button>
      </div>

      {/* 导入世界 */}
      <Dialog open={importOpen} onClose={() => setImportOpen(false)} className="max-w-lg">
        <DialogHeader>
          <DialogTitle>导入世界</DialogTitle>
          <DialogDescription>
            选择导出的 <code className="rounded bg-muted px-1 py-0.5 font-mono text-[11px]">.json</code> 文件，或直接粘贴内容。导入后的世界配置完整固定，不依赖任何本机设置。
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
            className="flex w-full items-center justify-center gap-2 rounded-xl border border-dashed border-border px-3 py-4 text-[12px] text-muted-foreground transition-colors hover:border-foreground/25 hover:bg-accent/30 hover:text-foreground"
          >
            <FileJson className="size-4" />选择一个世界文件（maze-world-*.json）
          </button>
          <Textarea
            value={importText}
            onChange={(e) => { setImportText(e.target.value); setImportError('') }}
            placeholder='{ "format": "maze-world", "version": 2, "world": { ... } }'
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
