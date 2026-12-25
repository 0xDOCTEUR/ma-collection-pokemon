/**
 * Aide à l'achat et à la vente : moment du marché (historique de prix) et potentiel
 * de la carte (rareté, taux de drop estimé, réimpressions, popularité, population PSA).
 * Ce sont des indices, pas des prédictions.
 */
import type { PriceHistoryPoint } from '../types'

export type TimingVerdict = 'buy' | 'wait' | 'sell' | 'unknown'
export type PotentialVerdict = 'strong' | 'medium' | 'weak'
export type Confidence = 'high' | 'medium' | 'low'

export interface TimingSignal {
  verdict: TimingVerdict
  label: string
  reasons: string[]
  confidence: Confidence
  /** Pourquoi la fiabilité est ce qu'elle est. */
  confidenceNote: string
  /** Force du signal (points pour acheter ou pour vendre), pour classer les opportunités. */
  strength: number
}

export interface PotentialSignal {
  verdict: PotentialVerdict
  label: string
  reasons: string[]
  /** « 1 booster sur ~N » pour cette carte précise, si le taux de la rareté est connu. */
  packsPerCard: number | null
  /** Taux relevés pour cette série (sinon moyenne des séries récentes). */
  packsMeasured: boolean
}

const DAY = 86_400_000

const pct = (v: number) =>
  `${v >= 0 ? '+' : '−'}${Math.abs(Math.round(v * 100)).toLocaleString('fr-FR')} %`

const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length
const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Prix sur une fenêtre de jours (médiane : un relevé aberrant ne fausse pas le signal). */
function windowValues(
  points: PriceHistoryPoint[],
  fromDaysAgo: number,
  toDaysAgo: number,
  now: number,
) {
  return points
    .filter((p) => {
      const t = Date.parse(p.date)
      return t > now - fromDaysAgo * DAY && t <= now - toDaysAgo * DAY
    })
    .map((p) => p.value)
}

