/**
 * Moteur de l'onglet « Opportunités ». Le calcul de nuit, le test historique
 * (scripts/backtest-opportunities.mjs) et la fiche utilisent ce même fichier.
 *
 * La tendance se lit sur les prix américains (seul historique long et gratuit), mais chaque
 * règle est jugée sur ce qui s'est passé ensuite dans les ventes eBay France
 * (scripts/backtest-france.mjs). Avant de changer un seuil, relancer les deux tests et comparer.
 */
export const MODEL_VERSION = '2026-12-26a'

export const RULES = {
  /** En dessous, les frais (envoi, commission) mangent tout. */
  minEur: 20,
  minHistoryDays: 180,
  /** Un prix plus vieux que ça ne compte plus. */
  staleDays: 21,
  /** Activité : prix différents sur les 9 derniers relevés hebdomadaires. */
  minActivity: 6,
  /** Hausse saine sur 3 mois. */
  riseMin: 0.05,
  riseMax: 0.25,
  /** Au-delà en 6 mois, le gros de la hausse est déjà passé. */
  maxRise6: 0.5,
  maxSpread: 0.12,
  /** Prix très agité sans flambée. */
  jumpySpread: 0.2,
  /** Flambée. */
  heatRise: 0.5,
  /** Un sommet ou un creux ne compte que si le prix s'est retourné de 25 %, 4 semaines de suite. */
  swing: 0.25,
  swingHoldDays: 28,
  /** Le Pokémon monte aussi sur ses autres cartes. */
  speciesRise: 0.05,
  speciesMinCards: 4,
  /** Trois mois après la sortie, presque toutes les cartes rares baissent encore. */
  freshYears: 0.25,
  /** Pas de « bon moment » avant six mois. */
  minAgeYears: 0.5,
} as const

/** Frais supposés pour un particulier, modifiables ici. */
export const COSTS = { saleFee: 0.08, shippingEur: 4 } as const

export type Regime =
  'nodata' | 'quiet' | 'fresh' | 'jumpy' | 'heat' | 'healthy' | 'late' | 'fall' | 'flat' | 'other'
export type OppVerdict = 'buy' | 'watch' | 'wait' | 'avoid' | 'none'

export interface Metrics {
  /** Prix lissé du dernier mois et dernier prix connu, en euros. */
  price: number
  last: number
  historyDays: number
  ch1: number | null
  ch3: number | null
  ch6: number | null
  fromRecord: number
  spread: number
  activity: number
  /** Le prix dépasse son dernier sommet confirmé. */
  pastPeak: boolean
}

export interface Context {
  /** Hausse médiane sur 3 mois des autres cartes du même Pokémon. */
  speciesRise: number | null
  speciesCards: number
  ageYears: number | null
  japanese: boolean
}

function median(values: number[]): number | null {
  if (!values.length) return null
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}
export { median }

/** Dernier prix connu à une date, null s'il est trop vieux. Points triés par jour. */
export function priceAt(points: Array<[number, number]>, day: number): number | null {
  let lo = 0
  let hi = points.length - 1
  let best = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (points[mid][0] <= day) {
      best = mid
      lo = mid + 1
    } else hi = mid - 1
  }
  if (best < 0 || day - points[best][0] > RULES.staleDays) return null
  return points[best][1]
}

/**
 * Indicateurs d'une carte à une date, sans rien regarder après cette date.
 * L'historique ancien est hebdomadaire et le récent quotidien : on relit tout au pas d'une
 * semaine, sinon une carte paraîtrait plus active simplement parce que ses relevés sont récents.
 */
