import { describe, expect, it } from 'vitest'
import { RARITY_FR } from './rarity'
import {
  rarityTier,
  formatAdvice,
  packsPerRarity,
  potentialSignal,
  timingSignal,
} from './investSignal'

const NOW = Date.parse('2026-12-25')
const DAY = 86_400_000
/** Un point par semaine, du plus ancien au plus récent, valeurs données semaine par semaine. */
function series(values: number[]) {
  // Léger bruit (±1 %) : un vrai marché bouge un peu à chaque vente.
  return values.map((value, i) => ({
    date: new Date(NOW - (values.length - 1 - i) * 7 * DAY).toISOString().slice(0, 10),
    value: value * (1 + 0.01 * Math.sin(i * 1.7)),
    recorded: true,
  }))
}

describe('timingSignal', () => {
  it('sans assez de données : inconnu', () => {
    expect(timingSignal(series([10, 11, 12]), { now: NOW }).verdict).toBe('unknown')
  })

  it('en pleine baisse : attendre', () => {
    const s = series([
      ...Array(10).fill(100),
      ...Array(10)
        .fill(0)
        .map((_, i) => 100 - i * 5),
    ])
    expect(timingSignal(s, { now: NOW }).verdict).toBe('wait')
  })

  it('loin du record et stable depuis des mois : zone d’achat', () => {
    const s = series([...Array(30).fill(200), ...Array(30).fill(100)])
    const r = timingSignal(s, { now: NOW, releaseDate: '2024-01-01' })
    expect(r.verdict).toBe('buy')
    expect(r.label).toBe('Acheter')
    expect(r.reasons.join(' ')).toMatch(/stable depuis/)
  })

  it('baisse depuis un pic mais au prix habituel : attendre', () => {
    // 2 ans autour de 20, pic à 28, retour à 20 et stable.
    const s = series([
      ...Array(60).fill(20),
      ...Array(10)
        .fill(0)
        .map((_, i) => 20 + i),
      ...Array(8).fill(28),
      ...Array(16).fill(20),
    ])
    const r = timingSignal(s, { now: NOW, releaseDate: '2020-01-01' })
    expect(r.verdict).toBe('wait')
    expect(r.reasons.join(' ')).toMatch(/prix habituel/)
  })

  it('série toute récente : on attend même si le prix est stable', () => {
    const s = series([...Array(30).fill(200), ...Array(20).fill(100)])
    expect(timingSignal(s, { now: NOW, releaseDate: '2026-10-01' }).verdict).toBe('wait')
  })

  it('forte hausse jusqu’au record : vendre', () => {
    const s = series([
      ...Array(30).fill(50),
      ...Array(14)
        .fill(0)
        .map((_, i) => 60 + i * 5),
    ])
    const r = timingSignal(s, { now: NOW, releaseDate: '2023-01-01' })
    expect(r.verdict).toBe('sell')
    expect(r.label).toBe('Vendre')
  })

  it('jamais de verdict flou : toujours acheter, attendre ou vendre', () => {
    const s = series(
      Array(40)
        .fill(0)
        .map((_, i) => 100 + Math.sin(i) * 3),
    )
    expect(['buy', 'wait', 'sell']).toContain(timingSignal(s, { now: NOW }).verdict)
  })

  it('une vente aberrante isolée ne crée pas de signal de vente', () => {
    const vals = Array(40).fill(100)
    vals[39] = 300
    expect(timingSignal(series(vals), { now: NOW, releaseDate: '2023-01-01' }).verdict).not.toBe(
      'sell',
    )
  })

  it('prix figé (aucune vente) : pas de signal d’achat', () => {
    const flat = [...Array(30).fill(200), ...Array(20).fill(100)].map((value, i, a) => ({
      date: new Date(NOW - (a.length - 1 - i) * 7 * DAY).toISOString().slice(0, 10),
      value,
      recorded: true,
    }))
    const r = timingSignal(flat, { now: NOW, releaseDate: '2024-01-01' })
    expect(r.verdict).toBe('wait')
    expect(r.reasons.join(' ')).toMatch(/peu de ventes/)
  })

  it('baisse longue sur un an sans 6 mois de calme : attendre', () => {
    const s = series([
      ...Array(40).fill(200),
      ...Array(20)
        .fill(0)
        .map((_, i) => 200 - i * 5),
      ...Array(14).fill(100),
    ])
    const r = timingSignal(s, { now: NOW, releaseDate: '2020-01-01' })
    expect(r.verdict).toBe('wait')
  })

  it('fiabilité bonne avec un an de relevés hebdomadaires récents', () => {
    expect(timingSignal(series(Array(60).fill(100)), { now: NOW }).confidence).toBe('high')
  })
})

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
