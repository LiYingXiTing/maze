import type { MazeConfig } from './types'

/**
 * 配置的「平衡度影响」评审表 —— 决定一项配置是否参与「一异即分」指纹。
 *
 * 这是配置领域的单一事实来源：分类（世界 / 视觉 / 控制 / 界面）、六个角度的评分、
 * 加权得分与最终排名。分类只表示归属与编辑位置，不决定是否计入指纹；
 * 是否计入指纹只由本文件的平衡度评审结论决定。
 *
 * 评审流程与维护规则见 `docs/agents/config-balance.md`。
 */

export type ConfigCategory = 'world' | 'visual' | 'control' | 'interface'

export type CoreAngleId = 'structure' | 'rules' | 'information' | 'mobility' | 'risk'
export type BalanceAngleId = CoreAngleId | 'ergonomics'
export type BalanceLevel = 0 | 1 | 2 | 3
export type BalanceAngles = Record<BalanceAngleId, BalanceLevel>

export interface BalanceAngleMeta {
  id: BalanceAngleId
  title: string
  /** 评审时追问的问题 */
  question: string
  /** 权重：正向角度之和为 1，豁免角度为负 */
  weight: number
  /** 是否为豁免角度（仅用于个体适配，抵消正向得分，但不否决一票晋级） */
  exempt?: boolean
  /** 0 / 1 / 2 / 3 级锚点说明 */
  levels: [string, string, string, string]
}

export const BALANCE_ANGLES: BalanceAngleMeta[] = [
  {
    id: 'structure',
    title: '结构生成',
    question: '会不会改变这座迷宫本身（尺寸、拓扑、实体数量与布点、空间层数）？',
    weight: 0.25,
    levels: ['不改变生成结果', '仅影响派生的非结构细节', '会改变迷宫的尺寸、布点或结构', '直接决定迷宫如何生成'],
  },
  {
    id: 'rules',
    title: '规则与结算',
    question: '会不会改变目标、胜负条件、计分公式、时间计算或限制次数？',
    weight: 0.25,
    levels: ['不影响任何规则', '只影响展示口径或极少触发的细则', '实质改变规则、计分或限制', '直接改写对局规则或胜负条件'],
  },
  {
    id: 'information',
    title: '信息优势',
    question: '会不会让玩家看到本来看不到的地图、实体位置或危险预警？',
    weight: 0.2,
    levels: ['不提供额外信息', '只提供可忽略的边际提示', '实质扩展可见信息（地图区域、实体、路线）', '直接揭示整张地图或任意目标位置'],
  },
  {
    id: 'mobility',
    title: '机动优势',
    question: '在同一座迷宫里，会不会让移动、转向或传送更快更省力？',
    weight: 0.2,
    levels: ['不影响移动能力', '只影响操作舒适度或极小的操作成本', '实质提升腾挪、追击或移动效率', '带来速度倍率、瞬移或越墙等决定性机动能力'],
  },
  {
    id: 'risk',
    title: '风险与难度',
    question: '会不会改变危险源、惩罚、失败条件或通关难度？',
    weight: 0.1,
    levels: ['不改变风险', '轻微改变压迫感', '实质改变难度或惩罚力度', '直接决定危险程度或失败条件'],
  },
  {
    id: 'ergonomics',
    title: '个体适配（豁免）',
    question: '是否主要为了适配设备、手感或无障碍（灵敏度、防晕、对比度、视野舒适度）？',
    weight: -0.15,
    exempt: true,
    levels: ['与个体适配无关', '略带适配性质', '明显是设备或个体适配项', '纯粹是设备 / 人体 / 无障碍适配'],
  },
]

export const BALANCE_ANGLE_MAP: Record<BalanceAngleId, BalanceAngleMeta> = Object.fromEntries(
  BALANCE_ANGLES.map((a) => [a.id, a]),
) as Record<BalanceAngleId, BalanceAngleMeta>

/** 综合得分达到该阈值即判定为影响平衡 */
export const BALANCE_THRESHOLD = 20
/** 任一正向角度达到该级别即「一票晋级」 */
export const BALANCE_MATERIAL_LEVEL: BalanceLevel = 2

