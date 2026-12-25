import { describe, expect, it } from 'vitest'
import { RARITY_FR } from './rarity'
import { rarityTier, formatAdvice, packsPerRarity, potentialSignal } from './investSignal'

const NOW = Date.parse('2026-12-25')
describe('potentialSignal', () => {
  it('promo de coffret sans rareté connue : pas de bon potentiel', () => {
    const r = potentialSignal({
      name: 'Florizarre VMAX',
      rarity: '',
      setId: 'swshp',
      releaseDate: '2019-11-15',
      now: NOW,
    })
    expect(r.verdict).not.toBe('strong')
  })

  it('illustration spéciale d’un Pokémon star dans une série ancienne : bon potentiel', () => {
    const r = potentialSignal({
      name: 'Dracaufeu ex',
      rarity: 'Illustration spéciale rare',
      setId: 'sv3',
      releaseDate: '2023-08-11',
      sameRarityCount: 6,
      now: NOW,
    })
    expect(r.verdict).toBe('strong')
    expect(r.packsPerCard).toBe(86 * 6)
  })

  it('commune d’une série récente réimprimée : potentiel faible', () => {
    const r = potentialSignal({
      name: 'Noeunoeuf',
      rarity: 'Commune',
      setId: '30th',
      releaseDate: '2026-09-16',
      now: NOW,
    })
    expect(r.verdict).toBe('weak')
  })

  it('taux connus par rareté', () => {
    expect(packsPerRarity('Hyper rare')).toBe(137)
    expect(packsPerRarity('Special Illustration Rare')).toBe(86)
    expect(packsPerRarity('Commune')).toBeNull()
    // 151 : taux relevés par TCGplayer, pas la moyenne générale.
    expect(packsPerRarity('Illustration spéciale rare', 'sv03.5')).toBe(32)
  })
})

describe('formatAdvice', () => {
  it('carte à 19 € : brute plutôt que PSA 9', () => {
    expect(formatAdvice({ rawEur: 19, psa10Eur: 124, psa9Eur: 33 }).verdict).toBe('raw')
  })
  it('petite carte dont même le 9 vaut cher : la faire grader peut valoir le coup', () => {
    const r = formatAdvice({ rawEur: 35, psa10Eur: 1000, psa9Eur: 200, gemRate: 0.3 })
    expect(r.verdict).toBe('grade')
  })
  it('petite carte : brute', () => {
    expect(formatAdvice({ rawEur: 8, psa10Eur: 30 }).verdict).toBe('raw')
  })
  it('PSA 10 à peine plus cher que la brute : gradée PSA 10', () => {
    expect(formatAdvice({ rawEur: 100, psa10Eur: 200, gemRate: 0.7 }).verdict).toBe('psa10')
  })
  it('gros écart et bon taux de 10 : acheter brute et faire grader', () => {
    expect(formatAdvice({ rawEur: 60, psa10Eur: 400, psa9Eur: 120, gemRate: 0.5 }).verdict).toBe(
      'grade',
    )
  })
  it('10 très cher par rapport au 9 : gradée PSA 9', () => {
    expect(formatAdvice({ rawEur: 100, psa10Eur: 900, psa9Eur: 150, gemRate: 0.05 }).verdict).toBe(
      'psa9',
    )
  })
  it('sans cote PSA : inconnu', () => {
    expect(formatAdvice({ rawEur: 100, psa10Eur: null }).verdict).toBe('unknown')
  })
})

describe('même verdict dans la liste (anglais) et la fiche (français)', () => {
  it('chaque rareté a le même niveau en anglais et en français', () => {
    const diff = Object.entries(RARITY_FR)
      .filter(([en, fr]) => rarityTier(en) !== rarityTier(fr))
      .map(([en, fr]) => `${en} → ${fr}`)
    expect(diff).toEqual([])
  })
  it('noms traduits : Ho Oh-EX reste un Pokémon star', () => {
    const r = potentialSignal({
      name: 'Ho Oh-EX',
      rarity: 'Ultra Rare',
      setId: 'bw6',
      releaseDate: '2012-08-15',
      psa10Pop: 21,
      now: NOW,
    })
    expect(r.verdict).toBe('strong')
  })
})
