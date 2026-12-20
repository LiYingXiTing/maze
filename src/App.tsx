import * as React from 'react'
import {
  AppContext,
  startPayloadFrom,
  useApp,
  type AppContextValue,
  type Screen,
  type StartOptions,
} from '@/lib/app-context'
import { combineConfig, finalizePlayerSettings } from '@/lib/config'
import type { DeepPartial, GameRun, GameStartPayload, MazeConfig, ModeId, PlayerSettings, SessionMode, UISettings, World } from '@/lib/types'
import {
  STORAGE_KEYS,
  loadCurrentWorldId,
  loadPlayerSettings,
  loadRuns,
  loadUiSettings,
  loadWorlds,
  newWorld,
  saveCurrentWorldId,
  savePlayerSettings,
  saveRuns,
  saveUiSettings,
  saveWorlds,
} from '@/lib/storage'
import { NetProvider, NetToaster, useNet, type NetStartPayload } from '@/lib/net'
import { ToastProvider } from '@/components/ui/toast'
import { useThemePreference } from '@/lib/theme'
import { HomeScreen } from '@/screens/HomeScreen'
import { PlayScreen } from '@/screens/PlayScreen'
import { WorldsScreen } from '@/screens/WorldsScreen'
import { WorldEditScreen } from '@/screens/WorldEditScreen'
import { RecordsScreen } from '@/screens/RecordsScreen'
import { SettingsScreen } from '@/screens/SettingsScreen'
import { GameScreen } from '@/screens/GameScreen'

interface PlayDraft {
  worldId: string
  mode: ModeId
  sessionMode: SessionMode
}

function freshStarterWorlds(): World[] {
  try {
    // 清除世界存档后重新载入会生成内置起始世界
    window.localStorage.removeItem(STORAGE_KEYS.worlds)
    window.localStorage.removeItem(STORAGE_KEYS.seeded)
  } catch {
    /* storage unavailable */
  }
  const worlds = loadWorlds()
  saveWorlds(worlds)
  return worlds
}

export default function App() {
  const [worlds, setWorlds] = React.useState<World[]>(() => loadWorlds())
  const [playerSettings, setPlayerSettingsState] = React.useState<PlayerSettings>(() => loadPlayerSettings())
  const [runs, setRuns] = React.useState<GameRun[]>(() => loadRuns())
  const [ui, setUi] = React.useState<UISettings>(() => loadUiSettings())
  useThemePreference(ui.theme)
  const [currentWorldId, setCurrentWorldIdState] = React.useState<string>(() => {
    const stored = loadCurrentWorldId()
    return stored
  })
  const [stack, setStack] = React.useState<Screen[]>(() => [{ name: 'home' }])
  const [playDraft, setPlayDraftState] = React.useState<PlayDraft>(() => {
    const stored = loadCurrentWorldId()
    const w = loadWorlds().find((x) => x.id === stored) ?? loadWorlds()[0]
    return { worldId: w.id, mode: w.mode, sessionMode: 'time' }
  })

  // 当前世界失效时回退到第一个
  const safeCurrentId = React.useMemo(() => {
    if (worlds.some((w) => w.id === currentWorldId)) return currentWorldId
    return worlds[0]?.id ?? ''
  }, [worlds, currentWorldId])
  React.useEffect(() => {
    if (safeCurrentId && safeCurrentId !== currentWorldId) {
      setCurrentWorldIdState(safeCurrentId)
      saveCurrentWorldId(safeCurrentId)
    }
  }, [safeCurrentId, currentWorldId])

  const currentWorld = React.useMemo<World>(() => {
    return worlds.find((w) => w.id === safeCurrentId) ?? worlds[0] ?? newWorld()
  }, [worlds, safeCurrentId])

  const currentConfig = React.useMemo(
    () => combineConfig(currentWorld.config, playerSettings),
    [currentWorld.config, playerSettings],
  )

  const setCurrentWorldId = React.useCallback((id: string) => {
    setCurrentWorldIdState(id)
    saveCurrentWorldId(id)
    setPlayDraftState((d) => (d.worldId === id ? d : { ...d, worldId: id }))
  }, [])

  const updatePlayerSettings = React.useCallback((patch: DeepPartial<PlayerSettings>) => {
    setPlayerSettingsState((prev) => {
      const merged: PlayerSettings = {
        visual: { ...prev.visual, ...(patch.visual ?? {}) },
        control: { ...prev.control, ...(patch.control ?? {}) },
        interface: { ...prev.interface, ...(patch.interface ?? {}) },
      }
      const next = finalizePlayerSettings(merged)
      savePlayerSettings(next)
      return next
    })
  }, [])
  const resetPlayerSettings = React.useCallback(() => {
    const next = finalizePlayerSettings(null)
    setPlayerSettingsState(next)
    savePlayerSettings(next)
  }, [])

  const addRun = React.useCallback((run: GameRun) => {
    setRuns((prev) => {
      const next = [run, ...prev].slice(0, 600)
      saveRuns(next)
      return next
    })
  }, [])

  const clearRuns = React.useCallback(() => {
    setRuns([])
    saveRuns([])
  }, [])

  const updateUi = React.useCallback((patch: Partial<UISettings>) => {
    setUi((prev) => {
      const next = { ...prev, ...patch }
      saveUiSettings(next)
      return next
    })
  }, [])

  const saveWorld = React.useCallback((world: World) => {
    setWorlds((prev) => {
      const exists = prev.some((w) => w.id === world.id)
      const stamped: World = { ...world, updatedAt: Date.now() }
      const next = exists ? prev.map((w) => (w.id === world.id ? stamped : w)) : [...prev, stamped]
      saveWorlds(next)
      return next
    })
  }, [])

  const deleteWorld = React.useCallback((id: string) => {
    setWorlds((prev) => {
      let next = prev.filter((w) => w.id !== id)
      if (next.length === 0) next = [newWorld()]
      saveWorlds(next)
      const removedCurrent = !next.some((w) => w.id === safeCurrentId)
      if (removedCurrent) {
        setCurrentWorldIdState(next[0].id)
        saveCurrentWorldId(next[0].id)
        setPlayDraftState((d) => ({ ...d, worldId: next[0].id, mode: next[0].mode }))
      }
      return next
    })
  }, [safeCurrentId])

  const resetWorlds = React.useCallback(() => {
    const starters = freshStarterWorlds()
    setWorlds(starters)
    setCurrentWorldIdState(starters[0].id)
    saveCurrentWorldId(starters[0].id)
    setPlayDraftState({ worldId: starters[0].id, mode: starters[0].mode, sessionMode: 'time' })
  }, [])

  const push = React.useCallback((screen: Screen) => {
    setStack((prev) => [...prev, screen])
  }, [])
  const pop = React.useCallback(() => {
    setStack((prev) => (prev.length > 1 ? prev.slice(0, -1) : prev))
  }, [])
  const replace = React.useCallback((screen: Screen) => {
    setStack((prev) => [...prev.slice(0, -1), screen])
  }, [])
  const reset = React.useCallback(() => {
    setStack([{ name: 'home' }])
  }, [])

  const setPlayDraft = React.useCallback((patch: Partial<PlayDraft>) => {
    setPlayDraftState((prev) => ({ ...prev, ...patch }))
  }, [])

  const startGame = React.useCallback((opts: StartOptions) => {
    const payload: GameStartPayload = startPayloadFrom(opts)
    setStack((prev) => [...prev, { name: 'game', payload }])
  }, [])

  const appValue = React.useMemo<AppContextValue>(() => ({
    worlds,
    currentWorld,
    currentWorldId: currentWorld.id,
    setCurrentWorldId,
    playerSettings,
    updatePlayerSettings,
    resetPlayerSettings,
    currentConfig,
    runs,
    addRun,
    clearRuns,
    ui,
    updateUi,
    saveWorld,
    deleteWorld,
    resetWorlds,
    startGame,
    playDraft,
    setPlayDraft,
    push,
    pop,
    replace,
    reset,
    stack,
  }), [
    worlds, currentWorld, setCurrentWorldId, playerSettings, updatePlayerSettings, resetPlayerSettings, currentConfig, runs, addRun, clearRuns,
    ui, updateUi, saveWorld, deleteWorld, resetWorlds, startGame, playDraft, setPlayDraft, push, pop, replace, reset, stack,
  ])

  const onNetPatch = React.useCallback((patch: { nickname?: string; serverUrl?: string }) => {
    updateUi(patch)
  }, [updateUi])

  return (
    <AppContext.Provider value={appValue}>
      <ToastProvider>
        <NetProvider nickname={ui.nickname} serverUrl={ui.serverUrl} onPatch={onNetPatch}>
          <NetToaster />
          <AppScreens />
        </NetProvider>
      </ToastProvider>
    </AppContext.Provider>
  )
}

