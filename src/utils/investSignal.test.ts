import { describe, expect, it } from 'vitest'
import { packsPerRarity, potentialSignal, timingSignal } from './investSignal'

const NOW = Date.parse('2026-12-25')
const DAY = 86_400_000
/** Un point par semaine, du plus ancien au plus récent, valeurs données semaine par semaine. */
function series(values: number[]) {
  return values.map((value, i) => ({
    date: new Date(NOW - (values.length - 1 - i) * 7 * DAY).toISOString().slice(0, 10),
    value,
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
    const s = series([...Array(8).fill(200), ...Array(20).fill(100)])
    const r = timingSignal(s, { now: NOW, releaseDate: '2024-01-01' })
    expect(r.verdict).toBe('buy')
    expect(r.reasons.join(' ')).toMatch(/stable depuis/)
  })

  it('série toute récente : on attend même si le prix est stable', () => {
    const s = series([...Array(8).fill(200), ...Array(20).fill(100)])
    expect(timingSignal(s, { now: NOW, releaseDate: '2026-10-01' }).verdict).toBe('wait')
  })

  it('forte hausse jusqu’au record : zone de vente', () => {
    const s = series([
      ...Array(10).fill(50),
      ...Array(14)
        .fill(0)
        .map((_, i) => 60 + i * 5),
    ])
    expect(timingSignal(s, { now: NOW, releaseDate: '2023-01-01' }).verdict).toBe('sell')
  })
})

describe('potentialSignal', () => {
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
  })
})
