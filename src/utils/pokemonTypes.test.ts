import { describe, expect, it } from 'vitest'
import {
  coreRgbForCardName,
  primaryTypeForCardName,
  trendBorderRgb,
  trendFromBubbleRow,
  TYPE_CORE_RGB,
} from './pokemonTypes'

describe('pokemonTypes', () => {
  it('prend le type principal : feu pour Dracaufeu, plante pour Bulbizarre', () => {
    expect(primaryTypeForCardName('Charizard ex')).toBe('Feu')
    expect(primaryTypeForCardName('Dracaufeu-ex')).toBe('Feu')
    expect(primaryTypeForCardName('Bulbasaur')).toBe('Plante')
    expect(primaryTypeForCardName('Mewtwo')).toBe('Psy')
    expect(coreRgbForCardName('Charizard')).toEqual(TYPE_CORE_RGB.Feu)
  })

  it('lit une tendance déjà présente, sans en inventer', () => {
    expect(trendFromBubbleRow(['a', 10, null, -4.2, 1, 8])).toBe(-4.2)
    expect(trendFromBubbleRow(['a', 10, 2.5, null, null, 8])).toBe(2.5)
    expect(trendFromBubbleRow(['a', 10, null, null, null, 8])).toBeNull()
  })

  it('bordure verte en hausse, rouge en baisse, neutre sinon', () => {
    expect(trendBorderRgb(3)).toEqual([74, 222, 128])
    expect(trendBorderRgb(-1)).toEqual([248, 113, 113])
    expect(trendBorderRgb(0)).toEqual([186, 194, 206])
    expect(trendBorderRgb(null)).toEqual([186, 194, 206])
  })
})
