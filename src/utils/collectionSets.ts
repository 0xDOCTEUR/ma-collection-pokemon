import RELEASE_DATES_JSON from '../data/setReleaseDates.json'
import { SETS, type SetInfo } from '../sets'
import type { PokemonCard } from '../types'
import OFFICIAL_COUNTS from '../data/officialCounts.json'
import {
  FRENCH_SETS,
  normalizeCardNum,
  resolveSetLogo,
  type TcgdexFrenchCardInfo,
} from './frenchSets'
import type { TcgdexJapaneseCardInfo } from './japaneseSets'
import { frenchCardName } from './generations'
import { inferPrintedTotal } from './scanTargets'
import type { PopulationFile, PsaPrinting } from './population'
import {
  cardImageUrl,
  catalogSetName,
  japaneseSetFrenchEquivalent,
  catalogSetSearch,
  huntImageUrl,
  SERIES_ORDER,
  seriesLabel,
  toEur,
  type PsaHuntCard,
  type PsaHuntData,
} from './psaHunt'
import { isStampedPrinting } from './psaHunt'

export interface CollectionSetInfo {
  id: string
  name: string
  shortName: string
  series: string
  language: 'fr' | 'en' | 'ja'
  /** Série japonaise : série française qui reprend ces cartes. */
  frEquivalent?: string | null
  /** Logo officiel de la série (jamais une carte). */
  logo: string
  logoFallback?: string
  /** Image de la carte phare (chase) pour le thème du bandeau. */
  chaseImage?: string
  /** Photo de secours de la carte phare (CardPrice) si l'image TCGdex manque. */
  chaseFallback?: string
  cardCount?: number
  featured?: boolean
  /** Identifiant correspondant dans `psa-hunt.json` pour les données PSA / prix. */
  huntSetId?: string
  searchText: string
}

/** Année de sortie d'une série (date connue, sinon année écrite dans son nom). */
const RELEASE_DATES_BY_SET = RELEASE_DATES_JSON as Record<string, string>

export function setReleaseYear(set: CollectionSetInfo | undefined | null): string | null {
  if (!set) return null
  const date =
    (set.huntSetId && RELEASE_DATES_BY_SET[set.huntSetId]) || RELEASE_DATES_BY_SET[set.id] || null
  return date?.slice(0, 4) ?? set.name.match(/\b(19|20)\d\d\b/)?.[0] ?? null
}

export function isOfficialLogoUrl(url: string | undefined): boolean {
  return Boolean(url && /\/logo\.|\/Logo_|\/logos\/|-logo\/logo$/i.test(url))
}

/** Correspondance entre une série locale française (`SETS`) et son équivalent anglais dans `psa-hunt.json`. */
const FEATURED_HUNT_ALIAS: Record<string, string> = {
  'sv03.5': 'sv3pt5',
  // Absente du catalogue du jour : données locales TCGdex, l'ancienne entrée PSA est masquée.
  '30th': 'me55',
  '30th-c': 'me55c',
}

const FEATURED_SERIES: Record<string, string> = {
  'sv03.5': 'Scarlet & Violet',
  me06: 'Mega Evolution',
  '30th': 'Mega Evolution',
  '30th-c': 'Mega Evolution',
  me05: 'Mega Evolution',
  me04: 'Mega Evolution',
  me03: 'Mega Evolution',
}

/** Autres façons de chercher une série (« 30 ans » pour « 30ᵉ Anniversaire »). */
const SET_SEARCH_ALIASES: Record<string, string> = {
  me55: '30 ans 30e 30eme 30ème anniversaire 30th celebration',
  me55c: '30 ans 30e 30eme 30ème anniversaire 30th celebration classique',
  '30th': '30 ans 30e 30eme 30ème anniversaire 30th celebration',
  '30th-c': '30 ans 30e 30eme 30ème anniversaire 30th celebration classique',
}

const SKIPPED_HUNT_SET_IDS = new Set(Object.values(FEATURED_HUNT_ALIAS))

