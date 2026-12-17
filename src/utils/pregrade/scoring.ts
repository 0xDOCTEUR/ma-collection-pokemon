import type { CenteringMeasure, CriterionScore, RiskLevel } from './types'
import { psa10CenteringLimit } from './centering'
import {
  countUninspectedZones,
  effectiveZoneGrade,
  ZONE_DEFS,
  type ZoneScoreMap,
} from './zones'

/** Échelle PSA réelle — pas de 9.5. */
export const GRADE_STEPS = [10, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4] as const

export type GradeStep = (typeof GRADE_STEPS)[number]

export function formatGrade(grade: number): string {
  return Number.isInteger(grade) ? String(grade) : grade.toFixed(1)
}

export function snapToGradeStep(value: number): number {
  let best: number = GRADE_STEPS[GRADE_STEPS.length - 1]!
  let bestDist = Infinity
  for (const step of GRADE_STEPS) {
    const dist = Math.abs(step - value)
    if (dist < bestDist || (dist === bestDist && step < best)) {
      best = step
      bestDist = dist
    }
  }
  return best
}

export function nextGradeStep(grade: number): number | null {
  const snapped = snapToGradeStep(grade)
  const idx = GRADE_STEPS.indexOf(snapped as GradeStep)
  if (idx <= 0) return null
  return GRADE_STEPS[idx - 1]!
}

/** Libellés PSA (sans Mint+). */
export function gradeBand(grade: number): string {
  if (grade >= 10) return 'Gem Mint'
  if (grade >= 9) return 'Mint'
  if (grade >= 8) return 'NM-MT'
  if (grade >= 7) return 'NM'
  if (grade >= 6) return 'EX-MT'
  if (grade >= 5) return 'EX'
  return 'VG-EX'
}

/**
 * Note finale =
 *   min(centrage recto, centrage verso, coins, bords, surface)
 *   puis −0.5 si ≥ 2 critères sont à ce minimum (sauf si déjà 10)
 *   puis arrondi à un palier valide.
 * Un 10 exige toutes les sous-notes à 10 (donc centrage dans les seuils 10).
 */
export function finalGrade(
  centeringFront: number,
  centeringBack: number,
  corners: number,
  edges: number,
  surface: number,
  /**
   * Critères encore jamais inspectés (valeur provisoire de 9) : ils limitent
   * la note mais ne déclenchent pas la pénalité « deux critères au minimum ».
   */
  provisional: { corners?: boolean; edges?: boolean; surface?: boolean } = {},
): number {
  const subs = [centeringFront, centeringBack, corners, edges, surface]
  const counted = [
    true,
    true,
    !provisional.corners,
    !provisional.edges,
    !provisional.surface,
  ]
  let grade = Math.min(...subs)
  const atMin = subs.filter((s, i) => s === grade && counted[i]).length
  if (atMin >= 2 && grade < 10) {
    grade -= 0.5
  }
  grade = snapToGradeStep(grade)

  const perfect =
    centeringFront >= 10 &&
    centeringBack >= 10 &&
    corners >= 10 &&
    edges >= 10 &&
    surface >= 10
  if (!perfect && grade >= 10) {
    grade = 9
  }
  return grade
}

/**
 * Potentiel = note + 1 palier seulement si le seul frein est un centrage
 * à 1 ou 2 points de la limite du palier supérieur
 * (ex. recto 56/44 → potentiel 10 si le centrage passe).
 */
export function potentialGrade(input: {
  estimated: number
  front: CenteringMeasure
  back: CenteringMeasure
  corners: number
  edges: number
  surface: number
}): number | null {
  const { estimated, front, back, corners, edges, surface } = input
  if (estimated >= 10) return null
  if (corners < 10 || edges < 10 || surface < 10) return null

  const frontLimit10 = psa10CenteringLimit('front')
  const backLimit10 = psa10CenteringLimit('back')
  const frontOk = front.worstMajor <= frontLimit10
  const backOk = back.worstMajor <= backLimit10
  const frontNear =
    !frontOk && front.worstMajor <= frontLimit10 + 2
  const backNear = !backOk && back.worstMajor <= backLimit10 + 2

  // Seul le centrage freine, et il est tout près de la limite du 10.
  if (frontOk && backOk) return null
  if (!frontOk && !backOk) {
    if (frontNear && backNear) return 10
    return null
  }
  if (!frontOk && backOk && frontNear) return 10
  if (frontOk && !backOk && backNear) return 10
  return null
}

