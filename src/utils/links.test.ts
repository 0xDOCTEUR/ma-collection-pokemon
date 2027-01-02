import { describe, expect, it } from 'vitest'
import { LINK_ACTIONS, actionName, actionUrl, mergeLinks, myLinkUrl, parseLinkQuery, splitCard, safeUrl, toTemplate, visibleActions } from './links'

const find = (name: string) => LINK_ACTIONS.find((a) => actionName(a) === name)!
const names = (input: string) => visibleActions(parseLinkQuery(input), 'prix').map(actionName)

describe('liens', () => {
  it('ouvre la recherche quand le site le permet, sinon l’accueil', () => {
    expect(actionUrl(find('eBay — Ventes réussies'), parseLinkQuery('mew 151'))).toContain('mew%20151')
    const pop = find('PSA — Populations')
    expect(actionUrl(pop, parseLinkQuery('mew'))).toBe(pop.home)
  })
  it('sépare le besoin de la carte', () => {
    const parsed = parseLinkQuery('dracaufeu 199 vendus')
    expect(parsed.card).toBe('dracaufeu 199')
    expect(names('dracaufeu 199 vendus')).toEqual(['eBay — Ventes réussies', 'eBay — Ventes gradées'])
    expect(names('psa pop')).toEqual(['PSA — Populations'])
    expect(names('arnaque')).toContain('Pokescam — Vérifier une boutique')
  })
  it('garde une note avec la carte, sans répéter PSA', () => {
    const parsed = parseLinkQuery('mew psa 10')
    expect(parsed.needs).toEqual([])
    expect(decodeURIComponent(actionUrl(find('eBay — Ventes gradées'), parsed))).toContain('_nkw=mew psa 10&')
  })
  it('ouvre directement un numéro de certificat', () => {
    const parsed = parseLinkQuery('68065456')
    expect(visibleActions(parsed, 'prix').every((a) => a.cert)).toBe(true)
    expect(actionUrl(find('PSA — Vérifier un certificat'), parsed)).toBe('https://www.psacard.com/cert/68065456')
  })
  it('refuse les adresses qui ne sont pas web', () => {
    expect(safeUrl('javascript:alert(1)')).toBeNull()
    expect(safeUrl('file:///etc/passwd')).toBeNull()
    expect(safeUrl('pokepedia.fr')).toBe('https://pokepedia.fr/')
  })
  it('n’ajoute pas deux fois la même adresse', () => {
    const a = { name: 'A', url: 'https://a.fr/', group: 'x' }
    expect(mergeLinks([a], [a, { ...a, url: 'https://b.fr/' }])).toHaveLength(2)
  })
  it('transforme une recherche « pikachu » en lien réutilisable', () => {
    const url = toTemplate('https://pikachu-shop.fr/s?q=Pikachu&tri=1')
    expect(url).toBe('https://pikachu-shop.fr/s?q={q}&tri=1')
    const link = { name: 'x', url, group: 'y' }
    expect(myLinkUrl(link, 'mew 151')).toBe('https://pikachu-shop.fr/s?q=mew%20151&tri=1')
    expect(myLinkUrl(link, '')).toBe('https://pikachu-shop.fr')
  })
  it('n’a ni action ni adresse en double', () => {
    expect(new Set(LINK_ACTIONS.map(actionName)).size).toBe(LINK_ACTIONS.length)
    expect(new Set(LINK_ACTIONS.map((a) => a.home)).size).toBe(LINK_ACTIONS.length)
  })
  it('cherche en anglais sur Cardmarket', () => {
    const url = actionUrl(find('Cardmarket — Cote et annonces'), parseLinkQuery('Léviator EX 114/122'))
    expect(decodeURIComponent(url)).toMatch(/Gyarados EX 114$/)
  })
  it('sépare nom, numéro et langue pour le comparateur', () => {
    expect(splitCard('Léviator EX 114/122')).toEqual({ name: 'Léviator EX', number: '114/122', lang: 'fr' })
    expect(splitCard('dracaufeu 199')).toEqual({ name: 'dracaufeu', number: '199', lang: 'fr' })
    expect(splitCard('mew 151')).toEqual({ name: 'mew 151', number: '', lang: 'fr' })
  })
})
