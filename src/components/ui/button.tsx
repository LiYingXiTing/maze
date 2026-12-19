import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type Size = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg'

/* 三个形状原则：方角 3px、发丝线、无阴影。层级靠填充与描边的差别表达。 */
const variants: Record<Variant, string> = {
  default: 'bg-primary text-primary-foreground border border-primary',
  outline: 'border border-border bg-transparent text-foreground active:bg-accent',
  secondary: 'border border-transparent bg-secondary text-secondary-foreground',
  ghost: 'border border-transparent text-muted-foreground active:bg-accent active:text-foreground',
  destructive: 'border border-destructive/45 bg-destructive/10 text-destructive active:bg-destructive/20',
  link: 'border border-transparent px-0 text-foreground underline decoration-border underline-offset-4',
}

const sizes: Record<Size, string> = {
  default: 'h-11 px-4 text-sm gap-2 lg:h-9',
  xs: 'h-10 px-2.5 text-xs gap-1.5 lg:h-7',
  sm: 'h-10 px-3 text-[13px] gap-1.5 lg:h-8',
  lg: 'h-12 px-5 text-[15px] gap-2',
  icon: 'size-11 lg:size-9',
  'icon-sm': 'size-10 lg:size-8',
  'icon-lg': 'size-12 lg:size-10',
}

export interface ButtonProps extends React.ComponentProps<'button'> {
  variant?: Variant
  size?: Size
}

export function Button({ className, variant = 'default', size = 'default', type = 'button', ...props }: ButtonProps) {
  return (
    <button
      type={type}
      data-slot="button"
      className={cn(
        'press inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-[3px] font-medium outline-none',
        'disabled:pointer-events-none disabled:opacity-40',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  )
}
