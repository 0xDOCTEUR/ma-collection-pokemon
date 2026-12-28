import type { PokemonCard } from '../types'
import { FRENCH_SETS } from './frenchSets'

/** Prix Cardmarket du jour de toutes les cartes françaises (public/data/fr-prices.json). */
export interface FrPriceLookup {
  updated: string
  bySetNumber: Map<string, number>
  /** Logo officiel TCGdex de chaque série FR (sans extension). */
  logos: Map<string, string>
  /** Nombre de cartes de chaque série FR (id TCGdex). */
  counts: Map<string, number>
  /** Valeur de chaque série (somme des cartes) et variation sur 30 jours (en %). */
  setValues: Map<string, SetValue>
  /** Rareté française (TCGdex), même clé que bySetNumber. */
  rarityBySetNumber?: Map<string, string>
  /** Produit TCGplayer de la carte : son image sert quand TCGdex n'en a pas. */
  tcgplayerBySetNumber?: Map<string, number>
  /** Cote des reverses, même clé que bySetNumber. */
  reverseBySetNumber?: Map<string, number>
  /** Toutes les cartes françaises, pour la recherche (inventaire). */
  catalog?: FrCatalogEntry[]
  /** Cartes cherchées seulement si le catalogue ne trouve rien (versions anglaises, promos…). */
  fallback?: FrCatalogEntry[]
  /** Carte présente dans « Mes cartes » (proposée en premier dans l'inventaire). */
  owned?: (c: FrCatalogEntry) => boolean
}

/** Une carte française du fichier de prix, prête pour la recherche. */
export interface FrCatalogEntry {
  /** Série TCGdex (ex. sv03.5). */
  set: string
  setName: string
  /** Numéro tel qu'imprimé (ex. 199). */
  num: string
  name: string
  image: string | null
  eur: number | null
  reverseEur: number | null
  /** Rareté (Commune, Peu Commune, Rare…), si connue. */
  rarity?: string | null
  /** Identifiant de la carte dans le site (cartes japonaises : cotes PSA de la fiche). */
  cardId?: string
  /** Autre nom cherchable (nom anglais des cartes japonaises). */
  alias?: string
  /** Langue de la carte (française par défaut). */
  lang?: 'fr' | 'ja' | 'en'
}

export interface SetValue {
  value: number
  /** Variation sur 30 jours en %, ou null si pas assez de données. */
  change30: number | null
  /** Full set : un exemplaire de chaque carte. */
  fullCount?: number
  fullValue?: number
  /** Master set : full set + toutes les reverse. */
  masterCount?: number
  /** Set de base : cartes numérotées jusqu'au total imprimé (sans les secrètes). */
  baseCount?: number
  baseValue?: number
  /** Cartes du set de base possédées (normale ou reverse). */
  baseOwned?: number
  /** Reste à payer pour chaque objectif (seulement si l'on possède des cartes de la série). */
  left?: { base: number; full: number; master: number }
}

export type FrPriceRow = Row
type Row = [
  string,
  string,
  number,
  string,
  number | null,
  number | null,
  number | null,
  number | null,
  string | null,
  /** Reverse : tendance et moyenne 30 j (absents des anciens fichiers). */
  (number | null)?,
  (number | null)?,
  /** Rareté TCGdex (absente des anciens fichiers). */
  (string | null)?,
  /** Produit TCGplayer (image de secours). */
  (number | null)?,
]

function numKey(number: string): string {
  // « SV06 » = « SV6 », « 044 » = « 44 » : on retire les zéros de tête, même après un préfixe.
  return number
    .trim()
    .toLowerCase()
    .replace(/^([a-z]*)0+(?=\d)/, '$1')
}

/**
 * Sous-séries rangées ailleurs chez TCGdex : la Galerie de Galar est dans Zénith Suprême
 * (GG44), le Coffre Étincelant dans Destinées Radieuses (SV107), etc.
 */
const FALLBACK_SETS: Record<string, string[]> = {
  'swsh12.5gg': ['swsh12.5'],
  'swsh4.5sv': ['swsh4.5'],
  sma: ['sm115'],
  sm115: ['sma'],
}

/**
 * Prix retenu : la médiane des moyennes disponibles (tendance, 30 jours, 7 jours).
 * Une seule vente aberrante ne fait donc pas bondir la cote.
 */
