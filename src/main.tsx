import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/fredoka/latin-600.css'
import '@fontsource/fredoka/latin-700.css'
import './index.css'
import App from './App.tsx'
import { recordVisit } from './utils/visits'
import { LinksPage } from './components/LinksPage'

// « ?panneau=<version> » : la page Liens seule, affichée dans le panneau latéral de l'extension.
const panel = new URLSearchParams(window.location.search).get('panneau')
if (panel === null) recordVisit()

createRoot(document.getElementById('root')!).render(
  <StrictMode>{panel === null ? <App /> : <LinksPage panel={panel} />}</StrictMode>,
)
