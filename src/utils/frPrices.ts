import type { PokemonCard } from '../types'
import { FRENCH_SETS } from './frenchSets'

/** Prix Cardmarket du jour de toutes les cartes françaises (public/data/fr-prices.json). */
export interface FrPriceLookup {
  updated: string
  bySetNumber: Map<string, number>
}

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
  return number
    .trim()
    .replace(/^0+(?=\d)/, '')
    .toLowerCase()
}

export async function loadFrPrices(): Promise<FrPriceLookup | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/fr-prices.json`, { cache: 'no-cache' })
    if (!res.ok) return null
    const data = (await res.json()) as {
      updated: string
      sets: Array<{ id: string }>
      cards: Row[]
    }
    const bySetNumber = new Map<string, number>()
    for (const row of data.cards) {
      const setId = data.sets[row[2]]?.id
      const eur = row[4] ?? row[5]
      if (!setId || eur == null || eur <= 0) continue
      bySetNumber.set(`${setId}|${numKey(row[3])}`, eur)
    }
    return { updated: data.updated, bySetNumber }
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
    const eur = lookup.bySetNumber.get(`${set}|${numKey(card.localId ?? card.number)}`)
    if (eur == null) return card
    return {
      ...card,
      cardmarketPrices: { eur, usd: null, source: 'cardmarket', updatedAt: lookup.updated },
    }
  })
}