export function robustPrice(row: Row): number | null {
  const values = [row[4], row[5], row[7]].filter(
    (v): v is number => v != null && Number.isFinite(v) && v > 0,
  )
  if (values.length === 0) return null
  values.sort((a, b) => a - b)
  const mid = Math.floor(values.length / 2)
  return values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2
}

let frPricesPending: Promise<FrPriceLookup | null> | null = null

export function loadFrPrices(): Promise<FrPriceLookup | null> {
  if (!frPricesPending) {
    frPricesPending = readFrPrices().then((lookup) => {
      if (!lookup) frPricesPending = null
      return lookup
    })
  }
  return frPricesPending
}

async function readFrPrices(): Promise<FrPriceLookup | null> {
  try {
    const res = await fetch(`${import.meta.env.BASE_URL}data/fr-prices.json`, { cache: 'no-cache' })
    if (!res.ok) return null
    const data = (await res.json()) as {
      updated: string
      sets: Array<{ id: string; name?: string; logo?: string | null }>
      cards: Row[]
      jaLogos?: Record<string, string>
    }
    const bySetNumber = new Map<string, number>()
    // Nombre de cartes d'une même série affichant exactement le même prix :
    // au-delà de 3 cartes identiques à plus de 50 €, c'est une erreur de fiche Cardmarket
    // (ex. toutes les promos XY à 5 550 €), pas un vrai prix.
    const samePrice = new Map<string, number>()
    const counts = new Map<string, number>()
    for (const row of data.cards) {
      const id = data.sets[row[2]]?.id
      if (id) counts.set(id, (counts.get(id) ?? 0) + 1)
    }
    const picked: Array<[string, string, number]> = []
    for (const row of data.cards) {
      const setId = data.sets[row[2]]?.id
      const eur = robustPrice(row)
      if (!setId || eur == null) continue
      picked.push([setId, numKey(row[3]), eur])
      const k = `${setId}|${eur}`
      samePrice.set(k, (samePrice.get(k) ?? 0) + 1)
    }
    for (const [setId, num, eur] of picked) {
      if (eur >= 50 && (samePrice.get(`${setId}|${eur}`) ?? 0) >= 3) continue
      bySetNumber.set(`${setId}|${num}`, eur)
    }
    // Valeur de la série complète : somme des cartes ; variation = cote du jour vs moyenne 30 j.
    const sums = new Map<string, { value: number; now: number; ref: number }>()
    for (const row of data.cards) {
      const setId = data.sets[row[2]]?.id
      const eur = setId ? bySetNumber.get(`${setId}|${numKey(row[3])}`) : undefined
      if (!setId || eur == null) continue
      const sum = sums.get(setId) ?? { value: 0, now: 0, ref: 0 }
      sum.value += eur
      const trend = row[4]
      const avg30 = row[5]
      if (trend != null && avg30 != null && avg30 > 0 && trend / avg30 < 5 && avg30 / trend < 5) {
        sum.now += trend
        sum.ref += avg30
      }
      // Master set : on ajoute la reverse quand elle a un prix plausible.
      const revTrend = row[9] ?? null
      const revAvg30 = row[10] ?? null
      if (revTrend != null && revTrend > 0 && revTrend < eur * 20) {
        sum.value += revTrend
        if (
          revAvg30 != null &&
          revAvg30 > 0 &&
          revTrend / revAvg30 < 5 &&
          revAvg30 / revTrend < 5
        ) {
          sum.now += revTrend
          sum.ref += revAvg30
        }
      }
      sums.set(setId, sum)
    }
    const setValues = new Map<string, SetValue>()
    for (const [setId, sum] of sums) {
      setValues.set(setId, {
        value: sum.value,
        change30: sum.ref > 0 && sum.ref >= sum.value * 0.5 ? (sum.now / sum.ref - 1) * 100 : null,
      })
    }
    // Reverse : moyenne de la tendance et de la moyenne 30 j, si plausible.
    const reverseBySetNumber = new Map<string, number>()
    const catalog: FrCatalogEntry[] = []
    const rarityBySetNumber = new Map<string, string>()
    const tcgplayerBySetNumber = new Map<string, number>()
    for (const row of data.cards) {
      const set = data.sets[row[2]]
      if (!set?.id) continue
      const key = `${set.id}|${numKey(row[3])}`
      const eur = bySetNumber.get(key) ?? null
      const revValues = [row[9], row[10]].filter(
        (v): v is number => v != null && Number.isFinite(v) && v > 0,
      )
      let reverseEur: number | null = null
      if (revValues.length) {
        const rev = revValues.reduce((s, v) => s + v, 0) / revValues.length
        if (eur == null || rev < eur * 20) {
          reverseEur = Math.round(rev * 100) / 100
          reverseBySetNumber.set(key, reverseEur)
        }
      }
      catalog.push({
        set: set.id,
        setName: set.name ?? set.id,
        num: String(row[3]),
        name: String(row[1] ?? ''),
        image: row[8] ?? null,
        eur,
        reverseEur,
        rarity: row[11] ?? null,
      })
      if (row[11]) rarityBySetNumber.set(key, row[11])
      if (row[12]) tcgplayerBySetNumber.set(key, row[12])
    }
    const logos = new Map<string, string>()
    for (const set of data.sets) if (set.logo) logos.set(set.id, `${set.logo}.webp`)
    // Séries japonaises : clé « ja:<id TCGdex> ».
    for (const [id, logo] of Object.entries(data.jaLogos ?? {}))
      logos.set(`ja:${id}`, `${logo}.webp`)
    return {
      updated: data.updated,
      bySetNumber,
      logos,
      counts,
      setValues,
      reverseBySetNumber,
      catalog,
      rarityBySetNumber,
      tcgplayerBySetNumber,
    }
  } catch {
    return null
  }
}