function toFeaturedMeta(set: SetInfo, chaseImage?: string): CollectionSetInfo {
  const series = FEATURED_SERIES[set.id] ?? 'Other'
  const resolved = resolveSetLogo(set.id)
  const official = isOfficialLogoUrl(set.logo)
    ? set.logo
    : resolved.logo || (isOfficialLogoUrl(set.logoFallback) ? set.logoFallback : '')
  const cardAsLogo = set.logo && !isOfficialLogoUrl(set.logo) ? set.logo : undefined
  return {
    id: set.id,
    name: set.name,
    shortName: set.shortName,
    series,
    language: 'fr',
    logo: official || resolved.logo || '',
    logoFallback: set.logoFallback || resolved.logoFallback,
    chaseImage: chaseImage || cardAsLogo,
    featured: true,
    cardCount: set.cardCount,
    huntSetId: FEATURED_HUNT_ALIAS[set.id],
    searchText: `${set.name} ${set.shortName} ${seriesLabel(series)} ${set.id} ${SET_SEARCH_ALIASES[set.id] ?? ''}`,
  }
}

let huntRowsBySet: { hunt: PsaHuntData; rows: Map<string, PsaHuntCard[]> } | null = null

/** Cartes du catalogue rangées par série : évite de relire toute la liste pour chaque série. */
function rowsForHuntSet(hunt: PsaHuntData, setId: string): PsaHuntCard[] {
  if (!huntRowsBySet || huntRowsBySet.hunt !== hunt) {
    const rows = new Map<string, PsaHuntCard[]>()
    for (const card of hunt.cards) {
      const list = rows.get(card.set.id)
      if (list) list.push(card)
      else rows.set(card.set.id, [card])
    }
    huntRowsBySet = { hunt, rows }
  }
  return huntRowsBySet.rows.get(setId) ?? []
}

let collectionSetsCache: { hunt: PsaHuntData | null; sets: CollectionSetInfo[] } | null = null

export function buildAllCollectionSets(hunt: PsaHuntData | null): CollectionSetInfo[] {
  if (collectionSetsCache && collectionSetsCache.hunt === hunt) return collectionSetsCache.sets
  const sets = buildAllCollectionSetsUncached(hunt)
  collectionSetsCache = { hunt, sets }
  return sets
}

