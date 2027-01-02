import { describe, expect, it } from 'vitest'
import { buildCatalogSetCards } from './collectionSets'
import { frenchCardName } from './generations'
import type { PsaHuntData } from './psaHunt'

const hunt = {
  fetchedAt: '',
  sets: [{ id: 'cel25c', name: 'Celebrations: Classic Collection', series: 'Sword & Shield', language: 'en' }],
  cards: [
    { set: { id: 'cel25c', language: 'en' }, cardId: 'cel25c-4_A', name: 'Charizard', number: '4', printing: '', rarity: '', total: 1, psa10: 0 },
  ],
} as unknown as PsaHuntData

const fr = (localId: string, name: string) => [localId, { id: `x-${localId}`, localId, name, imageSmall: '', imageLarge: '' }] as const

describe('cartes françaises ajoutées', () => {
  it('ne double pas la même carte numérotée autrement et sans image', () => {
    const cards = buildCatalogSetCards('cel25c', hunt, new Map([fr('CC3', frenchCardName('Charizard')), fr('CC9', 'Autre carte')]))
    expect(cards.map((c) => c.number).sort()).toEqual(['4', 'CC9'])
  })
})
