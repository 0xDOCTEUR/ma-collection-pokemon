import { describe, expect, it } from 'vitest'
import type { CardStatus, PokemonCard } from '../types'
import { goalsFor, inGoal, ownedForGoal, rarityProgress, type StatusRow } from './collectionGoal'

const card = (num: number, rarity: string, normal: number, reverse: number | null) =>
  ({
    id: String(num),
    number: String(num),
    printedTotal: 3,
    name: `c${num}`,
    rarity,
    hasNormal: true,
    hasReverse: reverse != null,
    cardmarketPrices: { eur: normal },
    reverseCardmarketPrices: reverse == null ? null : { eur: reverse },
    prices: { eur: normal },
    reversePrices: reverse == null ? null : { eur: reverse },
  }) as unknown as PokemonCard

const row = (c: PokemonCard, n: CardStatus, r: CardStatus): StatusRow => ({
  card: c,
  normalStatus: n,
  reverseStatus: r,
})

describe('objectifs de collection', () => {
  const c1 = card(1, 'Commune', 1, 0.5)
  const c2 = card(2, 'Commune', 1, 2)
  const c4 = card(4, 'Hyper rare', 50, null)

  it('ne propose que les objectifs utiles', () => {
    expect(goalsFor([c1, c2, c4])).toEqual(['base', 'full', 'master', 'reverse'])
    expect(goalsFor([c4])).toEqual(['full'])
  })

  it('distingue full (une version suffit) et master (toutes les versions)', () => {
    const r = row(c1, 'owned', 'missing')
    expect(ownedForGoal(r, 'full')).toBe(true)
    expect(ownedForGoal(r, 'master')).toBe(false)
    expect(ownedForGoal(r, 'reverse')).toBe(false)
    expect(ownedForGoal(row(c4, 'owned', 'missing'), 'master')).toBe(true)
  })

  it('exclut les secrètes du set de base et les cartes sans reverse des reverses', () => {
    expect(inGoal(c4, 'base')).toBe(false)
    expect(inGoal(c4, 'reverse')).toBe(false)
    expect(inGoal(c1, 'base')).toBe(true)
  })

  it('donne la progression par rareté et la ligne des reverses', () => {
    const rows = [row(c1, 'missing', 'owned'), row(c2, 'missing', 'missing'), row(c4, 'missing', 'missing')]
    const p = rarityProgress(rows, ['Commune', 'Rare', 'Hyper rare'])
    expect(p).toEqual([
      { key: 'Commune', owned: 1, total: 2, left: 1 },
      { key: 'Hyper rare', owned: 0, total: 1, left: 50 },
      { key: 'reverse', owned: 1, total: 2, left: 2 },
    ])
  })
})
