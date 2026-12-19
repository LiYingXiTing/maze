import * as React from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: React.ReactNode
  hint?: string
}

export function Segmented<T extends string | number>({
  value,
  onValueChange,
  options,
  className,
  size = 'default',
  ariaLabel,
  disabled,
}: {
  value: T
  onValueChange: (v: T) => void
  options: SegmentedOption<T>[]
  className?: string
  size?: 'sm' | 'default'
  ariaLabel?: string
  disabled?: boolean
}) {
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn('inline-flex w-fit max-w-full items-center rounded-md bg-muted p-0.5 text-muted-foreground', disabled && 'opacity-60', className)}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={String(opt.value)}
            type="button"
            role="radio"
            aria-checked={active}
            disabled={disabled}
            onClick={() => onValueChange(opt.value)}
            className={cn(
              'press inline-flex items-center justify-center gap-1.5 rounded-[calc(var(--radius)-3px)] font-medium whitespace-nowrap transition-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50',
              size === 'sm' ? 'h-11 px-3 text-xs sm:h-6 sm:px-2' : 'h-11 px-3 text-[13px] sm:h-7 sm:px-2.5',
              active ? 'bg-background text-foreground shadow-xs dark:bg-background' : 'hover:text-foreground',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
