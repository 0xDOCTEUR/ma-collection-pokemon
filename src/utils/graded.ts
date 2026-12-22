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

/** Sociétés de gradation : américaines, européennes et françaises. */
export const GRADING_COMPANIES: Array<{ id: string; label: string; origin: string }> = [
  { id: 'PSA', label: 'PSA', origin: 'États-Unis' },
  { id: 'CGC', label: 'CGC', origin: 'États-Unis' },
  { id: 'BGS', label: 'BGS (Beckett)', origin: 'États-Unis' },
  { id: 'SGC', label: 'SGC', origin: 'États-Unis' },
  { id: 'TAG', label: 'TAG', origin: 'États-Unis' },
  { id: 'ACE', label: 'ACE', origin: 'Royaume-Uni' },
  { id: 'PCA', label: 'PCA', origin: 'France' },
  { id: 'CollectAura', label: 'Collect Aura', origin: 'France' },
  { id: 'CCC', label: 'CCC', origin: 'France' },
  { id: 'SFG', label: 'SFG (Société Française de Gradation)', origin: 'France' },
  { id: 'MTGGrade', label: 'MTG Grade', origin: 'France' },
  { id: 'PureGrading', label: 'Pure Grading', origin: 'France' },
  { id: 'EGS', label: 'EGS', origin: 'Europe' },
  { id: 'GetGraded', label: 'Get Graded', origin: 'Royaume-Uni' },
  { id: 'MNT', label: 'MNT', origin: 'Canada' },
  { id: 'Autre', label: 'Autre', origin: '' },
]

/** « 10P » = 10 Pristine (CGC, ou Black Label chez BGS), au-dessus du 10 Gem Mint. */
export const GRADES = [
  '10P',
  '10',
  '9.5',
  '9',
  '8.5',
  '8',
  '7.5',
  '7',
  '6',
  '5',
  '4',
  '3',
  '2',
  '1',
]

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
  const company = GRADING_COMPANIES.find((c) => c.id === info.company)?.label ?? info.company
  return `${company.replace(/ \(.*\)$/, '')} ${gradeDisplay(info.grade)}`
}

/** Note lisible : « 10P » devient « 10 Pristine », 9.5 devient 9,5. */
export function gradeDisplay(grade: string): string {
  if (grade === '10P') return '10 Pristine'
  return grade.replace('.', ',')
}
