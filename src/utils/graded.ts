import { useEffect, useState } from 'react'

/**
 * Cartes gradées de la collection : société + note (+ valeur estimée).
 * Clé : `${setId}|${cardId}|${variant}`. Synchronisé entre appareils avec la collection.
 */

export const GRADED_KEY = 'pokedoc-graded-v1'
const EVENT = 'pokedoc-graded-change'

export interface GradedInfo {
  company: string
  grade: string
  /** Valeur estimée en € (saisie ou reprise du prix PSA de cette note). */
  value?: number | null
}

export type GradedMap = Record<string, GradedInfo>

export type GraderOrigin = 'us' | 'fr' | 'other'

/**
 * Sociétés de gradation, regroupées par pays (américaines puis françaises).
 * `short` : nom court affiché sur les étiquettes et dans l'inventaire.
 */
export const GRADING_COMPANIES: Array<{ id: string; label: string; short: string; origin: GraderOrigin; aliases?: string[] }> = [
  { id: 'PSA', label: 'PSA', short: 'PSA', origin: 'us' },
  { id: 'BGS', label: 'BGS (Beckett)', short: 'BGS', origin: 'us', aliases: ['Beckett'] },
  { id: 'CGC', label: 'CGC', short: 'CGC', origin: 'us' },
  { id: 'SGC', label: 'SGC', short: 'SGC', origin: 'us' },
  { id: 'TAG', label: 'TAG', short: 'TAG', origin: 'us' },
  { id: 'PCA', label: 'PCA', short: 'PCA', origin: 'fr' },
  { id: 'CollectAura', label: 'Collect Aura', short: 'Collect Aura', origin: 'fr', aliases: ['CA', 'CollectAura'] },
  { id: 'CCC', label: 'CCC', short: 'CCC', origin: 'fr' },
  { id: 'SFG', label: 'SFG (Société Française de Gradation)', short: 'SFG', origin: 'fr' },
  { id: 'MTGGrade', label: 'MTG Grade', short: 'MTG Grade', origin: 'fr' },
  { id: 'PureGrading', label: 'Pure Grading', short: 'Pure Grading', origin: 'fr' },
  { id: 'ACE', label: 'ACE (Royaume-Uni)', short: 'ACE', origin: 'other' },
  { id: 'EGS', label: 'EGS', short: 'EGS', origin: 'other' },
  { id: 'GetGraded', label: 'Get Graded', short: 'Get Graded', origin: 'other' },
  { id: 'MNT', label: 'MNT (Canada)', short: 'MNT', origin: 'other' },
  { id: 'Autre', label: 'Autre', short: 'Autre', origin: 'other' },
]

export const ORIGIN_LABEL: Record<GraderOrigin, string> = {
  us: 'Américaines',
  fr: 'Françaises',
  other: 'Autres',
}

/** Une note d'une échelle : code stocké, nom officiel éventuel (Gem Mint, Black Label…). */
export interface GradeStep {
  code: string
  name?: string
}

const range = (from: number, to: number, step: number): GradeStep[] => {
  const out: GradeStep[] = []
  for (let g = from; g >= to - 1e-9; g -= step) out.push({ code: String(Math.round(g * 10) / 10) })
  return out
}
/** 9 à 1 par demi-point (9, 8,5 … 1,5, 1). */
const HALVES_FROM_9 = () => range(9, 1, 0.5)
/** 9 à 1 par point entier. */
const WHOLE_FROM_9 = () => range(9, 1, 1)

/**
 * Échelle officielle de chaque société (vérifiée sur leurs sites, déc. 2026).
 * Codes spéciaux : « 10B » Black Label, « 10P » Pristine, « 10PF » Perfect, « 10+ » Collector (PCA).
 * - PSA : Gem Mint 10, puis 9 ; demi-points de 8,5 à 1,5 (pas de 9,5).
 * - BGS : Black Label (4 sous-notes à 10), Pristine 10, Gem Mint 9,5 ; demi-points partout.
 * - CGC : Pristine 10, Gem Mint 10, Mint+ 9,5 ; demi-points. Perfect 10 : ancienne note, gardée.
 * - SGC : Pristine 10 (étiquette or), Gem Mint 10, Mint+ 9,5 ; demi-points.
 * - TAG : Pristine 10, Gem Mint 10, puis 9 ; demi-points sauf entre 9 et 10.
 * - PCA : 10+ Collector, Gem Mint 10, 9,5 New, puis notes entières.
 * - Collect Aura : Perfect 10, Gem Mint 10, Mint+ 9,5, puis notes entières.
 * - CCC : Black Label 10, Pristine 10 (Gold Label), Gem Mint 10, Gem Mint 9,5, 9, 8,5, puis entières.
 * - ACE : notes entières de 10 à 1.
 * - Les autres (échelle non publiée) : 10, 9,5 et tous les demi-points.
 */
