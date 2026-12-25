import type { PriceHistoryPoint, PriceRangeDays } from '../types'
import { USD_TO_EUR } from './psaHunt'

const CDN = 'https://cdn.jsdelivr.net/gh/novaoc/rarebox-price-history@main/data'
const RAW = 'https://raw.githubusercontent.com/novaoc/rarebox-price-history/main/data'

/** Correspondance id collection / hunt → clé rarebox (pokemontcg.io). */
const SET_KEY_ALIAS: Record<string, string> = {
  'sv03.5': 'sv3pt5',
  me06: 'me6',
  sv3pt5: 'sv3pt5',
}

type VariantSeries = Record<string, Array<[number, number]>>
type SetFile = { schema?: number; cards: Record<string, VariantSeries> }

/** Séries au nom TCGplayer (jp-123, en-456) → nom du fichier d'historique (maps/groups.json). */
const GROUPS_URL =
  'https://raw.githubusercontent.com/novaoc/rarebox-price-history/main/maps/groups.json'
let groupsPromise: Promise<Record<string, Record<string, string>> | null> | null = null
function loadGroups() {
  groupsPromise ??= fetch(GROUPS_URL, { cache: 'force-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<Record<string, Record<string, string>>>) : null))
    .catch(() => null)
  return groupsPromise
}

/** Même règle que le calcul de nuit (scripts/build-bubbles.mjs). */
async function resolveSetLocation(
  setId: string,
  language?: string,
): Promise<{ game: string; setKey: string } | null> {
  const game = rareboxGamePath(setId, language)
  const tcg = setId.match(/^(en|jp)-(\d+)$/i)
  if (tcg) {
    const groups = await loadGroups()
    const key = groups?.[tcg[1].toLowerCase() === 'jp' ? '85' : '3']?.[tcg[2]]
    return key ? { game, setKey: key } : null
  }
  return { game, setKey: rareboxSetKey(setId) }
}

const setCache = new Map<string, SetFile | null>()
const inflight = new Map<string, Promise<SetFile | null>>()

function epochDayToIso(epochDay: number): string {
  const d = new Date(epochDay * 86400000)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayEpochDay(): number {
  return Math.floor(
    Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()) /
      86400000,
  )
}

export function rareboxSetKey(setId: string): string {
  if (SET_KEY_ALIAS[setId]) return SET_KEY_ALIAS[setId]!
  if (setId.startsWith('jp-')) return setId
  return setId.toLowerCase()
}

export function rareboxGamePath(setId: string, language?: string): 'pokemon' | 'pokemon-ja' {
  if (language === 'ja' || setId.startsWith('jp-')) return 'pokemon-ja'
  return 'pokemon'
}

/** Normalise le numéro comme rarebox / tcgcsv. */
export function rareboxCardKey(number: string): string {
  let raw = String(number).trim().toLowerCase().split('/')[0] ?? ''
  raw = raw.replace(/\s+/g, '')
  const promo = raw.match(/^([a-z]+)0*(\d+)$/i)
  if (promo) return `${promo[1]}${Number.parseInt(promo[2], 10)}`
  if (/^\d+$/.test(raw)) return String(Number.parseInt(raw, 10))
  return raw
}

function pickVariant(
  variants: VariantSeries | undefined,
  wantReverse: boolean,
): Array<[number, number]> | null {
  if (!variants) return null
  const keys = Object.keys(variants)
  if (keys.length === 0) return null
  const lower = Object.fromEntries(keys.map((k) => [k.toLowerCase(), k]))
  const order = wantReverse
    ? ['reverse holofoil', 'reverse holo', 'reverse', 'holofoil', 'normal']
    : ['holofoil', 'normal', '1st edition holofoil', 'unlimited holofoil']
  for (const name of order) {
    const real = lower[name]
    if (real && variants[real]?.length) return variants[real]!
  }
  // Première série non vide.
  for (const k of keys) {
    if (variants[k]?.length) return variants[k]!
  }
  return null
}

async function fetchSetFile(game: string, setKey: string): Promise<SetFile | null> {
  const cacheKey = `${game}/${setKey}`
  if (setCache.has(cacheKey)) return setCache.get(cacheKey) ?? null
  const existing = inflight.get(cacheKey)
  if (existing) return existing

  const promise = (async () => {
    for (const base of [CDN, RAW]) {
      try {
        const res = await fetch(`${base}/${game}/${setKey}.json`, { cache: 'force-cache' })
        if (!res.ok) continue
        const data = (await res.json()) as SetFile
        if (!data?.cards || typeof data.cards !== 'object') continue
        setCache.set(cacheKey, data)
        return data
      } catch {
        /* try next mirror */
      }
    }
    setCache.set(cacheKey, null)
    return null
  })()

  inflight.set(cacheKey, promise)
  try {
    return await promise
  } finally {
    inflight.delete(cacheKey)
  }
}

/** Télécharge à l'avance l'historique d'une série (survol de sa tuile) : la courbe s'affiche aussitôt. */
export function prefetchRareboxSet(setId: string, language?: string): void {
  void resolveSetLocation(setId, language).then((loc) => {
    if (loc) void fetchSetFile(loc.game, loc.setKey)
  })
}

export type RareboxSlotRef = {
  id: string
  setId: string
  number: string
  variant: 'normal' | 'reverse'
  /** Côte actuelle affichée (€) — sert au recalage, pas à inventer le passé. */
  currentEur: number
  language?: string
  /** Courbe brute (prix américain converti, sans recalage) : celle du calcul de nuit. */
  raw?: boolean
}

/**
 * Charge l’historique Rarebox (TCGPlayer) pour les extensions présentes,
 * un fichier par set (efficace).
 */
export async function loadRareboxSeriesForSlots(
  slots: RareboxSlotRef[],
): Promise<Record<string, PriceHistoryPoint[]>> {
  const bySet = new Map<string, { game: string; setKey: string; slots: RareboxSlotRef[] }>()
  for (const slot of slots) {
    if (!slot.raw && (!slot.currentEur || slot.currentEur <= 0)) continue
    const loc = await resolveSetLocation(slot.setId, slot.language)
    if (!loc) continue
    const { game, setKey } = loc
    const groupKey = `${game}:${setKey}`
    const group = bySet.get(groupKey) ?? { game, setKey, slots: [] }
    group.slots.push(slot)
    bySet.set(groupKey, group)
  }

  const out: Record<string, PriceHistoryPoint[]> = {}

  await Promise.all(
    [...bySet.values()].map(async (group) => {
      const file = await fetchSetFile(group.game, group.setKey)
      if (!file) return
      for (const slot of group.slots) {
        const cardKey = rareboxCardKey(slot.number)
        const raw = pickVariant(file.cards[cardKey], slot.variant === 'reverse')
        if (!raw || raw.length < 2) continue
        const series = slot.raw
          ? raw
              .filter((p) => p[1] > 0)
              .sort((a, b) => a[0] - b[0])
              .map(([day, usd]) => ({
                date: epochDayToIso(day),
                value: usd * USD_TO_EUR,
                recorded: true,
              }))
          : expandAndScale(raw, slot.currentEur)
        if (series.length >= 2) out[slot.id] = series
      }
    }),
  )

  return out
}

/**
 * Déplie les change-points Rarebox et recale la série pour que
 * le dernier point = cote actuelle (€). On n’invente pas de prix
 * avant le premier point fiable.
 */
function expandAndScale(
  changePoints: Array<[number, number]>,
  currentEur: number,
): PriceHistoryPoint[] {
  const sorted = [...changePoints]
    .filter((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]) && p[1] > 0)
    .sort((a, b) => a[0] - b[0])
  if (sorted.length < 2) return []

  const lastUsd = sorted[sorted.length - 1]![1]
  if (!lastUsd || lastUsd <= 0 || !currentEur || currentEur <= 0) return []

  // Recalage : dernier point Rarebox → cote actuelle (€).
  // Si l’écart est absurde (>4× ou <0,25× vs conversion USD→EUR), on garde la conversion brute.
  const rawEur = lastUsd * USD_TO_EUR
  const ratio = currentEur / rawEur
  const scale =
    Number.isFinite(ratio) && ratio >= 0.25 && ratio <= 4 ? currentEur / lastUsd : USD_TO_EUR

  const points: PriceHistoryPoint[] = sorted.map(([day, usd]) => ({
    date: epochDayToIso(day),
    value: Math.round(usd * scale * 100) / 100,
    recorded: true,
  }))

  // Garde le dernier point aligné sur la cote actuelle.
  const today = epochDayToIso(todayEpochDay())
  const withoutToday = points.filter((p) => p.date !== today)
  withoutToday.push({ date: today, value: Math.round(currentEur * 100) / 100, recorded: true })
  return withoutToday.sort((a, b) => a.date.localeCompare(b.date))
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

function valueOnOrBefore(points: PriceHistoryPoint[], date: string): number | null {
  let best: number | null = null
  for (const p of points) {
    if (p.date <= date) best = p.value
  }
  return best
}

/**
 * Agrège la collection à partir des séries Rarebox fiables uniquement.
 * Les cartes sans historique sont ignorées dans le passé (pas de palier inventé).
 */
export function buildCollectionTrendFromRarebox(
  seriesBySlot: Record<string, PriceHistoryPoint[]>,
  currentTotalEur: number,
  range: PriceRangeDays,
): PriceHistoryPoint[] {
  const series = Object.values(seriesBySlot)
  if (series.length === 0) return []

  const from = daysAgoKey(range)
  const dateSet = new Set<string>()
  for (const pts of series) {
    for (const p of pts) {
      if (p.date >= from) dateSet.add(p.date)
    }
  }
  // Sous-échantillonner si trop de points (lisibilité + perf).
  const maxPoints = range <= 30 ? 60 : range <= 365 ? 80 : 100
  let dates = [...dateSet].sort()
  if (dates.length > maxPoints) {
    const step = Math.ceil(dates.length / maxPoints)
    dates = dates.filter((_, i) => i % step === 0 || i === dates.length - 1)
  }

  const points: PriceHistoryPoint[] = []
  for (const date of dates) {
    let sum = 0
    let covered = 0
    for (const pts of series) {
      const v = valueOnOrBefore(pts, date)
      if (v == null || v <= 0) continue
      sum += v
      covered += 1
    }
    // Exige une couverture minimale pour considérer le point fiable.
    if (covered < Math.max(1, Math.ceil(series.length * 0.35))) continue
    points.push({
      date,
      value: Math.round(sum * 100) / 100,
      recorded: true,
    })
  }

  if (points.length === 0) return []

  const today = daysAgoKey(0)
  const withoutToday = points.filter((p) => p.date !== today)
  withoutToday.push({
    date: today,
    value: Math.round(currentTotalEur * 100) / 100,
    recorded: true,
  })
  return withoutToday.sort((a, b) => a.date.localeCompare(b.date))
}
