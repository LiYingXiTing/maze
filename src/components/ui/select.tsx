import * as React from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface SelectOption {
  value: string | number
  label: string
}

export function Select({
  value,
  onValueChange,
  options,
  className,
  disabled,
  placeholder,
  ...props
}: Omit<React.ComponentProps<'select'>, 'value' | 'onChange'> & {
  value: string | number
  onValueChange: (v: string) => void
  options: SelectOption[]
  placeholder?: string
}) {
  return (
    <div className={cn('relative', className)}>
      <select
        value={value}
        disabled={disabled}
        onChange={(e) => onValueChange(e.target.value)}
        className={cn(
          'nova-select flex h-11 w-full sm:h-8 items-center rounded-md border border-input bg-transparent py-1 pr-7 pl-2.5 text-sm shadow-xs outline-none transition-[color,box-shadow,border-color]',
          'focus-visible:border-ring focus-visible:ring-2 focus-visible:ring-ring/40',
          'disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/25 [&>option]:bg-popover [&>option]:text-popover-foreground',
        )}
        {...props}
      >
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2 size-3.5 -translate-y-1/2 text-muted-foreground opacity-70" />
    </div>
  )
}