const SCALES: Record<string, GradeStep[]> = {
  PSA: [{ code: '10', name: 'Gem Mint' }, { code: '9', name: 'Mint' }, ...HALVES_FROM_9().slice(1)],
  BGS: [
    { code: '10B', name: 'Black Label' },
    { code: '10P', name: 'Pristine' },
    { code: '9.5', name: 'Gem Mint' },
    { code: '9', name: 'Mint' },
    ...HALVES_FROM_9().slice(1),
  ],
  CGC: [
    { code: '10P', name: 'Pristine' },
    { code: '10', name: 'Gem Mint' },
    { code: '9.5', name: 'Mint+' },
    { code: '9', name: 'Mint' },
    ...HALVES_FROM_9().slice(1),
    { code: '10PF', name: 'Perfect (ancienne)' },
  ],
  SGC: [
    { code: '10P', name: 'Pristine' },
    { code: '10', name: 'Gem Mint' },
    { code: '9.5', name: 'Mint+' },
    { code: '9', name: 'Mint' },
    ...HALVES_FROM_9().slice(1),
  ],
  TAG: [
    { code: '10P', name: 'Pristine' },
    { code: '10', name: 'Gem Mint' },
    { code: '9', name: 'Mint' },
    ...HALVES_FROM_9().slice(1),
  ],
  PCA: [
    { code: '10+', name: 'Collector' },
    { code: '10', name: 'Gem Mint' },
    { code: '9.5', name: 'New' },
    ...WHOLE_FROM_9(),
  ],
  CollectAura: [
    { code: '10PF', name: 'Perfect' },
    { code: '10', name: 'Gem Mint' },
    { code: '9.5', name: 'Mint+' },
    { code: '9', name: 'Mint' },
    ...WHOLE_FROM_9().slice(1),
  ],
  CCC: [
    { code: '10B', name: 'Black Label' },
    { code: '10P', name: 'Pristine' },
    { code: '10', name: 'Gem Mint' },
    { code: '9.5', name: 'Gem Mint' },
    { code: '9', name: 'Mint' },
    { code: '8.5', name: 'Near Mint' },
    ...WHOLE_FROM_9().slice(1),
  ],
  ACE: [{ code: '10', name: 'Gem Mint' }, { code: '9', name: 'Mint' }, ...WHOLE_FROM_9().slice(1)],
}

const DEFAULT_SCALE: GradeStep[] = [{ code: '10' }, { code: '9.5' }, ...HALVES_FROM_9()]

export function scaleFor(company: string): GradeStep[] {
  return SCALES[company] ?? DEFAULT_SCALE
}

export function gradesFor(company: string): string[] {
  return scaleFor(company).map((s) => s.code)
}

/** Toutes les notes possibles (toutes sociétés). */
export const GRADES = ['10B', '10P', '10PF', '10+', '10', '9.5', ...HALVES_FROM_9().map((s) => s.code)]

/** Note la plus proche dans l'échelle d'une autre société (changement de société). */
export function closestGrade(company: string, grade: string): string {
  const codes = gradesFor(company)
  if (codes.includes(grade)) return grade
  const n = gradeNumber(grade)
  // Une note spéciale (Pristine, Black Label…) devient le 10 standard ; sinon la note juste en dessous.
  return codes.find((c) => !/[A-Z+]/.test(c) && gradeNumber(c) <= n) ?? codes[0]
}

/** Valeur numérique d'une note (« 10B » → 10). */
export function gradeNumber(grade: string): number {
  return Number.parseFloat(grade) || 0
}

/** Société retrouvée depuis un identifiant, un nom ou un alias (« CA », « Beckett »…). */
export function findCompany(name: string): (typeof GRADING_COMPANIES)[number] | undefined {
  const key = name.replace(/\s+/g, '').toLowerCase()
  return GRADING_COMPANIES.find((c) =>
    [c.id, c.short, c.label, ...(c.aliases ?? [])].some((n) => n.replace(/\s+/g, '').toLowerCase() === key),
  )
}

export function gradedKey(setId: string, cardId: string, variant: string): string {
  return `${setId}|${cardId}|${variant}`
}

export function readGraded(): GradedMap {
  try {
    const raw = localStorage.getItem(GRADED_KEY)
    return raw ? (JSON.parse(raw) as GradedMap) : {}
  } catch {
    return {}
  }
}

export function writeGraded(map: GradedMap) {
  try {
    localStorage.setItem(GRADED_KEY, JSON.stringify(map))
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function setGraded(key: string, info: GradedInfo | null) {
  const map = readGraded()
  if (info) map[key] = info
  else delete map[key]
  writeGraded(map)
}

export function useGraded(): GradedMap {
  const [map, setMap] = useState<GradedMap>(readGraded)
  useEffect(() => {
    const update = () => setMap(readGraded())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return map
}

export function gradedLabel(info: GradedInfo): string {
  const company = GRADING_COMPANIES.find((c) => c.id === info.company)?.short ?? info.company
  return `${company} ${gradeDisplay(info.grade, info.company)}`
}

/** Nom officiel d'une note chez une société (« Gem Mint », « Black Label »…), s'il existe. */
export function gradeName(grade: string, company?: string): string | undefined {
  const step = company ? scaleFor(company).find((s) => s.code === grade) : undefined
  if (step?.name) return step.name
  if (grade === '10B') return 'Black Label'
  if (grade === '10P') return 'Pristine'
  if (grade === '10PF') return 'Perfect'
  if (grade === '10+') return 'Collector'
  return undefined
}

/** Note lisible : « 10P » devient « 10 Pristine », 9.5 devient 9,5 (le nom n'est ajouté qu'aux 10 spéciaux). */
export function gradeDisplay(grade: string, company?: string): string {
  if (/^10[A-Z]+$/.test(grade)) {
    const name = gradeName(grade, company)?.replace(/ \(.*\)$/, '')
    return name ? `10 ${name}` : '10'
  }
  return grade.replace('.', ',')
}
