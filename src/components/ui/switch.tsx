import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * shadcn/ui Nova 开关：32×20 轨道 + 16 圆点；
 * 外层按钮仍是 44 见方命中区，手机上不需要瞄准那颗小点。
 */
export function Switch({ className, checked, onCheckedChange, disabled, id, ...props }: Omit<React.ComponentProps<'button'>, 'onChange'> & { checked: boolean; onCheckedChange: (v: boolean) => void; id?: string }) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      data-state={checked ? 'checked' : 'unchecked'}
      onClick={() => onCheckedChange(!checked)}
      className={cn(
        'press inline-flex size-11 shrink-0 items-center justify-center rounded-lg outline-none',
        'focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-45',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        data-state={checked ? 'checked' : 'unchecked'}
        className={cn(
          'pointer-events-none inline-flex h-5 w-8 items-center rounded-full border border-transparent p-0.5 transition-colors',
          checked ? 'bg-primary' : 'bg-input dark:bg-input/80',
        )}
      >
        <span
          data-state={checked ? 'checked' : 'unchecked'}
          className={cn(
            'pointer-events-none block size-4 rounded-full shadow-sm transition-transform',
            checked
              ? 'translate-x-3 bg-background dark:bg-primary-foreground'
              : 'translate-x-0 bg-background dark:bg-foreground',
          )}
        />
      </span>
    </button>
  )
}
