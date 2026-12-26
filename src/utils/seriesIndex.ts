import { median, priceAt } from './opportunityEngine'

type Point = [day: number, price: number]

const MAX_GAP = 60

/**
 * La source a parfois plusieurs semaines sans relevé : entre deux vrais prix espacés de moins
 * de deux mois, on relie par une progression régulière. Au-delà, le trou reste un trou.
 */
export function fillGaps(points: Point[]): Point[] {
  return points.flatMap((p, i) => {
    const next = points[i + 1]
    const gap = next ? next[0] - p[0] : 0
    if (gap <= 21 || gap > MAX_GAP) return [p]
    const out: Point[] = [p]
    for (let d = 7; d < gap; d += 7) out.push([p[0] + d, p[1] * (next[1] / p[1]) ** (d / gap)])
    return out
  })
}

/** public/data/series-index.json : un point par semaine, base 1000 au premier point. */
export interface SeriesIndexFile {
  v: 1
  updated: string
  /** Jour (époque) du dernier point ; le point k en partant de la fin est à `end - 7k`. */
  end: number
  sets: Array<{
    id: string
    bloc: string
    language: string
    /** Date de sortie AAAA-MM-JJ, si connue au jour près. */
    release: string | null
    points: number[]
  }>
  blocs: Array<{ id: string; sets: number; points: number[] }>
  /** Vintage, intermédiaire, moderne ; absent des fichiers d'avant le 26/12/2026. */
  eras?: Array<{ id: string; sets: number; points: number[] }>
}

/** Grandes époques, de la plus récente à la plus ancienne (ordre d'affichage), cartes occidentales seulement (les séries japonaises n'ont pas de bloc). */
export const ERAS: Array<{ id: string; name: string; years: string; blocs: string[] }> = [
  {
    id: 'modern',
    name: 'Moderne',
    years: 'depuis 2017',
    blocs: ['Sun & Moon', 'Sword & Shield', 'Scarlet & Violet', 'Mega Evolution'],
  },
  {
    id: 'middle',
    name: 'Intermédiaire',
    years: '2003 – 2016',
    blocs: ['EX', 'Diamond & Pearl', 'Platinum', 'HeartGold & SoulSilver', 'Black & White', 'XY'],
  },
  {
    id: 'vintage',
    name: 'Vintage',
    years: '1999 – 2003',
    blocs: ['Base', 'Gym', 'Neo', 'E-Card'],
  },
]

/**
 * Évolution de la valeur d'une série, semaine par semaine. Chaque semaine est comparée à la
 * précédente sur les seules cartes présentes aux deux dates : une carte qui entre dans
 * l'historique ne passe pas pour une hausse. Prix lissés sur 4 semaines.
 */
export function seriesReturns(cards: Point[][], end: number, weeks: number): Array<number | null> {
  const smooth = cards.map(fillGaps).map((points) =>
    Array.from({ length: weeks }, (_, i) => {
      const day = end - 7 * (weeks - 1 - i)
      const v = [0, 7, 14, 21].map((k) => priceAt(points, day - k)).filter((x) => x != null)
      return v.length >= 2 ? median(v) : null
    }),
  )
  const minCards = Math.max(5, cards.length * 0.35)
  return Array.from({ length: weeks }, (_, i) => {
    if (i === 0) return null
    const pairs = smooth.flatMap((c) => {
      const a = c[i - 1]
      const b = c[i]
      return a != null && b != null ? [[a, b / a]] : []
    })
    if (pairs.length < minCards) return null
    // Annonces fantaisistes (une carte rare affichée 99 999 $ faute de ventes) : un saut brutal
    // est ignoré à l'aller comme au retour, et aucune carte ne pèse plus d'un dixième de la série.
    const kept = pairs.filter(([, r]) => r < MAX_JUMP && r > 1 / MAX_JUMP)
    const cap = Math.max(...capWeights(kept.map(([a]) => a)))
    let total = 0
    let sum = 0
    for (const [a, r] of kept) {
      const w = Math.min(a, cap)
      total += w
      sum += w * r
    }
    return total > 0 ? sum / total : null
  })
}

const MAX_JUMP = 1.5
const MAX_WEIGHT = 0.1

