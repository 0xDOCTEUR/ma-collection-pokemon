import type { ZoneScoreMap } from './zones'

export type PreGradeLanguage = 'fr' | 'en' | 'ja' | 'de' | 'es' | 'it' | 'other'

export type PreGradeSide = 'front' | 'back'

export type CriterionKey = 'centering' | 'corners' | 'edges' | 'surface'

export type RiskLevel = 'low' | 'medium' | 'high'

export type FeeTierId = 'value' | 'regular' | 'express' | 'custom'

export interface CardIdentity {
  name: string
  number: string
  setName: string
  rarity: string
  language: PreGradeLanguage
  purchasePrice: number
  /** Identifiant catalogue optionnel (psa-hunt / tcgdex). */
  catalogId?: string
}

export interface BorderInsets {
  /** Part de la bordure gauche (0–0.4). */
  left: number
  right: number
  top: number
  bottom: number
}

export interface CenteringMeasure {
  /** Ratio gauche/droite normalisé à 100, ex. { major: 55, minor: 45 }. */
  lr: { major: number; minor: number }
  tb: { major: number; minor: number }
  label: string
  suggestedGrade: number
}

export interface CriterionScore {
  grade: number
  note: string
}

export interface MarketPrices {
  rawEur: number | null
  psa8Eur: number | null
  psa9Eur: number | null
  psa10Eur: number | null
}

export interface FeeConfig {
  tierId: FeeTierId
  gradingFee: number
  shippingFee: number
}

export interface PreGradeDraft {
  identity: CardIdentity
  frontImage: string | null
  backImage: string | null
  frontInsets: BorderInsets
  backInsets: BorderInsets
  centeringFront: number
  centeringBack: number
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
  /** Notes par zone (coins / tranches / surface) pour l’inspection. */
  zones: ZoneScoreMap
  market: MarketPrices
  fees: FeeConfig
  updatedAt: string
}

export interface ProfitBreakdown {
  totalCost: number
  resaleAtGrade: number | null
  netAtGrade: number | null
  resaleRaw: number | null
  netVsRaw: number | null
  recommendation: string
  recommendationTone: RiskLevel
}

export const DEFAULT_INSETS: BorderInsets = {
  left: 0.08,
  right: 0.08,
  top: 0.08,
  bottom: 0.08,
}

export const DEFAULT_IDENTITY: CardIdentity = {
  name: '',
  number: '',
  setName: '',
  rarity: '',
  language: 'fr',
  purchasePrice: 0,
}

export const DEFAULT_MARKET: MarketPrices = {
  rawEur: null,
  psa8Eur: null,
  psa9Eur: null,
  psa10Eur: null,
}
