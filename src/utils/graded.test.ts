import { describe, expect, it } from 'vitest'
import { closestGrade, gradesFor, gradeDisplay, GRADING_COMPANIES } from './graded'

describe('gradesFor', () => {
  it('PSA : 10 puis 9, demi-points de 8,5 à 1,5, ni Pristine ni 9,5', () => {
    expect(gradesFor('PSA')).toEqual(['10', '9', '8.5', '8', '7.5', '7', '6.5', '6', '5.5', '5', '4.5', '4', '3.5', '3', '2.5', '2', '1.5', '1'])
  })
  it('BGS : Black Label, Pristine 10, Gem Mint 9,5 puis demi-points', () => {
    expect(gradesFor('BGS').slice(0, 5)).toEqual(['10B', '10P', '9.5', '9', '8.5'])
    expect(gradesFor('BGS')).not.toContain('10')
  })
  it('CGC / SGC : Pristine 10, Gem Mint 10, Mint+ 9,5', () => {
    expect(gradesFor('CGC').slice(0, 3)).toEqual(['10P', '10', '9.5'])
    expect(gradesFor('SGC').slice(0, 3)).toEqual(['10P', '10', '9.5'])
  })
  it('TAG : pas de 9,5', () => {
    expect(gradesFor('TAG').slice(0, 3)).toEqual(['10P', '10', '9'])
    expect(gradesFor('TAG')).toContain('8.5')
  })
  it('françaises : PCA 10+, Collect Aura Perfect, CCC Black / Gold', () => {
    expect(gradesFor('PCA').slice(0, 4)).toEqual(['10+', '10', '9.5', '9'])
    expect(gradesFor('PCA')).not.toContain('8.5')
    expect(gradesFor('CollectAura').slice(0, 3)).toEqual(['10PF', '10', '9.5'])
    expect(gradesFor('CCC').slice(0, 6)).toEqual(['10B', '10P', '10', '9.5', '9', '8.5'])
    expect(gradesFor('CCC')).not.toContain('7.5')
  })
  it('chaque société a une échelle sans doublon', () => {
    for (const c of GRADING_COMPANIES) {
      const g = gradesFor(c.id)
      expect(new Set(g).size).toBe(g.length)
    }
  })
  it('changement de société : note la plus proche', () => {
    expect(closestGrade('PSA', '10B')).toBe('10')
    expect(closestGrade('PSA', '9.5')).toBe('9')
    expect(closestGrade('BGS', '10')).toBe('9.5')
    expect(closestGrade('PCA', '8.5')).toBe('8')
  })
  it('affichage', () => {
    expect(gradeDisplay('10B')).toBe('10 Black Label')
    expect(gradeDisplay('10PF', 'CGC')).toBe('10 Perfect')
    expect(gradeDisplay('10+', 'PCA')).toBe('10+')
    expect(gradeDisplay('8.5')).toBe('8,5')
  })
})
