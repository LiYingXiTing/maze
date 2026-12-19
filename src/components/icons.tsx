import {
  Route, CircleDot, Ghost, PackageOpen, Layers3, Orbit, Move3d, Infinity as InfinityIcon, Sparkles, Wand2, type LucideIcon
} from 'lucide-react'
import type { ModeId } from '@/lib/types'

export const MODE_ICONS: Record<ModeId, LucideIcon> = {
  basic: Route,
  pacman: CircleDot,
  escape: Ghost,
  items: PackageOpen,
  layers: Layers3,
  overlap: Orbit,
  sixdof: Move3d,
  infinite: InfinityIcon,
  custom: Wand2,
}

export const WORLD_ICONS: Record<string, LucideIcon> = {
  maze: Route,
  ghost: Ghost,
  orbit: Orbit,
  layers: Layers3,
  sparkles: Sparkles,
  compass: CircleDot,
  package: PackageOpen,
  infinity: InfinityIcon,
  move3d: Move3d,
}

export function WorldGlyph({ icon, className }: { icon: string; className?: string }) {
  const Icon = WORLD_ICONS[icon] ?? MODE_ICONS.basic
  return <Icon className={className} />
}

export const WORLD_ICON_KEYS = Object.keys(WORLD_ICONS)
