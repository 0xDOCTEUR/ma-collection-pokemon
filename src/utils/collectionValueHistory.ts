import type { CardmarketLiveStats, PriceHistoryPoint, PriceRangeDays } from '../types'
import { buildTrendPoints } from './priceHistory'

const STORAGE_KEY = 'pokedoc-collection-value-v1'

type DaySnapshot = {
  date: string
  /** Valeur totale des cartes marquées possédées (€). */
  value: number
  /** Nombre de versions (normale + reverse) possédées. */
  ownedCount: number
}

export type OwnedPriceSlot = {
  /** Clé d’historique Cardmarket (tcgdexId ou id). */
  key: string
  /** Côte actuelle utilisée dans le classeur (€). */
  value: number
  stats: CardmarketLiveStats | null
}

function todayKey(): string {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function daysAgoKey(days: number): string {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function readStore(): DaySnapshot[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw) as DaySnapshot[]
    return Array.isArray(parsed) ? parsed : []
  } catch {
    return []
  }
}

function writeStore(list: DaySnapshot[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list))
  } catch {
    // quota plein : on ignore
  }
}

/** Enregistre (ou met à jour) le relevé du jour pour toute la collection. */
export function recordCollectionValueSnapshot(value: number, ownedCount: number): void {
  if (!Number.isFinite(value) || value < 0) return
  const date = todayKey()
  const list = readStore().filter((s) => s.date !== date)
  list.push({ date, value, ownedCount })
  list.sort((a, b) => a.date.localeCompare(b.date))
  writeStore(list.slice(-1900))
}

export function getCollectionValueHistory(range: PriceRangeDays): PriceHistoryPoint[] {
  const from = daysAgoKey(range)
  return readStore()
    .filter((s) => s.date >= from)
    .map((s) => ({ date: s.date, value: s.value, recorded: true }))
}

/** Dernière cote connue à cette date (ou avant), sinon repli. */
function valueOnOrBefore(
  points: PriceHistoryPoint[],
  date: string,
  fallback: number,
): number {
  let best: number | null = null
  for (const p of points) {
    if (p.date <= date) best = p.value
  }
  return best ?? fallback
}

/**
 * Courbe de valeur du classeur :
 * 1) somme des historiques / moyennes Cardmarket des cartes possédées
 * 2) les relevés globaux du classeur écrasent le total les jours où on les a
 */
export function buildCollectionTrendPoints(
  slots: OwnedPriceSlot[],
  range: PriceRangeDays,
): PriceHistoryPoint[] {
  const today = todayKey()
  const currentTotal = slots.reduce((sum, s) => sum + (Number.isFinite(s.value) ? s.value : 0), 0)

  const perCard = slots.map((slot) => {
    const points = buildTrendPoints(slot.key, slot.stats, range)
    if (points.length > 0) return { points, fallback: slot.value }
    return {
      points: [{ date: today, value: slot.value, recorded: false }],
      fallback: slot.value,
    }
  })

  const dates = new Set<string>()
  for (const row of perCard) {
    for (const p of row.points) dates.add(p.date)
  }
  for (const snap of getCollectionValueHistory(range)) dates.add(snap.date)
  dates.add(today)

  // Si aucune moyenne CM, créer au moins une courbe indicative dans la fenêtre.
  if (dates.size < 2 && currentTotal > 0) {
    if (range >= 30) dates.add(daysAgoKey(30))
    if (range >= 7) dates.add(daysAgoKey(7))
    dates.add(daysAgoKey(1))
  }

  const snapshotByDate = new Map(
    getCollectionValueHistory(range).map((p) => [p.date, p] as const),
  )

  const sortedDates = [...dates].filter((d) => d >= daysAgoKey(range)).sort()
  const points: PriceHistoryPoint[] = []

  for (const date of sortedDates) {
    const snap = snapshotByDate.get(date)
    if (snap) {
      points.push(snap)
      continue
    }
    let sum = 0
    let anyRecorded = false
    for (const row of perCard) {
      sum += valueOnOrBefore(row.points, date, row.fallback)
      if (row.points.some((p) => p.date === date && p.recorded)) anyRecorded = true
    }
    // Jour sans données carte : garder le total actuel pour éviter un trou à 0.
    if (perCard.length === 0) sum = currentTotal
    points.push({
      date,
      value: Math.round(sum * 100) / 100,
      recorded: anyRecorded,
    })
  }

  // Toujours coller le total actuel sur aujourd’hui (cohérent avec le hero).
  if (currentTotal > 0) {
    const withoutToday = points.filter((p) => p.date !== today)
    withoutToday.push({ date: today, value: Math.round(currentTotal * 100) / 100, recorded: true })
    withoutToday.sort((a, b) => a.date.localeCompare(b.date))
    return withoutToday
  }

  return points
}

/** Variation depuis le dernier jour différent d’aujourd’hui. */
export function getCollectionValueDelta(currentValue: number): {
  previous: number | null
  previousDate: string | null
  delta: number | null
  pct: number | null
} {
  const today = todayKey()
  const earlier = readStore()
    .filter((s) => s.date < today)
    .sort((a, b) => b.date.localeCompare(a.date))
  const prev = earlier[0]
  if (!prev || prev.value <= 0) {
    return { previous: null, previousDate: null, delta: null, pct: null }
  }
  const delta = currentValue - prev.value
  const pct = (delta / prev.value) * 100
  return { previous: prev.value, previousDate: prev.date, delta, pct }
}

/** Variation entre le premier et le dernier point de la courbe affichée. */
export function deltaFromPoints(points: PriceHistoryPoint[]): {
  previous: number | null
  previousDate: string | null
  delta: number | null
  pct: number | null
} {
  if (points.length < 2) {
    return { previous: null, previousDate: null, delta: null, pct: null }
  }
  const first = points[0]
  const last = points[points.length - 1]
  if (!first || !last || first.value <= 0) {
    return { previous: null, previousDate: null, delta: null, pct: null }
  }
  const delta = last.value - first.value
  const pct = (delta / first.value) * 100
  return {
    previous: first.value,
    previousDate: first.date,
    delta,
    pct,
  }
}