export function riskForGrade(grade: number): RiskLevel {
  if (grade >= 9) return 'low'
  if (grade >= 7) return 'medium'
  return 'high'
}

export function riskLabel(level: RiskLevel): string {
  if (level === 'low') return 'Risque faible'
  if (level === 'medium') return 'Risque moyen'
  return 'Risque élevé'
}

export function criterionHelp(key: 'corners' | 'edges' | 'surface'): Array<{
  grade: number
  label: string
  hint: string
}> {
  if (key === 'corners') {
    return [
      { grade: 10, label: '10', hint: 'Coins nets, aucun blanchiment.' },
      { grade: 9, label: '9', hint: 'Micro-usure / micro-blanc discret.' },
      { grade: 8.5, label: '8,5', hint: 'Blanchiment très léger.' },
      { grade: 8, label: '8', hint: 'Blanchiment visible sur 1–2 coins.' },
      { grade: 7, label: '7', hint: 'Blanchiment net ou coin un peu rond.' },
    ]
  }
  if (key === 'edges') {
    return [
      { grade: 10, label: '10', hint: 'Tranches propres, pas de blanc.' },
      { grade: 9, label: '9', hint: 'Traces minimes sur une tranche.' },
      { grade: 8, label: '8', hint: 'Blanchiment visible sur une tranche.' },
      { grade: 7, label: '7', hint: 'Plusieurs zones blanches.' },
    ]
  }
  return [
    { grade: 10, label: '10', hint: 'Surface sans rayure ni print line.' },
    { grade: 9, label: '9', hint: 'Micro-rayures hors zone critique.' },
    { grade: 8, label: '8', hint: 'Rayures légères ou print lines.' },
    { grade: 7, label: '7', hint: 'Rayures visibles ou tache légère.' },
  ]
}

export function emptyCriterion(grade = 10): CriterionScore {
  return { grade, note: '' }
}

/** Recalcule coins / tranches / surface = minimum des zones (non inspectée = 9). */
export function criteriaFromZones(zones: ZoneScoreMap): {
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
} {
  const cornerIds = ZONE_DEFS.filter((z) => z.group === 'corners').map((z) => z.id)
  const edgeIds = ZONE_DEFS.filter((z) => z.group === 'edges').map((z) => z.id)
  const surfaceIds = ZONE_DEFS.filter((z) => z.group === 'surface').map((z) => z.id)

  function minGrade(ids: typeof cornerIds): number {
    if (ids.length === 0) return 9
    return Math.min(...ids.map((id) => effectiveZoneGrade(zones[id])))
  }

  function notesFor(ids: typeof cornerIds): string {
    return ids
      .map((id) => {
        const z = ZONE_DEFS.find((row) => row.id === id)!
        const score = zones[id]
        if (!score?.inspected) return null
        return score.note.trim()
          ? `${z.label} (${formatGrade(score.grade)}) : ${score.note.trim()}`
          : score.grade < 10
            ? `${z.label} : ${formatGrade(score.grade)}/10`
            : null
      })
      .filter(Boolean)
      .join(' · ')
  }

  return {
    corners: { grade: minGrade(cornerIds), note: notesFor(cornerIds) },
    edges: { grade: minGrade(edgeIds), note: notesFor(edgeIds) },
    surface: { grade: minGrade(surfaceIds), note: notesFor(surfaceIds) },
  }
}

