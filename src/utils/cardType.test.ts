import { describe, expect, it } from 'vitest'
import { cardTypeOf } from './cardType'

describe('cardTypeOf', () => {
  it('reconnaît les ex avec tiret insécable', () => {
    expect(cardTypeOf('Raikou\u2011ex')).toBe('ex')
    expect(cardTypeOf('Méga-Rayquaza\u2011ex')).toBe('Méga ex')
    expect(cardTypeOf('Miascarade-ex')).toBe('ex')
  })
  it('distingue les époques', () => {
    expect(cardTypeOf('M-Dracaufeu-EX')).toBe('Méga-EX')
    expect(cardTypeOf('Dracaufeu-EX')).toBe('EX')
    expect(cardTypeOf('Dracaufeu VMAX')).toBe('VMAX')
    expect(cardTypeOf('Dracaufeu V')).toBe('V')
    expect(cardTypeOf('Chapeau Méga\u2011Rayquaza')).toBe(null)
  })
})