/**
 * Moment du marché : toujours Acheter, Attendre ou Vendre, avec une fiabilité.
 * Les prix sont lissés (médianes par mois) pour ne pas réagir à une seule vente.
 */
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
  const first = points.length ? Date.parse(points[0].date) : now
  const last = points.length ? Date.parse(points[points.length - 1].date) : 0
  const spanDays = (last - first) / DAY
  if (points.length < 6 || spanDays < 80) {
    return {
      verdict: 'unknown',
      label: 'Pas assez d’historique',
      reasons: ['Il faut au moins 3 mois de prix pour juger'],
      confidence: 'low',
      confidenceNote: `${points.length} relevé${points.length > 1 ? 's' : ''} seulement`,
      strength: 0,
    }
  }

  // Médianes : dernier mois, mois précédent, il y a 3 mois, et sur l'année.
  const m0v = windowValues(points, 30, 0, now)
  const m1v = windowValues(points, 60, 30, now)
  const m3v = windowValues(points, 120, 75, now)
  const yearV = windowValues(points, 365, 0, now)
  const p0 = m0v.length ? median(m0v) : points[points.length - 1].value
  const p1 = m1v.length ? median(m1v) : null
  const p3 = m3v.length ? median(m3v) : null
  const ch1 = p1 ? p0 / p1 - 1 : null
  const ch3 = p3 ? p0 / p3 - 1 : null
  // Record lissé (médiane mensuelle la plus haute), pas un pic d'une vente.
  let record = p0
  for (let m = 0; m * 30 < spanDays; m++) {
    const v = windowValues(points, (m + 1) * 30, m * 30, now)
    if (v.length) record = Math.max(record, median(v))
  }
  const fromRecord = p0 / record - 1
  const yMin = Math.min(...yearV)
  const yMax = Math.max(...yearV)
  const pos = yMax > yMin ? (p0 - yMin) / (yMax - yMin) : 0.5
  // Prix habituel : médiane des 2 dernières années. Un record peut n'être qu'un pic passager :
  // on n'achète que sous ce prix habituel, pas seulement sous le record.
  const usualV = spanDays >= 365 ? windowValues(points, 730, 0, now) : []
  const usual = usualV.length >= 8 ? median(usualV) : null
  const vsUsual = usual ? p0 / usual - 1 : null
  // Stabilité : écart moyen au prix actuel sur les 3 derniers mois.
  const last3 = windowValues(points, 90, 0, now)
  const spread = last3.length ? mean(last3.map((v) => Math.abs(v / p0 - 1))) : 1
  const stable = last3.length >= 4 && spread < 0.08 && (ch3 == null || Math.abs(ch3) < 0.12)

  const ageMonths = opts.releaseDate ? (now - Date.parse(opts.releaseDate)) / (30 * DAY) : null
  const young = ageMonths != null && ageMonths >= 0 && ageMonths < 6
  const gap =
    opts.askEur && opts.soldEur && opts.soldEur > 0 ? opts.askEur / opts.soldEur - 1 : null

  // Liquidité : un prix qui ne bouge jamais peut vouloir dire « personne n'achète ».
  // Peu de prix différents sur 2 mois = peu de ventes : le calme n'y prouve pas un plancher.
  const distinct2m = new Set(windowValues(points, 60, 0, now).map((v) => Math.round(v * 100))).size
  const illiquid = distinct2m < 4
  // Baisse longue : sur un an, il faut 6 mois de calme (pas 3) avant de parler de plancher.
  const y1v = windowValues(points, 395, 335, now)
  const ch12 = y1v.length ? p0 / median(y1v) - 1 : null
  const last6 = windowValues(points, 180, 0, now)
  const spread6 = last6.length ? mean(last6.map((v) => Math.abs(v / p0 - 1))) : 1
  const longDecline = ch12 != null && ch12 <= -0.2
  const calmEnough = !longDecline || (last6.length >= 8 && spread6 < 0.1)

  const falling = (ch1 != null && ch1 <= -0.05) || (ch3 != null && ch3 <= -0.12)
  const rising = (ch1 != null && ch1 >= 0.05) || (ch3 != null && ch3 >= 0.12)

  // Points pour acheter / pour vendre ; une baisse en cours bloque l'achat.
  let buy = 0
  let sell = 0
  const why: Array<[number, string]> = []
  if (vsUsual != null && vsUsual <= -0.1) {
    buy += 1
    why.push([1.2, `${pct(vsUsual)} sous son prix habituel (2 ans)`])
  }
  if (fromRecord <= -0.3) {
    buy += 1
    why.push([1, `${pct(fromRecord)} sous son record`])
  }
  if (pos <= 0.3) {
    buy += 1
    why.push([1, 'Dans le bas de sa fourchette de l’année'])
  }
  if (stable) {
    buy += 1.5
    why.push([1.5, 'Prix stable depuis 3 mois : plancher probable'])
  }
  if (!falling && rising && fromRecord <= -0.25) {
    buy += 1
    why.push([1, `Repart à la hausse : ${pct((ch1 ?? ch3)!)}`])
  }
  if (fromRecord >= -0.08 && rising) {
    sell += 2
    why.push([2, 'Au niveau de son record après une hausse'])
  }
  if (pos >= 0.85 && ch3 != null && ch3 >= 0.2) {
    sell += 1.5
    why.push([1.5, `${pct(ch3)} en 3 mois, haut de sa fourchette`])
  }
  if (gap != null && gap >= 0.3) {
    buy -= 0.5
    why.push([0.5, `Annonces ${pct(gap)} au-dessus des ventes réelles`])
  } else if (gap != null && gap <= 0.1) {
    why.push([0.3, 'Annonces proches des ventes réelles'])
  }

  let verdict: TimingVerdict
  const reasons: string[] = []
  if (falling) {
    verdict = 'wait'
    reasons.push(
      ch1 != null && ch1 <= -0.05
        ? `Baisse en cours : ${pct(ch1)} sur 1 mois`
        : `Baisse en cours : ${pct(ch3!)} sur 3 mois`,
      'Attendre qu’elle se stabilise (plancher)',
    )
  } else if (young && sell < 2) {
    verdict = 'wait'
    reasons.push(
      `Série sortie il y a ${Math.max(1, Math.round(ageMonths!))} mois : la baisse après la sortie dure souvent 6 à 12 mois`,
    )
  } else if (sell >= 2 && sell > buy) {
    verdict = 'sell'
  } else if (buy >= 2.5 && illiquid) {
    verdict = 'wait'
    reasons.push('Très peu de ventes : un prix calme n’y prouve pas un plancher')
  } else if (buy >= 2.5 && !calmEnough) {
    verdict = 'wait'
    reasons.push(
      `Baisse longue (${pct(ch12!)} sur 1 an) : attendre 6 mois de calme avant d’acheter`,
    )
  } else if (buy >= 2.5 && vsUsual != null && vsUsual > -0.1) {
    // Bas par rapport au record mais pas moins cher que d'habitude : pas une affaire.
    verdict = 'wait'
    reasons.push(
      `Au niveau de son prix habituel sur 2 ans (${pct(vsUsual)}) : pas une affaire`,
      fromRecord <= -0.25 ? 'Son record était un pic passager' : 'Pas d’avantage net à acheter',
    )
  } else if (buy >= 2.5) {
    verdict = 'buy'
  } else {
    verdict = 'wait'
    reasons.push('Pas d’avantage net à acheter maintenant')
  }
  for (const [, r] of why.sort((a, b) => b[0] - a[0])) {
    if (reasons.length >= 3) break
    if (!reasons.includes(r)) reasons.push(r)
  }

  // Fiabilité : profondeur de l'historique, fraîcheur, densité des relevés, agitation du prix.
  const staleDays = (now - last) / DAY
  const perMonth = points.length / Math.max(1, spanDays / 30)
  let score = 0
  if (spanDays >= 365) score += 2
  else if (spanDays >= 180) score += 1
  if (staleDays <= 14) score += 1
  if (perMonth >= 0.9) score += 1
  if (spread >= 0.2) score -= 1
  if (illiquid) score -= 2
  const confidence: Confidence = score >= 4 ? 'high' : score >= 2 ? 'medium' : 'low'
  const notes = [
    `${Math.round(spanDays / 30)} mois de prix`,
    staleDays > 14 ? `dernier relevé il y a ${Math.round(staleDays)} jours` : null,
    perMonth < 0.9 ? 'peu de relevés' : null,
    spread >= 0.2 ? 'prix très agité' : null,
    illiquid ? 'très peu de ventes' : null,
  ].filter(Boolean)

  return {
    verdict,
    label: verdict === 'buy' ? 'Acheter' : verdict === 'sell' ? 'Vendre' : 'Attendre',
    reasons,
    confidence,
    confidenceNote: notes.join(' · '),
    strength: verdict === 'buy' ? buy : verdict === 'sell' ? sell : 0,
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

/**
 * Taux relevés par série (TCGplayer, plus de 1 500 boosters ouverts) :
 * double rare, ultra rare, illustration rare, illustration spéciale rare, hyper rare.
 */
type Rates = { dr?: number; ur?: number; ir?: number; sir?: number; hr?: number }
const SET_RATES: Record<string, Rates> = {
  // 151
  'sv03.5': { dr: 8, ur: 16, ir: 12, sir: 32, hr: 51 },
  sv3pt5: { dr: 8, ur: 16, ir: 12, sir: 32, hr: 51 },
  // Destinées de Paldea
  'sv04.5': { ur: 15, ir: 14, sir: 58, hr: 62 },
  sv4pt5: { ur: 15, ir: 14, sir: 58, hr: 62 },
  // Rivalités Destinées
  sv10: { dr: 5, ur: 16, ir: 12, sir: 94, hr: 149 },
}

function rateKey(rarity: string): keyof Rates | null {
  const r = rarity.trim()
  if (/sp[ée]ciale? (rare|illustration)|special illustration|illustration sp[ée]ciale/i.test(r))
    return 'sir'
  if (/m[ée]ga hyper|mega hyper/i.test(r)) return null
  if (/hyper rare|gold/i.test(r)) return 'hr'
  if (/^illustration rare$/i.test(r)) return 'ir'
  if (/ultra rare/i.test(r)) return 'ur'
  if (/double rare/i.test(r)) return 'dr'
  return null
}

export function packsPerRarity(rarity: string, setId?: string): number | null {
  const key = rateKey(rarity)
  const measured = setId && key ? SET_RATES[setId]?.[key] : undefined
  if (measured) return measured
  for (const [re, n] of PACKS_PER_RARITY) if (re.test(rarity.trim())) return n
  return null
}

/**
 * Niveau de rareté, que le libellé soit anglais (calcul de nuit) ou français (fiche).
 * Même résultat des deux côtés : la liste et la fiche donnent le même potentiel.
 */
export function rarityTier(label: string): 'top' | 'mid' | 'low' | null {
  const r = label.trim().toLowerCase()
  if (!r || r === 'autre' || r === 'none') return null
  if (
    /sp[ée]cial|hyper|gold|secr[eèé]t|rainbow|arc-en-ciel|shiny|brillant|rgb|futuris|super rare|amazing|magnifique|prism|prisme|[ée]toile|star\b|crystal|cristal|shining|legend|l[ée]gende|black white/.test(
      r,
    )
  )
    return 'top'
  if (
    /illustration rare|art rare|ultra|full art|double rare|triple rare|radiant|radieuse|character|personnage|gallery|galerie|holo (v|vmax|vstar|ex|gx)|rare (v|vmax|vstar|ex|gx|break|ace)|ace (spec|rare)|lv\.?x|niv\.?x/.test(
      r,
    )
  )
    return 'mid'
  if (/^(commune?|common|peu commune|uncommon|rare|rare holo|holo rare|promo)$/.test(r))
    return 'low'
  return null
}

/** Têtes d'affiche : la demande ne faiblit pas d'une génération à l'autre. */
const STAR_POKEMON =
  /\b(dracaufeu|charizard|pikachu|mew|mewtwo|lugia|ho[- ]?oh|rayquaza|ectoplasma|gengar|[ée]voli|eevee|noctali|umbreon|mentali|espeon|pyroli|aquali|voltali|phyllali|givrali|nymphali|sylveon|leafeon|glaceon|vaporeon|jolteon|flareon|tortank|blastoise|florizarre|venusaur|lucario|dracolosse|dragonite|tyranocif|tyranitar|gardevoir|carchacrok|garchomp|ronflex|snorlax|evoli)\b/i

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
  /** Nombre total de cartes notées : « peu de PSA 10 » ne compte que si la carte est beaucoup gradée. */
  psaTotal?: number | null
  now?: number
}): PotentialSignal {
  const now = input.now ?? Date.now()
  const scored: Array<[number, string]> = []
  const rarity = input.rarity.trim()

  if (STAR_POKEMON.test(input.name)) scored.push([2, 'Pokémon très demandé'])
  const tier = rarityTier(rarity)
  if (tier === 'top') scored.push([2, `Rareté haute (${rarity})`])
  else if (tier === 'low') scored.push([-2, 'Rareté courante : beaucoup d’exemplaires'])
  else if (tier === 'mid') scored.push([0, `Rareté moyenne (${rarity})`])

  // Promos (coffrets, boîtes) : tirées en très grand nombre.
  const promo = /^[a-z]+p$/i.test(input.setId) || /promo/i.test(rarity)
  if (promo) scored.push([-1, 'Promo : souvent tirée en très grand nombre (coffrets)'])
  if (REPRINTED_SETS.has(input.setId)) {
    scored.push([-1, 'Série spéciale souvent réimprimée : l’offre reste abondante'])
  }
  const ageMonths = input.releaseDate ? (now - Date.parse(input.releaseDate)) / (30 * DAY) : null
  // Série réimprimée : son âge ne dit pas si l'offre se tarit.
  if (ageMonths != null && ageMonths >= 0 && !REPRINTED_SETS.has(input.setId)) {
    if (ageMonths < 12)
      scored.push([-1, 'Série encore imprimée : de nouveaux exemplaires arrivent'])
    else if (ageMonths >= 24) scored.push([1, 'Série qui n’est plus imprimée'])
  }
  const gradedEnough = input.psaTotal == null || input.psaTotal >= 300
  if (input.psa10Pop != null) {
    if (input.psa10Pop < 300 && gradedEnough)
      scored.push([1, `Peu de PSA 10 (${input.psa10Pop.toLocaleString('fr-FR')})`])
    else if (input.psa10Pop > 5000)
      scored.push([-1, `Beaucoup de PSA 10 (${input.psa10Pop.toLocaleString('fr-FR')})`])
  }

  const perRarity = packsPerRarity(rarity, input.setId)
  const rk = rateKey(rarity)
  const packsMeasured = Boolean(rk && SET_RATES[input.setId]?.[rk])
  const packsPerCard =
    perRarity && input.sameRarityCount && input.sameRarityCount > 0
      ? Math.round(perRarity * input.sameRarityCount)
      : null

  const score = scored.reduce((sum, [s]) => sum + s, 0)
  // « Bon potentiel » exige une vraie demande : Pokémon star ou PSA 10 rares, et une rareté connue.
  // Une rareté haute sur un objet ou un Pokémon secondaire ne suffit pas.
  const demand =
    STAR_POKEMON.test(input.name) ||
    (input.psa10Pop != null &&
      input.psa10Pop < 300 &&
      input.psaTotal != null &&
      input.psaTotal >= 300)
  const verdict: PotentialVerdict =
    score >= 3 && tier != null && demand ? 'strong' : score >= 1 ? 'medium' : 'weak'
  const reasons = scored
    .filter(([s]) => s !== 0 || scored.length === 1)
    .sort((a, b) => Math.abs(b[0]) - Math.abs(a[0]))
    .map(([, r]) => r)
    .slice(0, 4)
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
    packsMeasured,
  }
}

