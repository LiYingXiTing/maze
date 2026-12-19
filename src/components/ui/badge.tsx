import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'brand'

const variants: Record<Variant, string> = {
  default: 'border-transparent bg-primary text-primary-foreground',
  secondary: 'border-transparent bg-secondary text-secondary-foreground',
  outline: 'text-foreground border-border',
  ghost: 'border-transparent text-muted-foreground bg-transparent',
  destructive: 'border-transparent bg-destructive/12 text-destructive dark:bg-destructive/18',
  brand: 'border-transparent bg-[#f2a65a]/14 text-[#f6b676]',
}

export function Badge({ className, variant = 'default', ...props }: React.ComponentProps<'span'> & { variant?: Variant }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex h-5 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-md border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors [&>svg]:size-3',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
