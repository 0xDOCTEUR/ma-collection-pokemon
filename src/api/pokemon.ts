import FX from '../data/fx.json'
import type { CardmarketLiveStats, CardPrices, CardVariant, PokemonCard } from '../types'
import { cardmarketPricesFor, pricesFor } from '../types'
import type { SetInfo } from '../sets'
import type { PopulationFile } from '../utils/population'

/** Change ce numéro quand les fichiers de côtes sont mis à jour, pour éviter un vieux cache. */
/** À changer quand un fichier public/data/sets/*.json est modifié (sinon le navigateur garde l'ancien). */
export const DATA_VERSION = '2026-12-25-30th'

const TCGDEX_CARD_URL = 'https://api.tcgdex.net/v2/fr/cards'
const TCGDEX_JA_CARD_URL = 'https://api.tcgdex.net/v2/ja/cards'

function numOrNull(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const setCardsPending = new Map<string, Promise<PokemonCard[]>>()
const populationPending = new Map<string, Promise<PopulationFile>>()

export async function fetchSetCards(set: SetInfo): Promise<PokemonCard[]> {
  const cached = setCardsPending.get(set.id)
  if (cached) return cached
  const pending = (async () => {
    const url = `${set.dataUrl}${set.dataUrl.includes('?') ? '&' : '?'}v=${DATA_VERSION}`
    const response = await fetch(url, { cache: 'no-cache' })
    if (!response.ok) {
      throw new Error(`Impossible de charger ${set.name} (code ${response.status})`)
    }
    return (await response.json()) as PokemonCard[]
  })()
  setCardsPending.set(set.id, pending)
  pending.catch(() => {
    setCardsPending.delete(set.id)
  })
  return pending
}

async function fetchJson<T>(url: string): Promise<T> {
  const versioned = `${url}${url.includes('?') ? '&' : '?'}v=${DATA_VERSION}`
  const response = await fetch(versioned, { cache: 'no-cache' })
  if (!response.ok) {
    throw new Error(`code ${response.status}`)
  }
  return (await response.json()) as T
}

export async function fetchPopulation(set: SetInfo): Promise<PopulationFile> {
  const cached = populationPending.get(set.id)
  if (cached) return cached
  const pending = loadPopulation(set)
  populationPending.set(set.id, pending)
  pending.catch(() => {
    populationPending.delete(set.id)
  })
  return pending
}

async function loadPopulation(set: SetInfo): Promise<PopulationFile> {
  let file: PopulationFile
  try {
    file = await fetchJson<PopulationFile>(set.populationUrl)
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'erreur'
    throw new Error(`Impossible de charger la population de ${set.name} (${detail})`)
  }

  if (!set.frenchPopulationUrl) return file
  try {
    const french = await fetchJson<PopulationFile>(set.frenchPopulationUrl)
    file.frenchSource = french.source
    file.frenchSourceName = french.sourceName
    file.frenchFetchedAt = french.fetchedAt
    for (const [id, card] of Object.entries(french.cards)) {
      const existing = file.cards[id]
      if (!existing) {
        file.cards[id] = card
        continue
      }
      const labels = new Set(existing.printings.map((printing) => printing.label))
      for (const printing of card.printings) {
        if (!labels.has(printing.label)) existing.printings.push(printing)
      }
    }
  } catch {
    /* le recensement français est un complément : la série reste utilisable sans lui */
  }
  return file
}

export function formatPrices(prices: CardPrices): string {
  if (prices.eur != null) {
    return new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 2,
    }).format(prices.eur)
  }
  if (prices.usd != null) {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 2,
    }).format(prices.usd)
  }
  return '—'
}

/** Côte TCGplayer (marché américain) en euros, telle quelle. */
export function tcgEuroValue(card: PokemonCard, variant: CardVariant = 'normal'): number {
  const prices = pricesFor(card, variant)
  if (prices.eur != null) return prices.eur
  if (prices.usd != null) return prices.usd * FX.usdToEur
  return 0
}

export function formatTcgPrice(card: PokemonCard, variant: CardVariant = 'normal'): string {
  return formatPrices(pricesFor(card, variant))
}

/**
 * Côte Cardmarket (marché européen) en euros, seulement si elle est cohérente.
 * Certaines cartes rares sont associées par erreur à leur version commune
 * côté Cardmarket (ex. Méga-Rayquaza-ex Illustration spéciale rare de me06 à
 * 3,15 € pour 269 € chez TCGplayer) : au-delà d'un écart de 4× avec TCGplayer,
 * on considère la côte Cardmarket comme fausse.
 */
export function reliableCardmarketEur(
  card: PokemonCard,
  variant: CardVariant = 'normal',
): number | null {
  const cm = cardmarketPricesFor(card, variant).eur
  if (cm == null || !Number.isFinite(cm) || cm <= 0) return null
  const tcg = tcgEuroValue(card, variant)
  if (tcg >= 2 && (cm < tcg / 4 || cm > tcg * 4)) return null
  // Petites cartes : un prix européen 10× plus haut, ou quasi nul, est une erreur de fiche.
  if (tcg >= 0.5 && tcg < 2 && cm > tcg * 10) return null
  if (tcg >= 1 && cm <= 0.05) return null
  return cm
}

