import type { PokemonCard } from '../types'

/** Numéro tel qu'il est imprimé : « 232/091 », « 4/102 », ou « 53 » sans total connu. */
export function printedNumber(card: Pick<PokemonCard, 'number' | 'printedTotal'>): string {
  if (!card.printedTotal) return card.number
  const total = String(card.printedTotal)
  const width = /^\d+$/.test(card.number) ? card.number.length : 0
  return `${card.number}/${width === 3 ? total.padStart(3, '0') : total}`
}
