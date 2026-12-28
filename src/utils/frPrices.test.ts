import { describe, expect, it } from 'vitest'
import { withFrPrices, type FrPriceLookup } from './frPrices'
import type { PokemonCard } from '../types'

const lookup: FrPriceLookup = {
  updated: '2026-12-19',
  bySetNumber: new Map([
    ['swsh12.5|gg44', 180],
    ['sma|sv59', 95],
    ['svp|44', 150],
    ['swsh4.5|sv107', 40],
  ]),
  logos: new Map(),
  counts: new Map(),
  setValues: new Map(),
}

const card = (setId: string, number: string) =>
  ({ id: `${setId}-${number}`, setId, number, name: 'x' }) as unknown as PokemonCard

describe('prix Cardmarket des numéros spéciaux', () => {
  it('trouve la Galerie de Galar, le Coffre Étincelant et les promos', () => {
    const out = withFrPrices(
      [
        card('swsh12pt5gg', 'GG44'),
        card('sma', 'SV59'),
        card('svp', '044'),
        card('swsh45sv', 'SV107'),
      ],
      lookup,
    )
    expect(out.map((c) => c.cardmarketPrices?.eur)).toEqual([180, 95, 150, 40])
  })
})

describe('rareté des cartes du catalogue', () => {
  it('remplace « Autre » par la rareté française, garde une rareté déjà connue', () => {
    const withRarity: FrPriceLookup = {
      ...lookup,
      rarityBySetNumber: new Map([
        ['sma|sv59', 'Shiny rare'],
        ['svp|44', 'Promo'],
      ]),
    }
    const out = withFrPrices(
      [
        { ...card('sma', 'SV59'), rarity: 'Autre' } as PokemonCard,
        { ...card('svp', '044'), rarity: 'Rare' } as PokemonCard,
      ],
      withRarity,
    )
    expect(out.map((c) => c.rarity)).toEqual(['Shiny rare', 'Rare'])
  })
})
