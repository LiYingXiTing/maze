import * as React from 'react'
import { ArrowLeft } from 'lucide-react'
import type { ModeId } from '@/lib/types'
import { MODES } from '@/lib/config'
import { cn } from '@/lib/utils'
import { MODE_ICONS, WorldGlyph } from './icons'
import { Button } from './ui/button'

export function ModeBadge({ mode, className, showEn = false }: { mode: ModeId; className?: string; showEn?: boolean }) {
  const meta = MODES[mode]
  const Icon = MODE_ICONS[mode]
  return (
    <span
      className={cn('inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-md border px-1.5 text-[11px] font-medium whitespace-nowrap', className)}
      style={{
        color: meta.accent,
        borderColor: `color-mix(in srgb, ${meta.accent} 30%, transparent)`,
        background: `color-mix(in srgb, ${meta.accent} 11%, transparent)`,
      }}
    >
      <Icon className="size-3" />
      {meta.name}
      {showEn && <span className="ml-0.5 font-mono text-[9px] tracking-wider opacity-65">{meta.en}</span>}
    </span>
  )
}

export function WorldIconTile({ icon, accent, className, size = 'default' }: { icon: string; accent?: string; className?: string; size?: 'sm' | 'default' | 'lg' }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 items-center justify-center rounded-lg border border-white/10 bg-gradient-to-br from-white/[0.09] to-white/[0.02] text-foreground shadow-inner',
        size === 'sm' && 'size-8 rounded-md',
        size === 'default' && 'size-10',
        size === 'lg' && 'size-12 rounded-xl',
        className,
      )}
      style={accent ? { color: accent, boxShadow: `inset 0 1px 0 rgba(255,255,255,0.08), 0 0 22px -10px ${accent}` } : undefined}
    >
      <WorldGlyph icon={icon} className={cn(size === 'sm' ? 'size-4' : size === 'lg' ? 'size-6' : 'size-5')} />
    </span>
  )
}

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
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_45%_at_50%_-10%,rgba(255,255,255,0.065),transparent_70%)]" />
      <div
        className="pointer-events-none absolute inset-0 opacity-[0.035]"
        style={{ backgroundImage: 'linear-gradient(rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.6) 1px, transparent 1px)', backgroundSize: '44px 44px', maskImage: 'linear-gradient(to bottom, black, transparent 60%)' }}
      />
      <header className="safe-top relative z-20 shrink-0 border-b border-border/70 bg-background/75 backdrop-blur-xl">
        <div className={cn('mx-auto flex h-13 w-full items-center gap-2 px-2.5 sm:px-4', wide ? 'max-w-[1320px]' : 'max-w-[1080px]')}>
          <Button variant="ghost" size="icon" onClick={onBack} aria-label="返回" className="press size-11 shrink-0">
            <ArrowLeft className="size-[18px]" />
          </Button>
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[16px] font-semibold tracking-tight">{title}</h1>
            {subtitle && <div className="truncate text-[11px] text-muted-foreground">{subtitle}</div>}
          </div>
          {headerCenter && <div className="hidden md:block">{headerCenter}</div>}
          {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
        </div>
      </header>
      <main className={cn('scrollbar-thin relative z-10 min-h-0 flex-1 overflow-y-auto scroll-smooth', contentClassName)}>
        <div className={cn('mx-auto w-full px-4 pt-5 pb-[max(2rem,env(safe-area-inset-bottom))] sm:px-5 lg:px-8 lg:pt-7', wide ? 'max-w-[1320px]' : 'max-w-[1080px]')}>
          {children}
        </div>
      </main>
      {footer}
    </div>
  )
}

export function SectionTitle({ children, hint, className }: { children: React.ReactNode; hint?: React.ReactNode; className?: string }) {
  return (
    <div className={cn('mb-2.5 flex items-end justify-between gap-3', className)}>
      <h2 className="text-[13px] font-medium tracking-wide text-foreground/90">{children}</h2>
      {hint && <span className="hidden text-[11px] text-muted-foreground sm:inline">{hint}</span>}
    </div>
  )
}

export function EmptyState({ icon, title, description, action }: { icon?: React.ReactNode; title: string; description?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-14 text-center">
      {icon && <div className="mb-3 inline-flex size-11 items-center justify-center rounded-xl border bg-muted/40 text-muted-foreground">{icon}</div>}
      <div className="text-sm font-medium">{title}</div>
      {description && <p className="mt-1.5 max-w-sm text-xs leading-relaxed text-muted-foreground">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  )
}
