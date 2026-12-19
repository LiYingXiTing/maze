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
    <div id={id} className={cn('overflow-hidden rounded-xl border bg-card', className)}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className="flex w-full items-center gap-3 px-4 py-3 text-left outline-none transition-colors hover:bg-accent/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/40"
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
      {open && <div className="border-t px-4 py-1">{children}</div>}
    </div>
  )
}
