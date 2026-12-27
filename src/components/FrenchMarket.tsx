import { useEffect, useState } from 'react'
import type { PokemonCard } from '../types'
import { buyLinksForCard, cardBuyQuery, encodeQuery } from '../utils/marketplace'

export interface FrListing {
  condition: string
  low: number | null
  median: number | null
  offers: number | null
}
export interface FrMarketPrices {
  cmTrend: number | null
  cmAvg30: number | null
  cmLow: number | null
  frListings: { observedAt: string; conditions: FrListing[] } | null
  ebayFr: {
    median: number | null
    sales: number | null
    days: number | null
    observedAt: string
  } | null
  usEur: number | null
  observedAt: string | null
}
interface ValoFile {
  fetchedAt: string
  cards: Record<string, { name: string; variants: Record<string, FrMarketPrices> }>
}

const cache = new Map<string, Promise<ValoFile | null>>()

function loadSet(setId: string): Promise<ValoFile | null> {
  let req = cache.get(setId)
  if (!req) {
    req = fetch(`${import.meta.env.BASE_URL}data/valotcg/${setId}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ValoFile>) : null))
      .catch(() => null)
    cache.set(setId, req)
  }
  return req
}

/** Prix du marché français d'une carte (ValoTCG), s'ils existent pour sa série. */
export function useFrenchMarket(card: PokemonCard): FrMarketPrices | null {
  const [file, setFile] = useState<{ setId: string; data: ValoFile | null } | null>(null)
  useEffect(() => {
    let alive = true
    loadSet(card.setId).then((data) => alive && setFile({ setId: card.setId, data }))
    return () => {
      alive = false
    }
  }, [card.setId])
  if (file?.setId !== card.setId || !file.data) return null
  const entry = file.data.cards[String(Number(card.number) || card.number)]
  return entry?.variants.default ?? null
}

/** Annonce française la moins chère pour un état (NM, EX…). */
export function frListingFor(prices: FrMarketPrices | null, condition: string): FrListing | null {
  return (
    prices?.frListings?.conditions.find(
      (c) => c.condition === condition.toUpperCase() && c.low != null,
    ) ?? null
  )
}

export function cardmarketLink(card: PokemonCard): string | undefined {
  return buyLinksForCard(card).find((l) => l.id === 'cardmarket')?.url
}

/** Ventes eBay conclues, en France, les plus récentes d'abord : les 10 premières = les 10 dernières. */
export function ebaySoldLink(card: PokemonCard): string {
  return `https://www.ebay.fr/sch/i.html?_nkw=${encodeQuery(
    cardBuyQuery(card, 'ebay'),
  )}&LH_Sold=1&LH_Complete=1&LH_PrefLoc=1&_sop=13`
}

export const frShortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''
