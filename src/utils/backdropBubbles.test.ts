import { describe, expect, it } from 'vitest'
import {
  BACKDROP_MIN_ABS_CHANGE,
  BACKDROP_MIN_RADIUS,
  backdropChangeVisible,
  backdropRadiusForChange,
} from './backdropBubbles'

describe('backdropBubbles', () => {
  it('masque une variation absente ou sous 2 % en valeur absolue', () => {
    expect(BACKDROP_MIN_ABS_CHANGE).toBe(2)
    expect(backdropChangeVisible(null)).toBe(false)
    expect(backdropChangeVisible(0)).toBe(false)
    expect(backdropChangeVisible(1.9)).toBe(false)
    expect(backdropChangeVisible(-1.9)).toBe(false)
    expect(backdropChangeVisible(2)).toBe(true)
    expect(backdropChangeVisible(-2)).toBe(true)
    expect(backdropChangeVisible(12.4)).toBe(true)
  })

  it('agrandit la bulle avec la variation, sans descendre sous 56 px de diamètre', () => {
    expect(BACKDROP_MIN_RADIUS * 2).toBe(56)
    expect(backdropRadiusForChange(2, 800)).toBe(BACKDROP_MIN_RADIUS)
    expect(backdropRadiusForChange(-2, 800)).toBe(BACKDROP_MIN_RADIUS)
    expect(backdropRadiusForChange(26, 800)).toBeGreaterThan(backdropRadiusForChange(8, 800))
    expect(backdropRadiusForChange(80, 800)).toBeGreaterThan(backdropRadiusForChange(26, 800))
    expect(backdropRadiusForChange(80, 800)).toBeLessThanOrEqual(72)
  })

  it('ne rend pas de bulle si l’écran est trop petit pour le diamètre minimal', () => {
    expect(backdropRadiusForChange(40, 200)).toBe(0)
  })
})
