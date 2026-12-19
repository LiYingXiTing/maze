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

export function randomItemId(rng: () => number): ItemId {
  let total = 0
  for (const it of ITEM_LIST) total += it.weight
  let r = rng() * total
  for (const it of ITEM_LIST) {
    r -= it.weight
    if (r <= 0) return it.id
  }
  return 'treasure'
}

/** 主动/被动效果名称查找 */
export const EFFECT_NAMES: Record<string, string> = Object.fromEntries(ITEM_LIST.map((i) => [i.id, i.name]))
