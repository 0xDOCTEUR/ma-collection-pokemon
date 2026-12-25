/**
 * Aide à l'achat et à la vente : moment du marché (historique de prix) et potentiel
 * de la carte (rareté, taux de drop estimé, réimpressions, popularité, population PSA).
 * Ce sont des indices, pas des prédictions.
 */
import type { PriceHistoryPoint } from '../types'

export type TimingVerdict = 'buy' | 'wait' | 'sell' | 'neutral' | 'unknown'
export type PotentialVerdict = 'strong' | 'medium' | 'weak'

export interface TimingSignal {
  verdict: TimingVerdict
  label: string
  reasons: string[]
}

export interface PotentialSignal {
  verdict: PotentialVerdict
  label: string
  reasons: string[]
  /** « 1 booster sur ~N » pour cette carte précise, si le taux de la rareté est connu. */
  packsPerCard: number | null
}

const DAY = 86_400_000

function valueAt(points: PriceHistoryPoint[], daysAgo: number, now: number): number | null {
  const target = now - daysAgo * DAY
  let best: PriceHistoryPoint | null = null
  let bestGap = Infinity
  for (const p of points) {
    const gap = Math.abs(Date.parse(p.date) - target)
    if (gap < bestGap) {
      best = p
      bestGap = gap
    }
  }
  // Point trop loin de la date voulue : pas de comparaison.
  return best && bestGap <= 21 * DAY ? best.value : null
}

const pct = (v: number) =>
  `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100)).toLocaleString('fr-FR')} %`

/** Nombre de mois (récents) pendant lesquels le prix reste à ±12 % du prix actuel. */
function stableMonths(points: PriceHistoryPoint[], current: number, now: number): number {
  let months = 0
  for (let m = 1; m <= 24; m++) {
    const window = points.filter((p) => {
      const t = Date.parse(p.date)
      return t <= now - (m - 1) * 30 * DAY && t > now - m * 30 * DAY
    })
    if (window.length === 0) break
    if (window.some((p) => Math.abs(p.value / current - 1) > 0.12)) break
    months = m
  }
  return months
}

export function timingSignal(
  rawPoints: PriceHistoryPoint[],
  opts: {
    now?: number
    releaseDate?: string | null
    /** Annonce la moins chère et prix réellement vendu (même état), si connus. */
    askEur?: number | null
    soldEur?: number | null
  } = {},
): TimingSignal {
  const now = opts.now ?? Date.now()
  const points = rawPoints
    .filter((p) => Number.isFinite(p.value) && p.value > 0)
    .sort((a, b) => a.date.localeCompare(b.date))
  const spanDays =
    points.length > 1
      ? (Date.parse(points[points.length - 1].date) - Date.parse(points[0].date)) / DAY
      : 0
  if (points.length < 6 || spanDays < 80) {
    return { verdict: 'unknown', label: 'Pas assez d’historique', reasons: [] }
  }
  const current = points[points.length - 1].value
  const record = Math.max(...points.map((p) => p.value))
  const fromRecord = current / record - 1
  const v1 = valueAt(points, 30, now)
  const v3 = valueAt(points, 90, now)
  const ch1 = v1 ? current / v1 - 1 : null
  const ch3 = v3 ? current / v3 - 1 : null
  const flat = stableMonths(points, current, now)

  const ageMonths = opts.releaseDate ? (now - Date.parse(opts.releaseDate)) / (30 * DAY) : null
  const young = ageMonths != null && ageMonths >= 0 && ageMonths < 6
  const youngReason = young
    ? `Série sortie il y a ${Math.max(1, Math.round(ageMonths!))} mois : la baisse après la sortie dure souvent 6 à 12 mois`
    : null
  const gap =
    opts.askEur && opts.soldEur && opts.soldEur > 0 ? opts.askEur / opts.soldEur - 1 : null
  const gapReason =
    gap != null && gap >= 0.3
      ? `Les annonces sont ${pct(gap)} au-dessus des ventes réelles`
      : gap != null && gap <= 0.1
        ? 'Annonces proches des ventes réelles'
        : null

  const falling = (ch1 != null && ch1 <= -0.08) || (ch3 != null && ch3 <= -0.2)
  if (falling) {
    return {
      verdict: 'wait',
      label: 'Attendre',
      reasons: [
        ch3 != null ? `En baisse : ${pct(ch3)} sur 3 mois` : `En baisse : ${pct(ch1!)} sur 1 mois`,
        'Pas encore de plancher',
        youngReason ?? gapReason,
      ].filter(Boolean) as string[],
    }
  }
  if (fromRecord <= -0.25 && flat >= 3) {
    return {
      verdict: young ? 'wait' : 'buy',
      label: young ? 'Bientôt' : 'Zone d’achat',
      reasons: [
        `${pct(fromRecord)} sous son record`,
        `Prix stable depuis ${flat} mois`,
        youngReason ?? gapReason,
      ].filter(Boolean) as string[],
    }
  }
  if (fromRecord >= -0.1 && ch3 != null && ch3 >= 0.25) {
    return {
      verdict: 'sell',
      label: 'Zone de vente',
      reasons: ['Proche de son record', `${pct(ch3)} en 3 mois`, gapReason].filter(
        Boolean,
      ) as string[],
    }
  }
  if (fromRecord <= -0.25 && ch1 != null && ch1 >= 0.08) {
    return {
      verdict: 'neutral',
      label: 'Reprise',
      reasons: [
        `${pct(fromRecord)} sous son record`,
        `Remonte : ${pct(ch1)} sur 1 mois`,
        youngReason ?? gapReason,
      ].filter(Boolean) as string[],
    }
  }
  return {
    verdict: young ? 'wait' : 'neutral',
    label: young ? 'Attendre' : 'Pas de signal net',
    reasons: [
      fromRecord <= -0.05 ? `${pct(fromRecord)} sous son record` : 'Au niveau de son record',
      ch3 != null ? `${pct(ch3)} sur 3 mois` : null,
      youngReason ?? gapReason,
    ].filter(Boolean) as string[],
  }
}

