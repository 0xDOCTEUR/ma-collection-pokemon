import { describe, expect, it } from 'vitest'
// @ts-expect-error module JavaScript de l'extension, sans types
import { cardLabel, parseQuery, pricedRows, pickCards, sameNumber, searchCards } from '../../extension/prix.js'
import { englishCardName } from './generations'

const card = (name: string, number: string, set = 'Evolutions') => ({
  card_info: { name, card_number: number, set_name: set, product_type: 'card' },
  cardmarket: { prices: [{ variant_type: 'holo', trend: 10 }] },
})

describe('prix PokéWallet', () => {
  it('sépare le nom, le numéro et la série', () => {
    expect(parseQuery('blastoise ex 151')).toEqual({ name: 'blastoise ex', number: '', hints: ['151'] })
    expect(parseQuery('gyarados ex 114/122')).toMatchObject({ name: 'gyarados ex', number: '114/122' })
  })
  it('compare les numéros avec ou sans zéros et total', () => {
    expect(sameNumber('009/165', '9/165')).toBe(true)
    expect(sameNumber('114', '114/122')).toBe(true)
    expect(sameNumber('115/122', '114/122')).toBe(false)
  })
  it('garde les cartes qui correspondent, la série citée en premier', () => {
    const list = [card('Blastoise ex', '2/20', 'Autre'), card('Blastoise ex', '9/165', '151'), card('Pikachu', '1/1')]
    const out = pickCards(list, parseQuery('blastoise ex 151'))
    expect(out.map((c: ReturnType<typeof card>) => c.card_info.set_name)).toEqual(['151', 'Autre'])
  })
  it('ignore les versions sans montant et ne répète pas le numéro', () => {
    expect(pricedRows({ cardmarket: { prices: [{ variant_type: 'holo' }, { variant_type: 'normal', trend: 3 }] } })).toHaveLength(1)
    expect(cardLabel(card('Charizard ex - 199/165', '199/165', '151'))).toBe('Charizard ex · 199/165 · 151')
  })
  it('traduit le nom français', () => {
    expect(englishCardName('Léviator EX')).toBe('gyarados ex')
  })
  it('cherche par numéro puis par nom, et signale une clé refusée', async () => {
    const urls: string[] = []
    const ok = async (url: string) => {
      urls.push(url)
      return new Response(JSON.stringify({ results: url.includes('q=gyarados') ? [card('Gyarados EX', '114/122')] : [] }))
    }
    expect((await searchCards('gyarados ex 114/122', 'k', ok)).cards).toHaveLength(1)
    expect(urls).toHaveLength(2)
    await expect(searchCards('x', 'k', async () => new Response('', { status: 401 }))).rejects.toThrow('Clé refusée')
  })
})
