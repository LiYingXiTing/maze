import * as React from 'react'
import type { DeepPartial, GameRun, GameStartPayload, MazeConfig, ModeId, PlayerSettings, SessionMode, UISettings, World } from './types'

export type Screen =
  | { name: 'home' }
  | { name: 'play'; opts?: { openMultiplayer?: boolean } }
  | { name: 'worlds' }
  | { name: 'world-edit'; worldId?: string; mode?: ModeId }
  | { name: 'records'; focusFingerprint?: string }
  | { name: 'settings'; tab?: 'general' | 'visual' | 'control' | 'interface' }
  | { name: 'game'; payload: GameStartPayload }

export interface StartOptions {
  world: World
  mode: ModeId
  sessionMode: SessionMode
  config: MazeConfig
  seed: number
  players?: number
  roomCode?: string
  plugins?: World['plugins']
}

export interface AppContextValue {
  worlds: World[]
  currentWorld: World
  currentWorldId: string
  setCurrentWorldId: (id: string) => void
  /** 非世界配置（视觉 / 控制 / 界面，玩家本机）；其中影响平衡的项会按平衡评审计入指纹并在对局中锁定 */
  playerSettings: PlayerSettings
  updatePlayerSettings: (patch: DeepPartial<PlayerSettings>) => void
  resetPlayerSettings: () => void
  /** 当前世界配置 + 玩家配置 的合并视图（传给引擎 / 预览） */
  currentConfig: MazeConfig
  runs: GameRun[]
  addRun: (run: GameRun) => void
  clearRuns: () => void
  ui: UISettings
  updateUi: (patch: Partial<UISettings>) => void
  saveWorld: (world: World) => void
  deleteWorld: (id: string) => void
  resetWorlds: () => void
  startGame: (opts: StartOptions) => void
  playDraft: { worldId: string; mode: ModeId; sessionMode: SessionMode }
  setPlayDraft: (patch: Partial<{ worldId: string; mode: ModeId; sessionMode: SessionMode }>) => void
  push: (screen: Screen) => void
  pop: () => void
  replace: (screen: Screen) => void
  reset: () => void
  stack: Screen[]
}

export const AppContext = React.createContext<AppContextValue | null>(null)

export function useApp() {
  const ctx = React.useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}

export function startPayloadFrom(opts: StartOptions): GameStartPayload {
  return {
    worldId: opts.world.id,
    worldName: opts.world.name,
    mode: opts.mode,
    sessionMode: opts.sessionMode,
    config: opts.config,
    seed: opts.seed,
    players: opts.players,
    roomCode: opts.roomCode,
    plugins: opts.plugins,
  }
}
