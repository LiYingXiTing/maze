import * as React from 'react'
import { cn } from '@/lib/utils'

/**
 * 开关：命中区就是 44 见方的整块，视觉是一条 36×20 的轨道画在中间。
 * 手机上不需要瞄准那颗小点。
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
        'press relative inline-flex size-11 shrink-0 items-center justify-center rounded-[3px] outline-none',
        'disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
      {...props}
    >
      <span
        aria-hidden
        className={cn(
          'pointer-events-none flex h-5 w-9 items-center rounded-full border transition-colors',
          checked ? 'border-transparent bg-primary' : 'border-border bg-[#0a0c10]',
        )}
      >
        <span
          data-state={checked ? 'checked' : 'unchecked'}
          className={cn(
            'block size-4 rounded-full transition-transform',
            checked ? 'translate-x-[18px] bg-primary-foreground' : 'translate-x-[2px] bg-[#6b7079]',
          )}
        />
      </span>
    </button>
  )
}
