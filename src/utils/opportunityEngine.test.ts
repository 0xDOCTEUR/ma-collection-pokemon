import { describe, expect, it } from 'vitest'
import {
  breakEvenPrice,
  computeMetrics,
  finalVerdict,
  pickEuQuote,
  riseNeeded,
  speciesContext,
  verdictOf,
  type Context,
  isSellSignal,
  lastPeak,
  regimeOf,
} from './opportunityEngine'

const TODAY = 20000
/** Un relevé par semaine ; f(semaines avant aujourd'hui) donne le prix, avec un léger bruit. */
function weekly(f: (weeksAgo: number) => number, weeks = 80, noise = 0.01) {
  const out: Array<[number, number]> = []
  for (let k = weeks; k >= 0; k--) {
    out.push([TODAY - 7 * k, f(k) * (1 + noise * Math.sin(k * 1.7))])
  }
  return out
}
const popular: Context = { speciesRise: 0.1, speciesCards: 8, ageYears: 6, japanese: false }
const verdict = (points: Array<[number, number]>, ctx = popular) =>
  verdictOf(computeMetrics(points, TODAY)!, ctx)

const healthy = weekly((k) => 100 * (1 + Math.max(0, 26 - k) * 0.01))

describe('verdict', () => {
  it('hausse régulière confirmée par les autres cartes du Pokémon : acheter', () => {
    expect(verdict(healthy)).toEqual({ verdict: 'buy', regime: 'healthy' })
  })

  it('même hausse sans confirmation, japonaise ou série de moins de 6 mois : surveiller', () => {
    expect(verdict(healthy, { ...popular, speciesRise: null }).verdict).toBe('watch')
    expect(verdict(healthy, { ...popular, speciesRise: 0.01 }).verdict).toBe('watch')
    expect(verdict(healthy, { ...popular, japanese: true }).verdict).toBe('watch')
    expect(verdict(healthy, { ...popular, ageYears: 0.4 }).verdict).toBe('watch')
    expect(verdict(healthy, { ...popular, ageYears: 1 }).verdict).toBe('buy')
    expect(verdict(healthy, { ...popular, ageYears: null }).verdict).toBe('watch')
  })

  it('prix plat loin du record : pas un signal d’achat', () => {
    expect(verdict(weekly((k) => (k > 30 ? 200 : 100))).verdict).toBe('wait')
  })

  it('déjà +50 % en 6 mois, ou en baisse sur un mois : trop tard pour acheter', () => {
    const jumped = weekly((k) => (k > 18 ? 60 : 100 + Math.max(0, 14 - k) * 0.8))
    expect(verdict(jumped)).toEqual({ verdict: 'wait', regime: 'late' })
    const fading = weekly((k) => (k > 10 ? 100 : k > 4 ? 115 : 110))
    expect(verdict(fading)).toEqual({ verdict: 'wait', regime: 'late' })
  })

  it('série de moins de 3 mois : éviter, même sans historique', () => {
    const fresh = { ...popular, ageYears: 0.2 }
    expect(
      verdict(
        weekly(() => 100, 8),
        fresh,
      ),
    ).toEqual({ verdict: 'avoid', regime: 'fresh' })
    expect(
      verdict(
        weekly(() => 5, 8),
        fresh,
      ).verdict,
    ).toBe('none')
  })

  it('flambée : éviter seulement au-dessus de l’ancien sommet, sinon attendre', () => {
    const run = (summit: number) =>
      weekly((k) => (k > 70 ? 50 : k > 45 ? summit : k > 8 ? 60 : 110), 100)
    expect(verdict(run(90))).toEqual({ verdict: 'avoid', regime: 'heat' })
    expect(verdict(run(200))).toEqual({ verdict: 'wait', regime: 'heat' })
  })

  it('vente possible : seulement si la flambée dépasse l’ancien sommet', () => {
    // Creux à 50, sommet, repli à 60, puis flambée récente à 110.
    const run = (summit: number) =>
      weekly((k) => (k > 70 ? 50 : k > 45 ? summit : k > 8 ? 60 : 110), 100)
    const sell = (points: Array<[number, number]>) => {
      const m = computeMetrics(points, TODAY)!
      return isSellSignal(m, regimeOf(m))
    }
    expect(sell(run(90))).toBe(true)
    expect(sell(run(200))).toBe(false)
    expect(lastPeak(run(90), TODAY)!.peak).toBeCloseTo(90, -1)
    // Aucun sommet confirmé avant la flambée : pas de signal de vente.
    expect(sell(weekly((k) => (k > 8 ? 50 : 100)))).toBe(false)
  })

  it('prix figé : trop peu d’activité', () => {
    const frozen = weekly((k) => 100 * (k > 6 ? 1 : 1.1), 80, 0)
    expect(verdict(frozen)).toEqual({ verdict: 'wait', regime: 'quiet' })
  })

  it('moins de 6 mois d’historique ou moins de 20 € : pas d’avis', () => {
    expect(verdict(weekly((k) => 100 + 26 - k, 24)).verdict).toBe('none')
    expect(verdict(healthy.map(([d, v]) => [d, v / 10])).verdict).toBe('none')
  })

  it('prix périmé : aucun indicateur', () => {
    expect(computeMetrics(healthy, TODAY + 40)).toBeNull()
  })

  it('ne regarde jamais après la date du calcul', () => {
    const future: Array<[number, number]> = [...healthy, [TODAY + 7, 900], [TODAY + 14, 900]]
    expect(computeMetrics(future, TODAY)).toEqual(computeMetrics(healthy, TODAY))
  })

  it('des relevés quotidiens récents ne rendent pas la carte plus active', () => {
    const daily = [...healthy]
    for (let d = TODAY - 60; d < TODAY; d++) if ((TODAY - d) % 7) daily.push([d, 500 + d])
    daily.sort((a, b) => a[0] - b[0])
    expect(computeMetrics(daily, TODAY)!.activity).toBe(computeMetrics(healthy, TODAY)!.activity)
  })
})

