import type { PokemonCard } from '../types'
import { FRENCH_SETS } from './frenchSets'

/** Prix Cardmarket du jour de toutes les cartes françaises (public/data/fr-prices.json). */
export interface FrPriceLookup {
  updated: string
  bySetNumber: Map<string, number>
  /** Logo officiel TCGdex de chaque série FR (sans extension). */
  logos: Map<string, string>
  /** Nombre de cartes de chaque série FR (id TCGdex). */
  counts: Map<string, number>
}

export type FrPriceRow = Row
type Row = [
  string,
  string,
  number,
  string,
  number | null,
  number | null,
  number | null,
  number | null,
  string | null,
]

function numKey(number: string): string {
  // « SV06 » = « SV6 », « 044 » = « 44 » : on retire les zéros de tête, même après un préfixe.
  return number
    .trim()
    .toLowerCase()
    .replace(/^([a-z]*)0+(?=\d)/, '$1')
}

/**
 * Sous-séries rangées ailleurs chez TCGdex : la Galerie de Galar est dans Zénith Suprême
 * (GG44), le Coffre Étincelant dans Destinées Radieuses (SV107), etc.
 */
const FALLBACK_SETS: Record<string, string[]> = {
  'swsh12.5gg': ['swsh12.5'],
  'swsh4.5sv': ['swsh4.5'],
  sma: ['sm115'],
  sm115: ['sma'],
}

/**
 * Prix retenu : la médiane des moyennes disponibles (tendance, 30 jours, 7 jours).
 * Une seule vente aberrante ne fait donc pas bondir la cote.
 */
export function robustPrice(row: Row): number | null {
  const values = [row[4], row[5], row[7]].filter(
    (v): v is number => v != null && Number.isFinite(v) && v > 0,
  )
  if (values.length === 0) return null
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

export async function loadFrPrices(): Promise<FrPriceLookup | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/fr-prices.json`, { cache: 'no-cache' })
    if (!res.ok) return null
    const data = (await res.json()) as {
      updated: string
      sets: Array<{ id: string; logo?: string | null }>
      cards: Row[]
      jaLogos?: Record<string, string>
    }
    const bySetNumber = new Map<string, number>()
    // Nombre de cartes d'une même série affichant exactement le même prix :
    // au-delà de 3 cartes identiques à plus de 50 €, c'est une erreur de fiche Cardmarket
    // (ex. toutes les promos XY à 5 550 €), pas un vrai prix.
    const samePrice = new Map<string, number>()
    const counts = new Map<string, number>()
    for (const row of data.cards) {
      const id = data.sets[row[2]]?.id
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    const picked: Array<[string, string, number]> = []
    for (const row of data.cards) {
      const setId = data.sets[row[2]]?.id
      const eur = robustPrice(row)
      if (!setId || eur == null) continue
      picked.push([setId, numKey(row[3]), eur])
      const k = `${setId}|${eur}`
      samePrice.set(k, (samePrice.get(k) ?? 0) + 1)
    }
    for (const [setId, num, eur] of picked) {
      if (eur >= 50 && (samePrice.get(`${setId}|${eur}`) ?? 0) >= 3) continue
      bySetNumber.set(`${setId}|${num}`, eur)
    }
    const logos = new Map<string, string>()
    for (const set of data.sets) if (set.logo) logos.set(set.id, `${set.logo}.webp`)
    // Séries japonaises : clé « ja:<id TCGdex> ».
    for (const [id, logo] of Object.entries(data.jaLogos ?? {}))
      logos.set(`ja:${id}`, `${logo}.webp`)
    return { updated: data.updated, bySetNumber, logos, counts }
  } catch {
    return null
  }
}

/** Série TCGdex d'une carte de la Collection (ex. sv03.5). */
function tcgdexSetOf(card: PokemonCard): string | null {
  if (card.tcgdexId) return card.tcgdexId.slice(0, card.tcgdexId.lastIndexOf('-'))
  return FRENCH_SETS[card.setId]?.tcgdexId || card.setId || null
}

/**
 * Ajoute le prix Cardmarket du jour aux cartes d'une série (version normale).
 * Les cartes sans prix trouvé restent telles quelles.
 */
export function withFrPrices(cards: PokemonCard[], lookup: FrPriceLookup): PokemonCard[] {
  return cards.map((card) => {
    const set = tcgdexSetOf(card)
    if (!set) return card
    const num = numKey(card.localId ?? card.number)
    let eur: number | undefined
    for (const candidate of [set, ...(FALLBACK_SETS[set] ?? [])]) {
      eur = lookup.bySetNumber.get(`${candidate}|${num}`)
      if (eur != null) break
    }
    if (eur == null) return card
    return {
      ...card,
      cardmarketPrices: { eur, usd: null, source: 'cardmarket', updatedAt: lookup.updated },
    }
  })
}
