import type {
  CenteringMeasure,
  CriterionScore,
  FeeConfig,
  MarketPrices,
  ProfitBreakdown,
  RiskLevel,
} from './types'
import {
  averageZoneGrades,
  ZONE_DEFS,
  type ZoneScoreMap,
} from './zones'

export const GRADE_STEPS = [10, 9.5, 9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5, 5, 4.5, 4] as const

export function roundToHalf(value: number): number {
  return Math.round(value * 2) / 2
}

export function formatGrade(grade: number): string {
  return Number.isInteger(grade) ? String(grade) : grade.toFixed(1)
}

/**
 * Heuristique PSA (inspirée des rapports d’expertise) :
 * 60 % de la sous-note mini + 40 % de la moyenne, plafonnée à mini+1,
 * et plafonnée par le centrage. Un 10 exige toutes les sous-notes ≥ 9,5.
 */
export function psaEstimatedGrade(subs: number[]): number {
  if (subs.length === 0) return 10
  const min = Math.min(...subs)
  const avg = subs.reduce((a, b) => a + b, 0) / subs.length
  const blended = 0.6 * min + 0.4 * avg
  let grade = Math.min(blended, min + 1)
  if (subs.every((g) => g >= 9.5)) grade = Math.min(10, grade)
  else grade = Math.min(9.5, grade)
  return roundToHalf(grade)
}

/** Potentiel optimiste si le frein principal est mineur. */
export function potentialGrade(subs: number[], estimated: number): number | null {
  if (estimated >= 10) return null
  const min = Math.min(...subs)
  if (min >= 9 && estimated >= 9) return 10
  if (estimated >= 8.5) return roundToHalf(Math.min(10, estimated + 0.5))
  return null
}

export function finalGrade(
  centering: number,
  corners: number,
  edges: number,
  surface: number,
): number {
  return psaEstimatedGrade([centering, corners, edges, surface])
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
      { grade: 9.5, label: '9,5', hint: 'Quasi parfait ; micro-point possible.' },
      { grade: 9, label: '9', hint: 'Micro-usure / micro-blanc discret.' },
      { grade: 8.5, label: '8,5', hint: 'Blanchiment léger sur 1 coin.' },
      { grade: 8, label: '8', hint: 'Blanchiment visible sur 1–2 coins.' },
      { grade: 7, label: '7', hint: 'Blanchiment net ou coin un peu rond.' },
    ]
  }
  if (key === 'edges') {
    return [
      { grade: 10, label: '10', hint: 'Tranches propres, pas de blanc.' },
      { grade: 9.5, label: '9,5', hint: 'Infime micro-aspérité possible.' },
      { grade: 9, label: '9', hint: 'Traces minimes sur une tranche.' },
      { grade: 8, label: '8', hint: 'Blanchiment visible sur une tranche.' },
      { grade: 7, label: '7', hint: 'Plusieurs zones blanches.' },
    ]
  }
  return [
    { grade: 10, label: '10', hint: 'Surface sans rayure ni print line.' },
    { grade: 9.5, label: '9,5', hint: 'Propre ; micro-rayures non confirmées.' },
    { grade: 9, label: '9', hint: 'Micro-rayures hors zone critique.' },
    { grade: 8, label: '8', hint: 'Rayures légères ou print lines.' },
    { grade: 7, label: '7', hint: 'Rayures visibles ou tache légère.' },
  ]
}

function priceForEstimatedGrade(market: MarketPrices, grade: number): number | null {
  if (grade >= 10) return market.psa10Eur
  if (grade >= 9) return market.psa9Eur ?? market.psa10Eur
  if (grade >= 8) return market.psa8Eur ?? market.psa9Eur
  return market.rawEur
}