/** Plafonne chaque poids pour qu'aucun ne dépasse MAX_WEIGHT du total. */
export function capWeights(weights: number[]): number[] {
  const sorted = [...weights].sort((x, y) => y - x)
  let rest = weights.reduce((sum, w) => sum + w, 0)
  for (let k = 0; k < sorted.length; k++) {
    // Les k plus grosses cartes sont plafonnées à c, avec c = MAX_WEIGHT × (k·c + reste).
    const share = 1 - k * MAX_WEIGHT
    if (share <= 0) break
    const cap = (MAX_WEIGHT * rest) / share
    if (sorted[k] <= cap) return weights.map((w) => Math.min(w, cap))
    rest -= sorted[k]
  }
  const smallest = sorted.at(-1) ?? 0
  return weights.map(() => smallest)
}

/** Variations hebdomadaires → indice base 1000, depuis le début de la dernière période sans trou. */
export function toIndex(returns: Array<number | null>): number[] {
  let start = returns.length
  while (start > 0 && returns[start - 1] != null) start -= 1
  if (start === returns.length) return []
  const out = [1000]
  let level = 1000
  for (const r of returns.slice(start)) {
    level *= r!
    out.push(Math.round(level))
  }
  return out
}

/** Bloc : moyenne des séries, chacune compte autant quel que soit son prix. */
export function blocReturns(sets: Array<Array<number | null>>, minSets = 1): Array<number | null> {
  const weeks = sets[0]?.length ?? 0
  return Array.from({ length: weeks }, (_, i) => {
    const v = sets.map((s) => s[i]).filter((x) => x != null)
    return v.length >= minSets
      ? Math.exp(v.reduce((sum, x) => sum + Math.log(x), 0) / v.length)
      : null
  })
}

export interface Curve {
  id: string
  /** [abscisse, variation] : jour depuis l'époque, ou jours depuis la sortie. */
  points: Array<[x: number, change: number]>
  /** La courbe commence après le début de la période demandée. */
  partial: boolean
}

const DAY = 86400000

/** Courbe en variation (0 = départ) sur une période, ou alignée sur la date de sortie. */
export function buildCurve(
  id: string,
  points: number[],
  end: number,
  opts: { weeks: number } | { release: string },
): Curve | null {
  if (points.length < 2) return null
  const dayAt = (i: number) => end - 7 * (points.length - 1 - i)
  if ('release' in opts) {
    const out = Math.round(Date.parse(opts.release) / DAY)
    // Sans prix dans les deux mois qui suivent la sortie, le départ serait faux.
    if (!Number.isFinite(out) || dayAt(0) - out > 60 || dayAt(0) < out - 30) return null
    return {
      id,
      points: points.map((p, i) => [dayAt(i) - out, p / points[0] - 1]),
      partial: false,
    }
  }
  const from = Math.max(0, points.length - 1 - opts.weeks)
  const slice = points.slice(from)
  if (slice.length < 2) return null
  return {
    id,
    points: slice.map((p, i) => [dayAt(from + i), p / slice[0] - 1]),
    partial: points.length - 1 < opts.weeks,
  }
}

/** Valeur de l'indice un jour donné, entre deux points hebdomadaires ; null hors historique. */
function valueAt(points: number[], end: number, day: number): number | null {
  const first = end - 7 * (points.length - 1)
  if (points.length < 2 || day < first || day > end) return null
  const x = (day - first) / 7
  const i = Math.min(Math.floor(x), points.length - 2)
  return points[i] * (points[i + 1] / points[i]) ** (x - i)
}

const SMOOTHING_LAG = 10

/**
 * Variation de chaque mois civil d'une année (janvier → décembre), et de l'année entière sur les
 * mois connus. Un mois commencé n'apparaît qu'une fois bien entamé.
 * Chaque point est la médiane des quatre dernières semaines : il décrit le marché d'une dizaine de
 * jours plus tôt. On lit donc la courbe avec ce décalage, sinon une hausse de fin février
 * s'afficherait en mars.
 */
