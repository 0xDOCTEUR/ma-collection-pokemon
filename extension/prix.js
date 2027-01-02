// Prix de référence PokéWallet (tendance Cardmarket). Fonctions sans interface, testées à part.
export const API = 'https://api.pokewallet.io'

const fold = (s) =>
  String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const normNumber = (s) => String(s || '').toUpperCase().replace(/\s/g, '').replace(/(^|\/|[A-Z])0+(?=\d)/g, '$1')

/** « leviator ex 114/122 » → nom, numéro (114/122, XY202…) et nombres isolés (« 151 » = la série). */
export function parseQuery(query) {
  let number = ''
  const hints = []
  const words = []
  for (const w of String(query || '').trim().split(/\s+/).filter(Boolean)) {
    if (!number && (/^[a-z]{0,4}\d{1,3}\/[a-z]{0,4}\d{1,3}$/i.test(w) || /^(xy|sm|swsh|svp|tg|gg)\d{1,3}$/i.test(w))) number = w
    else if (/^\d+$/.test(w)) hints.push(w)
    else words.push(w)
  }
  return { name: words.join(' '), number, hints }
}

export function sameNumber(card, wanted) {
  const a = normNumber(card)
  const b = normNumber(wanted)
  if (!a || !b) return false
  // Sans total d'un côté (« 114 » et « 114/122 ») : on compare la première partie.
  return a.includes('/') && b.includes('/') ? a === b : a.split('/')[0] === b.split('/')[0]
}

const sameName = (card, name) => {
  const have = ` ${fold(card)} `
  return fold(name).split(' ').filter(Boolean).every((t) => have.includes(` ${t} `))
}

/** Cartes qui correspondent et ont un prix Cardmarket, les plus probables en premier. */
export function pickCards(results, { name, number, hints }) {
  let cards = (results || []).filter((r) => r?.card_info?.product_type !== 'sealed' && pricedRows(r).length)
  if (number) cards = cards.filter((r) => sameNumber(r.card_info?.card_number, number))
  if (name) cards = cards.filter((r) => sameName(r.card_info?.name, name))
  const score = (r) => hints.filter((h) => ` ${fold(`${r.card_info?.set_name} ${r.card_info?.set_code} ${r.card_info?.card_number}`)} `.includes(` ${h} `)).length
  return cards.sort((a, b) => score(b) - score(a)).slice(0, 12)
}

/** Les versions (normale, holo) qui ont au moins un montant. */
export const pricedRows = (card) =>
  (card?.cardmarket?.prices || []).filter((p) => [p.trend, p.avg1, p.avg7, p.avg30, p.low].some((v) => typeof v === 'number' && v > 0))

/** Nom, numéro, série : sans répéter le numéro quand PokéWallet l'a déjà mis dans le nom. */
export function cardLabel(card) {
  const info = card?.card_info || {}
  const number = String(info.card_number || '')
  let name = String(info.name || '')
  if (number) name = name.replace(` - ${number}`, '').trim()
  return [name, number, info.set_name].filter(Boolean).join(' · ')
}

/** Cherche par numéro (plus précis), puis par nom si le numéro ne donne rien. */
export async function searchCards(query, key, fetchFn = fetch) {
  const q = parseQuery(query)
  const tries = [q.number, q.name || q.hints.join(' ')].filter(Boolean)
  let left = null
  for (const term of tries) {
    const res = await fetchFn(`${API}/search?q=${encodeURIComponent(term)}&limit=100`, { headers: { 'X-API-Key': key } })
    left = res.headers?.get('X-RateLimit-Remaining-Day') ?? left
    if (res.status === 401) throw new Error('Clé refusée par PokéWallet. Vérifie-la.')
    if (res.status === 429) throw new Error('Quota PokéWallet atteint. Réessaie plus tard.')
    if (!res.ok) throw new Error(`PokéWallet ne répond pas (erreur ${res.status}).`)
    const cards = pickCards((await res.json()).results, q)
    if (cards.length) return { cards, left }
  }
  return { cards: [], left }
}
