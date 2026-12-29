import { describe, expect, it } from 'vitest'
import { measureCentering, gradeFromWorstRatio } from './centering'
import {
  finalGrade,
  formatGrade,
  gradeBand,
  GRADE_STEPS,
  potentialGrade,
  snapToGradeStep,
} from './scoring'
import type { BorderInsets } from './types'

function insetsForRatio(leftRight: [number, number], topBottom: [number, number]): BorderInsets {
  // left/(left+right) = leftShare ; on fixe left+right = 1
  const [lShare, rShare] = leftRight
  const [tShare, bShare] = topBottom
  return {
    left: lShare / 100,
    right: rShare / 100,
    top: tShare / 100,
    bottom: bShare / 100,
  }
}

describe('échelle PSA', () => {
  it('ne contient jamais 9.5', () => {
    expect(GRADE_STEPS.includes(9.5 as never)).toBe(false)
    expect(snapToGradeStep(9.5)).toBe(9)
    expect(formatGrade(9)).toBe('9')
    expect(gradeBand(9)).toBe('Mint')
    expect(gradeBand(9.5)).toBe('Mint')
  })
})

describe('seuils de centrage', () => {
  it('recto 70/30 → 7', () => {
    expect(gradeFromWorstRatio(70, 'front')).toBe(7)
    const m = measureCentering(insetsForRatio([70, 30], [50, 50]), 'front')
    expect(m.suggestedGrade).toBe(7)
    expect(m.worstMajor).toBe(70)
  })

  it('recto 56/44 → 9', () => {
    expect(gradeFromWorstRatio(56, 'front')).toBe(9)
  })

  it('recto ≤55 → 10', () => {
    expect(gradeFromWorstRatio(55, 'front')).toBe(10)
    expect(gradeFromWorstRatio(51, 'front')).toBe(10)
  })

  it('verso ≤75 → 10, ≤90 → 9, sinon 8', () => {
    expect(gradeFromWorstRatio(75, 'back')).toBe(10)
    expect(gradeFromWorstRatio(80, 'back')).toBe(9)
    expect(gradeFromWorstRatio(91, 'back')).toBe(8)
  })
})

describe('finalGrade', () => {
  it('recto 70/30 + reste à 10 → 7', () => {
    expect(finalGrade(7, 10, 10, 10, 10)).toBe(7)
  })

  it('un coin à 7 + reste à 10 → 7', () => {
    expect(finalGrade(10, 10, 7, 10, 10)).toBe(7)
  })

  it('recto 56/44 + reste à 10 → 9 avec potentiel 10', () => {
    const estimated = finalGrade(9, 10, 10, 10, 10)
    expect(estimated).toBe(9)
    const front = measureCentering(insetsForRatio([51, 49], [56, 44]), 'front')
    const back = measureCentering(insetsForRatio([54, 46], [56, 44]), 'back')
    expect(front.suggestedGrade).toBe(9)
    expect(back.suggestedGrade).toBe(10)
    const pot = potentialGrade({
      estimated,
      front,
      back,
      corners: 10,
      edges: 10,
      surface: 10,
    })
    expect(pot).toBe(10)
  })

  it('tout parfait → 10', () => {
    expect(finalGrade(10, 10, 10, 10, 10)).toBe(10)
  })

  it('deux critères au minimum → −0.5 puis palier', () => {
    expect(finalGrade(8, 10, 8, 10, 10)).toBe(7.5)
  })

  it('ne renvoie jamais 9.5', () => {
    for (const a of GRADE_STEPS) {
      for (const b of GRADE_STEPS) {
        const g = finalGrade(a, b, 10, 10, 10)
        expect(g).not.toBe(9.5)
        expect(GRADE_STEPS).toContain(g)
      }
    }
  })
})

describe('critères pas encore inspectés', () => {
  it('limitent la note à 9 sans pénalité supplémentaire', () => {
    expect(
      finalGrade(10, 10, 9, 9, 9, { corners: true, edges: true, surface: true }),
    ).toBe(9)
  })

  it('un brouillon neuf ne donne jamais 10', async () => {
    const { mergeZoneScores } = await import('./zones')
    const { criteriaFromZones } = await import('./scoring')
    const c = criteriaFromZones(mergeZoneScores())
    expect(Math.max(c.corners.grade, c.edges.grade, c.surface.grade)).toBe(9)
  })
})

describe('blanchiment → note', () => {
  it('seuils', async () => {
    const { gradeFromWhitening } = await import('./autoGrade')
    expect(gradeFromWhitening(0)).toBe(10)
    expect(gradeFromWhitening(0.008)).toBe(9)
    expect(gradeFromWhitening(0.03)).toBe(8)
    expect(gradeFromWhitening(0.2)).toBe(6)
  })
})
