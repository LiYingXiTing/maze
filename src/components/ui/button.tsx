import * as React from 'react'
import { cn } from '@/lib/utils'

type Variant = 'default' | 'outline' | 'secondary' | 'ghost' | 'destructive' | 'link'
type Size = 'default' | 'xs' | 'sm' | 'lg' | 'icon' | 'icon-sm' | 'icon-lg'

/* shadcn/ui Nova：rounded-lg、无阴影、主按钮黑白对比；移动端保留 40–44px 触控高度 */
const variants: Record<Variant, string> = {
  default: 'border border-transparent bg-primary text-primary-foreground hover:bg-primary/90 active:bg-primary/80',
  outline: 'border border-border bg-background text-foreground hover:bg-muted dark:border-input dark:bg-input/30 dark:hover:bg-input/50',
  secondary: 'border border-transparent bg-secondary text-secondary-foreground hover:bg-secondary/80',
  ghost: 'border border-transparent text-muted-foreground hover:bg-muted hover:text-foreground dark:hover:bg-muted/50',
  destructive: 'border border-transparent bg-destructive/10 text-destructive hover:bg-destructive/20 dark:bg-destructive/20',
  link: 'border border-transparent px-0 text-primary underline-offset-4 hover:underline',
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
        'press inline-flex shrink-0 select-none items-center justify-center whitespace-nowrap rounded-lg font-medium outline-none',
        'transition-all focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50',
        'disabled:pointer-events-none disabled:opacity-45',
        '[&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*=size-])]:size-4',
        variants[variant],
        sizes[size],
        className,
      )}
      {...props}
    />
  )
}
