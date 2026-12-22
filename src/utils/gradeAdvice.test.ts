import { describe, expect, it } from 'vitest'
import { gradeAdvice } from './advicePrice'

const rows = (p10: number, p9: number) => [
  { label: 'PSA 10', eur: p10 },
  { label: 'PSA 9', eur: p9 },
]

describe('gradeAdvice', () => {
  it('conseille le 9 quand le 10 est bien plus cher', () => {
    expect(gradeAdvice(rows(400, 100))?.best).toBe('PSA 9')
  })
  it('conseille le 10 quand l’écart est faible', () => {
    expect(gradeAdvice(rows(120, 100))?.best).toBe('PSA 10')
  })
  it('rien sans prix', () => {
    expect(gradeAdvice([])).toBeNull()
  })
})
