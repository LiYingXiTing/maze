import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'brand'

const variants: Record<Variant, string> = {
  default: 'border-primary bg-primary text-primary-foreground',
  secondary: 'border-border bg-secondary text-secondary-foreground',
  outline: 'border-border text-foreground',
  ghost: 'border-transparent text-muted-foreground',
  destructive: 'border-destructive/45 text-destructive',
  brand: 'border-[#e9a257]/35 bg-[#e9a257]/10 text-[#f0b878]',
}

export function Badge({ className, variant = 'default', ...props }: React.ComponentProps<'span'> & { variant?: Variant }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex h-[18px] w-fit shrink-0 items-center gap-1 rounded-[2px] border px-1.5 text-[10px] font-medium tracking-[0.08em] uppercase',
        '[&>svg]:size-3',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
