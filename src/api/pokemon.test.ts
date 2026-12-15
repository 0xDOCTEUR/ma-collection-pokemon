import { describe, expect, it } from 'vitest'
import { euroValue, formatCardmarketPrice, priceSource } from './pokemon'
import type { PokemonCard } from '../types'

function card(tcgEur: number | null, cmEur: number | null): PokemonCard {
  return {
    id: 'x',
    setId: 's',
    name: 'Test',
    number: '1',
    rarity: '',
    artist: '',
    types: [],
    imageSmall: '',
    imageLarge: '',
    hasNormal: true,
    hasReverse: false,
    prices: { eur: tcgEur, usd: null, source: 'tcgplayer', updatedAt: null },
    reversePrices: null,
    cardmarketPrices: { eur: cmEur, usd: null, source: 'cardmarket', updatedAt: null },
  } as unknown as PokemonCard
}

describe('côte principale', () => {
  it('prend Cardmarket quand il est cohérent', () => {
    expect(euroValue(card(100, 120))).toBe(120)
    expect(priceSource(card(100, 120))).toBe('cardmarket')
  })

  it('écarte un Cardmarket incohérent (bug me06) et reprend TCGplayer', () => {
    expect(euroValue(card(269.42, 3.15))).toBe(269.42)
    expect(formatCardmarketPrice(card(269.42, 3.15))).toBe('—')
    expect(priceSource(card(269.42, 3.15))).toBe('tcgplayer')
  })

  it('accepte les petites cartes même avec un gros écart relatif', () => {
    expect(euroValue(card(0.08, 0.02))).toBe(0.02)
  })

  it('reprend TCGplayer sans Cardmarket', () => {
    expect(euroValue(card(5, null))).toBe(5)
  })
})