describe('speciesContext', () => {
  it('exclut la carte elle-même et demande 4 autres cartes', () => {
    const five = [0.9, 0.1, 0.1, 0.1, 0.1].map((ch3) => ({ species: 'gengar', ch3 }))
    expect(speciesContext(five)[0]).toEqual({ rise: 0.1, cards: 4 })
    expect(speciesContext(five.slice(0, 4))[0].rise).toBeNull()
  })
})

describe('prix européen', () => {
  it('les ventes conclues passent devant la cote dès qu’il y en a 5', () => {
    expect(pickEuQuote(100, { value: 80, count: 5, days: 30 })).toMatchObject({
      value: 80,
      source: 'sales',
    })
    expect(pickEuQuote(100, { value: 80, count: 4, days: 30 })).toMatchObject({
      value: 100,
      source: 'cardmarket',
    })
    expect(pickEuQuote(null, null)).toBeNull()
  })

  it('pas d’achat conseillé sans prix européen, ni quand les deux prix se contredisent', () => {
    expect(finalVerdict('buy', 100, null)).toMatchObject({ verdict: 'watch', grade: 'C' })
    expect(finalVerdict('buy', 100, { value: 90, source: 'cardmarket' })).toMatchObject({
      verdict: 'buy',
      grade: 'B',
    })
    expect(finalVerdict('buy', 25, { value: 17, source: 'cardmarket' }).verdict).toBe('watch')
    expect(finalVerdict('buy', 100, { value: 1400, source: 'cardmarket' }).verdict).toBe('none')
  })

  it('bon prix et hausse nécessaire se correspondent', () => {
    expect(breakEvenPrice(100)).toBeCloseTo(88)
    const sale = 100 * (1 + riseNeeded(100))
    expect(sale * 0.92 - 4).toBeCloseTo(100)
  })
})
