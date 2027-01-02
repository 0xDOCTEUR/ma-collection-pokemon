import { describe, expect, it } from 'vitest'
import { rankCards } from './rank'
import { matchesSearchText } from '../utils/frenchNames'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'

const card = (name: string, number: string, setName = '151', englishName = name): HuntSearchEntry => ({
  collectionSetId: setName, huntSetId: setName, cardId: `${name}-${number}`, name, englishName, number,
  numberKey: number.toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1'), setName, searchKey: '',
})
const cards = [card('Dracaufeu-ex', '199', '151', 'Charizard ex'), card('Dracaufeu-ex', '6', '151', 'Charizard ex'), card('Salamèche', '4', 'Base', 'Charmander'), card('Salamèche', '14', 'Base'), card('Méga-Dracaufeu', '199', 'Autre')]

describe('recherche par mots-clés', () => {
  it('exige tous les mots', () => {
    expect(rankCards(cards, 'dracaufeu 199/165').map((c) => c.cardId)).toEqual(['Dracaufeu-ex-199', 'Méga-Dracaufeu-199'])
    expect(rankCards(cards, 'dracaufeu 151').map((c) => c.number).sort()).toEqual(['199', '6'])
  })
  it('compare les numéros entiers', () => {
    expect(rankCards(cards, 'salameche 004/102').map((c) => c.number)).toEqual(['4'])
    expect(rankCards(cards, 'salameche 4').map((c) => c.number)).toEqual(['4'])
  })
  it('applique la même règle à la grille des cartes', () => {
    const hay = 'Dracaufeu-ex 199 199/165 151'
    expect(matchesSearchText(hay, 'dracaufeu 199')).toBe(true)
    expect(matchesSearchText(hay, 'Dracaufeu ex 199/165')).toBe(true)
    expect(matchesSearchText('Dracaufeu-ex 6 6/165 151', 'dracaufeu 199')).toBe(false)
    expect(matchesSearchText('Salamèche 14 14/102 Base', '4')).toBe(false)
    expect(matchesSearchText('Salamèche 4 004/102 Base', '4')).toBe(true)
    expect(matchesSearchText('Charizard ex 199 199/165 151', 'dracaufeu 199')).toBe(true)
  })
})