function buildAllCollectionSetsUncached(hunt: PsaHuntData | null): CollectionSetInfo[] {
  if (!hunt) return SETS.map((set) => toFeaturedMeta(set))

  // Compte les cartes uniques + trouve la carte la plus représentative par série (chase).
  const uniqueBySet = new Map<string, Set<string>>()
  const heroCardBySet = new Map<string, PsaHuntCard>()
  for (const card of hunt.cards) {
    const sid = card.set.id
    let ids = uniqueBySet.get(sid)
    if (!ids) {
      ids = new Set<string>()
      uniqueBySet.set(sid, ids)
    }
    ids.add(card.cardId)
    const currentHero = heroCardBySet.get(sid)
    // Carte phare = la plus chère en impression normale : une variante (Master Ball, reverse…)
    // ne passe devant que si la série n'a rien d'autre.
    const plain = !card.printing
    const heroPlain = currentHero ? !currentHero.printing : false
    if (
      !currentHero ||
      (plain && !heroPlain) ||
      (plain === heroPlain && (card.rawUsd ?? 0) > (currentHero.rawUsd ?? 0)) ||
      (plain === heroPlain && card.rawUsd === currentHero.rawUsd && card.total > currentHero.total)
    ) {
      heroCardBySet.set(sid, card)
    }
  }

  const chaseFallbackFor = (huntSetId: string | undefined) => {
    const hero = huntSetId ? heroCardBySet.get(huntSetId) : undefined
    return (hero ? cardImageUrl(hero.cardId) : null) ?? undefined
  }
  const chaseFor = (huntSetId: string | undefined) => {
    if (!huntSetId) return undefined
    const hero = heroCardBySet.get(huntSetId)
    return (hero ? huntImageUrl(hero, 'high') : null) ?? undefined
  }

  // Séries mises en avant trop récentes pour un alias fixe : on retrouve la série anglaise par
  // son nom (ex. Règne Delta = « Delta Reign ») pour l'image de fond et le logo.
  const huntByEnglishName = (re: RegExp) =>
    hunt.sets.find((s) => s.language === 'en' && re.test(s.name))?.id
  const dynamicAlias: Record<string, string | undefined> = {
    me06: huntByEnglishName(/delta reign/i),
    me05: huntByEnglishName(/pitch black/i),
    me04: huntByEnglishName(/chaos rising/i),
    me03: huntByEnglishName(/perfect order/i),
  }
  const featured = SETS.map((set) =>
    toFeaturedMeta(
      set,
      chaseFor(FEATURED_HUNT_ALIAS[set.id] ?? dynamicAlias[set.id]) ?? set.chaseImage,
    ),
  )
  // Logo de la version française pour sa jumelle anglaise quand celle-ci n'en a pas encore.
  const featuredLogoByHunt = new Map<string, string>()
  for (const set of SETS) {
    const huntId = dynamicAlias[set.id]
    if (huntId && set.logo) featuredLogoByHunt.set(huntId, set.logo)
  }

  const fromHunt: CollectionSetInfo[] = []
  for (const set of hunt.sets) {
    // Les séries FR du fichier recensement PSA doublonnent déjà les séries internationales.
    if (set.language === 'fr') continue
    if (SKIPPED_HUNT_SET_IDS.has(set.id)) continue
    const count = uniqueBySet.get(set.id)?.size ?? 0
    if (count === 0) continue

    const displayName = catalogSetName(set)
    const resolved = resolveSetLogo(set.id)
    fromHunt.push({
      id: set.id,
      name: displayName,
      shortName: displayName,
      series: set.series || 'Other',
      language: set.language === 'ja' ? 'ja' : 'en',
      logo: featuredLogoByHunt.get(set.id) ?? resolved.logo,
      logoFallback: featuredLogoByHunt.has(set.id) ? resolved.logo : resolved.logoFallback,
      chaseImage: chaseFor(set.id),
      chaseFallback: chaseFallbackFor(set.id),
      cardCount: count,
      featured: false,
      huntSetId: set.id,
      frEquivalent: japaneseSetFrenchEquivalent(set),
      searchText: `${catalogSetSearch(set)} ${seriesLabel(set.series)} ${set.id} ${SET_SEARCH_ALIASES[set.id] ?? ''}`,
    })
  }

  const orderIndex = (series: string) => {
    const i = SERIES_ORDER.indexOf(series)
    return i === -1 ? 999 : i
  }

  fromHunt.sort((a, b) => {
    const sa = orderIndex(a.series)
    const sb = orderIndex(b.series)
    if (sa !== sb) return sa - sb
    return a.name.localeCompare(b.name, 'fr')
  })

  return [...featured, ...fromHunt]
}

function compareCardNumbers(a: string, b: string): number {
  const na = Number.parseInt(a.replace(/\D/g, ''), 10)
  const nb = Number.parseInt(b.replace(/\D/g, ''), 10)
  const aHasNum = Number.isFinite(na)
  const bHasNum = Number.isFinite(nb)
  const aPrefix = a.replace(/\d.*/, '')
  const bPrefix = b.replace(/\d.*/, '')
  if (aPrefix !== bPrefix) {
    if (!aPrefix) return -1
    if (!bPrefix) return 1
    return aPrefix.localeCompare(bPrefix)
  }
  if (aHasNum && bHasNum && na !== nb) return na - nb
  return a.localeCompare(b)
}

function isReversePrinting(printing: string): boolean {
  return /reverse/i.test(printing)
}

export const PROMO_LIKE = /promo|battle road|vending machine|miscellaneous|prize pack|blister|battle academy|trick or trade/i
export const SPECIAL_PRODUCT = /deck|starter|box|kit|gift|bundle|campaign|tournament|family pokemon|how i became|special/i

/**
 * Construit les cartes `PokemonCard[]` d’une série issue du catalogue `psa-hunt.json`
 * pour la suivre dans Collection (J’ai / Reverse + côtes + listes).
 */
