import { describe, expect, it } from 'vitest'
import { extractNumberHits } from './cardScan'

describe('numéro mal lu', () => {
  it('ignore un total à 0 ou à un chiffre (« 7/0 »)', () => {
    const hits = extractNumberHits('7/0', new Set(['108']))
    expect(hits.every((h) => h.total == null)).toBe(true)
    expect(hits.every((h) => !h.trusted)).toBe(true)
  })
  it('garde un vrai numéro avec son total', () => {
    const hits = extractNumberHits('101/108', new Set(['108']))
    expect(hits[0]).toMatchObject({ number: '101', total: '108', trusted: true })
  })
})
