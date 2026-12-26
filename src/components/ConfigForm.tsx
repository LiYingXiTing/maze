import * as React from 'react'
import {
  CircleDot, Ghost, Infinity as InfinityIcon, Layers3, Minus, Move3d, Orbit, PackageOpen, Palette, Plus,
  RotateCcw, Trash2, Wand2, ChevronDown,
} from 'lucide-react'
import type { CustomFeatures, GhostSpec, LayerSpec, MazeConfig, ModeId, OverlapWorldElements, OverlapWorldSpec } from '@/lib/types'
import type { ItemId, ItemSpec } from '@/lib/items'
import {
  ALGORITHM_BY_ID, ALGORITHM_SPECS, CONFIG_SECTIONS, GHOST_STRENGTH_LABELS, MAX_OVERLAP_WORLDS, MIN_OVERLAP_WORLDS, SECTION_MAP,
  deriveLayers, maxChasersFor, oddSize, visibleSectionIds,
  type FieldMeta, type SectionMeta,
} from '@/lib/config'
import { ITEM_DEFS, ITEM_KINDS, ITEM_KIND_LABELS, ITEM_LIST, defaultItemPool } from '@/lib/items'
import { FIELD_BALANCE, balanceVerdictOf, isRankedKey } from '@/lib/balance'
import { clamp, cn, lerp } from '@/lib/utils'
import { AccordionItem } from './ui/accordion'
import { Badge } from './ui/badge'
import { Button } from './ui/button'
import { Input } from './ui/input'
import { Segmented } from './ui/segmented'
import { Select } from './ui/select'
import { Slider } from './ui/slider'
import { Switch } from './ui/switch'

export interface ConfigFormProps {
  mode: ModeId
  value: Partial<MazeConfig>
  effective: MazeConfig
  onChange: (key: keyof MazeConfig, value: unknown) => void
  sections?: SectionMeta[]
  defaultOpen?: string[]
  allowCollapse?: boolean
  /** 分区导航形态：横屏左侧竖导轨，或始终横排 */
  sectionLayout?: 'rail' | 'chips'
  /** 对局中锁定所有「影响平衡」的字段（仅本机适配/观感项可改） */
  lockRanked?: boolean
}

/** 单字段的平衡评审标签：不影响平衡的项标「不计指纹」；局内锁定的平衡项标「已锁定」 */
function BalanceTag({ fieldKey, locked }: { fieldKey: keyof MazeConfig; locked?: boolean }) {
  const ranked = isRankedKey(fieldKey)
  const verdict = balanceVerdictOf(fieldKey)
  const entry = FIELD_BALANCE[fieldKey]
  const detail = [
    `平衡评审：${ranked ? '影响平衡，计入「一异即分」指纹' : '不影响平衡，不计入指纹'}（综合 ${verdict.score} 分）`,
    entry.rationale,
    verdict.reason,
  ].filter(Boolean).join('\n')
  if (!ranked) {
    return (
      <span title={detail} className="inline-flex h-[18px] shrink-0 items-center rounded-full border border-transparent bg-muted px-1.5 text-[9.5px] leading-none font-medium text-muted-foreground">
        不计指纹
      </span>
    )
  }
  if (locked) {
    return (
      <span title={detail} className="inline-flex h-[18px] shrink-0 items-center rounded-full border border-transparent bg-warning/12 px-1.5 text-[9.5px] leading-none font-medium text-warning">
        已锁定
      </span>
    )
  }
  return null
}

