import { describe, expect, it } from 'vitest'
import {
  coreRgbForCardName,
  mixRgb,
  primaryTypeForCardName,
  trendGlowRgb,
  trendFromBubbleRow,
  trendPeriodFromBubbleRow,
  TREND_DOWN,
  TREND_UP,
  TYPE_CORE_RGB,
} from './pokemonTypes'

describe('pokemonTypes', () => {
  it('prend le type principal : feu pour Dracaufeu, plante pour Bulbizarre', () => {
    expect(primaryTypeForCardName('Charizard ex')).toBe('Feu')
    expect(primaryTypeForCardName('Dracaufeu-ex')).toBe('Feu')
    expect(primaryTypeForCardName('Bulbasaur')).toBe('Plante')
    expect(primaryTypeForCardName('Mewtwo')).toBe('Psy')
    expect(coreRgbForCardName('Charizard')).toEqual(TYPE_CORE_RGB.Feu)
    expect(primaryTypeForCardName('Mimikyu')).toBe('Spectre')
    expect(primaryTypeForCardName('Nidoran ♀')).toBe('Poison')
  })

  it('lit une tendance déjà présente, sans en inventer', () => {
    expect(trendFromBubbleRow(['a', 10, null, -4.2, 1, 8])).toBe(-4.2)
    expect(trendFromBubbleRow(['a', 10, 2.5, null, null, 8])).toBe(2.5)
    expect(trendFromBubbleRow(['a', 10, null, null, null, 8])).toBeNull()
  })

  it('garde la durée de la tendance réellement lue', () => {
    expect(trendPeriodFromBubbleRow(['a', 10, null, -4.2, 1, 8])).toEqual({
      change: -4.2,
      days: 7,
    })
    expect(trendPeriodFromBubbleRow(['a', 10, 2.5, null, null, 8])).toEqual({
      change: 2.5,
      days: 1,
    })
    expect(trendPeriodFromBubbleRow(['a', 10, null, null, 9, 8])).toEqual({
      change: 9,
      days: 30,
    })
  })

  it('la lueur fond vers le vert en hausse, le rouge en baisse, le type sinon', () => {
    const feu = TYPE_CORE_RGB.Feu
    expect(trendGlowRgb(3, feu)).toEqual(TREND_UP)
    expect(trendGlowRgb(-1, feu)).toEqual(TREND_DOWN)
    expect(trendGlowRgb(0, feu)).toEqual(feu)
    expect(trendGlowRgb(null, feu)).toEqual(feu)
  })

  it('mélange deux teintes sans saut', () => {
    expect(mixRgb([0, 0, 0], [100, 50, 0], 0.5)).toEqual([50, 25, 0])
  })
})
