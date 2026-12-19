import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type Size = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg'

const variants: Record<Variant, string> = {
  default: 'bg-primary text-primary-foreground hover:bg-primary/85 active:bg-primary/75 shadow-xs',
  outline: 'border border-input bg-transparent hover:bg-accent hover:text-accent-foreground dark:bg-input/20 dark:hover:bg-accent',
  secondary: 'bg-secondary text-secondary-foreground hover:bg-secondary/75',
  ghost: 'hover:bg-accent hover:text-accent-foreground',
  destructive: 'bg-destructive/12 text-destructive hover:bg-destructive/20 focus-visible:ring-destructive/30 dark:bg-destructive/18 dark:hover:bg-destructive/28',
  link: 'text-primary underline-offset-4 hover:underline',
}

const sizes: Record<Size, string> = {
  // 触屏优先：手机上一律 ≥40，桌面回到 nova 的紧凑尺寸
  default: 'h-10 px-3 text-sm gap-1.5 sm:h-8 sm:px-2.5',
  xs: 'h-8 px-2.5 text-xs gap-1 rounded-md sm:h-6 sm:px-2',
  sm: 'h-11 px-3.5 text-[0.8rem] gap-1.5 sm:h-7 sm:px-2',
  lg: 'h-11 px-4 text-sm gap-2 sm:h-9',
  icon: 'size-10 sm:size-8',
  'icon-sm': 'size-9 sm:size-7',
  'icon-lg': 'size-11 sm:size-9',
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
        'inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-md font-medium outline-none transition-[background-color,color,box-shadow,transform,border-color] duration-150',
        'focus-visible:ring-2 focus-visible:ring-ring/50 focus-visible:border-ring',
        'disabled:pointer-events-none disabled:opacity-50 active:translate-y-px',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  )
}