function NumberField({
  value, min, max, step = 1, unit, onCommit, odd, disabled, compact,
}: {
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onCommit: (v: number) => void
  odd?: boolean
  disabled?: boolean
  compact?: boolean
}) {
  const [text, setText] = React.useState(String(value))
  const [focused, setFocused] = React.useState(false)
  React.useEffect(() => { if (!focused) setText(String(value)) }, [value, focused])
  const commit = (raw: string) => {
    let n = Number(raw)
    if (!Number.isFinite(n)) n = value
    n = odd ? oddSize(n) : clamp(Math.round(n / step) * step, min, max)
    n = clamp(n, min, max)
    if (odd && n % 2 === 0) n = Math.max(min, Math.min(max, n - 1))
    onCommit(n)
    setText(String(n))
  }
  const bump = (dir: number) => {
    let n = value + dir * step
    n = odd ? oddSize(n) : Math.round(n * 100) / 100
    n = clamp(n, min, max)
    onCommit(n)
    setFocused(false)
    setText(String(n))
  }
  return (
    <div className={cn('flex items-center', compact ? 'gap-0.5' : 'gap-1')}>
      <Button variant="outline" size="icon-sm" disabled={disabled || value <= min} onClick={() => bump(-1)} aria-label="减少" className={cn('shrink-0', compact ? 'size-9' : 'size-11 lg:size-7')}>
        <Minus className="size-3.5" />
      </Button>
      <div className="relative">
        <Input
          inputMode="numeric"
          value={text}
          disabled={disabled}
          onFocus={(e) => { setFocused(true); e.currentTarget.select() }}
          onChange={(e) => setText(e.target.value.replace(/[^\d]/g, ''))}
          onBlur={(e) => { setFocused(false); commit(e.target.value) }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
          className={cn('text-center tabular', compact ? 'h-9 w-[52px] px-1' : 'h-11 w-[64px] lg:h-7 lg:w-[76px]', unit && (compact ? 'pr-4' : 'pr-6'))}
        />
        {unit && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground">{unit}</span>}
      </div>
      <Button variant="outline" size="icon-sm" disabled={disabled || value >= max} onClick={() => bump(1)} aria-label="增加" className={cn('shrink-0', compact ? 'size-9' : 'size-11 lg:size-7')}>
        <Plus className="size-3.5" />
      </Button>
    </div>
  )
}

function ColorField({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const [text, setText] = React.useState(value.toUpperCase())
  const [focused, setFocused] = React.useState(false)
  React.useEffect(() => { if (!focused) setText(value.toUpperCase()) }, [value, focused])
  const commit = (raw: string) => {
    let v = raw.trim()
    if (!v.startsWith('#')) v = '#' + v
    if (/^#[0-9a-fA-F]{6}$/.test(v)) onChange(v.toLowerCase())
    else setText(value.toUpperCase())
  }
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="color"
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(e.target.value)}
        className="color-input size-11 shrink-0 cursor-pointer rounded-lg lg:size-7"
        aria-label="选择颜色"
      />
      <Input
        value={text}
        disabled={disabled}
        onFocus={(e) => { setFocused(true); e.currentTarget.select() }}
        onChange={(e) => setText(e.target.value.toUpperCase())}
        onBlur={(e) => { setFocused(false); commit(e.target.value) }}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
        className="h-11 w-[86px] font-mono text-[11px] tracking-wide lg:h-7"
        maxLength={7}
      />
    </div>
  )
}

function GhostsEditor({
  ghosts, width, height, onChange, disabled,
}: {
  ghosts: GhostSpec[]
  width: number
  height: number
  onChange: (next: GhostSpec[]) => void
  disabled?: boolean
}) {
  const max = maxChasersFor(width, height)
  const list = ghosts.length ? ghosts : [{ strength: 2, spawn: 'random' as const }]
  const update = (i: number, patch: Partial<GhostSpec>) => {
    const next = list.map((g, idx) => (idx === i ? { ...g, ...patch } : g))
    onChange(next)
  }
  return (
    <div className="w-full space-y-2 py-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs text-muted-foreground">
          当前 <span className="font-medium text-foreground">{Math.min(list.length, max)}</span> / 最多 {max} 只
          <span className="ml-1.5 text-muted-foreground/70">（上限随迷宫长宽变化）</span>
        </div>
        <Button
          variant="outline" size="xs" disabled={disabled || list.length >= max}
          onClick={() => onChange([...list, { strength: 2, spawn: 'random' }])}
        >
          <Plus /> 添加一只鬼
        </Button>
      </div>
      <div className="border-t border-border/50">
        {list.slice(0, max).map((g, i) => (
          <div key={i} className="border-b border-border/50 py-2.5 last:border-b-0">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <span className="inline-flex size-5 items-center justify-center rounded-md bg-muted text-[11px] text-muted-foreground tabular">{i + 1}</span>
                鬼 #{i + 1}
                <Badge variant={g.strength >= 4 ? 'destructive' : 'secondary'} className="font-normal">
                  {GHOST_STRENGTH_LABELS[g.strength - 1]}
                </Badge>
              </div>
              <Button
                variant="ghost" size="icon-sm" disabled={disabled || list.length <= 1}
                onClick={() => onChange(list.filter((_, idx) => idx !== i))}
                aria-label={`移除鬼 #${i + 1}`}
              >
                <Trash2 className="size-3.5" />
              </Button>
            </div>
            <div className="mt-2.5 grid gap-2 sm:grid-cols-[1fr_auto] sm:items-center">
              <div className="flex items-center gap-2">
                <span className="w-8 shrink-0 text-xs text-muted-foreground">强度</span>
                <Slider
                  value={g.strength} min={1} max={5} step={1} disabled={disabled}
                  onValueChange={(v) => update(i, { strength: v })}
                />
              </div>
              <Segmented
                size="sm"
                value={g.spawn}
                onValueChange={(v) => update(i, { spawn: v as GhostSpec['spawn'] })}
                options={[{ value: 'start', label: '生于起点' }, { value: 'random', label: '随机位置' }]}
                ariaLabel="出生位置"
              />
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

function LayersEditor({
  effective, rawLayers, onChange, disabled,
}: {
  effective: MazeConfig
  rawLayers: LayerSpec[] | null | undefined
  onChange: (v: LayerSpec[] | null) => void
  disabled?: boolean
}) {
  const layers = effective.layers ?? []
  const auto = React.useMemo(() => {
    if (rawLayers === null) return true
    const derived = deriveLayers(effective)
    return JSON.stringify(derived) === JSON.stringify(layers)
  }, [rawLayers, effective, layers])
  const [openPalette, setOpenPalette] = React.useState<number | null>(null)
  const patch = (i: number, p: Partial<LayerSpec>) => {
    const next = layers.map((l, idx) => (idx === i ? { ...l, ...p } : { ...l }))
    onChange(next)
  }
  const toggleColor = (i: number, key: 'wallColor' | 'floorColor' | 'skyColor') => {
    const l = layers[i]
    const next = layers.map((x, idx) => (idx === i ? { ...x } : { ...x }))
    if (next[i][key]) delete next[i][key]
    else next[i][key] = key === 'wallColor' ? effective.wallColor : key === 'floorColor' ? effective.floorColor : effective.skyColor
    onChange(next)
    void l
  }
  return (
    <div className="w-full space-y-2.5 py-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <Badge variant={auto ? 'secondary' : 'outline'}>{auto ? '自动参差' : '逐层自定义'}</Badge>
          {auto ? '宽度、高度由上方基础尺寸与参差度自动派生' : '已固定每层宽高或配色'}
        </div>
        {!auto && !disabled && (
          <Button variant="ghost" size="xs" onClick={() => onChange(null)}>
            <RotateCcw /> 改回自动参差
          </Button>
        )}
      </div>
      <div className="border-t border-border/50">
        {layers.map((l, i) => (
          <div key={i} className="border-b border-border/50 py-2.5 last:border-b-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
              <div className="flex w-[66px] shrink-0 items-center gap-1.5 text-[12.5px] font-medium">
                <span className="mono text-[10px] text-muted-foreground/60">{i + 1}</span>
                {i === 0 ? '入口层' : i === layers.length - 1 ? '终点层' : `第 ${i + 1} 层`}
              </div>
              <div className="flex items-center gap-1">
                <span className="cap mr-0.5">宽</span>
                <NumberField compact value={l.width} min={21} max={999} step={2} odd disabled={disabled} onCommit={(v) => patch(i, { width: v })} />
              </div>
              <div className="flex items-center gap-1">
                <span className="cap mr-0.5">高</span>
                <NumberField compact value={l.height} min={21} max={999} step={2} odd disabled={disabled} onCommit={(v) => patch(i, { height: v })} />
              </div>
              <div className="flex items-center gap-1">
                <Button
                  variant={openPalette === i || l.wallColor || l.floorColor || l.skyColor ? 'secondary' : 'ghost'}
                  size="icon-sm" disabled={disabled}
                  onClick={() => setOpenPalette(openPalette === i ? null : i)}
                  aria-label={`第 ${i + 1} 层配色`} title="独立配色"
                >
                  <Palette className="size-3.5" />
                </Button>
                {(l.wallColor || l.floorColor || l.skyColor) && (
                  <div className="flex -space-x-1">
                    <span className="size-4 rounded-full border" style={{ background: l.wallColor ?? effective.wallColor }} />
                    <span className="size-4 rounded-full border" style={{ background: l.floorColor ?? effective.floorColor }} />
                    <span className="size-4 rounded-full border" style={{ background: l.skyColor ?? effective.skyColor }} />
                  </div>
                )}
              </div>
            </div>
            {openPalette === i && (
              <div className="mt-2.5 grid gap-2 border-t pt-2.5 sm:grid-cols-3">
                {(['wallColor', 'floorColor', 'skyColor'] as const).map((key) => {
                  const label = key === 'wallColor' ? '墙' : key === 'floorColor' ? '地板' : '天空'
                  const val = l[key] ?? (key === 'wallColor' ? effective.wallColor : key === 'floorColor' ? effective.floorColor : effective.skyColor)
                  const own = !!l[key]
                  return (
                    <div key={key} className="flex items-center justify-between gap-2 rounded-lg border border-border/70 bg-background/50 px-2 py-1.5">
                      <span className="text-xs text-muted-foreground">{label}{own ? '' : ' · 跟随基础'}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="color" value={val} disabled={disabled}
                          onChange={(e) => patch(i, { [key]: e.target.value })}
                          className="color-input size-6 cursor-pointer rounded" aria-label={`${label}颜色`}
                        />
                        {own && (
                          <button
                            type="button" disabled={disabled} onClick={() => toggleColor(i, key)}
                            className="grid size-8 place-items-center rounded text-muted-foreground" title="恢复跟随基础配色"
                          >
                            <RotateCcw className="size-3" />
                          </button>
                        )}
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground/75">
        修改任一层的宽高或配色都会切换为逐层自定义；各层尺寸取奇数，范围 21–999。
      </p>
    </div>
  )
}

function InfiniteEditor({ value, onChange, disabled }: { value: number; onChange: (v: number) => void; disabled?: boolean }) {
  const infinite = value === -1
  return (
    <div className="w-full space-y-2.5 py-1">
      <Segmented
        value={infinite ? 'inf' : 'fixed'}
        onValueChange={(v) => onChange(v === 'inf' ? -1 : 2)}
        options={[{ value: 'inf', label: '无限扩建' }, { value: 'fixed', label: '指定段数' }]}
        ariaLabel="后续扩建段数"
      />
      {!infinite && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">后续再扩建</span>
            <span className="font-medium tabular">{value} 段 <span className="font-normal text-muted-foreground">· 共 {value + 1} 段</span></span>
          </div>
          <Slider value={value} min={0} max={20} step={1} disabled={disabled} onValueChange={onChange} />
        </div>
      )}
      <p className="text-[11px] text-muted-foreground/75">
        {infinite ? '每次抵达出口，世界都会继续扩建下一段回廊；上一段仍留在身后，可随时返回。' : `连续走过 ${value + 1} 段回廊后结算；每扩建一段都会累积营造奖励。`}
      </p>
    </div>
  )
}

function CustomEditor({
  effective, onChange, disabled,
}: {
  effective: MazeConfig
  onChange: (key: keyof MazeConfig, value: unknown) => void
  disabled?: boolean
}) {
  const c = effective.custom
  const set = (patch: Partial<CustomFeatures>) => onChange('custom', { ...c, ...patch })
  const toggles: { key: 'beans' | 'pacGhosts' | 'chasers' | 'items' | 'overlap' | 'infinite'; title: string; desc: string; icon: React.ReactNode }[] = [
    { key: 'beans', title: '豆子', desc: '回廊中散落可收集的发光豆子', icon: <CircleDot className="size-4" /> },
    { key: 'pacGhosts', title: '幽灵', desc: '巡逻并追击的吃豆人幽灵（0–5 只）', icon: <Ghost className="size-4" /> },
    { key: 'chasers', title: '鬼', desc: '安全期后开始追猎的鬼，被追上即失败', icon: <Ghost className="size-4" /> },
    { key: 'items', title: '道具', desc: '十余种随机增益、减益与功能道具', icon: <PackageOpen className="size-4" /> },
    { key: 'overlap', title: '重合世界', desc: '多座迷宫交叠，引入理智与相位', icon: <Orbit className="size-4" /> },
    { key: 'infinite', title: '无限模式', desc: '到终点后在同一世界继续扩建下一段', icon: <InfinityIcon className="size-4" /> },
  ]
  const vertical = c.vertical
  const setVertical = (v: string) => set({ vertical: v as CustomFeatures['vertical'] })
  const visible = (key: string) => {
    if (key === 'pacGhosts') return c.beans || c.pacGhosts
    return true
  }
  return (
    <div className="w-full space-y-3 py-1">
      <div className="grid gap-2 sm:grid-cols-2">
        {toggles.map((t) => {
          const active = !!c[t.key]
          return (
            <button
              key={t.key}
              type="button"
              disabled={disabled}
              onClick={() => set({ [t.key]: !active } as Partial<CustomFeatures>)}
              className={cn(
                'flex items-start gap-2.5 rounded-xl border p-3 text-left transition-colors outline-none focus-visible:ring-[3px] focus-visible:ring-ring/40',
                active ? 'border-foreground/20 bg-accent' : 'border-border/70 bg-card/50 active:bg-accent/50',
                disabled && 'pointer-events-none opacity-50',
              )}
              aria-pressed={active}
            >
              <span className={cn('mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-lg border', active ? 'border-foreground/15 bg-background text-foreground' : 'border-border/70 bg-background/60 text-muted-foreground')}>
                {t.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 text-[13px] font-medium">
                  {t.title}
                  <span className={cn('relative h-4 w-7 shrink-0 rounded-full transition-colors', active ? 'bg-primary' : 'bg-input dark:bg-input/80')}>
                    <span className={cn('absolute top-0.5 size-3 rounded-full transition-transform', active ? 'translate-x-3.5 bg-background dark:bg-primary-foreground' : 'translate-x-0.5 bg-background dark:bg-foreground')} />
                  </span>
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{t.desc}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="border-t border-border/60 pt-3">
        <div className="mb-2 flex items-center gap-2 text-[12.5px] font-medium">
          <Layers3 className="size-4 text-muted-foreground" />
          垂直结构 <span className="text-[11px] font-normal text-muted-foreground">层数与六自由度互斥，也可都不启用</span>
        </div>
        <Segmented
          value={vertical}
          onValueChange={setVertical}
          disabled={disabled}
          options={[
            { value: 'none', label: '不启用' },
            { value: 'layers', label: '多层高塔' },
            { value: 'sixdof', label: '六自由度' },
          ]}
          size="sm"
          ariaLabel="垂直结构"
        />
        {vertical === 'sixdof' && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Move3d className="size-3.5" /> 六自由度启用后，视角摇晃将自动关闭，移动方向严格跟随视线。
          </div>
        )}
        {vertical === 'layers' && (
          <div className="mt-2 flex items-center gap-2 text-[11px] text-muted-foreground">
            <Layers3 className="size-3.5" /> 可在下方「多层高塔」中逐层配置每一层的尺寸与配色。
          </div>
        )}
      </div>
      {void visible}
    </div>
  )
}

function AlgorithmParamsEditor({
  effective, onChange, disabled,
}: {
  effective: MazeConfig
  onChange: (next: Record<string, number>) => void
  disabled?: boolean
}) {
  const spec = ALGORITHM_BY_ID[effective.algorithm]
  const values = effective.algorithmParams?.[effective.algorithm] ?? {}
  if (!spec) return null
  const patch = (key: string, v: number) => onChange({ ...values, [key]: v })
  return (
    <div className="w-full space-y-2.5 py-1">
      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
        <Badge variant="secondary">{spec.label}</Badge>
        <span className="text-[11px] leading-relaxed">{spec.blurb}</span>
      </div>
      <div className="space-y-2.5 border-t border-border/50 pt-2.5">
        {spec.params.map((p) => {
          const val = values[p.key] ?? p.default
          return (
            <div key={p.key} className="space-y-1.5">
              <div className="flex items-center justify-between gap-3 text-[12.5px]">
                <span className="text-foreground/90">{p.label}</span>
                <span className="mono shrink-0 text-[11.5px] text-foreground/70 tabular">{val}{p.unit ?? (p.max === 100 ? '%' : '')}</span>
              </div>
              <Slider
                value={val} min={p.min} max={p.max} step={p.step} disabled={disabled}
                onValueChange={(v) => patch(p.key, Math.round(v / p.step) * p.step)}
                aria-label={`${spec.label} · ${p.label}`}
              />
              {p.help && <p className="text-[11px] leading-relaxed text-muted-foreground/70">{p.help}</p>}
            </div>
          )
        })}
      </div>
      <p className="text-[11px] leading-relaxed text-muted-foreground/70">参数按算法分别保存：切换到别的算法再切回来，原来的调校仍然保留。</p>
    </div>
  )
}


const OVERLAP_ELEMENT_DEFS: { key: 'beans' | 'pacGhosts' | 'chasers' | 'items'; label: string; icon: React.ReactNode }[] = [
  { key: 'beans', label: '豆子', icon: <CircleDot className="size-3.5" /> },
  { key: 'pacGhosts', label: '幽灵', icon: <Ghost className="size-3.5" /> },
  { key: 'chasers', label: '鬼', icon: <Ghost className="size-3.5" /> },
  { key: 'items', label: '道具', icon: <PackageOpen className="size-3.5" /> },
]

function OverlapWorldsEditor({
  worlds, onChange, disabled,
}: {
  worlds: OverlapWorldSpec[]
  onChange: (next: OverlapWorldSpec[]) => void
  disabled?: boolean
}) {
  const list = Array.isArray(worlds) && worlds.length ? worlds : []
  const patch = (i: number, p: Partial<OverlapWorldSpec>) => {
    onChange(list.map((w, idx) => (idx === i ? { ...w, ...p } : { ...w })))
  }
  const patchElements = (i: number, p: Partial<OverlapWorldElements>) => {
    patch(i, { elements: { ...list[i].elements, ...p } })
  }
  const addWorld = () => {
    if (list.length >= MAX_OVERLAP_WORLDS) return
    const used = new Set(list.map((w) => w.id))
    let n = list.length + 1
    let id = `overlap-w${n}`
    while (used.has(id)) id = `overlap-w${++n}`
    const base = defaultItemPool
    void base
    onChange([
      ...list,
      {
        id,
        name: `世界 ${String.fromCharCode(65 + list.length)}`,
        width: 31,
        height: 31,
        algorithm: list.length % 2 === 0 ? 'dfs' : 'prim',
        elements: { beans: false, pacGhosts: false, chasers: false, items: false, vertical: 'none', infinite: false },
      },
    ])
  }
  const removeWorld = (i: number) => {
    if (list.length <= MIN_OVERLAP_WORLDS) return
    onChange(list.filter((_, idx) => idx !== i))
  }
  return (
    <div className="w-full space-y-2.5 py-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11.5px] text-muted-foreground">
          共 {list.length} 座世界 · 至少 {MIN_OVERLAP_WORLDS} 座、最多 {MAX_OVERLAP_WORLDS} 座
        </div>
        <Button variant="outline" size="xs" disabled={disabled || list.length >= MAX_OVERLAP_WORLDS} onClick={addWorld}>
          <Plus /> 添加世界
        </Button>
      </div>
      {list.map((w, i) => {
        const el = w.elements
        return (
          <div key={w.id || i} className="rounded-xl border border-border/70 bg-background/50 p-3">
            <div className="flex flex-wrap items-center gap-2">
              <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-muted text-[11px] font-semibold text-foreground/75">
                {String.fromCharCode(65 + i)}
              </span>
              <Input
                value={w.name}
                disabled={disabled}
                maxLength={16}
                onChange={(e) => patch(i, { name: e.target.value.slice(0, 16) })}
                className="h-9 min-w-0 flex-1 text-[13px]"
                placeholder={`世界 ${String.fromCharCode(65 + i)}`}
                aria-label={`世界 ${i + 1} 名称`}
              />
              <Button
                variant="ghost" size="icon-sm"
                disabled={disabled || list.length <= MIN_OVERLAP_WORLDS}
                onClick={() => removeWorld(i)}
                title={list.length <= MIN_OVERLAP_WORLDS ? `至少保留 ${MIN_OVERLAP_WORLDS} 座世界` : '删除这座世界'}
                aria-label={`删除世界 ${i + 1}`}
              >
                <Trash2 className="size-4" />
              </Button>
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-x-3 gap-y-2">
              <div className="flex items-center gap-1">
                <span className="cap mr-0.5">宽</span>
                <NumberField compact value={oddSize(w.width)} min={21} max={999} step={2} odd disabled={disabled} onCommit={(v) => patch(i, { width: v })} />
              </div>
              <div className="flex items-center gap-1">
                <span className="cap mr-0.5">高</span>
                <NumberField compact value={oddSize(w.height)} min={21} max={999} step={2} odd disabled={disabled} onCommit={(v) => patch(i, { height: v })} />
              </div>
              <Select
                value={w.algorithm}
                options={ALGORITHM_SPECS.map((sp) => ({ value: sp.id, label: sp.label }))}
                onValueChange={(v) => patch(i, { algorithm: v as OverlapWorldSpec['algorithm'] })}
                disabled={disabled}
                className="h-9 w-[150px]"
              />
            </div>
            <div className="mt-2.5 flex flex-wrap items-center gap-1.5">
              {OVERLAP_ELEMENT_DEFS.map((d) => {
                const on = !!el[d.key]
                return (
                  <button
                    key={d.key}
                    type="button"
                    disabled={disabled}
                    onClick={() => patchElements(i, { [d.key]: !on } as Partial<OverlapWorldElements>)}
                    aria-pressed={on}
                    className={cn(
                      'press flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors',
                      on ? 'border-foreground/20 bg-accent text-foreground' : 'border-border/70 bg-card/50 text-muted-foreground',
                      disabled && 'pointer-events-none opacity-50',
                    )}
                  >
                    {d.icon}{d.label}
                  </button>
                )
              })}
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-[11px] text-muted-foreground">垂直结构</span>
              <Segmented
                value={el.vertical ?? 'none'}
                onValueChange={(v) => patchElements(i, { vertical: v as OverlapWorldElements['vertical'] })}
                disabled={disabled}
                options={[{ value: 'none', label: '无' }, { value: 'layers', label: '多层' }, { value: 'sixdof', label: '六自由度' }]}
                size="sm"
                ariaLabel={`世界 ${i + 1} 垂直结构`}
              />
              <button
                type="button"
                disabled={disabled}
                onClick={() => patchElements(i, { infinite: !el.infinite })}
                aria-pressed={!!el.infinite}
                className={cn(
                  'press flex h-8 items-center gap-1.5 rounded-full border px-2.5 text-[11.5px] transition-colors',
                  el.infinite ? 'border-foreground/20 bg-accent text-foreground' : 'border-border/70 bg-card/50 text-muted-foreground',
                  disabled && 'pointer-events-none opacity-50',
                )}
              >
                <InfinityIcon className="size-3.5" />无限模式
              </button>
            </div>
            <div className="mt-2 flex items-center gap-1.5 text-[10.5px] text-muted-foreground/80">
              <Orbit className="size-3" /> 重合世界元素固定开启
            </div>
          </div>
        )
      })}
      <p className="text-[11px] leading-relaxed text-muted-foreground/75">
        每座世界各自生成独立的迷宫、收集品与幽灵；玩家操作会同时下发给所有世界。切换世界后原世界保留并继续模拟。
      </p>
    </div>
  )
}

function ItemPoolEditor({
  items, onChange, disabled,
}: {
  items: ItemSpec[]
  onChange: (next: ItemSpec[]) => void
  disabled?: boolean
}) {
  const list = Array.isArray(items) ? items : []
  const patch = (i: number, p: Partial<ItemSpec>) => {
    onChange(list.map((it, idx) => (idx === i ? { ...it, ...p } : { ...it })))
  }
  const makeId = () => {
    const used = new Set(list.map((it) => it.id))
    let n = list.length + 1
    let id = `item-${n}`
    while (used.has(id)) id = `item-${++n}`
    return id
  }
  const addItem = () => {
    if (list.length >= 48) return
    const d = ITEM_DEFS.treasure
    onChange([
      ...list,
      { id: makeId(), name: '新道具', symbol: '新', kind: d.kind, color: d.color, weight: 5, description: d.description, effect: 'treasure' },
    ])
  }
  const removeItem = (i: number) => onChange(list.filter((_, idx) => idx !== i))
  const validColors = ITEM_DEFS.treasure.color
  return (
    <div className="w-full space-y-2.5 py-1">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-[11.5px] text-muted-foreground">
          {list.length === 0 ? '目录为空：本世界不再随机生成道具' : `共 ${list.length} 种道具 · 按权重随机生成`}
        </div>
        <div className="flex items-center gap-1.5">
          {list.length > 0 && (
            <Button variant="ghost" size="xs" disabled={disabled} onClick={() => onChange(defaultItemPool())}>
              <RotateCcw /> 恢复默认
            </Button>
          )}
          <Button variant="outline" size="xs" disabled={disabled || list.length >= 48} onClick={addItem}>
            <Plus /> 添加道具
          </Button>
        </div>
      </div>
      {list.map((it, i) => (
        <div key={`${it.id}-${i}`} className="rounded-xl border border-border/70 bg-background/50 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className="grid size-8 shrink-0 place-items-center rounded-lg border text-[13px] font-bold"
              style={{ color: it.color || validColors, borderColor: `${it.color || validColors}55`, background: `${it.color || validColors}1a` }}
            >
              {Array.from(it.symbol || '?')[0] ?? '?'}
            </span>
            <Input
              value={it.name}
              disabled={disabled}
              maxLength={24}
              onChange={(e) => patch(i, { name: e.target.value })}
              className="h-9 min-w-0 flex-1 text-[13px]"
              placeholder="名称"
              aria-label={`道具 ${i + 1} 名称`}
            />
            <Button variant="ghost" size="icon-sm" disabled={disabled} onClick={() => removeItem(i)} title="删除道具" aria-label={`删除道具 ${it.name}`}>
              <Trash2 className="size-4" />
            </Button>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/50 px-2 py-1.5">
              <span className="shrink-0 text-[10.5px] text-muted-foreground">符号</span>
              <Input
                value={it.symbol}
                disabled={disabled}
                maxLength={2}
                onChange={(e) => patch(i, { symbol: Array.from(e.target.value.trim())[0] ?? '' })}
                className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-center text-[12px] shadow-none focus-visible:ring-0"
              />
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/50 px-2 py-1.5">
              <span className="shrink-0 text-[10.5px] text-muted-foreground">颜色</span>
              <input
                type="color"
                value={/^#[0-9a-fA-F]{6}$/.test(it.color) ? it.color : validColors}
                disabled={disabled}
                onChange={(e) => patch(i, { color: e.target.value })}
                className="color-input h-6 min-w-0 flex-1 cursor-pointer rounded"
                aria-label={`道具 ${it.name} 颜色`}
              />
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/50 px-2 py-1.5">
              <span className="shrink-0 text-[10.5px] text-muted-foreground">权重</span>
              <Input
                inputMode="numeric"
                value={String(it.weight)}
                disabled={disabled}
                onChange={(e) => {
                  const n = Number(e.target.value.replace(/[^\d]/g, ''))
                  patch(i, { weight: clamp(Number.isFinite(n) ? n : 1, 1, 100) })
                }}
                className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-center text-[12px] shadow-none focus-visible:ring-0"
              />
            </label>
            <label className="flex items-center gap-1.5 rounded-lg border border-border/70 bg-card/50 px-2 py-1.5">
              <span className="shrink-0 text-[10.5px] text-muted-foreground">持续</span>
              <Input
                inputMode="decimal"
                value={it.duration === undefined ? '' : String(it.duration)}
                disabled={disabled}
                placeholder="无"
                onChange={(e) => {
                  const raw = e.target.value.trim()
                  if (raw === '') { const { duration: _d, ...rest } = it; void _d; onChange(list.map((x, idx) => (idx === i ? rest as ItemSpec : x))); return }
                  const n = Number(raw)
                  if (Number.isFinite(n)) patch(i, { duration: Math.max(0.5, Math.min(120, Math.round(n * 10) / 10)) })
                }}
                className="h-7 min-w-0 flex-1 border-0 bg-transparent px-1 text-center text-[12px] shadow-none focus-visible:ring-0"
              />
              <span className="shrink-0 text-[10px] text-muted-foreground">秒</span>
            </label>
          </div>
          <div className="mt-2 grid gap-2 sm:grid-cols-[130px_minmax(0,1fr)]">
            <Select
              value={it.kind}
              options={ITEM_KINDS.map((k) => ({ value: k, label: ITEM_KIND_LABELS[k] }))}
              onValueChange={(v) => patch(i, { kind: v as ItemSpec['kind'] })}
              disabled={disabled}
              className="h-9"
            />
            <Select
              value={it.effect}
              options={ITEM_LIST.map((d) => ({ value: d.id, label: `效果 · ${d.name}` }))}
              onValueChange={(v) => patch(i, { effect: v as ItemId })}
              disabled={disabled}
              className="h-9"
            />
          </div>
          <Input
            value={it.description}
            disabled={disabled}
            maxLength={140}
            onChange={(e) => patch(i, { description: e.target.value })}
            className="mt-2 h-9 text-[12px]"
            placeholder="拾取时的说明文字"
            aria-label={`道具 ${it.name} 说明`}
          />
        </div>
      ))}
      <p className="text-[11px] leading-relaxed text-muted-foreground/75">
        每种道具由「名称、符号、颜色、类型、权重、持续时间、说明、生效效果」组成；权重越高越常刷出，删除后不再出现。
      </p>
    </div>
  )
}

function StringListEditor({
  items, onChange, disabled,
}: {
  items: string[]
  onChange: (next: string[]) => void
  disabled?: boolean
}) {
  const list = Array.isArray(items) ? items : []
  return (
    <div className="w-full space-y-2 py-1">
      {list.map((text, i) => (
        <div key={i} className="flex items-center gap-1.5">
          <span className="mono w-5 shrink-0 text-center text-[10px] text-muted-foreground/60">{i + 1}</span>
          <Input
            value={text}
            disabled={disabled}
            maxLength={60}
            onChange={(e) => onChange(list.map((x, idx) => (idx === i ? e.target.value : x)))}
            className="h-9 min-w-0 flex-1 text-[12.5px]"
            placeholder="一句内心独白"
            aria-label={`独白 ${i + 1}`}
          />
          <Button variant="ghost" size="icon-sm" disabled={disabled} onClick={() => onChange(list.filter((_, idx) => idx !== i))} title="删除这条独白" aria-label={`删除独白 ${i + 1}`}>
            <Trash2 className="size-4" />
          </Button>
        </div>
      ))}
      <Button variant="outline" size="xs" disabled={disabled || list.length >= 16} onClick={() => onChange([...list, ''])}>
        <Plus /> 添加独白
      </Button>
      <p className="text-[11px] leading-relaxed text-muted-foreground/75">发现幻影时随机说出其中一句；留空或删空后使用默认独白。</p>
    </div>
  )
}

function TextFieldEditor({
  value, onChange, disabled, placeholder, maxLength = 80,
}: {
  value: string
  onChange: (next: string) => void
  disabled?: boolean
  placeholder?: string
  maxLength?: number
}) {
  return (
    <Input
      value={value}
      disabled={disabled}
      maxLength={maxLength}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className="h-10 w-full max-w-[430px] text-[12.5px]"
    />
  )
}

function FieldRow({
  field, effective, value, onChange, disabled, lockRanked,
}: {
  field: FieldMeta
  effective: MazeConfig
  value?: Partial<MazeConfig>
  onChange: (key: keyof MazeConfig, value: unknown) => void
  disabled?: boolean
  lockRanked?: boolean
}) {
  const key = field.key
  const effectiveVal = effective[key]
  if (field.showIf && !field.showIf(effective)) return null
  const raw = value?.[key]
  const rankedLocked = !!lockRanked && isRankedKey(key)
  const controlDisabled = disabled || rankedLocked
  const set = (v: unknown) => onChange(key, v)

  if (key === 'algorithmParams') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          算法参数 <BalanceTag fieldKey="algorithmParams" locked={rankedLocked} />
        </div>
        <AlgorithmParamsEditor
          effective={effective}
          onChange={(next) => onChange('algorithmParams', { ...effective.algorithmParams, [effective.algorithm]: next })}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'custom') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          启用元素 <BalanceTag fieldKey="custom" locked={rankedLocked} />
        </div>
        <CustomEditor
          effective={effective}
          onChange={onChange}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'escapeGhosts') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          追猎你的鬼 <BalanceTag fieldKey="escapeGhosts" locked={rankedLocked} />
        </div>
        <GhostsEditor
          ghosts={effective.escapeGhosts}
          width={effective.width}
          height={effective.height}
          onChange={(next) => set(next)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'layers') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          逐层配置 <BalanceTag fieldKey="layers" locked={rankedLocked} />
        </div>
        <LayersEditor
          effective={effective}
          rawLayers={key === 'layers' ? (raw as LayerSpec[] | null | undefined) : undefined}
          onChange={(v) => set(v)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'overlapWorlds') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          重合的世界 <BalanceTag fieldKey="overlapWorlds" locked={rankedLocked} />
        </div>
        <OverlapWorldsEditor
          worlds={(effective.overlapWorlds ?? []) as OverlapWorldSpec[]}
          onChange={(next) => set(next)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'itemPool') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          道具目录 <BalanceTag fieldKey="itemPool" locked={rankedLocked} />
        </div>
        <ItemPoolEditor
          items={effective.itemPool ?? []}
          onChange={(next) => set(next)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (field.type === 'stringList') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {field.label} <BalanceTag fieldKey={key} locked={rankedLocked} />
        </div>
        {field.help && <p className="mb-1.5 max-w-[430px] text-[11px] leading-relaxed text-muted-foreground/70">{field.help}</p>}
        <StringListEditor
          items={(effective[key] as string[]) ?? []}
          onChange={(next) => set(next)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (field.type === 'text') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex flex-wrap items-center gap-2 text-[13px] font-medium">
          {field.label} <BalanceTag fieldKey={key} locked={rankedLocked} />
        </div>
        {field.help && <p className="mb-1.5 max-w-[430px] text-[11px] leading-relaxed text-muted-foreground/70">{field.help}</p>}
        <TextFieldEditor
          value={String(effective[key] ?? '')}
          onChange={(next) => set(next)}
          disabled={controlDisabled}
          placeholder="这好像是我的幻觉。"
        />
      </div>
    )
  }
  if (key === 'infiniteNextCount') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          后续扩建段数 <BalanceTag fieldKey="infiniteNextCount" locked={rankedLocked} />
        </div>
        <InfiniteEditor value={effectiveVal as number} onChange={(v) => set(v)} disabled={controlDisabled} />
      </div>
    )
  }

  // 普通行：标签在左、控件在右，滑块单独占一行
  const isSlider = field.type === 'slider'
  return (
    <div className={cn('border-b border-border/60 py-2.5 last:border-b-0', isSlider ? 'space-y-2' : 'flex min-h-11 items-center justify-between gap-3')}>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] text-foreground/90">{field.label}</span>
          <BalanceTag fieldKey={key} locked={rankedLocked} />
        </div>
        {field.help && <p className="mt-1 max-w-[430px] text-[11px] leading-relaxed text-muted-foreground/70">{field.help}</p>}
      </div>
      <div className={cn('flex shrink-0 items-center', isSlider ? 'w-full justify-between gap-3' : '')}>
        {field.type === 'slider' && (
          <>
            <Slider
              value={Number(effectiveVal)}
              min={field.min} max={field.max} step={field.step ?? 1}
              disabled={controlDisabled || (field.key === 'sprintMultiplier' ? false : false)}
              onValueChange={(v) => {
                const st = field.step ?? 1
                set(Math.round((Math.round(v / st) * st) * 100) / 100)
              }}
              className="max-w-[430px] flex-1"
            />
            <span className="mono w-[74px] shrink-0 text-right text-[12px] text-foreground/75">
              {field.key === 'pacGhostStrength'
                  ? GHOST_STRENGTH_LABELS[Number(effectiveVal) - 1]
                  : field.key === 'layerVariation'
                    ? `${effectiveVal}%`
                    : field.key === 'sprintMultiplier'
                      ? Number(effectiveVal) <= 1 ? '关闭' : `× ${Number(effectiveVal).toFixed(2)}`
                      : field.key === 'sixdofWallHeight'
                        ? `${Number(effectiveVal).toFixed(1)} 格`
                        : field.key === 'fov'
                          ? `${effectiveVal}°`
                          : field.key === 'sensitivity'
                            ? `×${(Math.round(Number(effectiveVal) * 100) / 100).toFixed(2)}`
                            : `${effectiveVal}${field.unit ? ` ${field.unit}` : ''}`}
            </span>
          </>
        )}
        {field.type === 'switch' && (
          <Switch
            checked={Boolean(effectiveVal)}
            onCheckedChange={(v) => set(v)}
            disabled={controlDisabled}
            aria-label={field.label}
          />
        )}
        {field.type === 'select' && (
          <Select
            value={String(effectiveVal)}
            options={field.options ?? []}
            onValueChange={(v) => set(v)}
            disabled={controlDisabled}
            className="w-[190px]"
          />
        )}
        {field.type === 'segmented' && (
          <div className="max-w-full overflow-x-auto scrollbar-none">
            <Segmented
              value={(field.options?.some((o) => o.value === effectiveVal) ? effectiveVal : field.options?.[0]?.value) as string | number}
              options={field.options ?? []}
              onValueChange={(v) => set(v)}
              size="sm"
              ariaLabel={field.label}
            />
          </div>
        )}
        {field.type === 'number' && (
          <NumberField
            value={Number(effectiveVal)}
            min={field.min ?? 0} max={field.max ?? 999} step={field.step ?? 1}
            unit={field.unit} odd={field.key === 'width' || field.key === 'height'}
            disabled={controlDisabled}
            onCommit={(v) => set(v)}
          />
        )}
        {field.type === 'color' && (
          <ColorField value={String(effectiveVal)} onChange={(v) => set(v)} disabled={controlDisabled} />
        )}
      </div>
    </div>
  )
}

export function ConfigForm({
  mode, value, effective, onChange, sections, defaultOpen, allowCollapse = true, sectionLayout = 'rail', lockRanked = false,
}: ConfigFormProps) {
  const list = React.useMemo(() => {
    if (sections) return sections
    const ids = visibleSectionIds(mode, effective)
    return ids.map((id) => SECTION_MAP[id]).filter(Boolean)
  }, [sections, mode, effective])

  const [active, setActive] = React.useState<string>(() => defaultOpen?.[0] ?? list[0]?.id ?? '')
  React.useEffect(() => {
    setActive((prev) => (list.some((s) => s.id === prev) ? prev : (list[0]?.id ?? '')))
  }, [list])

  if (list.length === 0) return null
  const single = list.length === 1
  const current = single ? list[0] : (list.find((s) => s.id === active) ?? list[0])

  return (
    <div className={cn(sectionLayout === 'rail' && !single && 'wide:grid wide:grid-cols-[150px_minmax(0,1fr)] wide:items-start wide:gap-4')}>
      {/* 分区：横屏左侧竖排导轨，竖屏顶部可横滑的一行；只有单个分区时不重复展示导航 */}
      {!single && <div className={cn(
        'scrollbar-none mb-3 flex gap-1 overflow-x-auto rounded-xl bg-muted/70 p-1',
        sectionLayout === 'rail' && 'wide:mb-0 wide:flex-col wide:overflow-visible',
      )}>
        {list.map((s) => {
          const on = s.id === current.id
          return (
            <button
              key={s.id}
              type="button"
              onClick={() => setActive(s.id)}
              aria-current={on}
              className={cn(
                'press relative flex min-h-10 shrink-0 items-center gap-2 rounded-lg border border-transparent px-3 text-left transition-colors',
                sectionLayout === 'rail' && 'wide:w-full',
                on ? 'bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30' : 'text-muted-foreground active:bg-accent',
              )}
            >
              <span className={cn('text-[12.5px] whitespace-nowrap', on && 'font-medium')}>{s.title}</span>
            </button>
          )
        })}
      </div>}

      <div className="min-w-0 rounded-xl bg-card/70 p-3.5 ring-1 ring-foreground/10">
        <div className="mb-1 flex items-baseline justify-between gap-2">
          <h3 className="text-sm font-medium">{current.title}</h3>
        </div>
        <p className="mb-1.5 max-w-[560px] text-[11.5px] leading-relaxed text-muted-foreground">{current.description}</p>
        {(() => {
          const rankedCount = current.fields.filter((f) => isRankedKey(f.key)).length
          const localCount = current.fields.length - rankedCount
          return (
            <p className="mb-2.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-[10.5px] leading-relaxed text-muted-foreground/80">
              <span className="rounded-full bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground">平衡评审</span>
              {rankedCount > 0 && (
                <span>{rankedCount} 项影响平衡（计入指纹{lockRanked ? ' · 本局已锁定' : ' · 对局中锁定'}）</span>
              )}
              {rankedCount > 0 && localCount > 0 && <span className="text-muted-foreground/40">·</span>}
              {localCount > 0 && <span>{localCount} 项不计指纹（可实时修改）</span>}
            </p>
          )
        })()}
        <div className="border-t border-border/70">
          {current.fields.map((field) => (
            <FieldRow
              key={field.key}
              field={field}
              effective={effective}
              value={value}
              onChange={onChange}
              lockRanked={lockRanked}
            />
          ))}
        </div>
      </div>
    </div>
  )
}

export function FogPreview({ cfg }: { cfg: MazeConfig }) {
  const on = cfg.fogEnabled
  const items = [
    { label: '初段 · 迷雾感', value: on ? `${cfg.fogEarlyDistance.toFixed(0)} 格` : '—', hint: '薄雾蒙住远处，靠提灯辨认近处转角' },
    { label: '中段 · 能见度', value: on ? `${cfg.fogMidDistance.toFixed(0)} 格` : '—', hint: '雾气短暂让开，能看清更长一段路' },
    { label: '后段 · 压迫感', value: on ? `${cfg.fogLateDistance.toFixed(0)} 格` : '—', hint: '视野收紧、光线变暗，提灯开始闪烁' },
  ]
  return (
    <div className="space-y-2">
      <div className="grid gap-2 sm:grid-cols-3">
        {items.map((it) => (
          <div key={it.label} className="rounded-lg border border-border/70 bg-muted/40 p-2.5">
            <div className="text-[11px] text-muted-foreground">{it.label}</div>
            <div className="mt-0.5 text-sm font-semibold tabular">{it.value}</div>
            <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground/75">{it.hint}</div>
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10.5px] text-muted-foreground">
        <span>状态：<b className="font-medium text-foreground/80">{on ? '开启' : '关闭'}</b></span>
        <span>后段压暗 {cfg.fogDarkness}%</span>
        <span>雾团 {cfg.fogMistOpacity}%</span>
        <span>闪烁 {cfg.fogPulse}%</span>
        <span>染色 {cfg.fogTint}%</span>
      </div>
    </div>
  )
}

export { CONFIG_SECTIONS, Wand2 }
