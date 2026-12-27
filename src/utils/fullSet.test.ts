import { describe, expect, it } from 'vitest'
import type { CardStatus, PokemonCard } from '../types'
import { fullSetEntries } from './lists'

const card = (id: string, normal: number, reverse: number | null) =>
  ({
    id,
    number: id,
    name: id,
    hasNormal: true,
    hasReverse: reverse != null,
    cardmarketPrices: { eur: normal },
    reverseCardmarketPrices: reverse == null ? null : { eur: reverse },
    prices: { eur: normal },
    reversePrices: reverse == null ? null : { eur: reverse },
  }) as unknown as PokemonCard

describe('full set manquant', () => {
  it('liste un exemplaire par numéro jamais possédé, dans sa version la moins chère', () => {
    const cards = [card('1', 1, 0.5), card('2', 1, 2), card('3', 1, 0.2), card('4', 3, null)]
    const owned = new Set(['3:reverse'])
    const status = (id: string, v: string): CardStatus =>
      owned.has(v === 'reverse' ? `${id}:reverse` : id) ? 'owned' : 'missing'
    expect(fullSetEntries(cards, status).map((e) => `${e.card.id}${e.variant[0]}`)).toEqual([
      '1r',
      '2n',
      '4n',
    ])
  })
})
