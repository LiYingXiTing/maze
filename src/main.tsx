import * as React from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@fontsource-variable/noto-sans-sc'
import './index.css'
import App from './App'
import { bootHeadless, installMazeWorldsAPI } from './lib/headless'

const params = new URLSearchParams(window.location.search)
const headless = params.get('headless') === '1' || params.get('headless') === 'true'

if (headless) {
  // 无头模式：不渲染内置界面，只安装 window.MazeWorlds 与可选自动开局
  bootHeadless()
} else {
  // 内置 UI 只是样例实现；同一套 window.MazeWorlds API 在这里也可用，自定义界面可自行接管页面
  installMazeWorldsAPI(false)
  createRoot(document.getElementById('root') as HTMLElement).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>,
  )
}
