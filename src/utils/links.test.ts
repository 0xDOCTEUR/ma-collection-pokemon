import { describe, expect, it } from 'vitest'
import { DEFAULT_PICKS, LINK_GROUPS, linkKey, linkUrl, mergeLinks, myLinkUrl, safeUrl, toTemplate } from './links'

describe('liens', () => {
  it('ouvre la recherche quand le site le permet, sinon l’accueil', () => {
    const [ventes] = LINK_GROUPS[0].links
    expect(linkUrl(ventes, 'mew 151')).toContain('mew%20151')
    const sansRecherche = LINK_GROUPS[0].links.find((l) => !l.search)!
    expect(linkUrl(sansRecherche, 'mew')).toBe(sansRecherche.home)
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
  it('ne propose par défaut que des sites existants, sans doublon de clé', () => {
    const keys = LINK_GROUPS.flatMap((g) => g.links.map((l) => linkKey(g, l)))
    expect(new Set(keys).size).toBe(keys.length)
    expect(DEFAULT_PICKS.filter((k) => !keys.includes(k))).toEqual([])
  })
  it('cherche en anglais sur Cardmarket', () => {
    const cm = LINK_GROUPS[0].links.find((l) => l.name === 'Cardmarket')!
    expect(decodeURIComponent(linkUrl(cm, 'Léviator EX 114/122'))).toMatch(/Gyarados EX 114$/)
  })
})
