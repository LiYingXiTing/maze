import * as React from 'react'
import { cn } from '@/lib/utils'

export function Input({ className, type = 'text', ...props }: React.ComponentProps<'input'>) {
  return (
    <input
      type={type}
      data-slot="input"
      className={cn(
        'flex h-11 w-full min-w-0 rounded-[3px] border border-input bg-[#0a0c10]/70 px-3 py-1 text-sm outline-none',
        'placeholder:text-muted-foreground/70',
        'transition-[border-color,background-color] focus-visible:border-ring/60 focus-visible:bg-[#0a0c10]',
        'aria-invalid:border-destructive',
        'disabled:pointer-events-none disabled:opacity-40',
        'file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium',
        className,
      )}
      {...props}
    />
  )
}

export function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex min-h-20 w-full rounded-[3px] border border-input bg-[#0a0c10]/70 px-3 py-2 text-sm leading-relaxed outline-none',
        'placeholder:text-muted-foreground/70',
        'transition-[border-color,background-color] focus-visible:border-ring/60 focus-visible:bg-[#0a0c10]',
        'disabled:cursor-not-allowed disabled:opacity-40',
        className,
      )}
      {...props}
    />
  )
}

export function Label({ className, ...props }: React.ComponentProps<'label'>) {
  return <label data-slot="label" className={cn('flex items-center gap-2 text-sm leading-none font-medium select-none', className)} {...props} />
}