/**
 * Taux de tirage par booster (une carte de cette rareté, n'importe laquelle), estimations
 * communautaires pour les séries Écarlate et Violet / Méga-Évolution.
 */
const PACKS_PER_RARITY: Array<[RegExp, number]> = [
  [/m[ée]ga hyper|mega hyper/i, 1000],
  [/sp[ée]ciale? (rare|illustration)|special illustration|illustration sp[ée]ciale/i, 86],
  [/hyper rare|gold/i, 137],
  [/^illustration rare$/i, 13],
  [/ultra rare/i, 15],
  [/double rare/i, 5],
  [/ace spec/i, 20],
]

export function packsPerRarity(rarity: string): number | null {
  for (const [re, n] of PACKS_PER_RARITY) if (re.test(rarity.trim())) return n
  return null
}

const TOP_RARITY =
  /sp[ée]ciale|special|hyper|gold|rgb|futuristic|secret|shiny|brillant|alternate|alt art/i
const LOW_RARITY = /^(commune?|peu commune|common|uncommon|rare|holo rare|rare holo)$/i
const MID_RARITY = /illustration rare|ultra rare|full art|double rare|ex|gx|v(max|star)?$/i

/** Têtes d'affiche : la demande ne faiblit pas d'une génération à l'autre. */
const STAR_POKEMON =
  /\b(dracaufeu|charizard|pikachu|mew|mewtwo|lugia|ho-oh|rayquaza|ectoplasma|gengar|[ée]voli|eevee|noctali|umbreon|mentali|espeon|pyroli|aquali|voltali|phyllali|givrali|nymphali|sylveon|leafeon|glaceon|vaporeon|jolteon|flareon|tortank|blastoise|florizarre|venusaur|lucario|dracolosse|dragonite|tyranocif|tyranitar|gardevoir|carchacrok|garchomp|ronflex|snorlax|evoli)\b/i

/** Séries spéciales souvent réimprimées ou vendues en nombreux coffrets. */
const REPRINTED_SETS = new Set([
  'sv03.5',
  'sv3pt5',
  'sv8pt5',
  'sv08.5',
  'sv4pt5',
  'sv04.5',
  'swsh12pt5',
  'swsh12.5',
  'swsh45',
  'swsh4.5',
  'sm115',
  'cel25',
  'pgo',
  'me2pt5',
  'me02.5',
  '30th',
  '30th-c',
  'me55',
  'me55c',
])

export function potentialSignal(input: {
  name: string
  rarity: string
  setId: string
  releaseDate?: string | null
  /** Nombre de cartes de cette rareté dans la série. */
  sameRarityCount?: number
  psa10Pop?: number | null
  now?: number
}): PotentialSignal {
  const now = input.now ?? Date.now()
  const scored: Array<[number, string]> = []
  const rarity = input.rarity.trim()

  if (STAR_POKEMON.test(input.name)) scored.push([2, 'Pokémon très demandé'])
  if (TOP_RARITY.test(rarity)) scored.push([2, `Rareté haute (${rarity})`])
  else if (LOW_RARITY.test(rarity)) scored.push([-2, 'Rareté courante : beaucoup d’exemplaires'])
  else if (MID_RARITY.test(rarity)) scored.push([0, `Rareté moyenne (${rarity})`])

  if (REPRINTED_SETS.has(input.setId)) {
    scored.push([-1, 'Série spéciale souvent réimprimée : l’offre reste abondante'])
  }
  const ageMonths = input.releaseDate ? (now - Date.parse(input.releaseDate)) / (30 * DAY) : null
  if (ageMonths != null && ageMonths >= 0) {
    if (ageMonths < 12)
      scored.push([-1, 'Série encore imprimée : de nouveaux exemplaires arrivent'])
    else if (ageMonths >= 24) scored.push([1, 'Série qui n’est plus imprimée'])
  }
  if (input.psa10Pop != null) {
    if (input.psa10Pop < 300)
      scored.push([1, `Peu de PSA 10 (${input.psa10Pop.toLocaleString('fr-FR')})`])
    else if (input.psa10Pop > 5000)
      scored.push([-1, `Beaucoup de PSA 10 (${input.psa10Pop.toLocaleString('fr-FR')})`])
  }

  const perRarity = packsPerRarity(rarity)
  const packsPerCard =
    perRarity && input.sameRarityCount && input.sameRarityCount > 0
      ? Math.round(perRarity * input.sameRarityCount)
      : null

  const score = scored.reduce((sum, [s]) => sum + s, 0)
  const verdict: PotentialVerdict = score >= 3 ? 'strong' : score >= 1 ? 'medium' : 'weak'
  const reasons = scored
    .filter(([s]) => s !== 0 || scored.length === 1)
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    .map(([, r]) => r)
    .slice(0, 3)
  return {
    verdict,
    label:
      verdict === 'strong'
        ? 'Bon potentiel'
        : verdict === 'medium'
          ? 'Potentiel moyen'
          : 'Potentiel faible',
    reasons,
    packsPerCard,
  }
}
