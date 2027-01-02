// Panneau latéral : prix de référence en haut, page « Liens » de BubbleDex en dessous.
import { cardLabel, pricedRows, searchCards } from './prix.js'

const SITE = 'https://0xdocteur.github.io'
const $ = (id) => document.getElementById(id)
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

const frame = $('liens')
frame.src = `${SITE}/ma-collection-pokemon/?panneau=${chrome.runtime.getManifest().version}`

window.addEventListener('message', (e) => {
  if (e.origin !== SITE || e.source !== frame.contentWindow || e.data?.source !== 'bubbledex-panel') return
  if (typeof e.data.price === 'string') void showPrice(e.data.price.slice(0, 120))
  const urls = (Array.isArray(e.data.urls) ? e.data.urls : []).filter((u) => /^https?:\/\//i.test(u)).slice(0, 12)
  urls.forEach((url, i) => chrome.tabs.create({ url, active: i === 0 }))
})

// La clé reste dans l'extension : elle n'est envoyée qu'à PokéWallet, jamais au site.
const readKey = async () => ((await chrome.storage.local.get('pwKey')).pwKey || '').trim()

async function showKeyState() {
  const key = await readKey()
  $('keyState').textContent = key ? 'Clé enregistrée.' : 'Aucune clé : prix de référence désactivé.'
  $('keyTitle').textContent = key ? 'Clé PokéWallet' : 'Prix de référence : ajouter ma clé PokéWallet'
}
$('keyForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  await chrome.storage.local.set({ pwKey: $('key').value.trim() })
  $('key').value = ''
  await showKeyState()
  $('keyBox').open = false
  cache.clear()
  if (lastQuery) void showPrice(lastQuery)
})
void showKeyState()

const el = (tag, text, className) => {
  const node = document.createElement(tag)
  if (text) node.textContent = text
  if (className) node.className = className
  return node
}
const link = (text, url) => {
  const a = el('a', text)
  a.href = /^https:\/\//i.test(url || '') ? url : 'https://pokewallet.io'
  a.target = '_blank'
  a.rel = 'noreferrer'
  return a
}
const euro = (v) => (typeof v === 'number' && v > 0 ? v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) : '—')

// Une même recherche pendant une heure ne consomme pas le quota une deuxième fois.
const cache = new Map()
let lastQuery = ''
let turn = 0

async function showPrice(query) {
  const box = $('price')
  lastQuery = query
  const mine = ++turn
  box.hidden = false
  const key = await readKey()
  if (!key) {
    box.replaceChildren(el('p', 'Ajoute ta clé PokéWallet ci-dessus pour voir le prix.'))
    $('keyBox').open = true
    return
  }
  box.replaceChildren(el('p', 'Recherche du prix…'))
  try {
    let hit = cache.get(query.toLowerCase())
    if (!hit || Date.now() - hit.at > 3600000) {
      hit = { at: Date.now(), ...(await searchCards(query, key)) }
      cache.set(query.toLowerCase(), hit)
    }
    if (mine !== turn) return
    render(hit)
  } catch (e) {
    if (mine === turn) box.replaceChildren(el('p', e.message || 'Recherche du prix impossible.'))
  }
}

function render({ cards, left }) {
  const box = $('price')
  if (!cards.length) {
    box.replaceChildren(el('p', 'Aucun prix Cardmarket trouvé. Essaie avec le numéro (ex. 114/122).'))
    return
  }
  const body = el('div')
  const show = (card) => {
    body.replaceChildren()
    for (const p of pricedRows(card)) {
      const head = el('div', '', 'head')
      head.append(el('strong', euro(p.trend)), el('span', `tendance · ${p.variant_type === 'holo' ? 'holo' : 'normale'}`, 'pill'))
      const grid = el('dl')
      body.append(el('span', 'Prix Cardmarket', 'kicker'))
      for (const [label, value] of [['1 jour', p.avg1], ['7 jours', p.avg7], ['30 jours', p.avg30], ['Plus bas', p.low]]) {
        const cell = el('div')
        cell.append(el('dt', label), el('dd', euro(value)))
        grid.append(cell)
      }
      const date = new Date(p.updated_at)
      body.append(head, grid)
      if (!Number.isNaN(date.getTime())) body.append(el('p', `Mis à jour le ${date.toLocaleDateString('fr-FR')}`, 'note'))
    }
    body.append(el('p', 'Toutes langues et tous états confondus.', 'note'), link('Voir la fiche Cardmarket', card.cardmarket.product_url))
  }
  let title
  if (cards.length > 1) {
    title = el('select')
    title.setAttribute('aria-label', 'Carte affichée')
    cards.forEach((c, i) => title.append(new Option(cardLabel(c), String(i))))
    title.addEventListener('change', () => show(cards[Number(title.value)]))
  } else title = el('b', cardLabel(cards[0]))
  const foot = el('p', '', 'note')
  foot.append(link('Data by PokéWallet', 'https://pokewallet.io'))
  if (left != null) foot.append(` · ${left} recherches restantes aujourd’hui`)
  box.replaceChildren(title, body, foot)
  show(cards[0])
}
