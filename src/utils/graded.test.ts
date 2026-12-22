import { describe, expect, it } from 'vitest'
import { gradesFor, gradeDisplay } from './graded'

describe('gradesFor', () => {
  it('PSA : pas de Pristine ni de 9,5', () => {
    expect(gradesFor('PSA')).not.toContain('10P')
    expect(gradesFor('PSA')).not.toContain('9.5')
    expect(gradesFor('PSA')[0]).toBe('10')
  })
  it('CGC et BGS ont leurs notes du haut', () => {
    expect(gradesFor('CGC').slice(0, 3)).toEqual(['10P', '10', '9.5'])
    expect(gradesFor('BGS').slice(0, 3)).toEqual(['10B', '10P', '9.5'])
    expect(gradesFor('TAG')).not.toContain('9.5')
  })
  it('affichage', () => {
    expect(gradeDisplay('10B')).toBe('10 Black Label')
    expect(gradeDisplay('8.5')).toBe('8,5')
  })
})
