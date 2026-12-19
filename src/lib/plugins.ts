import type { ScoreLine, WorldPlugin } from './types'
import { hashString } from './utils'

/**
 * 世界级插件接口。
 *
 * 在「自定义」玩法中，每个世界都可以携带若干段插件代码。插件是一段返回对象的 JS：
 *
 *   return {
 *     id: 'my-plugin',
 *     name: '我的插件',
 *     onStart(live) { ... },
 *     onTick(live, dt) { ... },
 *     onEvent(live, event) { ... },
 *     onFinish(live, result) { ... },
 *     score(live) { return [{ label: '...', points: 10 }] },
 *   }
 *
 * `live` 是插件宿主，暴露只读状态与少量受控能力：
 *   live.player {x,z,layer}, live.stats, live.timeMs, live.progress, live.sanity
 *   live.toast(text, tone?), live.addPoints(label, points, detail?), live.reveal(radius),
 *   live.teleport(x,z), live.addEffect(id, seconds)
 */

export interface PluginScoreLine extends ScoreLine {}

export interface PluginLive {
  timeMs: number
  progress: number
  sanity: number
  player: { x: number; z: number; layer: number }
  stats: Record<string, number | boolean>
  toast: (text: string, tone?: 'default' | 'success' | 'warning' | 'danger' | 'plugin') => void
  addPoints: (label: string, points: number, detail?: string) => void
  reveal: (radius: number) => void
  teleport: (x: number, z: number) => boolean
  addEffect: (id: string, seconds: number) => void
  getFlag: (key: string) => unknown
  setFlag: (key: string, value: unknown) => void
}

type Hook = (live: PluginLive, arg?: unknown) => unknown

export interface CompiledPlugin {
  id: string
  name: string
  description?: string
  onStart?: Hook
  onTick?: (live: PluginLive, dt: number) => void
  onEvent?: (live: PluginLive, event: Record<string, unknown>) => void
  onFinish?: (live: PluginLive, result: Record<string, unknown>) => void
  score?: (live: PluginLive) => PluginScoreLine[] | void
}

export interface PluginError {
  id: string
  message: string
}

export const PLUGIN_TEMPLATE = `return {
  id: 'pathfinder-blessing',
  name: '寻宝者的加护',
  version: '1.0.0',
  description: '开局显露周围地图，每拾取一件非宝物道具 +18 分。',
  onStart(live) {
    live.toast('寻宝者的加护已生效', 'plugin')
    live.reveal(6)
  },
  score(live) {
    return [{
      label: '插件 · 寻宝者加护',
      detail: \`拾取 \${live.stats.miscPickups || 0} 件道具\`,
      points: (live.stats.miscPickups || 0) * 18,
      kind: 'plugin',
    }]
  },
}`

export function compilePlugins(plugins: WorldPlugin[] | undefined): { compiled: CompiledPlugin[]; errors: PluginError[] } {
  const compiled: CompiledPlugin[] = []
  const errors: PluginError[] = []
  for (const p of plugins ?? []) {
    if (!p.enabled) continue
    try {
      // 插件运行在本地浏览器中，由世界作者编写；用严格模式 + 超时保护不可行于同步代码，出错即隔离。
      const factory = new Function('"use strict";\n' + p.code)
      const obj = factory()
      if (!obj || typeof obj !== 'object') throw new Error('插件代码必须 return 一个对象')
      const id = String(obj.id || p.id)
      const name = String(obj.name || p.name || id)
      compiled.push({
        id,
        name,
        description: typeof obj.description === 'string' ? obj.description : p.description,
        onStart: typeof obj.onStart === 'function' ? obj.onStart : undefined,
        onTick: typeof obj.onTick === 'function' ? obj.onTick : undefined,
        onEvent: typeof obj.onEvent === 'function' ? obj.onEvent : undefined,
        onFinish: typeof obj.onFinish === 'function' ? obj.onFinish : undefined,
        score: typeof obj.score === 'function' ? obj.score : undefined,
      })
    } catch (err) {
      errors.push({ id: p.id, message: err instanceof Error ? err.message : String(err) })
    }
  }
  return { compiled, errors }
}

export function pluginFingerprint(plugins: WorldPlugin[] | undefined): string {
  const enabled = (plugins ?? []).filter((p) => p.enabled).sort((a, b) => a.id.localeCompare(b.id))
  if (enabled.length === 0) return ''
  return enabled.map((p) => `${p.id}:${hashString(p.code).toString(16)}`).join('|')
}
