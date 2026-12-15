import type { PriceHistoryPoint, PriceRangeDays } from '../types'

const STORAGE_KEY = 'pokedoc-collection-value-v1'

type DaySnapshot = {
  date: string
  /** Valeur totale des cartes marquées possédées (€). */
  value: number
  /** Nombre de versions (normale + reverse) possédées. */
  ownedCount: number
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
  writeStore(list.slice(-370))
}

export function getCollectionValueHistory(range: PriceRangeDays): PriceHistoryPoint[] {
  const from = daysAgoKey(range)
  return readStore()
    .filter((s) => s.date >= from)
    .map((s) => ({ date: s.date, value: s.value, recorded: true }))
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
