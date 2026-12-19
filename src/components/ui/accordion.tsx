import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export function AccordionItem({
  open,
  onToggle,
  title,
  description,
  meta,
  children,
  className,
  id,
}: {
  open: boolean
  onToggle: () => void
  title: React.ReactNode
  description?: React.ReactNode
  meta?: React.ReactNode
  children: React.ReactNode
  className?: string
  id?: string
}) {
  return (
    <div id={id} className={cn('overflow-hidden rounded-[4px] border border-border/80 bg-card/40', className)}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="press flex min-h-12 w-full items-center gap-3 px-3.5 py-3 text-left outline-none active:bg-accent/60"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
            <span>{title}</span>
            {meta}
          </div>
          {description && <div className="mt-1 text-xs leading-relaxed text-muted-foreground">{description}</div>}
        </div>
        <ChevronDown className={cn('size-4 shrink-0 text-muted-foreground transition-transform duration-200', open && 'rotate-180')} />
      </button>
      {open && <div className="border-t border-border/70 px-3.5 py-1">{children}</div>}
    </div>
  )
}