export function computeMetrics(points: Array<[number, number]>, today: number): Metrics | null {
  if (!points.length || points[0][0] > today) return null
  const last = priceAt(points, today)
  if (last == null) return null
  const week = (k: number) => priceAt(points, today - 7 * k)
  const span = (from: number, to: number) => {
    const out: number[] = []
    for (let k = from; k <= to; k++) {
      const v = week(k)
      if (v != null) out.push(v)
    }
    return out
  }
  const price = median(span(0, 4))
  if (price == null) return null
  const p1 = median(span(5, 8))
  const p3 = median(span(11, 15))
  const p6 = median(span(24, 28))
  const historyDays = today - points[0][0]
  let record = price
  for (let k = 5; k * 7 < historyDays; k += 4) {
    const m = median(span(k, k + 3))
    if (m != null) record = Math.max(record, m)
  }
  const quarter = span(0, 12)
  return {
    price,
    last,
    historyDays,
    ch1: p1 ? price / p1 - 1 : null,
    ch3: p3 ? price / p3 - 1 : null,
    ch6: p6 ? price / p6 - 1 : null,
    fromRecord: price / record - 1,
    spread: quarter.reduce((sum, v) => sum + Math.abs(v / price - 1), 0) / quarter.length,
    activity: new Set(span(0, 8).map((v) => Math.round(v * 100))).size,
    pastPeak: isPastPeak(points, today),
  }
}

type Point = [day: number, price: number]

/**
 * Dernier sommet confirmé, précédé d'un vrai creux. Prix lissés sur 4 semaines, écarts en
 * logarithme : +33 % et −25 % sont le même mouvement.
 */
export function lastPeak(points: Point[], today: number): { peak: number; now: number } | null {
  if (!points.length) return null
  const weeks: Point[] = []
  for (let d = points[0][0] + 21; d <= today; d += 7) {
    const v = [0, 7, 14, 21].map((k) => priceAt(points, d - k)).filter((x) => x != null)
    if (v.length >= 3) weeks.push([d, median(v)!])
  }
  if (weeks.length < 20 || today - weeks.at(-1)![0] > 10) return null
  const turn = -Math.log(1 - RULES.swing)
  const gap = (a: number, b: number) => Math.log(a / b)
  let up: boolean | null = null
  let low = weeks[0]
  let high = weeks[0]
  /** Point le plus haut (ou le plus bas) du mouvement en cours. */
  let extreme = weeks[0]
  let turnedAt: number | null = null
  let sawLow = false
  let peak: number | null = null
  for (const w of weeks) {
    if (up == null) {
      if (w[1] < low[1]) low = w
      if (w[1] > high[1]) high = w
      if (gap(w[1], low[1]) >= turn && w[0] - low[0] >= 30) {
        up = true
        sawLow = true
        extreme = w
      } else if (gap(high[1], w[1]) >= turn && w[0] - high[0] >= 30) {
        up = false
        extreme = w
      }
      continue
    }
    const further = up ? w[1] >= extreme[1] : w[1] <= extreme[1]
    const reversal = up ? gap(extreme[1], w[1]) : gap(w[1], extreme[1])
    if (further) extreme = w
    if (further || reversal < turn) {
      turnedAt = null
      continue
    }
    turnedAt ??= w[0]
    if (w[0] - turnedAt < RULES.swingHoldDays) continue
    // Retournement confirmé : l'extrême devient un sommet ou un creux.
    const from = extreme[0]
    if (up) {
      if (sawLow) peak = extreme[1]
    } else sawLow = true
    up = !up
    extreme = w
    for (const y of weeks) {
      if (y[0] <= from || y[0] > w[0]) continue
      if (up ? y[1] > extreme[1] : y[1] < extreme[1]) extreme = y
    }
    turnedAt = null
  }
  return peak == null ? null : { peak, now: weeks.at(-1)![1] }
}

function isPastPeak(points: Point[], today: number): boolean {
  const p = lastPeak(points, today)
  return p != null && p.now > p.peak
}

/**
 * Moment de vendre, et donc de ne pas acheter : la carte a flambé ET dépasse son ancien sommet.
 * La flambée seule ne suffit pas : dans les deux tests, ces cartes suivent à peu près le marché.
 */
export function isSellSignal(m: Pick<Metrics, 'ch3' | 'pastPeak'>, regime: Regime): boolean {
  return regime === 'heat' && m.ch3 != null && m.ch3 >= RULES.heatRise && m.pastPeak
}

