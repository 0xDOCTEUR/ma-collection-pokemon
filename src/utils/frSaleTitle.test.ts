import { describe, expect, it } from 'vitest'
import { isRawFrenchSale } from './frSaleTitle'

describe('tri des ventes eBay France', () => {
  it.each([
    'Carte Pokémon Terracruel EX 213/091 PAF SV4.5 Destinées De Paldea FR',
    'CARTE POKEMON TERRACRUEL 213/091 NEUVE EN FRANCAIS',
    'Terracruel 213/91 vendu en live',
  ])('garde « %s »', (t) => expect(isRawFrenchSale(t, '213')).toBe(true))
  it.each([
    'Terracruel EX 213/091 PCA 9,5 EV4.5',
    'Lot Terracruel 213/091 Miraidon 243/091',
    'Terracruel 213/091 Allemand',
    'Tinkaton ex 213/091 EN NM',
    'Terracruel 213/091 léger défaut de coupe',
    'Protection illustrée Terracruel 213/091 (Carte Non Incluse)',
    'Miraidon 243/091 FR',
  ])('écarte « %s »', (t) => expect(isRawFrenchSale(t, '213')).toBe(false))
  it('reconnaît les numéros de galerie', () => {
    expect(isRawFrenchSale('Rayquaza VMAX TG20/TG30 Tempête Argentée FR', 'TG20')).toBe(true)
    expect(isRawFrenchSale('Rayquaza VMAX TG29/TG30 Tempête Argentée FR', 'TG20')).toBe(false)
  })
})
