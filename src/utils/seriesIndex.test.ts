import { describe, expect, it } from 'vitest'
import {
  averageYear,
  blocReturns,
  buildCurve,
  capWeights,
  fillGaps,
  monthlyChanges,
  releasePath,
  seriesReturns,
  toIndex,
} from './seriesIndex'

const END = 20000
const weekly = (f: (weeksAgo: number) => number, weeks = 40): Array<[number, number]> =>
  Array.from({ length: weeks + 1 }, (_, i) => [END - 7 * (weeks - i), f(weeks - i)])

describe('indice de série', () => {
  it('une carte qui entre dans l’historique ne compte pas comme une hausse', () => {
    const cards = Array.from({ length: 20 }, () => weekly(() => 10))
    cards.push(weekly(() => 500, 10))
    expect(toIndex(seriesReturns(cards, END, 30)).at(-1)).toBe(1000)
  })
  it('une annonce à 99 999 $ ne fait pas bouger la série', () => {
    const cards = Array.from({ length: 20 }, () => weekly(() => 10))
    cards.push(weekly((k) => (k > 10 && k < 20 ? 99999 : 300)))
    expect(toIndex(seriesReturns(cards, END, 30)).at(-1)).toBe(1000)
  })
  it('une série qui double donne un indice qui double', () => {
    const cards = Array.from({ length: 20 }, () => weekly((k) => 10 * 2 ** ((40 - k) / 20)))
    const idx = toIndex(seriesReturns(cards, END, 21))
    expect(idx.at(-1)! / idx[0]).toBeCloseTo(2, 1)
  })
  it('aucune carte ne pèse plus d’un dixième', () => {
    const w = capWeights([1000, 500, ...Array.from({ length: 30 }, () => 10)])
    expect(Math.max(...w) / w.reduce((a, b) => a + b, 0)).toBeCloseTo(0.1, 5)
  })
  it('un trou de quelques semaines est relié, un long trou reste vide', () => {
    expect(
      fillGaps([
        [0, 10],
        [42, 20],
      ]).length,
    ).toBe(7)
    expect(
      fillGaps([
        [0, 10],
        [120, 20],
      ]).length,
    ).toBe(2)
  })
  it('bloc : chaque série compte autant', () => {
    expect(
      blocReturns([
        [null, 2],
        [null, 0.5],
      ]),
    ).toEqual([null, 1])
  })
})

describe('courbes comparées', () => {
  it('part de zéro au début de la période', () => {
    const c = buildCurve('a', [1000, 1100, 2200, 3300], END, { weeks: 2 })!
    expect(c.points.map((p) => p[1])).toEqual([0, 1, 2])
    expect(c.partial).toBe(false)
  })
  it('alignée sur la sortie : refusée si les premiers prix arrivent trop tard', () => {
    const day = (d: number) => new Date(d * 86400000).toISOString().slice(0, 10)
    expect(buildCurve('a', [1000, 900], END, { release: day(END - 20) })).not.toBeNull()
    expect(buildCurve('a', [1000, 900], END, { release: day(END - 300) })).toBeNull()
  })
  it('mois par mois : 1 % par semaine, rien avant le début ni après la fin', () => {
    const end = Date.UTC(2026, 11, 24) / 86400000
    const points = Array.from({ length: 30 }, (_, i) => 1000 * 1.01 ** i)
    const { months, total } = monthlyChanges(points, end, 2026)
    expect(months.slice(0, 5)).toEqual([null, null, null, null, null])
    expect(months[7]).toBeCloseTo(1.01 ** (31 / 7) - 1, 6)
    expect(months[11]).toBeCloseTo(1.01 ** (13 / 7) - 1, 6)
    expect(total).toBeCloseTo(1.01 ** ((end - 10 - Date.UTC(2026, 5, 1) / 86400000) / 7) - 1, 6)
    expect(monthlyChanges(points, end, 2025).total).toBeNull()
    expect(monthlyChanges(points, Date.UTC(2026, 11, 10) / 86400000, 2026).months[11]).toBeNull()
  })
  it('année type : moyenne des années, sans le mois en cours', () => {
    const end = Date.UTC(2026, 11, 24) / 86400000
    // Hausse régulière, puis chute la dernière semaine, en décembre 2026 non terminé.
    const points = Array.from({ length: 150 }, (_, i) => 1000 * 1.01 ** i * (i > 148 ? 0.5 : 1))
    const { months, total } = averageYear(points, end)
    expect(months[11]).toBeCloseTo(1.01 ** (31 / 7) - 1, 6)
    expect(months.every((v) => v > 0.03 && v < 0.05)).toBe(true)
    expect(total).toBeCloseTo(1.01 ** (365 / 7) - 1, 1)
  })
  it('année type : un mois absent d’une année calme n’est pas surévalué', () => {
    const end = Date.UTC(2026, 11, 24) / 86400000
    const start = end - 7 * 149
    // 2024 stable, puis hausse constante : aucun mois ne se distingue vraiment.
    const turn = Date.UTC(2025, 0, 11) / 86400000
    const points = Array.from(
      { length: 150 },
      (_, i) => 1000 * 1.001 ** Math.max(0, start + 7 * i - turn),
    )
    const { months } = averageYear(points, end)
    expect(Math.max(...months) - Math.min(...months)).toBeLessThan(0.006)
  })
  it('après la sortie : médiane par âge, case vide sous 8 séries', () => {
    const end = Date.UTC(2026, 11, 24) / 86400000
    // Dix séries sorties à des dates différentes : −1 % par semaine jusqu'à 6 mois, puis +1 %.
    const sets = Array.from({ length: 10 }, (_, i) => {
      const age = 60 + i
      const points = Array.from(
        { length: age },
        (_, k) => 1000 * 0.99 ** Math.min(k, 26) * 1.01 ** Math.max(0, k - 26),
      )
      const release = new Date((end - 7 * (age - 1)) * 86400000).toISOString().slice(0, 10)
      return { id: `s${i}`, bloc: 'XY', language: 'en', release, points }
    })
    const file = { v: 1 as const, updated: '', end, sets, blocs: [] }
    const west = releasePath(file, false)
    expect(west.sets).toBe(10)
    expect(west.months.slice(0, 5).every((v) => v < -0.03)).toBe(true)
    expect(west.months.slice(7).every((v) => v > 0.03)).toBe(true)
    expect(releasePath({ ...file, sets: sets.slice(0, 5) }, false).months.every(Number.isNaN)).toBe(
      true,
    )
  })
})
