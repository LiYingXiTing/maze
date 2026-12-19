import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * 开关：按钮本体就是 44×44 命中区，视觉轨道 40×24 画在里面。
 * 移动端不需要去点那颗小圆点，点整块就该生效。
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
        'peer press relative inline-flex size-11 shrink-0 items-center justify-center rounded-full outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none flex h-6 w-10 items-center rounded-full border border-transparent transition-colors',
          checked ? 'bg-primary' : 'bg-input dark:bg-input/80',
        )}
      >
        <span
          data-state={checked ? 'checked' : 'unchecked'}
          className={cn(
            'block size-5 rounded-full bg-background shadow-sm ring-0 transition-transform dark:bg-foreground',
            checked ? 'translate-x-[18px]' : 'translate-x-0.5',
          )}
        />
      </span>
    </button>
  )
}
