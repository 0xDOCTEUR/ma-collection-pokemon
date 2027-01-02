import { describe, expect, it } from 'vitest'
import { imageCandidates, isCardImage } from './imageFallback'

describe('images de secours', () => {
  it('essaie l’anglais puis la source connue', () => {
    expect(imageCandidates('https://assets.tcgdex.net/fr/swsh/swsh10.5/010/low.webp')).toEqual([
      'https://assets.tcgdex.net/en/swsh/swsh10.5/010/low.webp',
      'https://images.pokemontcg.io/pgo/10.png',
    ])
    expect(imageCandidates('https://assets.tcgdex.net/fr/sm/det1/5/high.webp')[1]).toBe('https://images.pokemontcg.io/det1/5_hires.png')
  })
  it('ne prend pas un logo pour une carte', () => {
    expect(isCardImage('https://assets.tcgdex.net/fr/sm/det1/logo.webp')).toBe(false)
  })
})
