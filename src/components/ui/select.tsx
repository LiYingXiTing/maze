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
          'select-native flex h-11 w-full items-center rounded-[3px] border border-input bg-[#0a0c10]/70 py-1 pr-8 pl-3 text-sm outline-none',
          'transition-[border-color] focus-visible:border-ring/60',
          'disabled:cursor-not-allowed disabled:opacity-40 [&>option]:bg-popover [&>option]:text-popover-foreground',
        )}
        {...props}
      >
        {placeholder && <option value="" disabled>{placeholder}</option>}
        {options.map((o) => (
          <option key={String(o.value)} value={o.value}>{o.label}</option>
        ))}
      </select>
      <ChevronDown className="pointer-events-none absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
    </div>
  )
}