function AppScreens() {
  const app = useApp()
  const net = useNet()
  const { stack, push, replace } = app
  const stackRef = React.useRef(stack)
  stackRef.current = stack
  const pushRef = React.useRef(push)
  pushRef.current = push
  const replaceRef = React.useRef(replace)
  replaceRef.current = replace

  // 联机：房主开始游戏（或中途有人开局）时进入游戏界面
  React.useEffect(() => {
    const un = net.client.onStart((p: NetStartPayload) => {
      const payload: GameStartPayload = {
        worldId: p.worldId,
        worldName: p.worldName,
        mode: p.mode,
        sessionMode: p.sessionMode,
        config: p.config,
        seed: p.seed,
        players: p.players,
        roomCode: p.roomCode,
        plugins: p.plugins,
      }
      // 延迟一拍，等待栈状态稳定后去重
      window.setTimeout(() => {
        const cur = stackRef.current
        const top = cur[cur.length - 1]
        if (top && top.name === 'game' && top.payload.roomCode === payload.roomCode) {
          if (top.payload.seed === payload.seed) return
          // 同一房间重新开局：替换当前对局
          replaceRef.current({ name: 'game', payload })
          return
        }
        pushRef.current({ name: 'game', payload })
      }, 0)
    })
    return un
  }, [net.client])

  const top = stack[stack.length - 1] ?? { name: 'home' } as Screen
  const gameDepth = stack.filter((s) => s.name === 'game').length

  switch (top.name) {
    case 'home':
      return <HomeScreen />
    case 'play':
      return <PlayScreen key={`play-${stack.length}`} opts={top.opts} />
    case 'worlds':
      return <WorldsScreen />
    case 'world-edit':
      return <WorldEditScreen key={`we-${stack.length}-${top.worldId ?? 'new'}`} worldId={top.worldId} mode={top.mode} />
    case 'records':
      return <RecordsScreen key={`rec-${stack.length}`} focusFingerprint={top.focusFingerprint} />
    case 'settings':
      return <SettingsScreen key={`set-${stack.length}-${top.tab ?? 'general'}`} initialTab={top.tab} />
    case 'game': {
      const p = top.payload
      const key = `game-${stack.length}-${gameDepth}-${p.roomCode ?? 'solo'}-${p.seed}`
      return <GameScreen key={key} payload={p} />
    }
    default:
      return <HomeScreen />
  }
}