export const LEVEL_LABELS: Record<BalanceLevel, string> = { 0: '无', 1: '轻微', 2: '实质', 3: '决定性' }

export interface FieldBalance {
  category: ConfigCategory
  angles: BalanceAngles
  /** 判定理由：为什么是 / 不是平衡项 */
  rationale: string
}

const A = (
  category: ConfigCategory,
  structure: BalanceLevel,
  rules: BalanceLevel,
  information: BalanceLevel,
  mobility: BalanceLevel,
  risk: BalanceLevel,
  ergonomics: BalanceLevel,
  rationale: string,
): FieldBalance => ({
  category,
  angles: { structure, rules, information, mobility, risk, ergonomics },
  rationale,
})

/**
 * 全部配置字段的平衡度评分（按配置归属分组，键集合与 MazeConfig 一一对应）。
 */
export const FIELD_BALANCE: Record<keyof MazeConfig, FieldBalance> = {
  /* ------------------------------ 世界配置 ------------------------------ */
  width: A('world', 3, 0, 0, 0, 0, 0, '直接决定迷宫宽度与通路长度，改一列就是另一座迷宫。'),
  height: A('world', 3, 0, 0, 0, 0, 0, '直接决定迷宫高度与通路长度，改一列就是另一座迷宫。'),
  algorithm: A('world', 3, 0, 0, 0, 0, 0, '生成算法决定迷宫拓扑、岔路分布与走法体验。'),
  mazeBoundaryAirwall: A('world', 2, 2, 1, 3, 1, 0, '关闭后可从出入口离开迷宫界域、绕外墙直达终点，直接改变路径与机动方式。'),
  algorithmParams: A('world', 3, 0, 0, 0, 0, 0, '逐算法参数直接改变生成结果（直行偏好、方向偏好等）。'),
  fogEnabled: A('world', 0, 1, 3, 0, 2, 0, '关闭后失去视野限制，等于获得全距离能见度；竞赛还会扣除无险可依分。'),
  fogEarlyDistance: A('world', 0, 0, 2, 0, 1, 0, '初段能见距离决定开局能看多远，直接影响辨路与心理压迫。'),
  fogMidDistance: A('world', 0, 0, 2, 0, 1, 0, '中段能见距离决定行进中期的视野范围，影响路线判断。'),
  fogLateDistance: A('world', 0, 1, 2, 0, 2, 0, '后段视野收紧程度参与迷雾强度计分，并直接决定终点前的能见范围。'),
  fogDarkness: A('world', 0, 1, 2, 0, 1, 0, '后段压暗影响环境光与提灯辨认距离，同时计入迷雾强度。'),
  fogMistOpacity: A('world', 0, 0, 1, 0, 0, 0, '只影响漂浮雾团的视觉浓度，对辨路只有轻微干扰，不改变规则与成绩口径。'),
  fogPulse: A('world', 0, 0, 1, 0, 0, 0, '只影响提灯明暗呼吸与闪烁的观感，属于氛围细节。'),
  fogTint: A('world', 0, 0, 0, 0, 0, 1, '只调整雾气染色与氛围观感，不改变可见距离或规则。'),
  waypointsEnabled: A('world', 0, 1, 2, 1, 0, 0, '路标让玩家在墙面留字/箭头，等于外置记忆与导航标记，实质改变寻路信息。'),
  waypointTeleportEnabled: A('world', 0, 1, 1, 3, 0, 0, '可在内容相同的路标间传送，直接改变通行能力（传送次数会计入竞赛扣分）。'),
  waypointEraseLimit: A('world', 0, 2, 1, 0, 0, 0, '限制同一位置的抹去次数，实质改变路标使用策略与地图信息持久性。'),
  playerTeleportEnabled: A('world', 0, 1, 0, 3, 0, 0, '联机同行时可瞬移到队友位置，直接改变移动能力与协作方式。'),
  pacGhostCount: A('world', 2, 1, 0, 0, 3, 0, '决定迷宫内幽灵数量与布点，是核心危险源，同时影响威胁计分。'),
  pacGhostStrength: A('world', 0, 1, 0, 0, 3, 0, '决定幽灵追击强度档位，直接改变危险程度与威胁计分。'),
  escapeGhosts: A('world', 2, 1, 0, 0, 3, 0, '逐只鬼的强度与出生位置决定追猎压力与开局危险，直接影响成败与计分。'),
  layerCount: A('world', 3, 0, 0, 0, 0, 0, '决定多层高塔的层数，即整座世界的空间规模与通关路径长度。'),
  ladderDensity: A('world', 3, 0, 0, 0, 0, 0, '决定层间梯子的生成密度，改变迷宫连接方式与路线。'),
  layerVariation: A('world', 3, 0, 0, 0, 0, 0, '决定各层尺寸的参差程度，直接参与每层迷宫尺寸的派生。'),
  layers: A('world', 3, 0, 0, 0, 0, 0, '逐层宽高直接决定每层迷宫（层内配色只影响观感，指纹只取宽高）。'),
  itemPool: A('world', 2, 2, 0, 2, 2, 0, '道具目录决定生成哪些道具、各自权重与效果（速度、传送、破墙、减益、宝物计分等），实质改变规则、机动与风险。'),
  overlapWorlds: A('world', 3, 2, 0, 0, 2, 0, '重合世界的数量、尺寸、算法与各自玩法元素决定整局的多世界结构与胜负/加减分规则。'),
  overlapFear: A('world', 0, 1, 0, 0, 3, 0, '决定理智下降速率与识破幻影难度，实质改变危险程度与残存理智计分。'),
  sanityLowMin: A('world', 0, 1, 0, 0, 2, 0, '极低/低理智分界：决定何时进入幻影密集与强红染的档位，改变风险与压迫。'),
  sanityLowerMin: A('world', 0, 1, 0, 0, 2, 0, '低/较低理智分界：决定假真幻影与成片生成何时开始，实质改变难度。'),
  sanityMediumMin: A('world', 0, 1, 0, 0, 2, 0, '较低/中理智分界：决定幻影变真延迟、异化为鬼等机制何时生效。'),
  sanityFairlyHighMin: A('world', 0, 1, 0, 0, 2, 0, '中/较高理智分界：决定是否还能主动随机切换世界，改变机动与信息。'),
  sanityHighMin: A('world', 0, 1, 0, 0, 2, 0, '较高/高理智分界：决定主动切换是否受限于玩家留下的世界锚点，影响路线与信息。'),
  phantomSpawnRate: A('world', 1, 0, 1, 0, 3, 0, '控制幻影生成频率与密度，直接改变危险与辨认难度。'),
  phantomRealizeDelay: A('world', 0, 1, 0, 0, 2, 0, '幻影从无害虚影变成可交互假真幻影的延迟，实质改变失败风险与应对时间。'),
  phantomDetectTime: A('world', 0, 1, 1, 0, 2, 0, '需累计对准幻影多久才算发现，改变识破门槛与幻影消失时机。'),
  phantomDetectTouches: A('world', 0, 1, 1, 0, 2, 0, '需触碰/穿过幻影多少次才算发现，改变识破门槛与风险。'),
  phantomWitnessDrop: A('world', 0, 1, 0, 0, 2, 0, '目睹幻影消失时的理智总下降量（18–26），实质影响后续档位与难度。'),
  phantomMonologues: A('world', 0, 0, 0, 0, 1, 0, '仅替换内心独白文本，不改变判定、数值与结算，属叙事观感。'),
  phantomKeyLine: A('world', 0, 0, 0, 0, 1, 0, '仅替换关键独白文本，不改变判定阈值或数值，属叙事观感。'),
  phantomSwitchMode: A('world', 0, 2, 0, 1, 2, 0, '切换世界时原世界幻影冻结或消失，实质改变危险存续与后续风险。'),
  sixdofWallHeight: A('world', 1, 1, 0, 3, 0, 0, '升高飞行升限可越过墙顶，直接改变三维机动能力与路线，并影响空间难度计分。'),
  infiniteNextCount: A('world', 2, 2, 0, 0, 0, 0, '决定无限世界后续扩建段数：改变世界总长度、结算时机与营造奖励上限。'),
  custom: A('world', 2, 3, 0, 0, 0, 0, '自定义玩法启用哪些元素组合，直接改写迷宫内容与对局规则。'),

  /* ------------------------------ 视觉配置 ------------------------------ */
  fov: A('visual', 0, 0, 1, 0, 0, 3, '更宽视野只带来边际的边缘信息，本质是视野舒适度与防晕适配。'),
  pinchFovEnabled: A('visual', 0, 0, 0, 0, 0, 3, '只是给本就可随时调整的 FOV 提供双指捏合手势，仍限制在 55°–115° 同一范围内，不额外扩展视野或机动，属操作便利与适配。'),
  viewBob: A('visual', 0, 0, 0, 0, 0, 3, '视角摇晃纯粹影响观感与晕动症，不提供任何游戏优势。'),
  wallColor: A('visual', 0, 0, 0, 0, 0, 2, '墙色主要满足对比度与视觉偏好，不改变迷宫与信息量。'),
  skyColor: A('visual', 0, 0, 0, 0, 0, 1, '天空色只影响氛围观感。'),
  floorColor: A('visual', 0, 0, 0, 0, 0, 2, '地板色主要影响可读性与视觉偏好。'),
  blinkButtonsEnabled: A('visual', 0, 0, 0, 0, 0, 2, '只是画面上的纯视觉眨眼按钮显隐，不改变移动、规则或信息获取。'),
  autoBlinkEnabled: A('visual', 0, 0, 0, 0, 0, 2, '只是间隔自动眨眼的纯视觉效果，属观感与防晕适配，不提供优势。'),
  blinkDurationMin: A('visual', 0, 0, 0, 0, 0, 2, '眨眼总持续时间下限只影响闭眼过渡快慢，属纯视觉观感。'),
  blinkDurationMax: A('visual', 0, 0, 0, 0, 0, 2, '眨眼总持续时间上限只影响闭眼过渡快慢，属纯视觉观感。'),
  autoBlinkIntervalMin: A('visual', 0, 0, 0, 0, 0, 2, '间隔眨眼的最短间隔只影响纯视觉节奏，不改变任何实体或规则。'),
  autoBlinkIntervalMax: A('visual', 0, 0, 0, 0, 0, 2, '间隔眨眼的最长间隔只影响纯视觉节奏，不改变任何实体或规则。'),

  /* ------------------------------ 控制配置 ------------------------------ */
  sensitivity: A('control', 0, 0, 0, 1, 0, 3, '视角灵敏度是输入设备与手感的适配，不改变移动能力与迷宫规则。'),
  sprintMultiplier: A('control', 0, 1, 0, 3, 0, 0, '疾跑速度倍率直接提高移动速度（并计入环境系数与基准步数折算），同迷宫下明显更快。'),
  sprintControl: A('control', 0, 0, 0, 2, 0, 1, '相同倍率下，摇杆渐进/离体的触发方式改变腾挪与按键成本，实质影响机动表现。'),

  /* ------------------------------ 界面配置 ------------------------------ */
  crosshairEnabled: A('interface', 0, 0, 1, 1, 0, 2, '准心只标出屏幕中心的视线方向，便于对准墙面标记与六自由度飞行，属于瞄准参照；不揭示地图或实体，不改变规则与移动能力。'),
  minimapEnabled: A('interface', 0, 0, 3, 0, 0, 0, '小地图是核心导航信息源，关闭它等于放弃地图辅助。'),
  minimapMode: A('interface', 0, 0, 3, 0, 0, 0, '全局式直接展示整张地图，相对罗盘式是决定性的信息优势。'),
  minimapRadius: A('interface', 0, 0, 2, 0, 0, 0, '罗盘半径决定身边可见的地图范围，实质改变侦察信息。'),
  minimapShowBeans: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出豆子位置，减少探索与收集成本。'),
  minimapShowItems: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出道具位置，直接影响道具获取效率。'),
  minimapShowGhosts: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出巡逻幽灵位置，直接提供危险预警。'),
  minimapShowChasers: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出追猎者位置，直接提供危险预警。'),
  minimapShowLadders: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出梯子位置，实质降低多层寻路成本。'),
  minimapShowPlayers: A('interface', 0, 0, 2, 0, 0, 0, '联机时标出同行者位置，扩展协作信息（单人无影响，但配置按联机场景计）。'),
  minimapShowPrevious: A('interface', 0, 0, 2, 0, 0, 0, '无限世界小地图保留上一段缩略图，方便回访已建区域。'),
  minimapExploredOnly: A('interface', 0, 0, 2, 0, 0, 0, '关闭后全局式无视探索直接显示未探索区域，实质扩展信息。'),
  minimapShowWaypoints: A('interface', 0, 0, 2, 0, 0, 0, '小地图标出路标位置，便于定位与传送。'),
  minimapTeleportEnabled: A('interface', 0, 1, 3, 3, 0, 0, '可在小地图上瞬移到任意可见位置，同时具备全图信息与决定性机动能力，是平衡影响最高的配置。'),
}

