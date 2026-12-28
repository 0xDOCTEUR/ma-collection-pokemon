import { describe, expect, it } from 'vitest'
import { cardImageChain } from './cardImages'
import type { PokemonCard } from '../types'

const card = (over: Partial<PokemonCard>) =>
  ({ id: 'x', name: 'Noctali-ex', number: '176', ...over }) as PokemonCard

describe('ordre des images', () => {
  it('met la photo du catalogue (souvent un dos de carte) en dernier', () => {
    const chain = cardImageChain(
      card({
        tcgdexId: 'svp-176',
        imageSmall: 'https://api.cardprice.com/images/cards/a.png',
        altImage: 'https://tcgplayer-cdn.tcgplayer.com/product/1_in_400x400.jpg',
      }),
    )
    expect(chain[0]).toBe('https://assets.tcgdex.net/en/sv/svp/176/low.webp')
    expect(chain[1]).toContain('tcgplayer-cdn')
    expect(chain.join()).not.toContain('pokemontcg.io')
    expect(chain.at(-1)).toContain('api.cardprice.com')
  })
  it('garde la photo d’une variante en premier', () => {
    const chain = cardImageChain(
      card({
        name: 'Salamèche (Poké Ball)',
        tcgdexId: 'sv03.5-004',
        imageSmall: 'https://api.cardprice.com/images/cards/b.png',
      }),
    )
    expect(chain[0]).toContain('api.cardprice.com')
  })
  it('essaie la photo TCGplayer avant le catalogue pour les cartes « tcg- »', () => {
    const chain = cardImageChain(
      card({ name: 'Pikachu', imageSmall: 'https://api.cardprice.com/images/cards/tcg-680962.png' }),
    )
    expect(chain[0]).toBe('https://tcgplayer-cdn.tcgplayer.com/product/680962_in_200x200.jpg')
    expect(chain[1]).toContain('api.cardprice.com')
  })
})
