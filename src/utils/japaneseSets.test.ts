import { describe, expect, it } from 'vitest'
import { JAPANESE_SETS, japaneseTcgdexSetId } from './japaneseSets'
import { normalizeCardNum } from './frenchSets'

describe('séries japonaises TCGdex', () => {
  it('relie Pokémon Card 151 japonais à SV2a', () => {
    expect(japaneseTcgdexSetId('jp-23599')).toBe('SV2a')
    expect(JAPANESE_SETS['jp-23599']).toBe('SV2a')
  })

  it('normalise le numéro 25 vers la même clé que 025', () => {
    expect(normalizeCardNum('25')).toBe(normalizeCardNum('025'))
  })
})