export type FormatVerdict = 'raw' | 'psa10' | 'psa9' | 'grade' | 'unknown'

export interface FormatAdvice {
  verdict: FormatVerdict
  label: string
  reasons: string[]
}

/** Coût d'une gradation PSA, envoi compris (offre de base, PSA Europe). */
export const GRADING_COST_EUR = 35

const euro = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`
const times = (v: number) => `×${(Math.round(v * 10) / 10).toLocaleString('fr-FR')}`

/**
 * Pour investir : la carte brute, gradée (PSA 10 ou 9), ou brute puis à faire grader soi-même.
 * Compare le surcoût des notes au prix brut, le taux de PSA 10 et le coût de gradation.
 */
export function formatAdvice(input: {
  rawEur: number | null
  psa10Eur?: number | null
  psa9Eur?: number | null
  /** Part des cartes notées qui obtiennent 10 (0 à 1). */
  gemRate?: number | null
  psa10Pop?: number | null
}): FormatAdvice {
  const { rawEur: raw, psa10Eur: p10, psa9Eur: p9, gemRate: gem, psa10Pop: pop10 } = input
  if (!raw || raw <= 0 || !p10 || p10 <= 0) {
    return {
      verdict: 'unknown',
      label: 'Pas assez de prix',
      reasons: ['Il manque la cote brute ou la cote PSA 10 pour comparer'],
    }
  }
  const premium = p10 / raw
  const gemText = gem != null ? `${Math.round(gem * 100)} % de PSA 10` : null
  const crowded = pop10 != null && pop10 > 10000
  const crowdedReason = crowded
    ? `Beaucoup de PSA 10 en circulation (${pop10!.toLocaleString('fr-FR')})`
    : null

  if (raw < 20 && p10 - raw - GRADING_COST_EUR < 30) {
    return {
      verdict: 'raw',
      label: 'Brute',
      reasons: [
        `Carte à ${euro(raw)} : la gradation (~${GRADING_COST_EUR} €) coûte plus qu’elle ne rapporte`,
        'Petites cartes : faible potentiel de placement, gradées ou non',
      ],
    }
  }
  // Carte bon marché : une version gradée prend rarement de la valeur, sauf PSA 10 presque au prix brut.
  if (raw < 50 && premium > 2) {
    return {
      verdict: 'raw',
      label: 'Brute',
      reasons: [
        `Sous 50 €, une carte gradée prend rarement de la valeur`,
        `Le PSA 10 coûte ${times(premium)} la brute (${euro(p10)}) : la note se paie sans plus-value`,
        'Faire grader sert surtout à revendre une carte chère',
      ],
    }
  }
  if (premium <= 2.5 && !crowded) {
    return {
      verdict: 'psa10',
      label: 'Gradée PSA 10',
      reasons: [
        `Le PSA 10 ne coûte que ${times(premium)} la brute (${euro(p10)})`,
        'Note garantie et carte protégée : plus facile à revendre',
        gemText,
      ].filter(Boolean) as string[],
    }
  }
  // Prudent : hors 10, une carte sur deux finit en 9, l'autre ne vaut pas plus que brute.
  const ev =
    gem != null ? gem * p10 + (1 - gem) * (0.5 * (p9 ?? raw) + 0.5 * raw) - GRADING_COST_EUR : null
  // Faire grader soi-même n'est un bon pari que si le 10 sort assez souvent.
  if (ev != null && gem != null && gem >= 0.3 && raw >= 20 && ev >= raw * 1.15) {
    return {
      verdict: 'grade',
      label: 'Brute, puis la faire grader',
      reasons: [
        `Avec ${gemText}, une brute parfaite gradée vaut en moyenne ${euro(ev)} (gradation déduite)`,
        `Soit ${euro(ev - raw)} de plus que son prix brut`,
        'À choisir parfaitement centrée, sans blanchiment ni rayure',
      ],
    }
  }
  if (p9 && p9 > 0 && p10 / p9 >= 2.5 && p9 / raw <= 1.8) {
    return {
      verdict: 'psa9',
      label: 'Gradée PSA 9',
      reasons: [
        `Le PSA 9 coûte ${times(p9 / raw)} la brute, le PSA 10 ${times(p10 / p9)} le 9`,
        'Le 9 protège la carte sans payer la prime du 10',
        crowdedReason,
      ].filter(Boolean) as string[],
    }
  }
  if (premium >= 6 && gem != null && gem < 0.25 && raw >= 50 && !crowded) {
    return {
      verdict: 'psa10',
      label: 'Gradée PSA 10',
      reasons: [
        `PSA 10 rare (${gemText}) : c’est la version qui prend le plus de valeur sur une grosse carte`,
        `Mais chère : ${times(premium)} la brute`,
      ],
    }
  }
  return {
    verdict: 'raw',
    label: 'Brute',
    reasons: [
      `Le PSA 10 coûte ${times(premium)} la brute (${euro(p10)}) : prime trop élevée`,
      ev != null ? `Faire grader ne rapporte pas assez en moyenne (${gemText})` : null,
      crowdedReason,
    ].filter(Boolean) as string[],
  }
}
