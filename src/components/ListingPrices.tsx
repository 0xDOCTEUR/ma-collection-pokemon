import { useEffect, useState } from 'react'
import { frenchCardName } from '../utils/generations'
import type { PokemonCard } from '../types'
import { printedNumber } from '../utils/cardNumber'

/**
 * Prix des annonces françaises (Vinted, Leboncoin, eBay), récupérés par l'extension
 * « BubbleDex – Comparateur » installée dans Chrome sur l'ordinateur. Ils s'ajoutent aux
 * tableaux « Prix selon l'état » (Marché) et PSA (Gradation), sans remplacer les cotes.
 * Gardés sur cet appareil.
 */

export interface ListingGroup {
  key: string
  count: number
  min: number | null
  mean: number | null
  median: number | null
  soldCount: number
  soldMean: number | null
  /** Annonces (extension 0.7.4+) : prix, site, titre, lien, vendue. Triées par prix. */
  ads?: Array<{ p: number; s: string; t: string; u: string; v: boolean }>
}
export interface ListingResult {
  at: number
  name: string
  number: string
  groups: ListingGroup[]
  /** Prix ValoTCG (extension 0.9.0+, avec la clé API de Doc). */
  valo?: { eur: number | null; confidence: string | null; sales: number | null; days: number | null } | null
  bySite: Record<string, number>
  notes?: string[]
  version?: string
  /** Diagnostic : annonces trouvées, gardées, et pourquoi les autres sont écartées. */
  found?: number
  kept?: number
  why?: string
  lang?: string
}

const STORE = 'bubbledex-listing-prices'
const EVENT = 'bubbledex-listing-update'

function loadAll(): Record<string, ListingResult> {
  try {
    return JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, ListingResult>
  } catch {
    return {}
  }
}

