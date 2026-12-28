import { describe, expect, it } from 'vitest'
import type { CardStatus, PokemonCard } from '../types'
import { fullSetEntries, goalEntries } from './lists'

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

describe('listes selon Afficher et Objectif', () => {
  const cards = [card('1', 1, 0.5), card('2', 1, 2), card('4', 3, null)]
  const owned = new Set(['1', '2:reverse'])
  const status = (id: string, v: string): CardStatus =>
    owned.has(v === 'reverse' ? `${id}:reverse` : id) ? 'owned' : 'missing'
  const ids = (e: { card: PokemonCard; variant: string }[]) => e.map((x) => `${x.card.id}${x.variant[0]}`)

  it('full : une ligne par carte, version possédée ou la moins chère', () => {
    expect(ids(goalEntries(cards, status, 'full', 'owned'))).toEqual(['1n', '2r'])
    expect(ids(goalEntries(cards, status, 'full', 'missing'))).toEqual(['4n'])
  })

  it('master et reverses : une ligne par version', () => {
    expect(ids(goalEntries(cards, status, 'master', 'missing'))).toEqual(['1r', '2n', '4n'])
    expect(ids(goalEntries(cards, status, 'reverse', 'all'))).toEqual(['1r', '2r'])
  })
})
