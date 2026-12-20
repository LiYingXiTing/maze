import * as React from 'react'
import { cn } from '@/lib/utils'

export interface SegmentedOption<T extends string | number> {
  value: T
  label: React.ReactNode
  hint?: string
}

/**
 * 分段选择（shadcn/ui Nova Tabs 视觉）：浅灰底槽 + 选中项白色小卡片。
 * 保留 44 高触控尺寸，横屏缩到 36。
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
      className={cn('inline-flex w-fit max-w-full items-stretch gap-1 rounded-lg bg-muted p-[3px]', disabled && 'opacity-50', className)}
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
              'press flex flex-1 items-center justify-center gap-1.5 rounded-md border border-transparent font-medium whitespace-nowrap transition-all',
              size === 'sm' ? 'h-9 px-3 text-xs' : 'h-11 px-3.5 text-[13px] wide:h-9',
              active
                ? 'bg-background text-foreground shadow-sm dark:border-input dark:bg-input/30'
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
