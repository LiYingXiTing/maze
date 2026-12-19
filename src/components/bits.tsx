import * as React from 'react'
import { ArrowLeft } from 'lucide-react'
import type { ModeId } from '@/lib/types'
import { MODES } from '@/lib/config'
import { cn } from '@/lib/utils'
import { MODE_ICONS, WorldGlyph } from './icons'

export function ModeBadge({ mode, className, showEn = false }: { mode: ModeId; className?: string; showEn?: boolean }) {
  const meta = MODES[mode]
  const Icon = MODE_ICONS[mode]
  return (
    <span
      className={cn('inline-flex h-[20px] w-fit shrink-0 items-center gap-1 rounded-[2px] border px-1.5 text-[10.5px] font-medium whitespace-nowrap', className)}
      style={{
        color: meta.accent,
        borderColor: `color-mix(in srgb, ${meta.accent} 32%, transparent)`,
        background: `color-mix(in srgb, ${meta.accent} 8%, transparent)`,
      }}
    >
      <Icon className="size-3" />
      {meta.name}
      {showEn && <span className="mono ml-0.5 text-[9px] tracking-[0.12em] opacity-60">{meta.en}</span>}
    </span>
  )
}

export function WorldIconTile({ icon, accent, className, size = 'default' }: { icon: string; accent?: string; className?: string; size?: 'sm' | 'default' | 'lg' }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-[3px] border border-foreground/12 bg-foreground/[0.035]',
        size === 'sm' && 'size-8',
        size === 'default' && 'size-10',
        size === 'lg' && 'size-11',
        className,
      )}
      style={accent ? { color: accent, borderColor: `color-mix(in srgb, ${accent} 24%, transparent)` } : undefined}
    >
      <WorldGlyph icon={icon} className={cn(size === 'sm' ? 'size-4' : size === 'lg' ? 'size-5' : 'size-[18px]')} />
    </span>
  )
}

/**
 * 一页的骨架：一条 48 高的顶栏（返回 + 标题 + 一串动作），下面是内容。
 * 横向时顶栏压到 44，内容左右留白缩小、可用宽度放大——手机横屏是主场景。
 */
export function PageShell({
  title, subtitle, onBack, actions, children, wide, contentClassName, headerCenter, footer,
}: {
  title: React.ReactNode
  subtitle?: React.ReactNode
  onBack: () => void
  actions?: React.ReactNode
  children: React.ReactNode
  wide?: boolean
  contentClassName?: string
  headerCenter?: React.ReactNode
  footer?: React.ReactNode
}) {
  return (
    <div className="relative flex h-dvh flex-col overflow-hidden bg-background">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_80%_50%_at_50%_-20%,rgba(233,162,87,0.055),transparent_70%)]" />
      <header className="safe-top relative z-20 flex shrink-0 items-center gap-1.5 border-b border-border px-1.5 wide:h-11 wide:px-2">
        <button
          type="button"
          onClick={onBack}
          aria-label="返回"
          className="press grid size-10 shrink-0 place-items-center rounded-[3px] text-muted-foreground active:bg-accent"
        >
          <ArrowLeft className="size-[18px]" />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="truncate text-[15px] leading-tight font-semibold">{title}</h1>
          {subtitle && <div className="mt-0.5 truncate text-[11px] leading-tight text-muted-foreground">{subtitle}</div>}
        </div>
        {headerCenter && <div className="hidden md:flex">{headerCenter}</div>}
        {actions && <div className="flex shrink-0 items-center gap-1">{actions}</div>}
      </header>
      <main className={cn('scrollbar-none relative z-10 min-h-0 flex-1 overflow-y-auto overscroll-contain', contentClassName)}>
        <div className={cn('mx-auto w-full px-3 pt-3 pb-[max(1.5rem,env(safe-area-inset-bottom))] wide:px-4 wide:pt-2.5', wide ? 'max-w-[1240px]' : 'max-w-[1000px]')}>
          {children}
        </div>
      </main>
      {footer}
    </div>
  )
}

export function SectionTitle({ children, hint, className }: { children: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-1.5 flex items-baseline justify-between gap-3', className)}>
      <h2 className="cap">{children}</h2>
      {hint && <span className="hidden text-[11px] text-muted-foreground/70 sm:inline">{hint}</span>}
    </div>
  )
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center border border-dashed border-border px-6 py-12 text-center">
      {icon && <div className="mb-3 inline-flex size-10 items-center justify-center border border-border text-muted-foreground">{icon}</div>}
      <div className="text-[14px] font-medium">{title}</div>
      {description && <p className="mt-1.5 max-w-sm text-[12px] leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
