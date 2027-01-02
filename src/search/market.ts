/** La recherche en haut de l'onglet Marché, appliquée à la vue affichée (même moteur qu'ailleurs). */
import { createContext, useContext } from 'react'
import { frenchCardName } from '../utils/generations'
import { catalogSetName, type PsaHuntCard } from '../utils/psaHunt'

export const MarketQueryContext = createContext('')

export const useMarketQuery = () => useContext(MarketQueryContext)

export function marketText(card: PsaHuntCard): string {
  return `${frenchCardName(card.name)} ${card.name} ${card.number} ${catalogSetName(card.set)}`
}