export function buildCatalogSetCards(
  setId: string,
  hunt: PsaHuntData,
  frenchCards?: Map<string, TcgdexFrenchCardInfo> | null,
  japaneseCards?: Map<string, TcgdexJapaneseCardInfo> | null,
): PokemonCard[] {
  const byCardId = new Map<string, PsaHuntCard[]>()
  for (const row of rowsForHuntSet(hunt, setId)) {
    const list = byCardId.get(row.cardId) ?? []
    list.push(row)
    byCardId.set(row.cardId, list)
  }

  // Plusieurs produits pour un même numéro = variantes (motif Poké Ball / Master Ball des
  // séries japonaises). On les nomme pour ne pas afficher trois cartes « identiques ».
  const productsByNumber = new Map<string, string[]>()
  for (const [cardId, rows] of byCardId.entries()) {
    const num = normalizeCardNum(rows[0].number)
    const list = productsByNumber.get(num) ?? []
    list.push(cardId)
    productsByNumber.set(num, list)
  }
  // Total imprimé sur les cartes (« 232/091 »), pas le nombre de cartes présentes au catalogue.
  const officialId = FRENCH_SETS[setId]?.tcgdexId ?? setId
  // Sans total officiel : séries japonaises → total deviné d'après les raretés (212/172, pas
  // 212/230 = nombre de cartes au catalogue) ; promos → pas de total (« SWSH075 » seul).
  const setName = hunt.sets.find((s) => s.id === setId)?.name ?? ''
  const huntRows = [...byCardId.values()].map((r) => r[0])
  const totalCount =
    (OFFICIAL_COUNTS as Record<string, number>)[officialId] ??
    (PROMO_LIKE.test(setName)
      ? 0
      : setId.startsWith('jp-') && !SPECIAL_PRODUCT.test(setName)
        ? inferPrintedTotal(huntRows.map((r) => r.number), setId, huntRows.map((r) => r.rarity))
        : productsByNumber.size)
  const cards: PokemonCard[] = []

  for (const [cardId, rows] of byCardId.entries()) {
    const siblings = productsByNumber.get(normalizeCardNum(rows[0].number)) ?? [cardId]
    const masterRow = rows.find((r) => /master\s*ball/i.test(r.printing)) ?? null
    const pokeRow = rows.find((r) => /pok[eé]\s*ball/i.test(r.printing)) ?? null
    const baseRows = rows.filter((r) => r.printing === '')
    let variantLabel: string | null = null
    let variantRow: PsaHuntCard | null = null
    if (siblings.length > 1) {
      if (masterRow) {
        variantLabel = 'Master Ball'
        variantRow = masterRow
      } else if (pokeRow) {
        variantLabel = 'Poké Ball'
        variantRow = pokeRow
      } else if (
        rows.some((r) => isReversePrinting(r.printing)) &&
        siblings.some((id) =>
          (byCardId.get(id) ?? []).some((r) => /master\s*ball/i.test(r.printing)),
        )
      ) {
        // À côté d'une Master Ball, la « reverse » TCGplayer est le motif Poké Ball.
        variantLabel = 'Poké Ball'
        variantRow = rows.find((r) => isReversePrinting(r.printing)) ?? null
      } else if (baseRows.length === 0) {
        variantLabel = 'Variante'
      }
    }

    const reverseRow = variantRow ? null : (rows.find((r) => isReversePrinting(r.printing)) ?? null)
    const normalCandidates = rows.filter((r) => !isReversePrinting(r.printing))
    const primary =
      variantRow ??
      normalCandidates.sort(
        (a, b) => (a.printing === '' ? -1 : 0) - (b.printing === '' ? -1 : 0) || b.total - a.total,
      )[0] ??
      rows[0]

    const frInfo = frenchCards?.get(normalizeCardNum(primary.number)) ?? null
    const jaInfo = japaneseCards?.get(normalizeCardNum(primary.number)) ?? null
    // Image confirmée TCGdex seulement (les URL « devinées » 404 souvent sur V/VSTAR/TG).
    const cardpriceImg = cardImageUrl(cardId) ?? ''
    // Une variante garde sa propre photo (le motif se voit), pas l'image commune TCGdex.
    const frSmall = variantLabel && cardpriceImg ? '' : frInfo?.imageSmall || ''
    const frLarge = variantLabel && cardpriceImg ? '' : frInfo?.imageLarge || ''

    // Version tamponnée seule au catalogue (Pokémon Center, Staff, avant-première…) : son prix
    // n'est pas celui de la carte ordinaire. On le laisse de côté pour que la cote Cardmarket
    // de la carte normale s'applique.
    const stampedOnly = !variantLabel && isStampedPrinting(primary.printing)
    const normalUsd = stampedOnly ? null : primary.rawUsd
    const reverseUsd = reverseRow?.rawUsd ?? null

    cards.push({
      id: cardId,
      setId,
      tcgdexId: frInfo?.id ?? jaInfo?.id,
      name:
        (frInfo?.name || frenchCardName(primary.name)) + (variantLabel ? ` (${variantLabel})` : ''),
      searchAlias: `${primary.name}${/^[RGB]$/i.test(primary.number) ? ' RGB' : ''}`,
      number: primary.number,
      rarity: primary.rarity || 'Autre',
      artist: '',
      types: [],
      imageSmall: frSmall || cardpriceImg,
      imageLarge: frLarge || cardpriceImg,
      imageFallback: frSmall && cardpriceImg && frSmall !== cardpriceImg ? cardpriceImg : undefined,
      hasNormal: true,
      hasReverse: reverseRow != null,
      prices: {
        eur: toEur(normalUsd),
        usd: normalUsd,
        source: normalUsd != null ? 'tcgplayer' : null,
        updatedAt: hunt.fetchedAt,
      },
      reversePrices: reverseRow
        ? {
            eur: toEur(reverseUsd),
            usd: reverseUsd,
            source: reverseUsd != null ? 'tcgplayer' : null,
            updatedAt: hunt.fetchedAt,
          }
        : null,
      printedTotal: totalCount,
    })
  }

  // Cartes de la version française absentes du catalogue PSA (jamais gradées, secrètes
  // récentes…) : ajoutées depuis TCGdex pour que la série soit complète.
  if (frenchCards?.size) {
    const present = new Set(cards.map((c) => normalizeCardNum(c.number)))
    const printed = Math.max(totalCount, ...cards.map((c) => c.printedTotal ?? 0))
    // Certaines séries (Collection classique, McDonald's…) sont numérotées autrement par
    // TCGdex, sans image : la même carte revenait en double, vide. On la reconnaît à son nom.
    const key = (name: string) => name.normalize('NFD').replace(/[^a-z0-9]/gi, '').toLowerCase()
    const unclaimed = new Map<string, number>()
    const frNumbers = new Set(frenchCards.keys())
    for (const c of cards)
      if (!frNumbers.has(normalizeCardNum(c.number))) unclaimed.set(key(c.name), (unclaimed.get(key(c.name)) ?? 0) + 1)
    for (const [num, info] of frenchCards) {
      if (present.has(num)) continue
      present.add(num)
      const same = unclaimed.get(key(info.name)) ?? 0
      if (!info.imageSmall && same) {
        unclaimed.set(key(info.name), same - 1)
        continue
      }
      cards.push({
        id: `fr-${info.id}`,
        setId,
        tcgdexId: info.id,
        name: info.name,
        number: info.localId,
        localId: info.localId,
        rarity: 'Autre',
        artist: '',
        types: [],
        imageSmall: info.imageSmall,
        imageLarge: info.imageLarge,
        // Les vieilles séries n'ont souvent pas d'image française chez TCGdex : l'anglaise.
        imageFallback: info.imageSmall.includes('/fr/')
          ? info.imageSmall.replace('/fr/', '/en/')
          : undefined,
        hasNormal: true,
        hasReverse: false,
        prices: { eur: null, usd: null, source: null, updatedAt: hunt.fetchedAt },
        reversePrices: null,
        printedTotal: printed,
      })
    }
  }

  return cards.sort((a, b) => compareCardNumbers(a.number, b.number))
}

/** Construit un fichier `PopulationFile` à la volée pour n’importe quelle série du catalogue. */
export function buildCatalogSetPopulation(setId: string, hunt: PsaHuntData): PopulationFile {
  const cards: PopulationFile['cards'] = {}
  for (const row of rowsForHuntSet(hunt, setId)) {
    const entry = cards[row.cardId] ?? {
      printings: [] as PsaPrinting[],
    }
    entry.printings.push({
      label: row.printing,
      total: row.total,
      psa10: row.psa10,
      updatedAt: hunt.fetchedAt,
    })
    cards[row.cardId] = entry
  }

  return {
    source: hunt.source,
    sourceName: hunt.sourceName,
    fetchedAt: hunt.fetchedAt,
    cards,
  }
}
