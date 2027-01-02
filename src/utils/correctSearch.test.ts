import { describe, expect, it } from 'vitest'
import { addSearchVocabulary, correctSearchQuery } from './generations'

describe('correctSearchQuery', () => {
  it('corrige une faute de frappe sur un nom de Pokémon', () => {
    expect(correctSearchQuery('draucafeu')).toBe('dracaufeu')
    expect(correctSearchQuery('pikachou')).toBe('pikachu')
    expect(correctSearchQuery('Dracofeu ex')).toBe('dracaufeu ex')
  })
  it('ne touche pas une recherche correcte, un début de nom ou un numéro', () => {
    expect(correctSearchQuery('dracaufeu')).toBeNull()
    expect(correctSearchQuery('dracau')).toBeNull()
    expect(correctSearchQuery('199')).toBeNull()
  })
})

describe('séries et dresseurs', () => {
  it('corrige aussi les noms ajoutés au vocabulaire', () => {
    addSearchVocabulary(['Évolutions à Paldea', 'Mashynn'])
    expect(correctSearchQuery('evolutons')).toBe('evolutions')
    expect(correctSearchQuery('mashyhn paldae')).toBe('mashynn paldea')
  })
})
