import * as React from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: React.ReactNode
  hint?: string
}

/**
 * 分段选择：一条底线上排开的等宽格子，选中项用 1px 边框 + 暖白字表示，
 * 不做滑块胶囊。横屏时保持 44 高，方便拇指直接压。
 */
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
      className={cn('inline-flex w-fit max-w-full items-stretch gap-px overflow-hidden rounded-[3px] border border-border', disabled && 'opacity-50', className)}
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
              'press flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap border-r border-border/70 font-medium last:border-r-0',
              size === 'sm' ? 'h-9 px-3 text-xs' : 'h-11 px-3.5 text-[13px]',
              active
                ? 'bg-primary/10 text-foreground shadow-[inset_0_-2px_0_0_var(--ember)]'
                : 'text-muted-foreground',
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
