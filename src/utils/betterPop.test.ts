import { describe, expect, it } from 'vitest'
import { betterPopUrl, englishCardName } from './generations'

describe('Better Pop', () => {
  it('traduit le nom français pour la recherche', () => {
    expect(englishCardName('Dracaufeu VSTAR')).toBe('charizard vstar')
    expect(englishCardName('Mewtwo V')).toBe('mewtwo v')
  })

  it('construit le lien de recherche', () => {
    expect(betterPopUrl('Mewtwo VSTAR')).toBe(
      'https://better-pop.com/app/?q=mewtwo+vstar&lang=all&sort=g10&dir=desc&view=table',
    )
  })
})