/** Clé « langue|nom|numéro » : retrouve la fiche d'une recherche faite à la main dans le comparateur. */
function nameKey(lang: string | undefined, name: string | undefined, number: string | undefined): string {
  const fold = (name ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
  const num = /\d+/.exec(number ?? '')?.[0]?.replace(/^0+(?=\d)/, '') ?? ''
  return `name:${lang || 'fr'}|${fold}|${num}`
}

// Un seul écouteur pour tout le site : range chaque résultat de l'extension, même si la fiche
// n'est pas ouverte (envoi manuel depuis le comparateur), puis prévient les fiches affichées.
if (typeof window !== 'undefined') {
  window.addEventListener('message', (e: MessageEvent) => {
    const d = e.data as { source?: string; type?: string; reqId?: string; result?: ListingResult }
    if (e.source === window && d?.source === 'bubbledex-ext' && d.type === 'stale') {
      // L'extension a été mise à jour depuis l'ouverture de la page : le lien est coupé.
      if (window.confirm("L'extension BubbleDex vient d'être mise à jour. Recharger la page pour la reconnecter ?"))
        window.location.reload()
      return
    }
    if (e.source !== window || d?.source !== 'bubbledex-ext' || d.type !== 'result' || !d.result) return
    const key = d.reqId ? d.reqId : nameKey(d.result.lang, d.result.name, d.result.number)
    const all = loadAll()
    // Jamais un résultat plus ancien par-dessus un plus récent (récupération au chargement).
    if ((all[key]?.at ?? 0) >= (d.result.at ?? 0)) return
    all[key] = d.result
    try {
      localStorage.setItem(STORE, JSON.stringify(all))
    } catch {
      /* stockage plein : on affiche quand même */
    }
    window.dispatchEvent(new CustomEvent(EVENT, { detail: key }))
  })
}

/**
 * Prix « marché français » tiré d'une recherche d'annonces : ventes eBay conclues quand il y en
 * a, sinon prix demandé ramené au prix de vente (écart moyen demandé / vendu de la carte).
 */
export function marketPrices(result: ListingResult | null): (key: string) => { eur: number; sold: boolean } | null {
  if (!result) return () => null
  const ratios = result.groups
    .filter((g) => g.soldCount > 0 && g.soldMean && g.mean)
    .map((g) => g.soldMean! / g.mean!)
    .sort((a, b) => a - b)
  const sellRatio = ratios.length ? Math.min(1.1, ratios[ratios.length >> 1]) : 0.9
  return (key) => {
    const g = result.groups.find((x) => x.key === key)
    if (!g) return null
    if (g.soldCount > 0 && g.soldMean) return { eur: g.soldMean, sold: true }
    // Annonces seules : la médiane, moins sensible aux quelques annonces hors de prix.
    const ask = g.median ?? g.mean
    if (ask) return { eur: ask * sellRatio, sold: false }
    return null
  }
}

/** Prix Near Mint « marché français » d'une carte, si une recherche d'annonces a été faite. */
export function listingNmPrice(card: { setId: string; id: string }): { eur: number; sold: boolean } | null {
  const r = loadAll()[`${card.setId}:${card.id}`]
  return r ? marketPrices(r)('Near Mint') : null
}

/** Tous les résultats d'annonces enregistrés (toutes fiches). */
export function allListingResults(): ListingResult[] {
  return Object.values(loadAll())
}

/** Résultats enregistrés avec leur clé (« série:carte », ou « name:… » pour un envoi manuel). */
export function listingResultsByKey(): Record<string, ListingResult> {
  return loadAll()
}

// Au chargement : récupère les recherches terminées pendant que la page était fermée ou
// rechargée (plus besoin de « Envoyer vers BubbleDex »). On ne demande que les plus récentes.
if (typeof window !== 'undefined') {
  const askSync = () => {
    if (!document.documentElement.dataset.bubbledexExt) return
    const since = Date.now() - 3 * 86400000
    window.postMessage({ source: 'bubbledex-site', type: 'sync', since }, '*')
  }
  if (document.readyState === 'complete') setTimeout(askSync, 500)
  else window.addEventListener('load', () => setTimeout(askSync, 500))
}

const extensionVersion = () => document.documentElement.dataset.bubbledexExt || null

/** États du comparateur → lignes du tableau « Prix selon l'état ». */
export const LISTING_CONDITION: Record<string, string> = {
  'Neuve / Mint': 'mint',
  'Near Mint': 'nm',
  Excellent: 'ex',
  'Bon état': 'gd',
  Abîmée: 'pl',
}

export function listingGroup(result: ListingResult | null, key: string): ListingGroup | null {
  const g = result?.groups.find((x) => x.key === key)
  return g && (g.count > 0 || g.soldCount > 0) ? g : null
}

export function ago(ts: number) {
  const d = Math.round((Date.now() - ts) / 86400000)
  if (d < 1) return "aujourd'hui"
  if (d < 2) return 'hier'
  if (d < 31) return `il y a ${d} jours`
  return `il y a ${Math.round(d / 30)} mois`
}

export interface ListingPricesState {
  result: ListingResult | null
  ext: string | null
  waiting: boolean
  launch: () => void
  /** Ouvre le comparateur sur les annonces d'un état / grade (avec leurs photos). */
  openGroup: (group: string) => void
}

/** État partagé : Marché et Gradation voient le même résultat dès qu'il arrive. */
// Recherches en cours, gardées hors des composants : changer d'onglet (Marché ↔ Gradation)
// démonte la fiche, mais la recherche continue et son état « en cours » doit rester affiché.
const PENDING = new Map<string, number>()
const PENDING_MS = 180_000
const isPending = (key: string) => {
  const t = PENDING.get(key)
  return t != null && Date.now() - t < PENDING_MS
}

export function useListingPrices(card: PokemonCard, setLanguage?: string | null): ListingPricesState {
  const cardKey = `${card.setId}:${card.id}`
  // Langue de la carte : on cherche la même version (française, anglaise ou japonaise).
  // Séries du catalogue international (marquées « en ») : affichées en français, et Doc collectionne
  // la version française. On cherche donc les annonces françaises, pas anglaises.
  const lang = setLanguage === 'ja' || card.setId.startsWith('jp-') ? 'ja' : 'fr'
  // Cartes japonaises : le catalogue a le nom anglais (« Charizard VSTAR ») et un total souvent
  // faux (212/230 au lieu de 212/172) : on cherche le nom français + l'anglais, et le numéro seul.
  const name = lang === 'ja' ? frenchCardName(card.name) : card.name
  const altName = lang === 'ja' && name !== card.name ? card.name : ''
  // Collections classiques (rééditions) : la carte porte son numéro d'origine (Lugia « 149/147 »),
  // pas celui de la série (29/30). Il est dans l'adresse de l'image : …/me55c-149/large.
  const classic = /me55c-(\d+)/.exec(card.imageLarge ?? '')?.[1] ?? /cel25c\/(\d+)_/.exec(card.imageLarge ?? '')?.[1]
  const number = classic
    ? classic
    : lang === 'ja'
      ? card.number
      : card.printedTotal && !/[a-z]/i.test(card.number)
        ? printedNumber(card)
        : card.number
  const byName = nameKey(lang, name, number)
  const pick = () => {
    const all = loadAll()
    const a = all[cardKey]
    const b = all[byName]
    return a && b ? (b.at > a.at ? b : a) : (a ?? b ?? null)
  }
  const [result, setResult] = useState<ListingResult | null>(pick)
  const [ext, setExt] = useState<string | null>(() => extensionVersion())
  const [waiting, setWaiting] = useState(() => isPending(cardKey))

  useEffect(() => {
    setResult(pick())
    setWaiting(isPending(cardKey))
    if (!isPending(cardKey)) return
    const t = window.setTimeout(() => setWaiting(isPending(cardKey)), PENDING_MS - (Date.now() - PENDING.get(cardKey)!))
    return () => window.clearTimeout(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey, byName])

  useEffect(() => {
    if (ext) return
    const t = window.setTimeout(() => setExt(extensionVersion()), 800)
    return () => window.clearTimeout(t)
  }, [ext])

  useEffect(() => {
    const onUpdate = (e: Event) => {
      const k = (e as CustomEvent<string>).detail
      if (k !== '*' && k !== cardKey && k !== byName) return
      setResult(pick())
      if (k !== '*' || pick()?.at && pick()!.at > (PENDING.get(cardKey) ?? Infinity)) PENDING.delete(cardKey)
      setWaiting(isPending(cardKey))
    }
    window.addEventListener(EVENT, onUpdate)
    return () => {
      window.removeEventListener(EVENT, onUpdate)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardKey, byName])

  return {
    result,
    ext,
    waiting,
    launch: () => {
      PENDING.set(cardKey, Date.now())
      setWaiting(true)
      window.setTimeout(() => setWaiting(isPending(cardKey)), PENDING_MS)
      window.postMessage({ source: 'bubbledex-site', type: 'search', name, altName, number, lang, reprint: classic ? 1 : 0, image: card.imageLarge || card.imageSmall, reqId: cardKey }, '*')
    },
    openGroup: (group: string) => {
      window.postMessage({ source: 'bubbledex-site', type: 'open', name, altName, number, lang, reprint: classic ? 1 : 0, group, image: card.imageLarge || card.imageSmall }, '*')
    },
  }
}

const euro = (n: number | null) =>
  n == null ? '—' : `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`

/** Cellule « Annonces FR » : moyenne (nombre), cliquable pour voir ces annonces. */
export function ListingCell({ state, group }: { state: ListingPricesState; group: ListingGroup | null }) {
  if (!group) return <span className="muted">—</span>
  // Lisible d'un coup d'œil : le moins cher en gros, puis la médiane et les ventes conclues.
  const sold = group.soldCount ? `vendu ${euro(group.soldMean)} (${group.soldCount})` : ''
  if (!group.count)
    return sold ? <small className="listing-sold" title="Moyenne des ventes eBay conclues (environ 90 jours)">{sold}</small> : <span className="muted">—</span>
  const sub = [`méd. ${euro(group.median)} (${group.count})`, sold].filter(Boolean).join(' · ')
  const title = `${group.count} annonce${group.count > 1 ? 's' : ''} : dès ${euro(group.min)}, médiane ${euro(group.median)}, moyenne ${euro(group.mean)}${sold ? ` · ${sold}` : ''}`
  const body = (
    <>
      <span className="listing-from">dès {euro(group.min)}</span>
      <small className="listing-sold">{sub}</small>
    </>
  )
  return state.ext ? (
    <button type="button" className="listing-cell" title={`${title}. Clique pour les voir avec leurs photos.`} onClick={() => state.openGroup(group.key)}>
      {body}
    </button>
  ) : (
    <span className="listing-cell" title={title}>
      {body}
    </span>
  )
}

/** Petite barre : bouton de recherche, date, avertissements. Rien si l'extension n'est pas là. */
/** Bouton bien visible en haut du tableau : lance (ou relance) la recherche d'annonces. */
export function ListingButton({ state }: { state: ListingPricesState }) {
  const { result, ext, waiting } = state
  if (!ext) return null
  return (
    <button
      type="button"
      className="listing-main-btn"
      onClick={state.launch}
      disabled={waiting}
      title="Cherche les annonces Vinted, Leboncoin et eBay de cette carte (une trentaine de secondes)"
    >
      {waiting ? 'Recherche…' : 'Chercher les annonces'}
      {!waiting && result ? <small>dernière recherche {ago(result.at)}</small> : null}
    </button>
  )
}

export function ListingBar({ state }: { state: ListingPricesState; extra?: string }) {
  const { result, waiting } = state
  // Seulement ce qui demande ton attention : recherche en cours, rien de gardé, site bloqué.
  const empty = result && !waiting && result.found != null && !result.kept
  if (!waiting && !empty && !result?.notes?.length) return null
  return (
    <div className="listing-bar">
      {waiting ? <span className="listing-prices-note">Recherche sur Vinted, Leboncoin et eBay (une trentaine de secondes)…</span> : null}
      {empty ? (
        <span className="listing-prices-note listing-prices-warn">
          {`${result!.found} annonces trouvées, aucune gardée${result!.why ? ` · ${result!.why}` : ''}`}
        </span>
      ) : null}
      {result?.notes?.length ? <span className="listing-prices-note listing-prices-warn">{result.notes.join(' ')}</span> : null}
    </div>
  )
}
