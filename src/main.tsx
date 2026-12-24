import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/special-elite'
import '@fontsource/courier-prime/400.css'
import '@fontsource/courier-prime/700.css'
import '@fontsource/reenie-beanie'
import './styles.css'
import { App } from './App'
import { versionFromGit, withdrawalCabinetFromConfig } from './config'

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App withdrawalCabinet={withdrawalCabinetFromConfig} version={versionFromGit} />
  </StrictMode>,
)
