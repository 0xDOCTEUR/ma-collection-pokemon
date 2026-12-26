import { describe, expect, it } from 'vitest'
import { toFrGraded, type FrGradedFile } from './frGraded'

const file: FrGradedFile = {
  updated: '2026-12-26',
  multiples: { PSA: { '10': [3, 140] }, PCA: { '9.5': [1.4, 200] } },
  vsPsa: {},
  cards: {
    a: { PCA: { '9.5': [42000, 10, 6, [[0, 30000, 2]]] } },
    b: { CCC: { '10+': [9000, 3, 12, []] } },
  },
}

describe('prix des cartes gradées en France', () => {
  it('garde les vraies ventes et estime le reste à partir de la carte non gradée', () => {
    const g = toFrGraded(file, 'a', 300)!
    expect(g.grades).toEqual(['9', '9.5', '10'])
    expect(g.rows.map((r) => r.id)).toEqual(['PSA', 'PCA'])
    expect(g.rows[0].prices).toEqual([null, null, { eur: 900, sales: 0, months: 0 }])
    expect(g.rows[1].prices[1]).toEqual({ eur: 420, sales: 10, months: 6 })
    expect(g.series[0].label).toBe('PCA 9,5')
  })
  it('n’estime rien sans prix français, ni pour une carte à moins de 20 €', () => {
    expect(toFrGraded(file, 'a', null)!.estimated).toBe(false)
    expect(toFrGraded(file, 'a', 15)!.rows).toHaveLength(1)
  })
  it('ajoute la colonne 10+ seulement si elle s’est vendue', () => {
    expect(toFrGraded(file, 'b', null)!.grades).toContain('10+')
    expect(toFrGraded(file, 'inconnue', 300)).toBeNull()
  })
})
