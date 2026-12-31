/**
 * Avis sur la carte elle-même : potentiel (rareté, tirage estimé, réimpressions, popularité,
 * population PSA) et format à privilégier (brute ou gradée). Ce sont des avis, pas des mesures :
 * le moment d'acheter ou de vendre est calculé par opportunityEngine.ts.
 */

export type PotentialVerdict = 'strong' | 'medium' | 'weak'
export interface PotentialSignal {
  verdict: PotentialVerdict
  label: string
  reasons: string[]
  /** Points forts / points faibles, pour les montrer côte à côte. */
  pros: string[]
  cons: string[]
  /** « 1 booster sur ~N » pour cette carte précise, si le taux de la rareté est connu. */
  packsPerCard: number | null
  /** Taux relevés pour cette série (sinon moyenne des séries récentes). */
  packsMeasured: boolean
}

const DAY = 86_400_000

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
export const STAR_POKEMON =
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
    pros: scored.filter(([s]) => s > 0).map(([, r]) => r),
    cons: scored.filter(([s]) => s < 0).map(([, r]) => r),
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

/** Coût supposé d'une gradation PSA, envois aller-retour et assurance compris. */
export const GRADING_COST_EUR = 55
/** Commission de vente supposée. */
const SALE_FEE = 0.08
/** Les gens envoient surtout leurs plus belles cartes : le taux de 10 affiché est trop optimiste. */
const GEM_HAIRCUT = 0.6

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
      reasons: [
        !raw || raw <= 0
          ? 'Il manque le prix de la carte brute pour comparer'
          : 'Il manque le prix d’une PSA 10 pour comparer (relance « Annonces » pour en trouver)',
      ],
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
  // Faire grader soi-même : gain moyen net face à la vente brute, et perte si la note est 9.
  // Sans prix PSA 9, impossible de connaître le mauvais scénario : on ne le conseille pas.
  const realGem = gem != null ? gem * GEM_HAIRCUT : null
  const sold = (v: number) => v * (1 - SALE_FEE)
  const gain =
    realGem != null && p9
      ? sold(realGem * p10 + (1 - realGem) * (0.7 * p9 + 0.3 * raw * 0.75)) -
        GRADING_COST_EUR -
        sold(raw)
      : null
  const lossIf9 = p9 ? sold(p9) - GRADING_COST_EUR - sold(raw) : null
  if (gain != null && lossIf9 != null && gain >= raw * 0.2 && lossIf9 >= -raw * 0.15) {
    return {
      verdict: 'grade',
      label: 'Brute, puis la faire grader',
      reasons: [
        `Gain moyen estimé : ${euro(gain)}, tous frais déduits (${GRADING_COST_EUR} € de gradation)`,
        lossIf9 < 0
          ? `Si elle revient en 9 : perte d’environ ${euro(-lossIf9)}`
          : 'Même en 9, les frais sont couverts',
        'À choisir parfaitement centrée, sans blanchiment ni rayure',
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
        `Le PSA 10 coûte ${times(premium)} la brute (${euro(p10)}) : trop cher à acheter déjà gradée`,
        p9 ? 'La faire grader : gain trop faible ou trop risqué après frais' : null,
      ].filter(Boolean) as string[],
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
      gain != null ? 'Faire grader soi-même : gain trop faible ou trop risqué après frais' : null,
      crowdedReason,
    ].filter(Boolean) as string[],
  }
}
