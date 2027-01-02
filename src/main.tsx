import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/fredoka/latin-600.css'
import '@fontsource/fredoka/latin-700.css'
import './index.css'
import App from './App.tsx'
import { recordVisit } from './utils/visits'
import { LinksPage } from './components/LinksPage'
import { PanelApp } from './components/PanelApp'
import { installImageFallback } from './utils/imageFallback'

// « ?panneau=<version> » : la page Liens seule, affichée dans le panneau latéral de l'extension.
const panel = new URLSearchParams(window.location.search).get('panneau')
if (panel === null) recordVisit()

installImageFallback()

// Extension 0.15 et plus : panneau compact. Les plus anciennes gardent la page Liens.
const compact = !!panel && panel.localeCompare('0.15.0', undefined, { numeric: true }) >= 0

createRoot(document.getElementById('root')!).render(
  <StrictMode>{panel === null ? <App /> : compact ? <PanelApp version={panel} /> : <LinksPage panel={panel} />}</StrictMode>,
)