export function monthlyChanges(
  points: number[],
  end: number,
  year: number,
): { months: Array<number | null>; total: number | null } {
  const months = Array.from({ length: 12 }, (_, m) => {
    const from = Date.UTC(year, m, 1) / DAY + SMOOTHING_LAG
    const to = Math.min(Date.UTC(year, m + 1, 1) / DAY + SMOOTHING_LAG, end)
    if (to - from < 10) return null
    const a = valueAt(points, end, from)
    const b = valueAt(points, end, to)
    return a && b ? b / a - 1 : null
  })
  const known = months.filter((x) => x != null)
  return {
    months,
    total: known.length ? known.reduce((level, x) => level * (1 + x), 1) - 1 : null,
  }
}

/** Tout le marché : moyenne de toutes les séries, chacune à partir de 3 mois après sa sortie. */
export function marketIndex(file: SeriesIndexFile): number[] {
  const weeks = Math.max(...file.sets.map((s) => s.points.length))
  const returns = file.sets.map((s) => {
    const from = s.release ? Date.parse(s.release) / DAY + 91 : 0
    return Array.from({ length: weeks }, (_, i) => {
      const k = i - (weeks - s.points.length)
      return k > 0 && file.end - 7 * (weeks - 1 - i) >= from ? s.points[k] / s.points[k - 1] : null
    })
  })
  return toIndex(blocReturns(returns, 3))
}

/**
 * Une année type : pour chaque mois, la moyenne des années où il est terminé. Certains mois
 * manquent (l'historique commence en février 2024, l'année en cours n'est pas finie) : on sépare
 * donc le niveau de l'année et celui du mois, sinon un mois absent d'une année calme paraîtrait
 * plus fort qu'il ne l'est.
 */
export function averageYear(points: number[], end: number): { months: number[]; total: number } {
  const last = new Date(end * DAY).getUTCFullYear()
  const first = new Date((end - 7 * points.length) * DAY).getUTCFullYear()
  const rows = Array.from({ length: last - first + 1 }, (_, i) => first + i)
    .map((y) =>
      monthlyChanges(points, end, y).months.map((v, m) =>
        Date.UTC(y, m + 1, 1) / DAY + SMOOTHING_LAG <= end ? v : null,
      ),
    )
    .filter((row) => row.some((v) => v != null))
  const mean = (list: Array<number | null>) => {
    const known = list.filter((v) => v != null)
    return known.length ? known.reduce((sum, v) => sum + v, 0) / known.length : 0
  }
  let byMonth = Array.from({ length: 12 }, () => 0)
  let byYear = rows.map(() => 0)
  for (let k = 0; k < 100; k++) {
    byYear = rows.map((row) => mean(row.map((v, m) => (v == null ? null : v - byMonth[m]))))
    byMonth = byMonth.map((_, m) =>
      mean(rows.map((row, i) => (row[m] == null ? null : row[m] - byYear[i]))),
    )
    const shift = mean(byMonth)
    byMonth = byMonth.map((v) => v - shift)
  }
  const level = mean(byYear)
  const months = byMonth.map((v) => v + level)
  return { months, total: months.reduce((l, v) => l * (1 + v), 1) - 1 }
}

/**
 * Parcours habituel d'une série après sa sortie : variation médiane de chacun des 12 premiers
 * mois. Une série plus ancienne que l'historique compte pour les mois qu'on connaît.
 */
export function releasePath(
  file: SeriesIndexFile,
  japanese: boolean,
): { months: number[]; sets: number } {
  const western = new Set(ERAS.flatMap((e) => e.blocs))
  const sets = file.sets.filter(
    (s) => s.release && (japanese ? s.language === 'ja' : western.has(s.bloc)),
  )
  const samples = Array.from({ length: 12 }, (_, m) =>
    sets.flatMap((s) => {
      const from = Date.parse(s.release!) / DAY + SMOOTHING_LAG + m * MONTH
      const a = valueAt(s.points, file.end, from)
      const b = valueAt(s.points, file.end, from + MONTH)
      return a && b ? [b / a - 1] : []
    }),
  )
  // Un mois avec trop peu de séries (souvent le tout premier) ne dit rien : NaN, case vide.
  return {
    months: samples.map((v) => (v.length >= 8 ? (median(v) ?? NaN) : NaN)),
    sets: Math.max(...samples.map((v) => v.length)),
  }
}
const MONTH = 30.44
