import type { FrMarketPrices } from '../components/FrenchMarket'
import { cached } from './cache'

export interface ValoFile {
  fetchedAt: string
  cards: Record<string, { name: string; variants: Record<string, FrMarketPrices> }>
}

const HALF_DAY = 12 * 3600_000

/** Fichier d'une série, préparé par scripts/fetch-valotcg.mjs. */
export function loadValoSet(setId: string): Promise<ValoFile | null> {
  return cached(`valotcg:${setId}`, HALF_DAY, async () => {
    const res = await fetch(`${import.meta.env.BASE_URL}data/valotcg/${setId}.json`)
    return res.ok ? ((await res.json()) as ValoFile) : null
  })
}