/** Série TCGdex d'une carte de la Collection (ex. sv03.5). */
export function tcgdexSetOf(card: PokemonCard): string | null {
  if (card.tcgdexId) return card.tcgdexId.slice(0, card.tcgdexId.lastIndexOf('-'))
  return FRENCH_SETS[card.setId]?.tcgdexId || card.setId || null
}

/**
 * Ajoute le prix Cardmarket du jour aux cartes d'une série (version normale).
 * Les cartes sans prix trouvé restent telles quelles.
 */
export function withFrPrices(cards: PokemonCard[], lookup: FrPriceLookup): PokemonCard[] {
  return cards.map((card) => {
    const set = tcgdexSetOf(card)
    if (!set) return card
    const num = numKey(card.localId ?? card.number)
    let eur: number | undefined
    let rarity: string | undefined
    let tcgplayer: number | undefined
    for (const candidate of [set, ...(FALLBACK_SETS[set] ?? [])]) {
      rarity ??= lookup.rarityBySetNumber?.get(`${candidate}|${num}`)
      tcgplayer ??= lookup.tcgplayerBySetNumber?.get(`${candidate}|${num}`)
      eur = lookup.bySetNumber.get(`${candidate}|${num}`)
      if (eur != null) break
    }
    // Rareté manquante (catalogue PSA : souvent « Autre ») : celle de la fiche française.
    let withRarity =
      rarity && (!card.rarity || card.rarity === 'Autre') ? { ...card, rarity } : card
    if (tcgplayer && !withRarity.altImage)
      withRarity = { ...withRarity, altImage: tcgplayerImageUrl(tcgplayer) }
    if (eur == null) return withRarity
    return {
      ...withRarity,
      cardmarketPrices: { eur, usd: null, source: 'cardmarket', updatedAt: lookup.updated },
    }
  })
}

/**
 * Prix Cardmarket (marché européen) d'une carte du catalogue PSA, par série et numéro.
 * Renvoie null pour les séries sans équivalent (japonaises notamment).
 */
export function cardmarketEurFor(
  lookup: FrPriceLookup | null,
  setId: string,
  number: string,
): number | null {
  if (!lookup) return null
  const set = FRENCH_SETS[setId]?.tcgdexId
  if (!set) return null
  const num = numKey(number)
  for (const candidate of [set, ...(FALLBACK_SETS[set] ?? [])]) {
    const eur = lookup.bySetNumber.get(`${candidate}|${num}`)
    if (eur != null) return eur
  }
  return null
}

/** Cote d'une carte française par série TCGdex et numéro (normale ou reverse). */
export function frCardValue(
  lookup: FrPriceLookup | null,
  set: string,
  number: string,
  variant: 'normal' | 'reverse' = 'normal',
): number | null {
  if (!lookup) return null
  const key = `${set}|${numKey(number)}`
  if (variant === 'reverse') return lookup.reverseBySetNumber?.get(key) ?? null
  return lookup.bySetNumber.get(key) ?? null
}

/** Image d'un produit TCGplayer (CDN public). */
export function tcgplayerImageUrl(productId: number, size: 200 | 400 = 400): string {
  return `https://tcgplayer-cdn.tcgplayer.com/product/${productId}_in_${size}x${size}.jpg`
}
