/**
 * Un adaptateur par source : il lit le format propre à la source et rend des PriceRecord.
 * Pour remplacer une API, on n'écrit qu'une nouvelle fonction ici.
 */
import { reliableCardmarketEur } from '../api/pokemon'
import { LISTING_CONDITION, listingResultsByKey, marketPrices } from '../components/ListingPrices'
import { pricesFor, type CardVariant, type PokemonCard } from '../types'
import type { PriceRecord } from './types'
import { loadValoSet } from './valotcg'

const idOf = (card: PokemonCard) => `${card.setId}:${card.id}`

/** Cotes livrées avec le catalogue (Cardmarket, TCGplayer). */
export function catalogAdapter(card: PokemonCard, variant: CardVariant): PriceRecord[] {
  const base = { cardId: idOf(card), condition: null }
  const out: PriceRecord[] = []
  const cm = reliableCardmarketEur(card, variant)
  if (cm != null) out.push({ ...base, price: cm, source: 'cardmarket', currency: 'EUR', updatedAt: null })
  const p = pricesFor(card, variant)
  if (p.eur != null || p.usd != null) {
    out.push({
      ...base,
      price: (p.eur ?? p.usd)!,
      source: 'tcgplayer',
      currency: p.eur != null ? 'EUR' : 'USD',
      updatedAt: p.updatedAt,
    })
  }
  return out
}

/** Annonces déjà relevées et gardées sur l'appareil. Ne lance jamais de nouvelle recherche. */
export function listingAdapter(card: PokemonCard, variant: CardVariant): PriceRecord[] {
  // Le comparateur ne distingue pas la reverse : ses prix valent pour la version normale.
  if (variant !== 'normal') return []
  const result = listingResultsByKey()[idOf(card)]
  if (!result) return []
  const priceOf = marketPrices(result)
  return result.groups.flatMap((group) => {
    const found = priceOf(group.key)
    if (!found) return []
    return [
      {
        cardId: idOf(card),
        price: found.eur,
        source: found.sold ? ('annonces-ventes' as const) : ('annonces-demandes' as const),
        currency: 'EUR' as const,
        condition: LISTING_CONDITION[group.key] ?? group.key,
        updatedAt: new Date(result.at).toISOString(),
      },
    ]
  })
}

/** Marché français (ValoTCG), pour les séries qui ont un fichier. */
export async function valotcgAdapter(card: PokemonCard, variant: CardVariant): Promise<PriceRecord[]> {
  const file = await loadValoSet(card.setId)
  const entry = file?.cards[String(Number(card.number) || card.number)]
  const prices = entry?.variants[variant === 'reverse' ? 'reverse' : 'default']
  if (!prices) return []
  const base = { cardId: idOf(card), currency: 'EUR' as const }
  const out: PriceRecord[] = []
  if (prices.ebayFr?.median != null) {
    out.push({ ...base, price: prices.ebayFr.median, source: 'valotcg-ebay', condition: null, updatedAt: prices.ebayFr.observedAt })
  }
  for (const listing of prices.frListings?.conditions ?? []) {
    if (listing.low == null) continue
    out.push({
      ...base,
      price: listing.low,
      source: 'valotcg-cardmarket',
      condition: listing.condition.toLowerCase(),
      updatedAt: prices.frListings!.observedAt,
    })
  }
  return out
}