export interface BalanceScore {
  score: number
  materialAngles: CoreAngleId[]
  ranked: boolean
  /** 自动生成的判定理由（便于 UI 与文档解释） */
  reason: string
}

/** 按权重计算综合平衡度得分（0–100，越界夹取） */
export function scoreBalance(angles: BalanceAngles): number {
  let raw = 0
  for (const meta of BALANCE_ANGLES) raw += meta.weight * angles[meta.id]
  // 正向总权重为 1；÷3 把满分 3 级映射到 100；豁免角度权重为负自动扣分
  return Math.max(0, Math.min(100, Math.round((raw / 3) * 100)))
}

export function balanceScoreOf(key: keyof MazeConfig): BalanceScore {
  const entry = FIELD_BALANCE[key]
  const angles = entry.angles
  const score = scoreBalance(angles)
  const materialAngles = BALANCE_ANGLES
    .filter((m) => !m.exempt && angles[m.id] >= BALANCE_MATERIAL_LEVEL)
    .map((m) => m.id as CoreAngleId)
  const byThreshold = score >= BALANCE_THRESHOLD
  const ranked = materialAngles.length > 0 || byThreshold
  const reasons: string[] = []
  if (materialAngles.length > 0) {
    reasons.push(
      '一票晋级：' + materialAngles.map((id) => `${BALANCE_ANGLE_MAP[id].title} ${angles[id]} 级（${LEVEL_LABELS[angles[id]]}）`).join('、'),
    )
  }
  if (byThreshold) reasons.push(`综合得分 ${score} ≥ 阈值 ${BALANCE_THRESHOLD}`)
  if (!ranked) {
    reasons.push(score >= BALANCE_THRESHOLD ? '' : `综合得分 ${score} < 阈值 ${BALANCE_THRESHOLD}`)
    if (angles.ergonomics >= 2) reasons.push(`个体适配豁免 ${angles.ergonomics} 级`)
  }
  return {
    score,
    materialAngles,
    ranked,
    reason: reasons.filter(Boolean).join('；'),
  }
}

