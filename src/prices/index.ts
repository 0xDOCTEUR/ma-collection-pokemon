/** Point d'entrée des prix : le site demande ici, sans savoir d'où ils viennent. */
import type { CardVariant, PokemonCard } from '../types'
import { catalogAdapter, listingAdapter, valotcgAdapter } from './adapters'
import { SOURCE_PRIORITY, type PriceRecord } from './types'

export { SOURCE_PRIORITY, type PriceRecord, type PriceSource } from './types'

/** Ce qui est déjà sur l'appareil, sans attente. */
export function getPrices(card: PokemonCard, variant: CardVariant = 'normal'): PriceRecord[] {
  return [...listingAdapter(card, variant), ...catalogAdapter(card, variant)]
}

/** Toutes les sources, y compris celles à télécharger (gardées en cache). */
export async function loadPrices(card: PokemonCard, variant: CardVariant = 'normal'): Promise<PriceRecord[]> {
  return [...getPrices(card, variant), ...(await valotcgAdapter(card, variant))]
}

/**
 * Le prix le plus fiable. Un relevé d'annonces ne compte que pour l'état demandé ; une cote
 * sans état convient toujours.
 */
export function bestPrice(records: PriceRecord[], condition = 'nm'): PriceRecord | null {
  const usable = records.filter((r) => r.condition === null || r.condition === condition)
  usable.sort((a, b) => SOURCE_PRIORITY.indexOf(a.source) - SOURCE_PRIORITY.indexOf(b.source))
  return usable[0] ?? null
}
