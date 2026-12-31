import type { DefectMark } from './defects'
import type { ZoneScoreMap } from './zones'

export type PreGradeLanguage = 'fr' | 'en' | 'ja' | 'de' | 'es' | 'it' | 'other'

export type PreGradeSide = 'front' | 'back'

export type CriterionKey = 'centering' | 'corners' | 'edges' | 'surface'

export type RiskLevel = 'low' | 'medium' | 'high'

export interface CardIdentity {
  name: string
  number: string
  setName: string
  rarity: string
  language: PreGradeLanguage
  /** @deprecated Anciens brouillons — ignoré (plus de rentabilité). */
  purchasePrice?: number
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
  /** Pire côté (major) G/D ou H/B. */
  worstMajor: number
  label: string
  suggestedGrade: number
}

export interface CriterionScore {
  grade: number
  note: string
}

/** Étapes du parcours pré-grade (0 = Identité … 4 = Rapport). */
export type PreGradeWizardStep = 0 | 1 | 2 | 3 | 4

export interface PreGradeDraft {
  identity: CardIdentity
  frontImage: string | null
  backImage: string | null
  frontInsets: BorderInsets
  backInsets: BorderInsets
  /**
   * Coins du cadre en proportion de la PHOTO (0–1), pas de la zone d’affichage.
   * `frameCoordSpace: 'photo'` marque le nouveau format ; absent = ancien (stage).
   */
  frontFrame: FrameCorners
  backFrame: FrameCorners
  /** 'photo' = coords relatives à l’image. Absent / autre = brouillon legacy. */
  frameCoordSpace?: 'photo'
  centeringFront: number
  centeringBack: number
  /** Bordures vraiment mesurées sur la photo (sinon le centrage affiché n'est qu'un défaut). */
  centeringMeasured?: { front?: boolean; back?: boolean }
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
  zones: ZoneScoreMap
  /** Étape courante du parcours (mémorisée dans le brouillon). */
  wizardStep?: PreGradeWizardStep
  /** Parcours pas à pas (0 Carte … 9 Rapport) et plus loin étape validée. */
  flowStep?: number
  /** Défauts marqués sur la carte entière, par face (étapes Défauts recto / verso). */
  faceMarks?: { front?: DefectMark[]; back?: DefectMark[] }
  /** Note globale choisie à l'étape Note (id du guide : '10+', '10', '9'…). */
  globalGradeId?: string | null
  flowMax?: number
  updatedAt: string
}

export const DEFAULT_INSETS: BorderInsets = {
  left: 0.08,
  right: 0.08,
  top: 0.08,
  bottom: 0.08,
}

/** Cadre large (~carte) dans la zone de travail. */
export const DEFAULT_FRAME: FrameCorners = {
  tl: { x: 0.16, y: 0.03 },
  tr: { x: 0.84, y: 0.03 },
  br: { x: 0.84, y: 0.97 },
  bl: { x: 0.16, y: 0.97 },
}

export const DEFAULT_IDENTITY: CardIdentity = {
  name: '',
  number: '',
  setName: '',
  rarity: '',
  language: 'fr',
}
