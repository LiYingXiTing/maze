export type ItemKind = 'buff' | 'debuff' | 'utility' | 'treasure'
export type ItemId =
  | 'swift1'
  | 'swift2'
  | 'phase'
  | 'eagle'
  | 'armor'
  | 'slow1'
  | 'blind'
  | 'chaos'
  | 'teleFixed'
  | 'teleRandom'
  | 'treasure'
  | 'pickaxe'
  | 'magnet'
  | 'echo'

/** 道具目录中的一条道具定义（可自定义：effect 决定拾取后执行哪套内置效果） */
export interface ItemSpec {
  id: string
  name: string
  symbol: string
  kind: ItemKind
  color: string
  weight: number
  duration?: number
  description: string
  effect: ItemId
}

export interface ItemDef {
  id: ItemId
  name: string
  symbol: string
  kind: ItemKind
  color: string
  weight: number
  duration?: number
  description: string
}

export const ITEM_DEFS: Record<ItemId, ItemDef> = {
  swift1: { id: 'swift1', name: '迅捷 I', symbol: '速', kind: 'buff', color: '#ffb347', weight: 10, duration: 12, description: '移动速度 +25%，持续 12 秒。' },
  swift2: { id: 'swift2', name: '迅捷 II', symbol: '疾', kind: 'buff', color: '#ff7a3d', weight: 6, duration: 10, description: '移动速度 +50%，持续 10 秒。' },
  phase: { id: 'phase', name: '相位步', symbol: '影', kind: 'buff', color: '#a78bfa', weight: 4, duration: 4, description: '4 秒内可穿过墙体。结束时若仍在墙内会被推回最近通道。' },
  eagle: { id: 'eagle', name: '鹰眼', symbol: '瞳', kind: 'buff', color: '#67e8f9', weight: 6, duration: 6, description: '立刻揭示周围 13 格的地图。' },
  armor: { id: 'armor', name: '复活甲', symbol: '甲', kind: 'utility', color: '#93c5fd', weight: 6, description: '抵挡一次幽灵或追猎者的袭击；未消耗时结算 +60 分。' },
  slow1: { id: 'slow1', name: '迟缓 I', symbol: '缓', kind: 'debuff', color: '#94a3b8', weight: 8, duration: 10, description: '移动速度 -28%，持续 10 秒。' },
  blind: { id: 'blind', name: '致盲', symbol: '盲', kind: 'debuff', color: '#64748b', weight: 5, duration: 7, description: '7 秒内视野被浓雾压缩，小地图暂时失效。' },
  chaos: { id: 'chaos', name: '混乱', symbol: '乱', kind: 'debuff', color: '#f472b6', weight: 5, duration: 6, description: '6 秒内左右移动与水平视角反向。' },
  teleFixed: { id: 'teleFixed', name: '定点传送', symbol: '定', kind: 'utility', color: '#34d399', weight: 5, description: '立刻打开已探索地图，选择任意已探索的通道传送。' },
  teleRandom: { id: 'teleRandom', name: '随机传送', symbol: '随', kind: 'utility', color: '#fb7185', weight: 6, description: '被随机传送到迷宫中的另一处通道。' },
  treasure: { id: 'treasure', name: '宝物', symbol: '宝', kind: 'treasure', color: '#facc15', weight: 14, description: '纯粹的分数：结算 +150 分。' },
  pickaxe: { id: 'pickaxe', name: '镐子', symbol: '镐', kind: 'utility', color: '#f59e0b', weight: 7, description: '获得 1 次破墙机会。对准面前的墙按 E（或点击镐按钮）即可破开。' },
  magnet: { id: 'magnet', name: '磁铁', symbol: '磁', kind: 'buff', color: '#38bdf8', weight: 6, duration: 8, description: '8 秒内将 5 格范围内的豆子与道具吸向自己。' },
  echo: { id: 'echo', name: '回响', symbol: '回', kind: 'buff', color: '#c4b5fd', weight: 5, duration: 0, description: '重合世界中恢复 15 点理智；其他玩法则作为一枚额外宝物（+80 分）。' },
}