export function regimeOf(m: Metrics): Regime {
  if (m.historyDays < RULES.minHistoryDays || m.ch3 == null || m.ch1 == null) return 'nodata'
  if (m.ch3 >= RULES.heatRise) return 'heat'
  if (m.spread >= RULES.jumpySpread) return 'jumpy'
  if (m.activity < RULES.minActivity) return 'quiet'
  if (m.ch3 >= RULES.riseMin && m.ch3 < RULES.riseMax && m.spread < RULES.maxSpread)
    // Hausse encore en cours et pas déjà faite : sinon, ces cartes ne battent plus le marché.
    return m.ch1 >= 0 && (m.ch6 == null || m.ch6 < RULES.maxRise6) ? 'healthy' : 'late'
  if (m.ch3 <= -0.1 && m.ch1 < 0) return 'fall'
  if (Math.abs(m.ch3) < RULES.riseMin && m.spread < 0.05) return 'flat'
  return 'other'
}

/** Verdict à partir du seul historique de prix. */
export function verdictOf(m: Metrics, c: Context): { verdict: OppVerdict; regime: Regime } {
  // Avant tout le reste : une série toute récente n'a pas encore d'historique à juger.
  if (c.ageYears != null && c.ageYears < RULES.freshYears)
    return { verdict: m.last < RULES.minEur ? 'none' : 'avoid', regime: 'fresh' }
  const regime = regimeOf(m)
  if (regime === 'nodata' || m.last < RULES.minEur) return { verdict: 'none', regime }
  // Une flambée seule ou un prix agité ne suffisent pas : en France, la suite est la même
  // que pour les autres cartes.
  if (isSellSignal(m, regime)) return { verdict: 'avoid', regime }
  if (regime !== 'healthy') return { verdict: 'wait', regime }
  const confirmed =
    c.speciesRise != null &&
    c.speciesCards >= RULES.speciesMinCards &&
    c.speciesRise >= RULES.speciesRise &&
    c.ageYears != null &&
    c.ageYears >= RULES.minAgeYears &&
    !c.japanese
  return { verdict: confirmed ? 'buy' : 'watch', regime }
}

/**
 * Hausse médiane des AUTRES cartes du même Pokémon (la carte elle-même est exclue).
 * Entrée : une ligne par carte suivie à la même date.
 */
export function speciesContext(
  rows: Array<{ species: string | null; ch3: number | null }>,
): Array<{ rise: number | null; cards: number }> {
  const groups = new Map<string, number[]>()
  rows.forEach((r, i) => {
    if (!r.species || r.ch3 == null) return
    const g = groups.get(r.species)
    if (g) g.push(i)
    else groups.set(r.species, [i])
  })
  return rows.map((r, i) => {
    const others = (r.species ? (groups.get(r.species) ?? []) : []).filter((j) => j !== i)
    return {
      rise: others.length >= RULES.speciesMinCards ? median(others.map((j) => rows[j].ch3!)) : null,
      cards: others.length,
    }
  })
}

/**
 * Prix européen d'une carte : ventes conclues sur eBay France quand il y en a assez, sinon
 * cote Cardmarket.
 */
export interface EuQuote {
  value: number
  source: 'sales' | 'cardmarket'
  /** Nombre de ventes conclues derrière la valeur, et période. */
  sales?: number
  days?: number
}

export const MIN_SALES = 5

export function pickEuQuote(
  cardmarket: number | null | undefined,
  sales?: { value: number; count: number; days: number } | null,
): EuQuote | null {
  if (sales && sales.value > 0 && sales.count >= MIN_SALES)
    return { value: sales.value, source: 'sales', sales: sales.count, days: sales.days }
  if (cardmarket && cardmarket > 0) return { value: cardmarket, source: 'cardmarket' }
  return null
}

/** Prix d'achat auquel on rentre dans ses frais même si la cote ne bouge plus. */
export function breakEvenPrice(eu: number): number {
  return Math.max(0, eu * (1 - COSTS.saleFee) - COSTS.shippingEur)
}

/** Hausse nécessaire pour rentrer dans ses frais en achetant au prix de la cote. */
export function riseNeeded(eu: number): number {
  return (eu + COSTS.shippingEur) / (1 - COSTS.saleFee) / eu - 1
}

