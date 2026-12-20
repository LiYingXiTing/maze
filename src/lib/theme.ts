import * as React from 'react'
import type { ThemePreference } from './types'

export type ResolvedTheme = 'light' | 'dark'

/** 跟随时间：白天时段 [6:00, 18:00)，其余为黑夜 */
export const DAY_START_HOUR = 6
export const NIGHT_START_HOUR = 18

export function isThemePreference(v: unknown): v is ThemePreference {
  return v === 'system' || v === 'light' || v === 'dark' || v === 'time'
}

export function systemPrefersDark(): boolean {
  return typeof window !== 'undefined'
    && typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-color-scheme: dark)').matches
}

export function isDaytime(now: Date = new Date()): boolean {
  const h = now.getHours()
  return h >= DAY_START_HOUR && h < NIGHT_START_HOUR
}

export function resolveTheme(
  pref: ThemePreference,
  opts?: { now?: Date; systemDark?: boolean },
): ResolvedTheme {
  if (pref === 'light' || pref === 'dark') return pref
  if (pref === 'time') return isDaytime(opts?.now) ? 'light' : 'dark'
  return (opts?.systemDark ?? systemPrefersDark()) ? 'dark' : 'light'
}

/** 把解析后的主题写到根元素：.dark 类、color-scheme 与浏览器主题色 */
export function applyResolvedTheme(theme: ResolvedTheme) {
  if (typeof document === 'undefined') return
  const root = document.documentElement
  root.classList.toggle('dark', theme === 'dark')
  root.dataset.theme = theme
  root.style.colorScheme = theme
  const meta = document.querySelector('meta[name="theme-color"]')
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0a0a0a' : '#ffffff')
}

/** 距下一次「跟随时间」切换点的毫秒数（下一次 6:00 或 18:00） */
function msUntilNextBoundary(now: Date): number {
  const next = new Date(now)
  const h = now.getHours()
  if (isDaytime(now)) {
    next.setHours(NIGHT_START_HOUR, 0, 0, 0)
  } else {
    next.setHours(DAY_START_HOUR, 0, 0, 0)
    if (h >= NIGHT_START_HOUR) next.setDate(next.getDate() + 1)
  }
  return Math.max(1000, next.getTime() - now.getTime())
}

/**
 * 订阅主题偏好并即时应用：
 * - system：监听 prefers-color-scheme
 * - time：在下一个 6:00 / 18:00 自动切换，并在切回前台时校正
 * - light / dark：固定
 */
export function useThemePreference(pref: ThemePreference): ResolvedTheme {
  const [resolved, setResolved] = React.useState<ResolvedTheme>(() => resolveTheme(pref))
  React.useEffect(() => {
    let cancelled = false
    let timer = 0
    const sync = () => {
      if (cancelled) return
      const next = resolveTheme(pref)
      applyResolvedTheme(next)
      setResolved(next)
    }
    sync()
    let mq: MediaQueryList | null = null
    if (pref === 'system' && typeof window.matchMedia === 'function') {
      mq = window.matchMedia('(prefers-color-scheme: dark)')
      mq.addEventListener('change', sync)
    }
    if (pref === 'time') {
      const schedule = () => {
        window.clearTimeout(timer)
        timer = window.setTimeout(() => {
          sync()
          schedule()
        }, msUntilNextBoundary(new Date()))
      }
      schedule()
    }
    const onVisible = () => {
      if (document.visibilityState === 'visible') sync()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
      mq?.removeEventListener('change', sync)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [pref])
  return resolved
}
