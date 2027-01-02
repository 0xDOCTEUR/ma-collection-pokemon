// Panneau latéral : une coquille autour de la page « Liens » de BubbleDex. Il ne fait que ce que
// le site ne peut pas faire : ouvrir des onglets, garder la clé PokéWallet et interroger PokéWallet.
import { searchCards } from './prix.js'

const SITE = 'https://0xdocteur.github.io'
const frame = document.getElementById('liens')

// Liaison avec l'extension : elle sait ainsi que le panneau est ouvert et peut demander sa fermeture.
async function linkToExtension() {
  const { id: windowId } = await chrome.windows.getCurrent()
  const port = chrome.runtime.connect({ name: 'panel' })
  port.postMessage({ windowId })
  port.onMessage.addListener((msg) => msg?.type === 'close' && window.close())
  // Chrome coupe la liaison quand l'extension se met en veille : on la rétablit.
  port.onDisconnect.addListener(() => {
    if (chrome.runtime?.id) void linkToExtension()
  })
}
void linkToExtension()

frame.src = `${SITE}/ma-collection-pokemon/?panneau=${chrome.runtime.getManifest().version}`

const send = (data) => frame.contentWindow?.postMessage({ source: 'bubblesearch', ...data }, SITE)

// La clé reste dans l'extension : elle n'est envoyée qu'à PokéWallet, jamais au site.
const readKey = async () => ((await chrome.storage.local.get('pwKey')).pwKey || '').trim()
const sendKeyState = async () => send({ type: 'key', hasKey: !!(await readKey()) })

// Une même recherche pendant une heure ne consomme pas le quota une deuxième fois.
const cache = new Map()
let lastQuery = ''
let turn = 0

async function price(query) {
  lastQuery = query
  const mine = ++turn
  const key = await readKey()
  if (!key) return send({ type: 'price', status: 'nokey' })
  send({ type: 'price', status: 'loading' })
  try {
    let hit = cache.get(query.toLowerCase())
    if (!hit || Date.now() - hit.at > 3600000) {
      hit = { at: Date.now(), ...(await searchCards(query, key)) }
      cache.set(query.toLowerCase(), hit)
    }
    if (mine === turn) send({ type: 'price', status: 'ok', cards: hit.cards, left: hit.left })
  } catch (e) {
    if (mine === turn) send({ type: 'price', status: 'error', message: e.message || 'Recherche du prix impossible.' })
  }
}

chrome.storage.onChanged.addListener((changes) => {
  if (!changes.pwKey) return
  cache.clear()
  void sendKeyState()
  if (lastQuery) void price(lastQuery)
})

window.addEventListener('message', (e) => {
  if (e.origin !== SITE || e.source !== frame.contentWindow || e.data?.source !== 'bubbledex-panel') return
  if (e.data.ready) void sendKeyState()
  if (e.data.openKey) void chrome.runtime.openOptionsPage()
  const c = e.data.compare
  if (c && typeof c.name === 'string' && c.name.trim()) {
    const text = (v) => String(v || '').slice(0, 120)
    void chrome.runtime.sendMessage({ type: 'siteOpen', name: text(c.name), number: text(c.number), lang: c.lang === 'ja' ? 'ja' : 'fr', cmName: text(c.cmName) })
  }
  if (typeof e.data.price === 'string') void price(e.data.price.slice(0, 120))
  const urls = (Array.isArray(e.data.urls) ? e.data.urls : []).filter((u) => /^https?:\/\//i.test(u)).slice(0, 12)
  urls.forEach((url, i) => chrome.tabs.create({ url, active: i === 0 }))
})