export type Grade = 'A' | 'B' | 'C'
export interface FinalVerdict {
  verdict: OppVerdict
  /** A : ventes européennes conclues. B : cote européenne. C : prix américain seulement. */
  grade: Grade
  /** Raison d'une rétrogradation, s'il y en a une. */
  note: string | null
  /** Prix européen et américain incompatibles. */
  conflict: boolean
}

/** Croise le verdict américain avec le prix européen : pas d'achat conseillé sans lui. */
export function finalVerdict(verdict: OppVerdict, usEur: number, eu: EuQuote | null): FinalVerdict {
  const grade: Grade = !eu ? 'C' : eu.source === 'sales' ? 'A' : 'B'
  if (eu && (eu.value > usEur * 2 || eu.value < usEur / 2)) {
    // Écart trop grand pour être un écart de marché : sans doute deux versions différentes.
    return {
      verdict: verdict === 'avoid' ? 'avoid' : 'none',
      grade: 'C',
      note: 'Prix européen et américain trop éloignés : version à vérifier',
      conflict: true,
    }
  }
  if (verdict === 'buy' && !eu)
    return { verdict: 'watch', grade, note: 'Pas de prix européen pour confirmer', conflict: false }
  if (verdict === 'buy' && eu && eu.value < RULES.minEur)
    return {
      verdict: 'watch',
      grade,
      note: `Moins de ${RULES.minEur} € en Europe : les frais mangent le gain`,
      conflict: false,
    }
  return { verdict, grade, note: null, conflict: false }
}

const pct = (v: number) =>
  `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100)).toLocaleString('fr-FR')} %`

export function reasonsFor(
  regime: Regime,
  m: Pick<Metrics, 'ch1' | 'ch3' | 'ch6' | 'fromRecord' | 'spread' | 'pastPeak'>,
  c: Context,
): string[] {
  const out: string[] = []
  if (regime === 'fresh') return ['Série sortie il y a moins de 3 mois : la baisse suit souvent']
  if (regime === 'jumpy') return ['Prix très agité ces 3 derniers mois']
  if (regime === 'heat') {
    out.push(`Flambée : ${pct(m.ch3!)} en 3 mois (prix US)`)
    if (isSellSignal(m, regime)) out.push('Au-dessus de son ancien sommet')
    if (m.ch1 != null && m.ch1 < 0) out.push(`Commence à redescendre : ${pct(m.ch1)} sur 1 mois`)
    return out
  }
  if (regime === 'healthy') {
    out.push(`Hausse régulière : ${pct(m.ch3!)} en 3 mois (prix US)`)
    if (c.speciesRise != null)
      out.push(`Autres cartes de ce Pokémon : ${pct(c.speciesRise)} (${c.speciesCards} cartes)`)
    else out.push('Pas assez d’autres cartes de ce Pokémon pour confirmer')
    if (c.japanese) out.push('Signal non prouvé sur les cartes japonaises')
    else if (c.ageYears == null || c.ageYears < RULES.minAgeYears)
      out.push('Série de moins de 6 mois : signal non prouvé')
    return out
  }
  if (regime === 'late') {
    if (m.ch6 != null && m.ch6 >= RULES.maxRise6)
      out.push(`Déjà ${pct(m.ch6)} en 6 mois : le gros de la hausse est passé`)
    if (m.ch1 != null && m.ch1 < 0) out.push(`Redescend : ${pct(m.ch1)} sur 1 mois`)
    return out.length ? out : ['Pas de signal net']
  }
  if (regime === 'quiet') return ['Prix presque figé : trop peu d’activité pour juger']
  if (regime === 'fall') return [`Baisse en cours : ${pct(m.ch3!)} en 3 mois (prix US)`]
  if (regime === 'flat')
    return ['Prix plat : dans le passé, ces cartes ont moins monté que les autres']
  if (regime === 'nodata') return ['Moins de 6 mois d’historique']
  return [
    m.ch3 != null ? `${pct(m.ch3)} en 3 mois (prix US)` : 'Pas de tendance claire',
    'Pas de signal net',
  ]
}