export function incompleteEstimateMessage(zones: ZoneScoreMap): string | null {
  const n = countUninspectedZones(zones)
  if (n <= 0) return null
  return `Estimation incomplète : ${n} zone${n > 1 ? 's' : ''} non inspectée${n > 1 ? 's' : ''}`
}

/** Phrase de verdict pour le rapport (ce qui limite la note). */
export function buildVerdictLine(input: {
  estimated: number
  potential: number | null
  front: CenteringMeasure
  back: CenteringMeasure
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
  incomplete: string | null
}): string {
  const { estimated, potential, front, back, corners, edges, surface, incomplete } = input
  const cleanBody =
    corners.grade >= 10 && edges.grade >= 10 && surface.grade >= 10
      ? 'Coins, bords et surface sans défaut visible. '
      : ''

  let text = ''
  if (estimated >= 10) {
    text =
      'Centrage, coins, bords et surface dans les seuils du PSA 10 sur les photos fournies.'
  } else if (
    Math.min(front.suggestedGrade, back.suggestedGrade) <= estimated &&
    corners.grade >= estimated &&
    edges.grade >= estimated &&
    surface.grade >= estimated
  ) {
    const useFront = front.suggestedGrade <= back.suggestedGrade
    const m = useFront ? front : back
    const axis =
      m.tb.major >= m.lr.major
        ? `haut/bas à ${m.tb.major}/${m.tb.minor}`
        : `gauche/droite à ${m.lr.major}/${m.lr.minor}`
    const face = useFront ? 'recto' : 'verso'
    const limit = useFront ? 55 : 75
    text = `${cleanBody}Le centrage ${face} ${axis} dépasse de peu la limite du 10 (${limit}/${100 - limit}) : c'est lui qui fixe la note.`
  } else {
    const parts: string[] = []
    if (corners.grade <= estimated) parts.push('les coins')
    if (edges.grade <= estimated) parts.push('les bords')
    if (surface.grade <= estimated) parts.push('la surface')
    if (Math.min(front.suggestedGrade, back.suggestedGrade) <= estimated) {
      parts.push('le centrage')
    }
    const list =
      parts.length <= 1
        ? parts.join('')
        : `${parts.slice(0, -1).join(', ')} et ${parts[parts.length - 1]}`
    const verb = parts.length > 1 || parts[0]?.startsWith('les ') ? 'fixent' : 'fixe'
    const sentence = parts.length
      ? `${list.charAt(0).toUpperCase()}${list.slice(1)} ${verb} la note${
          incomplete ? ' (les zones pas encore inspectées comptent 9)' : ''
        }.`
      : `Note estimée PSA ${formatGrade(estimated)} (${gradeBand(estimated)}).`
    text = `${cleanBody}${sentence}`
  }

  if (potential && !text.includes('Potentiel')) {
    /* le potentiel est aussi affiché dans le bloc note */
  }
  /* incomplete est affiché à part sous le verdict — ne pas le coller ici */
  void incomplete
  return text
}

/** @deprecated Conservé pour l’ancien panneau d’inspection — préférer buildVerdictLine. */
export function buildVerdictText(input: {
  identityName: string
  estimated: number
  potential: number | null
  front: CenteringMeasure
  back: CenteringMeasure
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
}): string {
  return `${input.identityName || 'Carte'}. ${buildVerdictLine({
    estimated: input.estimated,
    potential: input.potential,
    front: input.front,
    back: input.back,
    corners: input.corners,
    edges: input.edges,
    surface: input.surface,
    incomplete: null,
  })}`
}

/** @deprecated Ancienne heuristique — utiliser finalGrade. */
export function psaEstimatedGrade(subs: number[]): number {
  if (subs.length < 5) {
    const padded = [...subs]
    while (padded.length < 5) padded.push(10)
    return finalGrade(padded[0]!, padded[1]!, padded[2]!, padded[3]!, padded[4]!)
  }
  return finalGrade(subs[0]!, subs[1]!, subs[2]!, subs[3]!, subs[4]!)
}
