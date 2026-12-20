import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'secondary' | 'outline' | 'ghost' | 'destructive' | 'brand'

const variants: Record<Variant, string> = {
  default: 'border-transparent bg-primary text-primary-foreground',
  secondary: 'border-transparent bg-secondary text-secondary-foreground',
  outline: 'border-border text-foreground',
  ghost: 'border-transparent text-muted-foreground',
  destructive: 'border-transparent bg-destructive/10 text-destructive dark:bg-destructive/20',
  brand: 'border-transparent bg-brand/12 text-brand',
}

export function Badge({ className, variant = 'default', ...props }: React.ComponentProps<'span'> & { variant?: Variant }) {
  return (
    <span
      data-slot="badge"
      className={cn(
        'inline-flex h-5 w-fit shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] leading-none font-medium whitespace-nowrap',
        '[&>svg]:size-3',
        variants[variant],
        className,
      )}
      {...props}
    />
  )
}