const VERDICT_CACHE = new Map<keyof MazeConfig, BalanceScore>()

export function balanceVerdictOf(key: keyof MazeConfig): BalanceScore {
  let v = VERDICT_CACHE.get(key)
  if (!v) {
    v = balanceScoreOf(key)
    VERDICT_CACHE.set(key, v)
  }
  return v
}

/** 该项配置是否影响平衡：影响平衡 ⇒ 计入「一异即分」指纹，并在对局中锁定 */
export function isRankedKey(key: keyof MazeConfig): boolean {
  return balanceVerdictOf(key).ranked
}

export function categoryOfBalanceKey(key: keyof MazeConfig): ConfigCategory {
  return FIELD_BALANCE[key].category
}

const ALL_KEYS = Object.keys(FIELD_BALANCE) as (keyof MazeConfig)[]

export const RANKED_KEYS: (keyof MazeConfig)[] = ALL_KEYS.filter((k) => isRankedKey(k))
export const LOCAL_KEYS: (keyof MazeConfig)[] = ALL_KEYS.filter((k) => !isRankedKey(k))

export const BALANCE_KEYS_BY_CATEGORY: Record<ConfigCategory, (keyof MazeConfig)[]> = {
  world: ALL_KEYS.filter((k) => FIELD_BALANCE[k].category === 'world'),
  visual: ALL_KEYS.filter((k) => FIELD_BALANCE[k].category === 'visual'),
  control: ALL_KEYS.filter((k) => FIELD_BALANCE[k].category === 'control'),
  interface: ALL_KEYS.filter((k) => FIELD_BALANCE[k].category === 'interface'),
}
