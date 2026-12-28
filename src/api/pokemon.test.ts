import { describe, expect, it } from 'vitest'
import { euroValue, formatCardmarketPrice, masterSetValue, priceSource } from './pokemon'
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

describe('master set', () => {
  it('additionne la normale et la reverse avec la même cote que les cartes', () => {
    const normalOnly = card(10, 12)
    const withReverse = {
      ...card(10, 12),
      hasReverse: true,
      reversePrices: { eur: 3, usd: null, source: 'tcgplayer' as const, updatedAt: null },
      reverseCardmarketPrices: { eur: 4, usd: null, source: 'cardmarket' as const, updatedAt: null },
    }
    expect(masterSetValue([normalOnly])).toBe(12)
    expect(masterSetValue([withReverse])).toBe(16)
  })

  it('écarte un Cardmarket reverse incohérent, comme sur la carte', () => {
    const badReverse = {
      ...card(10, 12),
      hasReverse: true,
      reversePrices: { eur: 80, usd: null, source: 'tcgplayer' as const, updatedAt: null },
      reverseCardmarketPrices: { eur: 2, usd: null, source: 'cardmarket' as const, updatedAt: null },
    }
    expect(masterSetValue([badReverse])).toBe(92)
  })
})

describe('set de base', () => {
  it('garde les cartes jusqu’au total imprimé, sans les secrètes', async () => {
    const { isBaseCard, baseSetTotals } = await import('./pokemon')
    const card = (number: string, eur: number) =>
      ({ number, printedTotal: 165, hasNormal: true, hasReverse: false, prices: { eur } }) as never
    expect(isBaseCard(card('165', 1))).toBe(true)
    expect(isBaseCard(card('199', 1))).toBe(false)
    expect(isBaseCard(card('SV69', 1))).toBe(false)
    expect(baseSetTotals([card('1', 1), card('199', 300)])?.baseCount).toBe(1)
    expect(baseSetTotals([card('1', 1), card('2', 1)])).toBeNull()
  })
})
