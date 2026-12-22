import { describe, expect, it } from 'vitest'
import { gradeAdvice } from './advicePrice'

const rows = (...p: number[]) => p.map((eur, i) => ({ label: `PSA ${10 - i}`, eur }))

describe('gradeAdvice', () => {
  it('conseille le 9 quand le 10 est bien plus cher et le 8 proche du 9', () => {
    expect(gradeAdvice(rows(480, 110, 70, 55))?.best).toBe('PSA 9')
  })
  it('descend jusqu’au 8 quand le 9 est aussi bien plus cher', () => {
    expect(gradeAdvice(rows(1000, 300, 120, 100))?.best).toBe('PSA 8')
  })
  it('conseille le 10 quand l’écart est faible', () => {
    expect(gradeAdvice(rows(120, 100))?.best).toBe('PSA 10')
  })
  it('conseille le 10 quand il est bon marché', () => {
    expect(gradeAdvice(rows(45, 12))?.best).toBe('PSA 10')
  })
  it('rien sans prix', () => {
    expect(gradeAdvice([])).toBeNull()
  })
})
