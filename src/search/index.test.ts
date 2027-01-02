import { describe, expect, it } from 'vitest'
import { filterCards, searchCards } from './index'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'

const entry = (cardId: string, name: string, number: string): HuntSearchEntry => ({
  collectionSetId: 'sv03.5',
  huntSetId: 'sv3pt5',
  cardId,
  name,
  number,
  numberKey: String(Number(number)),
  setName: 'Pokémon 151',
  searchKey: '',
})

const cards = [entry('a', 'Dracaufeu ex', '199'), entry('b', 'Dracaufeu ex', '6')]

describe('recherche partagée', () => {
  it('limite aux cartes possédées avec scope collection', () => {
    const owned = (c: HuntSearchEntry) => c.cardId === 'b'
    expect(searchCards('dracaufeu', { entries: cards }).length).toBe(2)
    expect(searchCards('dracaufeu', { entries: cards, scope: 'collection', isOwned: owned }).map((c) => c.cardId)).toEqual(['b'])
  })

  it('filtre une liste sans changer son ordre', () => {
    const text = (c: HuntSearchEntry) => `${c.name} ${c.number}`
    expect(filterCards(cards, 'dracaufeu', { text }).map((c) => c.cardId)).toEqual(['a', 'b'])
    expect(filterCards(cards, '199', { text }).map((c) => c.cardId)).toEqual(['a'])
    expect(filterCards(cards, '', { text, scope: 'collection', isOwned: () => false })).toEqual([])
  })
})

describe('fautes de frappe', () => {
  it('ne corrige que lorsque la saisie ne trouve rien', () => {
    expect(searchCards('draucaufeu 199', { entries: cards }).map((c) => c.cardId)).toEqual(['a'])
    expect(searchCards('draucaufeu', { entries: cards, fuzzy: false })).toEqual([])
    const text = (c: HuntSearchEntry) => `${c.name} ${c.number}`
    expect(filterCards(cards, 'dracofeu', { text }).length).toBe(2)
    expect(filterCards(cards, 'zzzzzz', { text })).toEqual([])
  })
})