export function computeProfit(input: {
  purchasePrice: number
  fees: FeeConfig
  market: MarketPrices
  estimatedGrade: number
}): ProfitBreakdown {
  const totalCost = input.purchasePrice + input.fees.gradingFee + input.fees.shippingFee
  const resaleAtGrade = priceForEstimatedGrade(input.market, input.estimatedGrade)
  const resaleRaw = input.market.rawEur
  const netAtGrade = resaleAtGrade == null ? null : resaleAtGrade - totalCost
  const netVsRaw =
    resaleRaw == null || resaleAtGrade == null
      ? null
      : resaleAtGrade - resaleRaw - (input.fees.gradingFee + input.fees.shippingFee)

  let recommendation: string
  let recommendationTone: RiskLevel

  if (input.estimatedGrade < 8) {
    recommendation =
      'Note estimée sous 8 : en général, garde la carte en brut plutôt que de payer la gradation.'
    recommendationTone = 'high'
  } else if (netAtGrade == null) {
    recommendation =
      'Prix de revente manquant : complète les côtes avant de décider. La note semble correcte, mais le calcul net est incomplet.'
    recommendationTone = 'medium'
  } else if (netAtGrade <= 0) {
    recommendation =
      'Après frais, tu serais à perte ou à l’équilibre. Garde en brut, sauf collection personnelle.'
    recommendationTone = 'high'
  } else if (netAtGrade < 20) {
    recommendation =
      'Petite marge après frais. Envoie seulement si tu vises vraiment une 10, sinon le brut reste plus simple.'
    recommendationTone = 'medium'
  } else if (input.estimatedGrade >= 9 && netAtGrade >= 20) {
    recommendation =
      'Bon dossier : note haute probable et marge nette positive. L’envoi en gradation est cohérent.'
    recommendationTone = 'low'
  } else {
    recommendation =
      'Marge positive possible. Vérifie encore coins / surface sous bonne lumière avant d’envoyer.'
    recommendationTone = 'medium'
  }

  return {
    totalCost,
    resaleAtGrade,
    netAtGrade,
    resaleRaw,
    netVsRaw,
    recommendation,
    recommendationTone,
  }
}

export function emptyCriterion(grade = 10): CriterionScore {
  return { grade, note: '' }
}

/** Recalcule coins / tranches / surface à partir des zones inspectées. */
export function criteriaFromZones(zones: ZoneScoreMap): {
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
} {
  const cornerIds = ZONE_DEFS.filter((z) => z.group === 'corners').map((z) => z.id)
  const edgeIds = ZONE_DEFS.filter((z) => z.group === 'edges').map((z) => z.id)
  const cornerNotes = cornerIds
    .map((id) => {
      const z = ZONE_DEFS.find((row) => row.id === id)!
      const score = zones[id]
      return score.note.trim()
        ? `${z.label} (${formatGrade(score.grade)}) : ${score.note.trim()}`
        : score.grade < 10
          ? `${z.label} : ${formatGrade(score.grade)}/10`
          : null
    })
    .filter(Boolean)
  const edgeNotes = edgeIds
    .map((id) => {
      const z = ZONE_DEFS.find((row) => row.id === id)!
      const score = zones[id]
      return score.note.trim()
        ? `${z.label} : ${score.note.trim()}`
        : score.grade < 10
          ? `${z.label} : ${formatGrade(score.grade)}/10`
          : null
    })
    .filter(Boolean)
  const surfaceIds = ZONE_DEFS.filter((z) => z.group === 'surface').map((z) => z.id)
  const surfaceNotes = surfaceIds
    .map((id) => {
      const z = ZONE_DEFS.find((row) => row.id === id)!
      const score = zones[id]
      return score.note.trim()
        ? `${z.label} : ${score.note.trim()}`
        : score.grade < 10
          ? `${z.label} : ${formatGrade(score.grade)}/10`
          : null
    })
    .filter(Boolean)

  return {
    corners: {
      grade: roundToHalf(averageZoneGrades(cornerIds, zones)),
      note: cornerNotes.join(' · '),
    },
    edges: {
      grade: roundToHalf(averageZoneGrades(edgeIds, zones)),
      note: edgeNotes.join(' · '),
    },
    surface: {
      grade: roundToHalf(averageZoneGrades(surfaceIds, zones)),
      note: surfaceNotes.join(' · '),
    },
  }
}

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
  const name = input.identityName.trim() || 'Cette carte'
  const pot = input.potential
    ? ` — potentiel PSA ${formatGrade(input.potential)}`
    : ''
  const lines = [
    `Verdict estimé : PSA ${formatGrade(input.estimated)}${pot}.`,
    `Centrage recto ${input.front.label} (sous-note ${formatGrade(input.front.suggestedGrade)}) ; verso ${input.back.label} (sous-note ${formatGrade(input.back.suggestedGrade)}).`,
    `Coins ${formatGrade(input.corners.grade)}/10 · Tranches ${formatGrade(input.edges.grade)}/10 · Surface ${formatGrade(input.surface.grade)}/10.`,
  ]
  if (input.corners.note) lines.push(`Coins : ${input.corners.note}`)
  if (input.edges.note) lines.push(`Tranches : ${input.edges.note}`)
  if (input.surface.note) lines.push(`Surface : ${input.surface.note}`)
  return `${name}. ${lines.join(' ')}`
}