/**
 * Côte principale du site : Cardmarket (prix européens) quand elle existe et
 * qu'elle est cohérente, sinon TCGplayer converti en euros.
 */
export function euroValue(card: PokemonCard, variant: CardVariant = 'normal'): number {
  return reliableCardmarketEur(card, variant) ?? tcgEuroValue(card, variant)
}

/**
 * Master set : toutes les cartes normales, plus chaque reverse.
 * Même cote que le tableau (filtre Cardmarket compris).
 */
/** Full set (une carte de chaque) et master set (avec les reverse) : nombre et coût. */
export function setTotals(cards: PokemonCard[]): {
  fullCount: number
  fullValue: number
  masterCount: number
} {
  let fullValue = 0
  let masterCount = 0
  for (const card of cards) {
    const normal = card.hasNormal === false ? 0 : euroValue(card, 'normal')
    fullValue += normal > 0 ? normal : card.hasReverse ? euroValue(card, 'reverse') : 0
    masterCount += (card.hasNormal === false ? 0 : 1) + (card.hasReverse ? 1 : 0)
  }
  return { fullCount: cards.length, fullValue, masterCount }
}

/** Carte du set de base : numéro simple, au plus le total imprimé (159/165 oui, 170/165 non). */
export function isBaseCard(card: PokemonCard): boolean {
  const total = card.printedTotal
  const n = /^\d+$/.test(String(card.number).split('/')[0].trim())
    ? Number.parseInt(String(card.number), 10)
    : NaN
  return total > 0 && n > 0 && n <= total
}

/** Set de base : une carte de chaque, secrètes exclues. Null si le total imprimé est inconnu. */
export function baseSetTotals(cards: PokemonCard[]): { baseCount: number; baseValue: number } | null {
  const base = cards.filter(isBaseCard)
  // Pas de secrètes (ou total inconnu) : le set de base ferait doublon avec le full set.
  if (!base.length || base.length === cards.length) return null
  let baseValue = 0
  for (const card of base) {
    const normal = card.hasNormal === false ? 0 : euroValue(card, 'normal')
    baseValue += normal > 0 ? normal : card.hasReverse ? euroValue(card, 'reverse') : 0
  }
  return { baseCount: base.length, baseValue }
}

export function masterSetValue(cards: PokemonCard[]): number {
  let total = 0
  for (const card of cards) {
    total += euroValue(card, 'normal')
    if (card.hasReverse) total += euroValue(card, 'reverse')
  }
  return total
}

/** Source de la côte principale, pour l'indiquer à l'écran. */
export function priceSource(
  card: PokemonCard,
  variant: CardVariant = 'normal',
): 'cardmarket' | 'tcgplayer' | null {
  if (reliableCardmarketEur(card, variant) != null) return 'cardmarket'
  return tcgEuroValue(card, variant) > 0 ? 'tcgplayer' : null
}

export function formatPrice(card: PokemonCard, variant: CardVariant = 'normal'): string {
  const cm = reliableCardmarketEur(card, variant)
  if (cm != null) return formatPrices({ eur: cm, usd: null, source: 'cardmarket', updatedAt: null })
  return formatTcgPrice(card, variant)
}

export function formatCardmarketPrice(card: PokemonCard, variant: CardVariant = 'normal'): string {
  const cm = reliableCardmarketEur(card, variant)
  return cm != null
    ? formatPrices({ eur: cm, usd: null, source: 'cardmarket', updatedAt: null })
    : '—'
}

/** Côte Cardmarket en euros (0 si absente ou incohérente). */
export function cardmarketEuroValue(card: PokemonCard, variant: CardVariant = 'normal'): number {
  return reliableCardmarketEur(card, variant) ?? 0
}

/** Moyennes Cardmarket live via TCGdex (avg1 / avg7 / avg30 / tendance). */
export async function fetchCardmarketLive(
  tcgdexId: string,
  language: 'fr' | 'ja' = 'fr',
): Promise<CardmarketLiveStats | null> {
  const base = language === 'ja' ? TCGDEX_JA_CARD_URL : TCGDEX_CARD_URL
  const response = await fetch(`${base}/${encodeURIComponent(tcgdexId)}`, {
    cache: 'no-cache',
  })
  if (!response.ok) return null

  const data = (await response.json()) as {
    pricing?: { cardmarket?: Record<string, unknown> }
  }
  const cm = data.pricing?.cardmarket
  if (!cm) return null

  return {
    updated: typeof cm.updated === 'string' ? cm.updated : null,
    low: numOrNull(cm.low),
    avg: numOrNull(cm.avg),
    trend: numOrNull(cm.trend),
    avg1: numOrNull(cm.avg1),
    avg7: numOrNull(cm.avg7),
    avg30: numOrNull(cm.avg30),
  }
}

export function formatEuro(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return '—'
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(value)
}
