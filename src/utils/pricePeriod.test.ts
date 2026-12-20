import { describe, expect, it } from 'vitest'
import {
  marketPeriodLabel,
  periodLabelFromDates,
  periodLabelFromDays,
} from './pricePeriod'

describe('pricePeriod', () => {
  it('écrit la durée réellement utilisée, sans inventer', () => {
    expect(periodLabelFromDays(0)).toBeNull()
    expect(periodLabelFromDays(1)).toBe('24 heures')
    expect(periodLabelFromDays(7)).toBe('7 jours')
    expect(periodLabelFromDays(23)).toBe('23 jours')
    expect(periodLabelFromDays(30)).toBe('30 jours')
    expect(periodLabelFromDays(365)).toBe('1 an')
    expect(periodLabelFromDays(400)).toBe('400 jours')
    expect(periodLabelFromDays(1825)).toBe('5 ans')
  })

  it('mesure l’écart entre deux dates de relevé', () => {
    expect(periodLabelFromDates('2026-12-14', '2026-12-21')).toBe('7 jours')
    expect(periodLabelFromDates('2025-12-21', '2026-12-21')).toBe('1 an')
    expect(periodLabelFromDates('bad', '2026-12-21')).toBeNull()
  })

  it('nomme les périodes du marché', () => {
    expect(marketPeriodLabel(0)).toBe('24 heures')
    expect(marketPeriodLabel(1)).toBe('7 jours')
    expect(marketPeriodLabel(2)).toBe('30 jours')
  })
})
