import { describe, expect, it } from 'vitest'
import {
  bubblePercentLabel,
  isPokemonBubbleCard,
  pokemonSpriteUrlForCardName,
} from './pokemonSprites'

describe('pokemonSprites', () => {
  it('garde le logo de l’onglet Pokémon, y compris Nidoran ♀ et ♂', () => {
    expect(pokemonSpriteUrlForCardName('Charizard ex')).toContain('/charizard.png')
    expect(pokemonSpriteUrlForCardName('Nidoran ♀')).toContain('/nidoran-f.png')
    expect(pokemonSpriteUrlForCardName('Nidoran ♂')).toContain('/nidoran-m.png')
  })

  it('écarte les cartes sans Pokémon du fond animé', () => {
    expect(isPokemonBubbleCard('Surprise Box')).toBe(false)
    expect(isPokemonBubbleCard('Enriching Energy')).toBe(false)
    expect(isPokemonBubbleCard('Sky Field')).toBe(false)
    expect(isPokemonBubbleCard('Capture Energy')).toBe(false)
    expect(isPokemonBubbleCard('Pikachu')).toBe(true)
  })

  it('écrit un pourcentage déjà connu, sans en inventer', () => {
    expect(bubblePercentLabel(null)).toBe('—')
    expect(bubblePercentLabel(0)).toBe('0 %')
    expect(bubblePercentLabel(2.5)).toContain('2,5')
  })
})
