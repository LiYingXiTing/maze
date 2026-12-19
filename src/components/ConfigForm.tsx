import * as React from 'react'
import {
  CircleDot, Ghost, Infinity as InfinityIcon, Layers3, Minus, Move3d, Orbit, PackageOpen, Palette, Plus,
  RotateCcw, Trash2, Wand2, ChevronDown,
} from 'lucide-react'
import type { ConfigOverrides, CustomFeatures, GhostSpec, LayerSpec, MazeConfig, ModeId } from '@/lib/types'
import {
  CONFIG_SECTIONS, GHOST_STRENGTH_LABELS, SECTION_MAP, deriveLayers, maxChasersFor, oddSize, visibleSectionIds,
  type FieldMeta, type SectionMeta,
} from '@/lib/config'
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
  value: ConfigOverrides
  effective: MazeConfig
  onChange: (key: keyof MazeConfig, value: unknown) => void
  inheritMode?: boolean
  sections?: SectionMeta[]
  defaultOpen?: string[]
  allowCollapse?: boolean
}

function NumberField({
  value, min, max, step = 1, unit, onCommit, odd, disabled,
}: {
  value: number
  min: number
  max: number
  step?: number
  unit?: string
  onCommit: (v: number) => void
  odd?: boolean
  disabled?: boolean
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
    <div className="flex items-center gap-1">
      <Button variant="outline" size="icon-sm" disabled={disabled || value <= min} onClick={() => bump(-1)} aria-label="减少" className="size-11 shrink-0 lg:size-7">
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
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
          className={cn('h-11 w-[64px] text-center tabular lg:h-7 lg:w-[76px]', unit && 'pr-6')}
        />
        {unit && <span className="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-[11px] text-muted-foreground">{unit}</span>}
      </div>
      <Button variant="outline" size="icon-sm" disabled={disabled || value >= max} onClick={() => bump(1)} aria-label="增加" className="size-11 shrink-0 lg:size-7">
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
        className="color-input size-11 shrink-0 cursor-pointer rounded-[2px] lg:size-7"
        aria-label="选择颜色"
      />
      <Input
        value={text}
        disabled={disabled}
        onFocus={(e) => { setFocused(true); e.currentTarget.select() }}
        onChange={(e) => setText(e.target.value.toUpperCase())}
        onBlur={(e) => { setFocused(false); commit(e.target.value) }}
        onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }}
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
      <div className="space-y-2">
        {list.slice(0, max).map((g, i) => (
          <div key={i} className="rounded-[3px] border bg-background/40 p-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-[13px] font-medium">
                <span className="inline-flex size-5 items-center justify-center rounded-[2px] bg-muted text-[11px] text-muted-foreground tabular">{i + 1}</span>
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
      <div className="space-y-2">
        {layers.map((l, i) => (
          <div key={i} className="rounded-[3px] border bg-background/40 p-2.5">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-2">
              <div className="flex w-[74px] shrink-0 items-center gap-1.5 text-[13px] font-medium">
                <span className="inline-flex size-5 items-center justify-center rounded-[2px] bg-muted text-[11px] text-muted-foreground tabular">{i + 1}</span>
                {i === 0 ? '入口层' : i === layers.length - 1 ? '终点层' : `第 ${i + 1} 层`}
              </div>
              <div className="flex items-center gap-1.5">
                <NumberField value={l.width} min={21} max={999} step={2} odd unit="宽" disabled={disabled} onCommit={(v) => patch(i, { width: v })} />
                <span className="text-muted-foreground">×</span>
                <NumberField value={l.height} min={21} max={999} step={2} odd unit="高" disabled={disabled} onCommit={(v) => patch(i, { height: v })} />
              </div>
              <div className="ml-auto flex items-center gap-1">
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
                    <div key={key} className="flex items-center justify-between gap-2 rounded-[2px] border bg-card/60 px-2 py-1.5">
                      <span className="text-xs text-muted-foreground">{label}{own ? '' : ' · 继承'}</span>
                      <div className="flex items-center gap-1">
                        <input
                          type="color" value={val} disabled={disabled}
                          onChange={(e) => patch(i, { [key]: e.target.value })}
                          className="color-input size-6 cursor-pointer rounded" aria-label={`${label}颜色`}
                        />
                        {own && (
                          <button
                            type="button" disabled={disabled} onClick={() => toggleColor(i, key)}
                            className="grid size-8 place-items-center rounded text-muted-foreground" title="恢复继承基础配色"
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
        options={[{ value: 'inf', label: '无限轮回' }, { value: 'fixed', label: '指定张数' }]}
        ariaLabel="后续迷宫数量"
      />
      {!infinite && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-muted-foreground">后续再生成</span>
            <span className="font-medium tabular">{value} 张 <span className="font-normal text-muted-foreground">· 共 {value + 1} 重</span></span>
          </div>
          <Slider value={value} min={0} max={20} step={1} disabled={disabled} onValueChange={onChange} />
        </div>
      )}
      <p className="text-[11px] text-muted-foreground/75">
        {infinite ? '每次抵达终点都会生成新的迷宫与实体，直到你主动离开。' : `连续通过 ${value + 1} 张迷宫后结算；每通过一重都会累积轮回奖励。`}
      </p>
    </div>
  )
}

function CustomEditor({
  effective, onChange, disabled, inheritMode, overridden, onReset,
}: {
  effective: MazeConfig
  onChange: (key: keyof MazeConfig, value: unknown) => void
  disabled?: boolean
  inheritMode?: boolean
  overridden?: boolean
  onReset?: () => void
}) {
  const c = effective.custom
  const set = (patch: Partial<CustomFeatures>) => onChange('custom', { ...c, ...patch })
  const toggles: { key: 'beans' | 'pacGhosts' | 'chasers' | 'items' | 'overlap' | 'infinite'; title: string; desc: string; icon: React.ReactNode }[] = [
    { key: 'beans', title: '豆子', desc: '回廊中散落可收集的发光豆子', icon: <CircleDot className="size-4" /> },
    { key: 'pacGhosts', title: '幽灵', desc: '巡逻并追击的吃豆人幽灵（0–5 只）', icon: <Ghost className="size-4" /> },
    { key: 'chasers', title: '鬼', desc: '安全期后开始追猎的鬼，被追上即失败', icon: <Ghost className="size-4" /> },
    { key: 'items', title: '道具', desc: '十余种随机增益、减益与功能道具', icon: <PackageOpen className="size-4" /> },
    { key: 'overlap', title: '重合世界', desc: '多座迷宫交叠，引入理智与相位', icon: <Orbit className="size-4" /> },
    { key: 'infinite', title: '无限模式', desc: '到终点后生成下一张迷宫', icon: <InfinityIcon className="size-4" /> },
  ]
  const vertical = c.vertical
  const setVertical = (v: string) => set({ vertical: v as CustomFeatures['vertical'] })
  const visible = (key: string) => {
    if (key === 'pacGhosts') return c.beans || c.pacGhosts
    return true
  }
  return (
    <div className="w-full space-y-3 py-1">
      {inheritMode && (
        <div className="flex items-center justify-between rounded-[3px] border border-dashed bg-background/30 px-2.5 py-2 text-xs">
          <span className="text-muted-foreground">
            {overridden ? '本世界的元素组合已单独设定。' : '当前沿用全局的元素组合。'}切换任意开关即覆盖全局。
          </span>
          {overridden && (
            <Button variant="ghost" size="xs" onClick={onReset} className="h-11 lg:h-8"><RotateCcw /> 恢复继承</Button>
          )}
        </div>
      )}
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
                'flex items-start gap-2.5 rounded-[3px] border p-2.5 text-left transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/40',
                active ? 'border-foreground/25 bg-accent/70' : 'bg-background/30 hover:bg-accent/35',
                disabled && 'pointer-events-none opacity-50',
              )}
              aria-pressed={active}
            >
              <span className={cn('mt-0.5 inline-flex size-7 shrink-0 items-center justify-center rounded-[2px] border', active ? 'border-foreground/20 bg-background text-foreground' : 'bg-muted/60 text-muted-foreground')}>
                {t.icon}
              </span>
              <span className="min-w-0 flex-1">
                <span className="flex items-center justify-between gap-2 text-[13px] font-medium">
                  {t.title}
                  <span className={cn('relative h-4 w-7 rounded-full transition-colors', active ? 'bg-primary' : 'bg-input')}>
                    <span className={cn('absolute top-0.5 size-3 rounded-full bg-background transition-transform dark:bg-foreground', active ? 'translate-x-3.5' : 'translate-x-0.5')} />
                  </span>
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-muted-foreground">{t.desc}</span>
              </span>
            </button>
          )
        })}
      </div>
      <div className="rounded-[3px] border bg-background/30 p-2.5">
        <div className="mb-2 flex items-center gap-2 text-[13px] font-medium">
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

function FieldRow({
  field, effective, value, onChange, inheritMode, disabled,
}: {
  field: FieldMeta
  effective: MazeConfig
  value: ConfigOverrides
  onChange: (key: keyof MazeConfig, value: unknown) => void
  inheritMode?: boolean
  disabled?: boolean
}) {
  const key = field.key
  const effectiveVal = effective[key]
  if (field.showIf && !field.showIf(effective)) return null
  const raw = value[key]
  const overridden = raw !== undefined
  const controlDisabled = disabled
  const set = (v: unknown) => onChange(key, v)
  const inheritBadge = inheritMode && key !== 'custom' && key !== 'layers' && (
    overridden ? (
      <button
        type="button"
        onClick={() => onChange(key, undefined)}
        className="relative inline-flex h-8 items-center gap-1 rounded-[2px] px-2 text-[11px] text-muted-foreground transition-colors before:absolute before:inset-x-0 before:-inset-y-1.5 before:content-[''] active:bg-accent"
        title="清除本世界的覆盖，重新沿用全局配置"
      >
        <RotateCcw className="size-3" /> 恢复继承
      </button>
    ) : (
      <span className="text-[10px] tracking-wide text-muted-foreground/60">沿用全局</span>
    )
  )

  if (key === 'custom') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <CustomEditor
          effective={effective}
          onChange={onChange}
          disabled={controlDisabled}
          inheritMode={inheritMode}
          overridden={overridden}
          onReset={() => onChange('custom', undefined)}
        />
      </div>
    )
  }
  if (key === 'escapeGhosts') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          追猎你的鬼
          {inheritBadge}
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
          逐层配置
          {inheritBadge}
        </div>
        <LayersEditor
          effective={effective}
          rawLayers={overridden ? (raw as LayerSpec[] | null) : undefined}
          onChange={(v) => set(v)}
          disabled={controlDisabled}
        />
      </div>
    )
  }
  if (key === 'infiniteNextCount') {
    return (
      <div className="border-b py-3 last:border-b-0">
        <div className="mb-1 flex items-center gap-2 text-[13px] font-medium">
          后续迷宫数量 {inheritBadge}
        </div>
        <InfiniteEditor value={effectiveVal as number} onChange={(v) => set(v)} disabled={controlDisabled} />
      </div>
    )
  }

  // 普通行
  const wide = field.type === 'slider' || field.type === 'number'
  return (
    <div className={cn('border-b py-2.5 last:border-b-0', wide ? 'space-y-2' : 'flex items-center justify-between gap-3')}>
      <div className="min-w-0">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="text-[13px] font-medium">{field.label}</span>
          {inheritBadge}
        </div>
        {field.help && <p className="mt-0.5 text-[11px] leading-relaxed text-muted-foreground/80">{field.help}</p>}
      </div>
      <div className={cn('flex shrink-0 items-center', wide ? 'w-full justify-between gap-3' : '')}>
        {field.type === 'slider' && (
          <>
            <Slider
              value={Number(effectiveVal)}
              min={field.min} max={field.max} step={field.step ?? 1}
              disabled={controlDisabled || (field.key === 'sprintMultiplier' ? false : false)}
              onValueChange={(v) => {
                const st = field.step ?? 1
                set(Math.round(v / st) * st)
              }}
              className="flex-1"
            />
            <span className="w-[72px] shrink-0 text-right text-xs text-muted-foreground tabular">
              {field.key === 'fogStrength'
                ? (Number(effectiveVal) === 0 ? '关闭' : `${effectiveVal} 级`)
                : field.key === 'pacGhostStrength'
                  ? GHOST_STRENGTH_LABELS[Number(effectiveVal) - 1]
                  : field.key === 'layerVariation'
                    ? `${effectiveVal}%`
                    : field.key === 'sprintMultiplier'
                      ? Number(effectiveVal) <= 1 ? '关闭' : `× ${Number(effectiveVal).toFixed(2)}`
                      : field.key === 'sixdofWallHeight'
                        ? `${Number(effectiveVal).toFixed(1)} 格`
                        : field.key === 'fov'
                          ? `${effectiveVal}°`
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
  mode, value, effective, onChange, inheritMode, sections, defaultOpen, allowCollapse = true,
}: ConfigFormProps) {
  const list = React.useMemo(() => {
    if (sections) return sections
    const ids = visibleSectionIds(mode, effective)
    return ids.map((id) => SECTION_MAP[id]).filter(Boolean)
  }, [sections, mode, effective])
  const [open, setOpen] = React.useState<Set<string>>(() => {
    if (defaultOpen) return new Set(defaultOpen)
    const first = list[0]?.id
    return new Set(first ? [first] : [])
  })
  // 当可见分区集合变化时移除不存在项的展开状态
  React.useEffect(() => {
    setOpen((prev) => {
      const valid = new Set(list.map((s) => s.id))
      let changed = false
      const next = new Set<string>()
      for (const id of prev) if (valid.has(id)) next.add(id); else changed = true
      return changed ? next : prev
    })
  }, [list])

  if (list.length === 0) return null

  const allOpen = open.size === list.length
  const toggleAll = () => {
    if (!allowCollapse) return
    setOpen(allOpen ? new Set() : new Set(list.map((s) => s.id)))
  }

  return (
    <div className="space-y-2.5">
      {list.length > 1 && allowCollapse && (
        <div className="flex justify-end">
          <Button variant="ghost" size="xs" onClick={toggleAll} className="h-11 text-muted-foreground lg:h-8">
            <ChevronDown className={cn('size-3.5 transition-transform', allOpen && 'rotate-180')} />
            {allOpen ? '全部收起' : '全部展开'}
          </Button>
        </div>
      )}
      {list.map((section) => {
        const overriddenCount = inheritMode
          ? section.fields.filter((f) => value[f.key] !== undefined).length
          : 0
        return (
          <AccordionItem
            key={section.id}
            id={`config-section-${section.id}`}
            open={open.has(section.id)}
            onToggle={() => {
              setOpen((prev) => {
                const next = new Set(prev)
                if (next.has(section.id)) next.delete(section.id)
                else next.add(section.id)
                return next
              })
            }}
            title={section.title}
            description={section.description}
            meta={
              inheritMode ? (
                overriddenCount > 0 ? (
                  <Badge variant="outline" className="font-normal">已覆盖 {overriddenCount} 项</Badge>
                ) : (
                  <Badge variant="ghost" className="font-normal">全部沿用全局</Badge>
                )
              ) : undefined
            }
          >
            <div>
              {section.fields.map((field) => (
                <FieldRow
                  key={field.key}
                  field={field}
                  effective={effective}
                  value={value}
                  onChange={onChange}
                  inheritMode={inheritMode}
                />
              ))}
            </div>
          </AccordionItem>
        )
      })}
    </div>
  )
}

export function FogPreview({ cfg }: { cfg: MazeConfig }) {
  const s = cfg.fogStrength
  const items = [
    { label: '初段 · 迷雾感', value: s === 0 ? '—' : `${lerp(38, 17, s / 10).toFixed(1)} 格`, hint: '薄雾蒙住远处，靠提灯辨认近处转角' },
    { label: '中段 · 能见度', value: s === 0 ? '—' : `${lerp(68, 36, s / 10).toFixed(1)} 格`, hint: '雾气短暂让开，能看清更长一段路' },
    { label: '后段 · 压迫感', value: s === 0 ? '—' : `${lerp(28, 6.5, s / 10).toFixed(1)} 格`, hint: '视野收紧、光线变暗，提灯开始闪烁' },
  ]
  return (
    <div className="grid gap-2 sm:grid-cols-3">
      {items.map((it) => (
        <div key={it.label} className="rounded-[3px] border bg-background/40 p-2.5">
          <div className="text-[11px] text-muted-foreground">{it.label}</div>
          <div className="mt-0.5 text-sm font-semibold tabular">{it.value}</div>
          <div className="mt-1 text-[11px] leading-relaxed text-muted-foreground/75">{it.hint}</div>
        </div>
      ))}
    </div>
  )
}

export { CONFIG_SECTIONS, Wand2 }
