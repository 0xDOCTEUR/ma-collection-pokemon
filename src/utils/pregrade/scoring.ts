import type {
  CriterionScore,
  FeeConfig,
  MarketPrices,
  ProfitBreakdown,
  RiskLevel,
} from './types'

/** Note finale PSA simplifiée : le minimum des sous-notes. */
export function finalGrade(
  centering: number,
  corners: number,
  edges: number,
  surface: number,
): number {
  return Math.min(centering, corners, edges, surface)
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
      { grade: 9, label: '9', hint: 'Micro-usure à peine visible sous angle.' },
      { grade: 8, label: '8', hint: 'Léger blanchiment sur 1–2 coins.' },
      { grade: 7, label: '7', hint: 'Blanchiment net ou coin un peu rond.' },
      { grade: 6, label: '6', hint: 'Plusieurs coins usés / frottés.' },
    ]
  }
  if (key === 'edges') {
    return [
      { grade: 10, label: '10', hint: 'Tranches propres, pas de blanc.' },
      { grade: 9, label: '9', hint: 'Traces minimes sur une tranche.' },
      { grade: 8, label: '8', hint: 'Blanchiment visible sur une tranche.' },
      { grade: 7, label: '7', hint: 'Plusieurs zones blanches.' },
      { grade: 6, label: '6', hint: 'Tranches abîmées ou chocs.' },
    ]
  }
  return [
    { grade: 10, label: '10', hint: 'Surface sans rayure ni print line.' },
    { grade: 9, label: '9', hint: 'Micro-rayures hors zone critique.' },
    { grade: 8, label: '8', hint: 'Rayures légères ou print lines.' },
    { grade: 7, label: '7', hint: 'Rayures visibles ou tache légère.' },
    { grade: 6, label: '6', hint: 'Défauts de surface marqués.' },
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
    resaleRaw == null || resaleAtGrade == null ? null : resaleAtGrade - resaleRaw - (input.fees.gradingFee + input.fees.shippingFee)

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
