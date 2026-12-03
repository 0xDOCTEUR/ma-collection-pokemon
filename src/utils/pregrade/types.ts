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

/** Point normalisé dans la zone de travail (0–1). */
export interface FramePoint {
  x: number
  y: number
}

/**
 * Cadre jaune de la carte, défini par ses 4 coins (ordre horaire).
 * Permet d’épouser une photo de travers / pas parfaitement à plat.
 */
export interface FrameCorners {
  tl: FramePoint
  tr: FramePoint
  br: FramePoint
  bl: FramePoint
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
  /** Contour jaune recto (4 coins). */
  frontFrame: FrameCorners
  /** Contour jaune verso (4 coins). */
  backFrame: FrameCorners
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

/** Cadre centré ~ratio carte 5/7 dans la zone de travail. */
export const DEFAULT_FRAME: FrameCorners = {
  tl: { x: 0.29, y: 0.04 },
  tr: { x: 0.71, y: 0.04 },
  br: { x: 0.71, y: 0.96 },
  bl: { x: 0.29, y: 0.96 },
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
