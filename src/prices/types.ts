/** Format unique des prix du site, quelle que soit la source. */
export interface PriceRecord {
  /** « série:carte ». */
  cardId: string
  price: number
  source: PriceSource
  currency: 'EUR' | 'USD'
  /** « nm », « ex », « PSA 10 »… ; null quand la source ne précise pas l'état (cote). */
  condition: string | null
  /** Date ISO du relevé, null si la source ne la donne pas. */
  updatedAt: string | null
}

export type PriceSource =
  /** Annonces relevées par l'extension : ventes conclues, ou prix demandés corrigés. */
  | 'annonces-ventes'
  | 'annonces-demandes'
  | 'valotcg-ebay'
  | 'valotcg-cardmarket'
  | 'cardmarket'
  | 'tcgplayer'

/** Ordre de confiance : le seul endroit à changer pour préférer une source. */
export const SOURCE_PRIORITY: PriceSource[] = [
  'annonces-ventes',
  'annonces-demandes',
  'valotcg-ebay',
  'valotcg-cardmarket',
  'cardmarket',
  'tcgplayer',
]