export const ITEM_LIST = Object.values(ITEM_DEFS)
export const ITEM_KINDS: ItemKind[] = ['buff', 'debuff', 'utility', 'treasure']
export const ITEM_KIND_LABELS: Record<ItemKind, string> = {
  buff: '增益',
  debuff: '减益',
  utility: '功能',
  treasure: '宝物',
}

export function isItemId(v: unknown): v is ItemId {
  return typeof v === 'string' && Object.prototype.hasOwnProperty.call(ITEM_DEFS, v)
}

/** 默认道具目录：所有内置道具各一条，效果指向自身 */
export function defaultItemPool(): ItemSpec[] {
  return ITEM_LIST.map((def) => ({ ...def, effect: def.id }))
}

function sanitizeItemSpec(raw: unknown, index: number, used: Set<string>): ItemSpec | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Partial<ItemSpec> & Record<string, unknown>
  const effect: ItemId = isItemId(r.effect) ? r.effect : isItemId(r.id) ? r.id : 'treasure'
  const fallback = ITEM_DEFS[effect]
  let id = typeof r.id === 'string' && r.id.trim() ? r.id.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) : `item-${index + 1}`
  while (used.has(id)) id = `${id}_${Math.floor(Math.random() * 90 + 10)}`
  used.add(id)
  const name = typeof r.name === 'string' && r.name.trim() ? r.name.trim().slice(0, 24) : fallback.name
  const symbol = typeof r.symbol === 'string' && r.symbol.trim() ? Array.from(r.symbol.trim())[0]!.slice(0, 2) : fallback.symbol
  const kind: ItemKind = ITEM_KINDS.includes(r.kind as ItemKind) ? (r.kind as ItemKind) : fallback.kind
  const color = typeof r.color === 'string' && /^#[0-9a-fA-F]{6}$/.test(r.color) ? r.color.toLowerCase() : fallback.color
  const weight = Math.max(1, Math.min(100, Math.round(Number.isFinite(Number(r.weight)) ? Number(r.weight) : fallback.weight)))
  const durationNum = r.duration === undefined ? fallback.duration : Number(r.duration)
  const duration = durationNum !== undefined && Number.isFinite(durationNum) && durationNum > 0
    ? Math.max(0.5, Math.min(120, Math.round(durationNum * 10) / 10))
    : undefined
  const description = typeof r.description === 'string' && r.description.trim() ? r.description.trim().slice(0, 140) : fallback.description
  return { id, name, symbol, kind, color, weight, ...(duration !== undefined ? { duration } : {}), description, effect }
}

/** 规范化道具目录：非数组时回落默认；空数组合法（表示该世界不再生成道具） */
export function normalizeItemPool(input: unknown): ItemSpec[] {
  if (!Array.isArray(input)) return defaultItemPool()
  const used = new Set<string>()
  const out: ItemSpec[] = []
  for (let i = 0; i < input.length && out.length < 48; i++) {
    const spec = sanitizeItemSpec(input[i], i, used)
    if (spec) out.push(spec)
  }
  return out
}

export function itemSpecOf(catalog: ItemSpec[], id: string): ItemSpec {
  return catalog.find((it) => it.id === id) ?? catalog.find((it) => it.effect === id) ?? catalog[0] ?? { ...ITEM_DEFS.treasure, id: 'treasure', effect: 'treasure' }
}

/** 按权重随机挑选一件目录道具；目录为空时返回 null */
export function randomItemFromCatalog(rng: () => number, catalog: ItemSpec[]): ItemSpec | null {
  if (catalog.length === 0) return null
  let total = 0
  for (const it of catalog) total += Math.max(0.001, it.weight)
  let r = rng() * total
  for (const it of catalog) {
    r -= Math.max(0.001, it.weight)
    if (r <= 0) return it
  }
  return catalog[catalog.length - 1]
}

/** 主动/被动效果名称查找 */
export const EFFECT_NAMES: Record<string, string> = Object.fromEntries(ITEM_LIST.map((i) => [i.id, i.name]))
