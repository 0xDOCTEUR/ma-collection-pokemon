import { useEffect, useState } from 'react'
import type { GradingCompany } from './frGradedTitle'

/** [centimes ou null, ventes, mois couverts, [[trimestre depuis 2024, centimes, ventes], ...]] */
type Cell = [
  cents: number | null,
  sales: number,
  months: number,
  quarters: Array<[quarter: number, cents: number, sales: number]>,
  /** Trois derniers mois, à partir de 3 ventes. */
  recent?: [cents: number, sales: number],
]
type ByGrade<T> = Partial<Record<GradingCompany, Record<string, T>>>

/** public/data/fr-graded.json (scripts/build-fr-graded.mjs). */
export interface FrGradedFile {
  updated: string
  /** Prix d'une note en multiple de la carte non gradée, et nombre de cartes derrière. */
  multiples: ByGrade<[ratio: number, cards: number]>
  /** Prix d'une note par rapport à la même note chez PSA, sur les mêmes cartes. */
  vsPsa: ByGrade<[ratio: number, cards: number]>
  cards: Record<string, ByGrade<Cell>>
}

/** `ten` : teinte claire pour les 10, à ne pas confondre avec les 9 de la même société. */
export const COMPANIES: Array<{
  id: GradingCompany
  label: string
  color: string
  ten: string
}> = [
  { id: 'PSA', label: 'PSA', color: '#5b8def', ten: '#b9cffb' },
  { id: 'PCA', label: 'PCA', color: '#f0c24b', ten: '#fbe7ae' },
  { id: 'CCC', label: 'CCC', color: '#3ddc84', ten: '#b4f5d0' },
  { id: 'CA', label: 'Collect Aura', color: '#c084fc', ten: '#e6d0fe' },
]

/** En dessous, les frais écrasent tout et le rapport au prix non gradé ne tient plus. */
const MIN_RAW = 20

export interface GradedPrice {
  eur: number
  /** 0 : estimation à partir de la carte non gradée. */
  sales: number
  months: number
}

export interface GradedSeries {
  key: string
  label: string
  color: string
  points: Array<{ quarter: number; eur: number; sales: number }>
}

export interface FrGraded {
  updated: string
  grades: string[]
  rows: Array<{ id: GradingCompany; label: string; prices: Array<GradedPrice | null> }>
  series: GradedSeries[]
  estimated: boolean
  /** PSA vendus en France ces trois derniers mois, par note. */
  recentPsa: Record<string, { eur: number; sales: number }>
}

/** Tableau et courbes d'une carte ; null si aucune vente gradée n'est connue. */
export function toFrGraded(file: FrGradedFile, id: string, rawEur: number | null): FrGraded | null {
  const card = file.cards[id]
  if (!card) return null
  const sold = (grade: string) => COMPANIES.some((c) => card[c.id]?.[grade]?.[0])
  const grades = ['9', '9.5', '10', ...(sold('10+') ? ['10+'] : [])]
  let estimated = false
  const rows = COMPANIES.map((c) => ({
    id: c.id,
    label: c.label,
    prices: grades.map((grade): GradedPrice | null => {
      const cell = card[c.id]?.[grade]
      if (cell?.[0]) return { eur: cell[0] / 100, sales: cell[1], months: cell[2] }
      const ratio = file.multiples[c.id]?.[grade]?.[0]
      if (!ratio || rawEur == null || rawEur < MIN_RAW) return null
      estimated = true
      return { eur: ratio * rawEur, sales: 0, months: 0 }
    }),
  })).filter((r) => r.prices.some(Boolean))
  const series = COMPANIES.flatMap((c) =>
    Object.entries(card[c.id] ?? {})
      .filter(([, cell]) => cell[3].length)
      .map(([grade, cell]) => ({
        key: `${c.id}-${grade}`,
        label: `${c.label} ${gradeLabel(grade)}`,
        color: grade.startsWith('10') ? c.ten : c.color,
        points: cell[3].map(([quarter, cents, sales]) => ({ quarter, eur: cents / 100, sales })),
      })),
  ).sort((a, b) => total(b) - total(a))
  const recentPsa: FrGraded['recentPsa'] = {}
  for (const [grade, cell] of Object.entries(card.PSA ?? {}))
    if (cell[4]) recentPsa[grade] = { eur: cell[4][0] / 100, sales: cell[4][1] }
  return rows.length || series.length
    ? { updated: file.updated, grades, rows, series, estimated, recentPsa }
    : null
}

/**
 * Écart entre le PSA vendu en France et le même aux États-Unis. Seulement sur les ventes des trois
 * derniers mois : le prix américain est celui du jour, et le marché bouge vite.
 * Au-delà de × 4, les deux prix viennent sans doute de deux versions différentes.
 */
export function usGap(data: FrGraded, us: Record<string, number>, now = Date.now()): string | null {
  if (now - Date.parse(data.updated) > 60 * 86400000) return null
  for (const grade of ['10', '9']) {
    const fr = data.recentPsa[grade]
    if (!fr || !us[grade]) continue
    const ratio = fr.eur / us[grade]
    if (ratio > 4 || ratio < 0.25) continue
    const pct = Math.round(Math.abs(ratio - 1) * 100)
    const text =
      ratio >= 1.5
        ? `${(Math.round(ratio * 10) / 10).toLocaleString('fr-FR')} fois le prix américain`
        : pct < 10
          ? 'à peu près au prix américain'
          : `${pct} % ${ratio > 1 ? 'plus' : 'moins'} cher qu’aux États-Unis`
    return `En France, un PSA ${grade} se vend ${text}${fr.sales < 5 ? ` (${fr.sales} ventes françaises seulement)` : ''}.`
  }
  return null
}

const total = (s: GradedSeries) => s.points.reduce((sum, p) => sum + p.sales, 0)

export const gradeLabel = (grade: string) => grade.replace('.', ',')

let pending: Promise<FrGradedFile | null> | null = null
export function useFrGraded(): FrGradedFile | null {
  const [file, setFile] = useState<FrGradedFile | null>(null)
  useEffect(() => {
    let alive = true
    pending ??= fetch(`${import.meta.env.BASE_URL}data/fr-graded.json`)
      .then((r) => (r.ok ? (r.json() as Promise<FrGradedFile>) : null))
      .catch(() => {
        pending = null
        return null
      })
    void pending.then((f) => alive && setFile(f))
    return () => {
      alive = false
    }
  }, [])
  return file
}
