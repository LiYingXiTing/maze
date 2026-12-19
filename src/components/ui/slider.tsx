import * as React from 'react'
import { cn } from '@/lib/utils'

interface SliderProps extends Omit<React.ComponentProps<'input'>, 'type' | 'onChange'> {
  value: number
  onValueChange: (v: number) => void
  min?: number
  max?: number
  step?: number
}

export function Slider({ value, onValueChange, min = 0, max = 100, step = 1, className, disabled, ...props }: SliderProps) {
  const pct = max === min ? 0 : ((value - min) / (max - min)) * 100
  return (
    <input
      type="range"
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onValueChange(Number(e.target.value))}
      style={{ ['--pct' as string]: `${Math.max(0, Math.min(100, pct))}%` }}
      className={cn('nova-slider', className)}
      {...props}
    />
  )
}
