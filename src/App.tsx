import { SearchSlotContext, TopSearch } from './components/TopSearch'
import { japaneseSetFrenchEquivalent } from './utils/psaHunt'
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react'
import { cheapestValue } from './utils/fullSet'
import { euroValue, fetchPopulation, fetchSetCards, masterSetValue, setTotals, baseSetTotals, isBaseCard } from './api/pokemon'
import { handleOverlayPop, pushPage } from './utils/overlayHistory'
import { CardDetailSheet } from './components/CardDetailSheet'
import { SeriesBrowser } from './components/SeriesBrowser'
import { SeriesProgressRing } from './components/SeriesProgressRing'
import { SeriesTrend } from './components/SeriesTrend'
import { gradedKey, useGraded } from './utils/graded'
import { PokemonBrowser } from './components/PokemonBrowser'
import { CustomLists } from './components/CustomLists'
import { ExportPanel } from './components/ExportPanel'
import { GlobalEstimate } from './components/GlobalEstimate'
import { GradedSlabs } from './components/GradedSlabs'
import { Duplicates } from './components/Duplicates'
import { RaritySelect } from './components/RaritySelect'
import { RarityProgress } from './components/RarityProgress'
import { FilterSelect } from './components/FilterSelect'
import {
  GOAL_LABEL,
  goalsFor,
  inGoal,
  missingValueForGoal,
  ownedForGoal,
  ownedValueForGoal,
  rarityProgress,
  type CollectionGoal,
} from './utils/collectionGoal'
import { CARD_TYPES, cardTypeOf } from './utils/cardType'
import { HomePage } from './components/HomePage'
import { PreGradePage } from './components/PreGradePage'
import { PokedocLogo } from './components/PokedocLogo'
import { NavIcon } from './components/NavIcon'
import { LinksPage } from './components/LinksPage'
import { CloudSync } from './components/CloudSync'
import { BackgroundMusic } from './components/BackgroundMusic'
import { isSpecialProductSet, SPECIAL_PRODUCT_SET_IDS } from './utils/specialProducts'
import { LangProvider } from './components/LangPref'
import { NavLinksProvider, type NavLinksApi } from './components/NavLinks'
import { CardScan, type SurfaceAuto } from './components/CardScan'
import { CatalogCardSheet } from './components/CatalogCardSheet'
import { Pepites } from './components/Pepites'
import { MarketBubbleBackdrop } from './components/MarketBubbleBackdrop'
import { AddToListMenu } from './components/AddToListMenu'
import { PokemonCardTile } from './components/PokemonCardTile'
import { SearchField } from './components/SearchField'
import { QuickAdd } from './components/QuickAdd'
import type { LooseConditionId } from './utils/cardScan'
import { cardCount } from './types'
import {
  setReleaseYear,
  buildAllCollectionSets,
  buildCatalogSetCards,
  buildCatalogSetPopulation,
  isOfficialLogoUrl,
} from './utils/collectionSets'
import { preloadImages } from './utils/preloadImages'
import { buildScanTargets, type ScanTarget } from './utils/scanTargets'
import { useNarrow } from './hooks/useNarrow'
import { useCollection } from './hooks/useCollection'
import { parseListItemKey, useCustomLists } from './hooks/useCustomLists'
import { SETS, type AppTab } from './sets'
import { PriceCheck } from './components/PriceCheck'
import { allListingResults } from './components/ListingPrices'
import type { CardStatus, CardVariant, FilterStatus, PokemonCard, SortKey } from './types'
import { addSearchVocabulary, cardText, correctQuery, matchesQuery } from './search'
import { Inventory } from './components/Inventory'
import { InventoryPickBar } from './components/InventoryPickBar'
import {
  abandonPick,
  adjustPick,
  finishPick,
  pickKey,
  startQuickPurchase,
  usePickSession,
  type PickEntry,
} from './utils/inventoryPick'
import { type SetValue, loadFrPrices, tcgdexSetOf, withFrPrices, type FrPriceLookup } from './utils/frPrices'
import { FRENCH_SETS } from './utils/frenchSets'
import { fetchTcgdexFrenchSet, type TcgdexFrenchCardInfo } from './utils/frenchSets'
import {
  fetchTcgdexJapaneseSet,
  japaneseTcgdexSetId,
  type TcgdexJapaneseCardInfo,
} from './utils/japaneseSets'
import { findHuntSetIds, getHuntSearchIndex, type HuntSearchEntry } from './utils/huntSearchIndex'
import { sortRarities } from './utils/rarity'
import {
  latestCensusDate,
  populationSortGroup,
  primaryPrinting,
  rankByPsa10,
  type PopulationFile,
} from './utils/population'
import {
  cardPotential,
  loadPsaHunt,
  toEur,
  type CardPotential,
  type PsaHuntCard,
  type PsaHuntData,
  frenchPsaAlias,
} from './utils/psaHunt'
import './App.css'
import { GradeGuide } from './components/GradeGuide'
import './mobile.css'
import './filters.css'
import './seriesViews.css'
import './tabs.css'
import './design-system.css'
import { layoutWidth } from './utils/layoutWidth'

function money(n: number) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n)
}

function trackSlot(
  status: CardStatus,
  value: number,
  acc: {
    owned: number
    missing: number
    ownedValue: number
    missingValue: number
  },
  copies = 1,
) {
  if (status === 'owned') {
    acc.owned += 1
    acc.ownedValue += value * Math.max(1, copies)
  } else {
    acc.missing += 1
    acc.missingValue += value
  }
}

const COLLECTION_HUNT_SET: Record<string, string> = {
  'sv03.5': 'sv3pt5',
}

const HUNT_TO_COLLECTION_SET: Record<string, string> = {
  sv3pt5: 'sv03.5',
}

function sameCardNumber(a: string, b: string): boolean {
  const left = a.trim()
  const right = b.trim()
  if (/^\d+$/.test(left) && /^\d+$/.test(right)) {
    return Number.parseInt(left, 10) === Number.parseInt(right, 10)
  }
  return left.toUpperCase() === right.toUpperCase()
}

const LAST_TAB_KEY = 'pokedoc-last-tab'
const LAST_SET_KEY = 'pokedoc-last-set'
const COLLECTION_DENSITY_KEY = 'pokedoc-collection-density'
/** Réglage à part sur téléphone : de grandes cartes y font défiler des dizaines d'écrans. */
const PHONE_DENSITY_KEY = 'pokedoc-collection-density-phone'
const isPhone = () => layoutWidth() <= 720

function readInitialTab(): AppTab {
  try {
    const savedTab = localStorage.getItem(LAST_TAB_KEY)
    if (
      savedTab === 'accueil' ||
      savedTab === 'collection' ||
      savedTab === 'series' ||
      savedTab === 'pokemon' ||
      savedTab === 'scan' ||
      savedTab === 'estimation' ||
      savedTab === 'listes' ||
      savedTab === 'doublons' ||
      savedTab === 'inventaire' ||
      savedTab === 'controle' ||
      savedTab === 'bulles' ||
      savedTab === 'pepites' ||
      savedTab === 'pregrade' ||
      savedTab === 'liens'
    ) {
      return savedTab
    }
    // Les cartes gradées vivent désormais dans Collection, sous le classeur.
    if (savedTab === 'gradees') return 'estimation'
    const legacy = localStorage.getItem(LAST_SET_KEY)
    if (legacy === 'scan' || legacy === 'estimation' || legacy === 'listes') return legacy
  } catch {
    /* ignore */
  }
  return 'accueil'
}

function readInitialSetFilter(): string | 'all' {
  try {
    const saved = localStorage.getItem(LAST_SET_KEY)
    if (saved === 'all') return 'all'
    if (
      saved &&
      !['catalogue', 'scan', 'estimation', 'listes', 'lots', 'collection'].includes(saved)
    ) {
      return saved
    }
  } catch {
    /* ignore */
  }
  return 'sv03.5'
}

type CollectionDensity = 'normal' | 'compact' | 'list'

function readDensity(): CollectionDensity {
  try {
    const saved = localStorage.getItem(isPhone() ? PHONE_DENSITY_KEY : COLLECTION_DENSITY_KEY)
    if (saved === 'compact' || saved === 'list' || saved === 'normal') return saved
  } catch {
    /* ignore */
  }
  return isPhone() ? 'compact' : 'normal'
}

/** Cartes avec prix Cardmarket du jour, par série (voir allCardsBySet). */
const PRICED_SETS = new Map<
  string,
  { src: PokemonCard[]; lookup: FrPriceLookup; out: PokemonCard[] }
>()

/** Cartes déjà construites par série (voir allCardsBySet). */
const BUILT_SETS = new Map<
  string,
  { hunt: unknown; fr: unknown; ja: unknown; cards: PokemonCard[] }
>()

const EMPTY_CARDS: PokemonCard[] = []

/** Cartes du catalogue PSA d'une langue, au format de recherche de l'inventaire. */
function huntCatalog(index: HuntSearchEntry[], language: 'ja' | 'en') {
  return index
    .filter((e) => (language === 'en' ? e.language !== 'ja' && e.language !== 'fr' : e.language === 'ja'))
    .map((e) => {
      const usd = e.prices?.find((x) => x.printing === '')?.usd ?? e.prices?.[0]?.usd ?? null
      return {
        set: e.collectionSetId,
        // La langue s'affiche à part (badge) : « (Japanese) » retiré du nom de série.
        setName: e.setName.replace(/\s*\((japanese|jp|english|en)\)\s*$/i, ''),
        num: e.number,
        name: e.name,
        image: e.image ?? null,
        eur: toEur(usd),
        reverseEur: null,
        cardId: e.cardId,
        alias: e.englishName,
        lang: language,
      }
    })
}

/** Plein écran (téléphone) : cache les barres du navigateur, plus rien ne bouge en défilant. */
function FullscreenButton() {
  const [on, setOn] = useState(() => Boolean(document.fullscreenElement))
  useEffect(() => {
    const update = () => setOn(Boolean(document.fullscreenElement))
    document.addEventListener('fullscreenchange', update)
    return () => document.removeEventListener('fullscreenchange', update)
  }, [])
  const standalone =
    window.matchMedia('(display-mode: standalone)').matches ||
    window.matchMedia('(display-mode: fullscreen)').matches
  if (!document.fullscreenEnabled || standalone) return null
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined)
    else void document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => undefined)
  }
  return (
    <button
      type="button"
      className="nav-collapse-btn nav-fullscreen-btn"
      onClick={toggle}
      aria-label={on ? 'Quitter le plein écran' : 'Plein écran'}
      title={on ? 'Quitter le plein écran' : 'Plein écran'}
    >
      <svg className="nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        {on ? (
          <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" />
        ) : (
          <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        )}
      </svg>
      <span className="tab-label">{on ? 'Quitter le plein écran' : 'Plein écran'}</span>
    </button>
  )
}

export default function App() {
  const [tab, setTab] = useState<AppTab>(() => readInitialTab())
  const [navCollapsed, setNavCollapsed] = useState(() => {
    try {
      const saved = localStorage.getItem('pokedoc-nav-collapsed')
      // Téléphone (écran tactile étroit) : menu replié par défaut, pour laisser la place aux cartes.
      if (saved == null) return window.matchMedia('(pointer: coarse)').matches && screen.width < 900
      return saved === '1'
    } catch {
      return false
    }
  })
  const toggleNav = () =>
    setNavCollapsed((v) => {
      try {
        localStorage.setItem('pokedoc-nav-collapsed', v ? '0' : '1')
      } catch {
        /* stockage indisponible */
      }
      return !v
    })
  const [selectedSetId, setSelectedSetId] = useState<string | 'all'>(() => readInitialSetFilter())
  const previousSetIdRef = useRef<string | 'all'>(readInitialSetFilter())
  const [cardsBySet, setCardsBySet] = useState<Record<string, PokemonCard[]>>({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [query, setQuery] = useState('')
  const deferredQuery = useDeferredValue(query)
  const [filter, setFilter] = useState<FilterStatus>('all')
  const [goal, setGoal] = useState<CollectionGoal>('full')
  const [showFilters, setShowFilters] = useState(false)
  const [showProgress, setShowProgress] = useState(false)
  const [rarity, setRarity] = useState('all')
  const [cardKind, setCardKind] = useState<string>('all')
  const [sort, setSort] = useState<SortKey>('price-desc')
  const narrowScreen = useNarrow()
  const [density, setDensity] = useState<CollectionDensity>(() => readDensity())
  // Produits spéciaux (cartes Jumbo, decks championnat du monde, divers) : toujours cachés.
  const showSpecialProducts = false
  const [openTool, setOpenTool] = useState<'quick' | 'export' | null>(null)
  const [showScrollTop, setShowScrollTop] = useState(false)
  const [detailCard, setDetailCard] = useState<PokemonCard | null>(null)
  const [detailGrade, setDetailGrade] = useState<'normal' | 'reverse' | null>(null)
  /** Carte à ouvrir dès que sa série est chargée (venue d'un classement). */
  const [pendingDetail, setPendingDetail] = useState<{ setId: string; number: string } | null>(null)
  const [returnTab, setReturnTab] = useState<AppTab | null>(null)
  const returnScroll = useRef(0)
  const [catalogCard, setCatalogCard] = useState<PsaHuntCard | null>(null)
  const [catalogGrade, setCatalogGrade] = useState<'normal' | 'reverse' | null>(null)
  const [scannedCondition, setScannedCondition] = useState<LooseConditionId | null>(null)
  const [populationBySet, setPopulationBySet] = useState<Record<string, PopulationFile | null>>({})
  const [hunt, setHunt] = useState<PsaHuntData | null>(null)
  const [huntReady, setHuntReady] = useState(false)
  const [tcgdexFrBySet, setTcgdexFrBySet] = useState<
    Record<string, Map<string, TcgdexFrenchCardInfo> | null>
  >({})
  const [tcgdexJaBySet, setTcgdexJaBySet] = useState<
    Record<string, Map<string, TcgdexJapaneseCardInfo> | null>
  >({})
  const { collections, getStatus, getCount, setStatus, adjustCount, markMany, resetSet } =
    useCollection()
  const gradedMap = useGraded()
  const customLists = useCustomLists()
  const isCollectionTab = tab === 'collection'

  /** Carte scannée → série et identifiant utilisés par la collection et les listes. */
  function scanTargetRef(target: ScanTarget): { setId: string; cardId: string } | null {
    if (target.collectionCard) return { setId: target.setId, cardId: target.collectionCard.id }
    const card = target.hunt
    if (!card) return null
    const setId = HUNT_TO_COLLECTION_SET[card.set.id] ?? card.set.id
    const loaded = allCardsBySet[setId] ?? cardsBySet[setId]
    const huntSetId = COLLECTION_HUNT_SET[setId] ?? setId
    const setCards =
      loaded && loaded.length > 0
        ? loaded
        : hunt
          ? buildCatalogSetCards(huntSetId, hunt, tcgdexFrBySet[setId], tcgdexJaBySet[setId])
          : []
    const mapped =
      setCards.find((c) => c.id === card.cardId) ??
      setCards.find((c) => sameCardNumber(c.number, card.number))
    return { setId, cardId: mapped?.id ?? card.cardId }
  }

  useEffect(() => {
    const onScroll = () => setShowScrollTop(window.scrollY > 520)
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem(isPhone() ? PHONE_DENSITY_KEY : COLLECTION_DENSITY_KEY, density)
    } catch {
      /* ignore */
    }
  }, [density])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        setLoading(true)
        setError(null)
        const results = await Promise.all(
          SETS.map(async (set) => {
            try {
              return [set.id, await fetchSetCards(set), null] as const
            } catch (e) {
              return [
                set.id,
                [] as PokemonCard[],
                e instanceof Error ? e.message : `Erreur ${set.name}`,
              ] as const
            }
          }),
        )
        if (cancelled) return
        setCardsBySet(Object.fromEntries(results.map(([id, cards]) => [id, cards])))
        const failures = results.filter(([, cards, err]) => err && cards.length === 0)
        if (failures.length === SETS.length) {
          setError(failures[0]?.[2] ?? 'Erreur de chargement')
        } else if (failures.length > 0) {
          setError(
            failures
              .map(([, , err]) => err)
              .filter(Boolean)
              .join(' · '),
          )
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : 'Erreur de chargement')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      const entries = await Promise.all(
        SETS.map(async (set) => {
          try {
            return [set.id, await fetchPopulation(set)] as const
          } catch {
            return [set.id, null] as const
          }
        }),
      )
      if (!cancelled) setPopulationBySet(Object.fromEntries(entries))
    })()
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    loadPsaHunt()
      .then((data) => {
        if (!cancelled) setHunt(data)
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setHuntReady(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const [frPrices, setFrPrices] = useState<FrPriceLookup | null>(null)
  // Sélection de cartes pour un achat de l'inventaire (bouton « Choisir dans les séries »).
  const pickSession = usePickSession()
  const picking = Boolean(pickSession && !pickSession.done)
  const pickedQty = (setId: string, cardId: string, variant: CardVariant) =>
    pickSession?.picks[pickKey(setId, cardId, variant)]?.qty ?? 0
  const pickEntryOf = (
    setId: string,
    setName: string | null | undefined,
    card: PokemonCard,
    variant: CardVariant,
  ): Omit<PickEntry, 'qty'> => ({
    setId,
    cardId: card.id,
    variant,
    ref: {
      set: tcgdexSetOf({ ...card, setId }) ?? setId,
      num: card.localId ?? card.number,
      variant,
      name: card.name,
      setName: setName ?? undefined,
      image: card.imageSmall || null,
    },
    eur: (variant === 'reverse' ? card.reversePrices?.eur : card.prices?.eur) ?? null,
  })
  const pickCard = (
    setId: string,
    setName: string | null | undefined,
    card: PokemonCard,
    variant: CardVariant,
    delta: number,
  ) => adjustPick(pickEntryOf(setId, setName, card, variant), delta)
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null)
  const allCollectionSets = useMemo(() => {
    const built = buildAllCollectionSets(hunt)
    // Série japonaise sans logo : celui de la série française équivalente (même extension).
    const frLogoByName = new Map<string, string>()
    for (const fr of Object.values(FRENCH_SETS)) {
      if (fr.logo && !frLogoByName.has(fr.name.toLowerCase()))
        frLogoByName.set(fr.name.toLowerCase(), fr.logo)
    }
    // Plusieurs essais : la correspondance connue, le nom sans « (JP) » (ex. « 151 (JP) » → « 151 »),
    // puis le nom d'origine de PSA (« Pokemon Card 151 (Japanese) »).
    const frLogoForJapanese = (set: { name: string; huntSetId?: string; language?: string }) => {
      const base = set.name.replace(/\s*\((Japanese|JP)\)$/, '').trim()
      const huntName = set.huntSetId
        ? hunt?.sets.find((s) => s.id === set.huntSetId)?.name
        : undefined
      const candidates = [
        japaneseSetFrenchEquivalent(set),
        base,
        huntName ? japaneseSetFrenchEquivalent({ name: huntName, language: 'ja' }) : null,
      ]
      for (const c of candidates) {
        const logo = c ? frLogoByName.get(c.toLowerCase()) : undefined
        if (logo) return logo
      }
      return undefined
    }
    const sets = built.map((set) => {
      if (set.language !== 'ja' || isOfficialLogoUrl(set.logo)) return set
      const logo = frLogoForJapanese(set)
      return logo ? { ...set, logo } : set
    })
    if (!frPrices) return sets
    // Logo officiel publié par TCGdex (ex. une série toute récente) : il remplace l'image de secours.
    return sets.map((set) => {
      const key = FRENCH_SETS[set.id]?.tcgdexId || set.id
      // Série japonaise sans logo : celui de TCGdex en japonais (relevé chaque jour).
      if (set.language === 'ja' && !isOfficialLogoUrl(set.logo)) {
        const jaId = japaneseTcgdexSetId(set.id)
        const jaLogo = jaId ? frPrices.logos.get(`ja:${jaId}`) : undefined
        if (jaLogo) return { ...set, logo: jaLogo }
      }
      const logo = frPrices.logos.get(key)
      // Séries mises en avant (FR) : le nombre de cartes vient des prix du jour.
      // Séries du catalogue PSA : la version française peut compter plus de cartes (celles
      // jamais gradées), ajoutées à l'ouverture de la série.
      const frCount = FRENCH_SETS[set.id] ? frPrices.counts.get(key) : undefined
      const cardCount =
        set.language === 'en' && frCount
          ? Math.max(set.cardCount ?? 0, frCount)
          : set.cardCount || (set.language === 'fr' ? frPrices.counts.get(key) : undefined)
      const next = cardCount !== set.cardCount ? { ...set, cardCount } : set
      return logo && set.language === 'fr' && !isOfficialLogoUrl(set.logo)
        ? { ...next, logo, logoFallback: set.logo }
        : next
    })
  }, [hunt, frPrices])

  useEffect(() => {
    preloadImages(allCollectionSets.map((set) => set.logo))
  }, [allCollectionSets])
  // L’index de recherche n’est pas utile au premier affichage : on le prépare juste après.
  const [searchIndexHunt, setSearchIndexHunt] = useState<PsaHuntData | null>(null)
  useEffect(() => {
    if (!hunt) {
      setSearchIndexHunt(null)
      return
    }
    let cancelled = false
    const run = () => {
      if (!cancelled) setSearchIndexHunt(hunt)
    }
    if (typeof window.requestIdleCallback === 'function') {
      const idleId = window.requestIdleCallback(run, { timeout: 400 })
      return () => {
        cancelled = true
        window.cancelIdleCallback(idleId)
      }
    }
    const timer = window.setTimeout(run, 0)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [hunt])
  const huntSearchIndex = useMemo(
    () => getHuntSearchIndex(searchIndexHunt, HUNT_TO_COLLECTION_SET),
    [searchIndexHunt],
  )
  const visibleHuntSearchIndex = useMemo(() => {
    if (showSpecialProducts) return huntSearchIndex
    return huntSearchIndex.filter((entry) => !SPECIAL_PRODUCT_SET_IDS.has(entry.huntSetId))
  }, [huntSearchIndex, showSpecialProducts])

  const activeSet =
    isCollectionTab && selectedSetId !== 'all'
      ? (allCollectionSets.find((s) => s.id === selectedSetId) ?? null)
      : null
  const isAllSets = isCollectionTab && selectedSetId === 'all'

  useEffect(() => {
    if (!activeSet || activeSet.featured || activeSet.language === 'ja') return
    if (activeSet.id in tcgdexFrBySet) return
    let cancelled = false
    fetchTcgdexFrenchSet(activeSet.id)
      .then((map) => {
        if (!cancelled) {
          setTcgdexFrBySet((prev) => ({ ...prev, [activeSet.id]: map }))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeSet, tcgdexFrBySet])

  useEffect(() => {
    if (!activeSet || activeSet.featured || activeSet.language !== 'ja') return
    if (!japaneseTcgdexSetId(activeSet.id)) return
    if (activeSet.id in tcgdexJaBySet) return
    let cancelled = false
    fetchTcgdexJapaneseSet(activeSet.id)
      .then((map) => {
        if (!cancelled) {
          setTcgdexJaBySet((prev) => ({ ...prev, [activeSet.id]: map }))
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [activeSet, tcgdexJaBySet])

  // Variation de prix sur 30 jours : les bulles servent seulement à ce pourcentage.
  const [bubbleRows, setBubbleRows] = useState<Array<[string, number, number | null]> | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (cancelled || !json?.cards) return
        setBubbleRows(
          (json.cards as Array<[string, number, unknown, unknown, number | null]>).map((r) => [
            r[0],
            r[1],
            r[4],
          ]),
        )
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  // Toutes les cartes possédées (identifiants), toutes séries confondues.
  const ownedCardIds = useMemo(() => {
    const ids = new Set<string>()
    for (const map of Object.values(collections)) {
      for (const [key, status] of Object.entries(map)) {
        if (cardCount(status) > 0) ids.add(key.replace(/:reverse$/, ''))
      }
    }
    return ids
  }, [collections])

  // Master set : chaque version possédée compte (normale et reverse séparément).
  const ownedMasterBySet = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const [setId, map] of Object.entries(collections)) {
      let n = 0
      for (const status of Object.values(map)) if (cardCount(status) > 0) n++
      if (n > 0) counts[setId] = n
    }
    return counts
  }, [collections])

  const ownedCountBySet = useMemo(() => {
    const counts: Record<string, number> = {}
    for (const [setId, map] of Object.entries(collections)) {
      // Une carte compte une fois, qu'on ait la version normale, la reverse ou les deux.
      const ids = new Set<string>()
      for (const [key, status] of Object.entries(map)) {
        if (cardCount(status) > 0) ids.add(key.replace(/:reverse$/, ''))
      }
      const n = ids.size
      if (n > 0) counts[setId] = n
    }
    return counts
  }, [collections])

  // Recherche toutes séries ; si rien ne sort, on retente avec le nom de Pokémon
  // le plus proche (« draucafeu » → « dracaufeu »).
  const globalSearch = useMemo(() => {
    const none = { ids: [] as string[], query: deferredQuery, corrected: null as string | null }
    if (!isAllSets || deferredQuery.trim().length < 2) return none
    const ids = findHuntSetIds(visibleHuntSearchIndex, deferredQuery, 200)
    if (ids.length > 0) return { ids, query: deferredQuery, corrected: null }
    // « 199/165 » : on trouve les séries par le numéro, le total sert ensuite à filtrer.
    const numberOnly = deferredQuery.replace(/(\d+)\s*\/\s*\d+/, '$1')
    if (numberOnly !== deferredQuery) {
      const byNumber = findHuntSetIds(visibleHuntSearchIndex, numberOnly, 200)
      if (byNumber.length) return { ids: byNumber, query: deferredQuery, corrected: null }
    }
    const corrected = correctQuery(deferredQuery)
    if (!corrected) return none
    const fixedIds = findHuntSetIds(visibleHuntSearchIndex, corrected, 200)
    return fixedIds.length ? { ids: fixedIds, query: corrected, corrected } : none
  }, [isAllSets, visibleHuntSearchIndex, deferredQuery])
  const globalSearchSetIds = globalSearch.ids

  const tcgdexFrBySetRef = useRef(tcgdexFrBySet)
  tcgdexFrBySetRef.current = tcgdexFrBySet
  const tcgdexJaBySetRef = useRef(tcgdexJaBySet)
  tcgdexJaBySetRef.current = tcgdexJaBySet
  const tcgdexFetchRef = useRef(new Set<string>())

  useEffect(() => {
    if (!isAllSets) return
    let cancelled = false
    for (const setId of globalSearchSetIds.slice(0, 16)) {
      const set = allCollectionSets.find((s) => s.id === setId)
      if (!set || set.featured) continue
      if (set.language === 'ja') {
        if (!japaneseTcgdexSetId(setId)) continue
        if (setId in tcgdexJaBySetRef.current) continue
        if (tcgdexFetchRef.current.has(`ja:${setId}`)) continue
        tcgdexFetchRef.current.add(`ja:${setId}`)
        fetchTcgdexJapaneseSet(setId)
          .then((map) => {
            if (!cancelled) {
              setTcgdexJaBySet((prev) => (setId in prev ? prev : { ...prev, [setId]: map }))
            }
          })
          .catch(() => {
            tcgdexFetchRef.current.delete(`ja:${setId}`)
          })
        continue
      }
      if (setId in tcgdexFrBySetRef.current) continue
      if (tcgdexFetchRef.current.has(setId)) continue
      tcgdexFetchRef.current.add(setId)
      fetchTcgdexFrenchSet(setId)
        .then((map) => {
          if (!cancelled) {
            setTcgdexFrBySet((prev) => (setId in prev ? prev : { ...prev, [setId]: map }))
          }
        })
        .catch(() => {
          tcgdexFetchRef.current.delete(setId)
        })
    }
    return () => {
      cancelled = true
    }
  }, [isAllSets, globalSearchSetIds, allCollectionSets])

  const trackedSets = useMemo(() => {
    const needed = new Set<string>(SETS.map((s) => s.id))
    for (const setId of Object.keys(collections)) {
      if (Object.keys(collections[setId] ?? {}).length > 0) needed.add(setId)
    }
    for (const key of Object.keys(gradedMap)) {
      const setId = key.split('|')[0]
      if (setId) needed.add(setId)
    }
    for (const list of customLists.lists) {
      for (const key of list.selected) {
        const parsed = parseListItemKey(key)
        if (parsed) needed.add(parsed.setId)
      }
    }
    if (activeSet) needed.add(activeSet.id)
    for (const id of globalSearchSetIds) needed.add(id)
    return allCollectionSets.filter((s) => needed.has(s.id))
  }, [allCollectionSets, collections, customLists.lists, activeSet, globalSearchSetIds, gradedMap])

  useEffect(() => {
    let cancelled = false
    for (const set of trackedSets) {
      if (set.featured || set.language !== 'ja') continue
      if (!japaneseTcgdexSetId(set.id)) continue
      if (set.id in tcgdexJaBySetRef.current) continue
      if (tcgdexFetchRef.current.has(`ja:${set.id}`)) continue
      tcgdexFetchRef.current.add(`ja:${set.id}`)
      fetchTcgdexJapaneseSet(set.id)
        .then((map) => {
          if (!cancelled) {
            setTcgdexJaBySet((prev) => (set.id in prev ? prev : { ...prev, [set.id]: map }))
          }
        })
        .catch(() => {
          tcgdexFetchRef.current.delete(`ja:${set.id}`)
        })
    }
    return () => {
      cancelled = true
    }
  }, [trackedSets])

  // Cartes déjà construites par série : on ne les refait que si le catalogue ou
  // les noms FR de cette série changent (avant : toutes les séries à chaque lettre tapée).
  // Prix Cardmarket du jour (cartes françaises) : appliqués à toutes les séries.
  useEffect(() => {
    let cancelled = false
    void loadFrPrices().then((lookup) => {
      if (!cancelled && lookup) setFrPrices(lookup)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const allCardsBySetRaw = useMemo(() => {
    const next: Record<string, PokemonCard[]> = { ...cardsBySet }
    if (!hunt) return next
    const cache = BUILT_SETS
    for (const set of trackedSets) {
      if (set.featured) continue
      // Toujours reconstruire avec les données FR TCGdex dès qu’elles arrivent
      // (sinon on garderait les noms/images anglais du 1er passage).
      const fr = tcgdexFrBySet[set.id]
      const ja = tcgdexJaBySet[set.id]
      const hit = cache.get(set.id)
      if (hit && hit.hunt === hunt && hit.fr === fr && hit.ja === ja) {
        next[set.id] = hit.cards
        continue
      }
      const built = buildCatalogSetCards(set.id, hunt, fr, ja)
      cache.set(set.id, { hunt, fr, ja, cards: built })
      next[set.id] = built
    }
    return next
  }, [cardsBySet, hunt, trackedSets, tcgdexFrBySet, tcgdexJaBySet])

  const allCardsBySet = useMemo(() => {
    if (!frPrices) return allCardsBySetRaw
    const next: Record<string, PokemonCard[]> = {}
    for (const [setId, list] of Object.entries(allCardsBySetRaw)) {
      const hit = PRICED_SETS.get(setId)
      if (hit && hit.src === list && hit.lookup === frPrices) {
        next[setId] = hit.out
        continue
      }
      const out = withFrPrices(list, frPrices)
      PRICED_SETS.set(setId, { src: list, lookup: frPrices, out })
      next[setId] = out
    }
    return next
  }, [allCardsBySetRaw, frPrices])

  // Cotes des cartes chargées dans le site, pour l'inventaire quand le fichier des prix FR
  // n'a pas la carte (anciennes séries comme Évolutions).
  // Les noms français (séries, dresseurs) alimentent la correction des fautes de frappe.
  useEffect(() => {
    addSearchVocabulary(trackedSets.map((set) => set.name))
    addSearchVocabulary(Object.values(allCardsBySet).flatMap((cards) => (cards ?? []).map((c) => c.name)))
  }, [trackedSets, allCardsBySet])

  const inventoryCardValue = useMemo(() => {
    const map = new Map<string, number>()
    const key = (set: string, num: string, variant: string) =>
      `${set}|${String(num).replace(/^0+(?=\d)/, '').toLowerCase()}|${variant}`
    for (const [setId, cards] of Object.entries(allCardsBySet)) {
      for (const card of cards) {
        const set = tcgdexSetOf({ ...card, setId }) ?? setId
        const num = card.localId ?? card.number
        if (card.prices?.eur != null) map.set(key(set, num, 'normal'), card.prices.eur)
        if (card.reversePrices?.eur != null) map.set(key(set, num, 'reverse'), card.reversePrices.eur)
      }
    }
    // Séries pas encore ouvertes dans le site : prix du catalogue PSA (même carte, autre
    // langue si besoin), clé par série du site et par série TCGdex française.
    for (const e of huntSearchIndex) {
      const sets = [e.collectionSetId, FRENCH_SETS[e.collectionSetId]?.tcgdexId].filter(
        (x): x is string => !!x,
      )
      for (const row of e.prices ?? []) {
        const variant = /reverse/i.test(row.printing) ? 'reverse' : row.printing === '' ? 'normal' : null
        const eur = variant ? toEur(row.usd) : null
        if (!variant || eur == null) continue
        for (const set of sets) {
          const k = key(set, e.number, variant)
          if (!map.has(k)) map.set(k, eur)
        }
      }
    }
    return (set: string, num: string, variant: 'normal' | 'reverse') => map.get(key(set, num, variant)) ?? null
  }, [allCardsBySet, huntSearchIndex])

  // Cartes japonaises du site, pour relier un achat dans l'inventaire.
  const inventoryJaCatalog = useMemo(() => huntCatalog(huntSearchIndex, 'ja'), [huntSearchIndex])
  // Versions anglaises (promos SWSH, Galerie…) : proposées seulement si rien d'autre ne sort.
  const inventoryEnCatalog = useMemo(() => huntCatalog(huntSearchIndex, 'en'), [huntSearchIndex])
  // Toutes les cartes de « Mes cartes » (série TCGdex, numéro, version, quantité) :
  // l'inventaire retrouve celles qui ne sont dans aucun achat.
  const inventoryOwnedCards = useMemo(() => {
    const out: Array<{ set: string; num: string; variant: 'normal' | 'reverse'; qty: number }> = []
    for (const [setId, map] of Object.entries(collections)) {
      const cards = allCardsBySet[setId]
      for (const [key, status] of Object.entries(map)) {
        const qty = cardCount(status)
        if (qty <= 0) continue
        const reverse = key.endsWith(':reverse')
        const cardId = key.replace(/:reverse$/, '')
        const card = cards?.find((c) => c.id === cardId)
        const set = card
          ? (tcgdexSetOf({ ...card, setId }) ?? setId)
          : (FRENCH_SETS[setId]?.tcgdexId ?? setId)
        const num = card ? (card.localId ?? card.number) : cardId.slice(cardId.lastIndexOf('-') + 1)
        out.push({ set, num, variant: reverse ? 'reverse' : 'normal', qty })
      }
    }
    return out
  }, [collections, allCardsBySet])

  // Cartes de « Mes cartes », pour que l'inventaire les propose en premier.
  const inventoryOwned = useMemo(() => {
    const keys = new Set<string>()
    const ids = new Set<string>()
    const nk = (n: string) => String(n).replace(/^0+(?=\d)/, '').toLowerCase()
    for (const [setId, map] of Object.entries(collections)) {
      const cards = allCardsBySet[setId]
      for (const [key, status] of Object.entries(map)) {
        if (cardCount(status) <= 0) continue
        const cardId = key.replace(/:reverse$/, '')
        ids.add(cardId)
        const card = cards?.find((c) => c.id === cardId)
        if (card) {
          keys.add(`${tcgdexSetOf({ ...card, setId }) ?? setId}|${nk(card.localId ?? card.number)}`)
        } else {
          const set = FRENCH_SETS[setId]?.tcgdexId ?? setId
          keys.add(`${set}|${nk(cardId.slice(cardId.lastIndexOf('-') + 1))}`)
        }
      }
    }
    return (c: { set: string; num: string; cardId?: string }) =>
      (c.cardId != null && ids.has(c.cardId)) || keys.has(`${c.set}|${nk(c.num)}`)
  }, [collections, allCardsBySet])

  // Identifiant de la carte dans le site (cotes PSA américaines de la fiche).
  const inventoryCardId = useMemo(() => {
    const map = new Map<string, string>()
    for (const [setId, cards] of Object.entries(allCardsBySet)) {
      for (const card of cards) {
        const set = tcgdexSetOf({ ...card, setId }) ?? setId
        const num = String(card.localId ?? card.number).replace(/^0+(?=\d)/, '').toLowerCase()
        map.set(`${set}|${num}`, card.id)
      }
    }
    return (set: string, num: string) => map.get(`${set}|${String(num).replace(/^0+(?=\d)/, '').toLowerCase()}`) ?? null
  }, [allCardsBySet])


  const cards = activeSet ? (allCardsBySet[activeSet.id] ?? EMPTY_CARDS) : EMPTY_CARDS

  // Master set de chaque tuile : même liste et même cote que le tableau
  // (normales + reverse). Les bulles ne servent plus qu’à la variation.
  const seriesValues = useMemo(() => {
    const out: Record<string, SetValue> = {}
    if (tab !== 'series') return out

    const changeByHuntSet = new Map<string, number | null>()
    if (hunt && bubbleRows) {
      const setOf = new Map(hunt.cards.map((c) => [c.cardId, c.set.id]))
      const sums = new Map<string, { value: number; now: number; ref: number }>()
      for (const [cardId, eur, ch30] of bubbleRows) {
        const setId = setOf.get(cardId)
        if (!setId || !(eur > 0)) continue
        const sum = sums.get(setId) ?? { value: 0, now: 0, ref: 0 }
        sum.value += eur
        if (ch30 != null && ch30 > -95) {
          sum.now += eur
          sum.ref += eur / (1 + ch30 / 100)
        }
        sums.set(setId, sum)
      }
      for (const [setId, sum] of sums) {
        changeByHuntSet.set(
          setId,
          sum.ref > 0 && sum.now >= sum.value * 0.5 ? (sum.now / sum.ref - 1) * 100 : null,
        )
      }
    }

    for (const set of allCollectionSets) {
      let list = allCardsBySet[set.id]
      if (!list?.length && hunt && !set.featured) {
        const fr = tcgdexFrBySet[set.id]
        const ja = tcgdexJaBySet[set.id]
        const hit = BUILT_SETS.get(set.id)
        if (hit && hit.hunt === hunt && hit.fr === fr && hit.ja === ja) {
          list = hit.cards
        } else {
          list = buildCatalogSetCards(set.id, hunt, fr, ja)
          BUILT_SETS.set(set.id, { hunt, fr, ja, cards: list })
        }
        if (frPrices) {
          const priced = PRICED_SETS.get(set.id)
          if (priced && priced.src === list && priced.lookup === frPrices) list = priced.out
          else {
            const pricedOut = withFrPrices(list, frPrices)
            PRICED_SETS.set(set.id, { src: list, lookup: frPrices, out: pricedOut })
            list = pricedOut
          }
        }
      }
      if (!list?.length) continue
      const value = masterSetValue(list)
      if (!(value > 0)) continue
      const huntId = set.huntSetId ?? set.id
      let change30 = changeByHuntSet.get(huntId) ?? null
      if (set.language === 'fr' && frPrices) {
        const frChange = frPrices.setValues.get(FRENCH_SETS[set.id]?.tcgdexId || set.id)?.change30
        if (frChange != null) change30 = frChange
      }
      const base = baseSetTotals(list)
      // Ce qu'il reste à payer pour chaque objectif, d'après les cartes déjà possédées.
      const owned = collections[set.id] ?? {}
      let baseOwned = 0
      let baseLeft = 0
      let fullLeft = 0
      let masterLeft = 0
      let ownsAny = false
      for (const card of list) {
        const hasN = cardCount(owned[card.id]) > 0
        const hasR = cardCount(owned[`${card.id}:reverse`]) > 0
        if (hasN || hasR) ownsAny = true
        const n = card.hasNormal === false ? 0 : euroValue(card, 'normal')
        const r = card.hasReverse ? euroValue(card, 'reverse') : 0
        const one = n > 0 ? n : r
        if (!hasN && !hasR) {
          fullLeft += one
          if (base && isBaseCard(card)) baseLeft += one
        } else if (base && isBaseCard(card)) baseOwned++
        if (card.hasNormal !== false && !hasN) masterLeft += n
        if (card.hasReverse && !hasR) masterLeft += r
      }
      out[set.id] = {
        value,
        change30,
        ...setTotals(list),
        ...(base ?? {}),
        ...(base ? { baseOwned } : {}),
        ...(ownsAny ? { left: { base: baseLeft, full: fullLeft, master: masterLeft } } : {}),
      }
    }
    return out
  }, [
    tab,
    hunt,
    bubbleRows,
    allCollectionSets,
    allCardsBySet,
    tcgdexFrBySet,
    tcgdexJaBySet,
    frPrices,
    collections,
  ])

  useEffect(() => {
    if (!detailCard || detailCard.tcgdexId) return
    const latest = allCardsBySet[detailCard.setId]?.find((card) => card.id === detailCard.id)
    if (latest?.tcgdexId) setDetailCard(latest)
  }, [allCardsBySet, detailCard])

  /** Ouvre une carte française (identifiant TCGdex, ex. sv03.5-199) dans la Collection. */
  const openFrenchCard = useCallback(
    (tcgdexCardId: string, localId: string) => {
      const tcgdexSetId = tcgdexCardId.slice(0, tcgdexCardId.lastIndexOf('-'))
      const set = allCollectionSets.find(
        (candidate) =>
          candidate.id === tcgdexSetId || FRENCH_SETS[candidate.id]?.tcgdexId === tcgdexSetId,
      )
      if (!set) return
      returnScroll.current = window.scrollY
      setReturnTab(tab)
      setCatalogCard(null)
      setCatalogGrade(null)
      setDetailGrade(null)
      setQuery('')
      setSelectedSetId(set.id)
      setTab('collection')
      setPendingDetail({ setId: set.id, number: localId })
      window.scrollTo({ top: 0 })
    },
    [allCollectionSets, tab],
  )

  useEffect(() => {
    if (!pendingDetail) return
    const list = allCardsBySet[pendingDetail.setId]
    if (!list?.length) return
    const wanted = pendingDetail.number.replace(/^0+(?=\d)/, '').toLowerCase()
    const card = list.find(
      (candidate) => candidate.number.replace(/^0+(?=\d)/, '').toLowerCase() === wanted,
    )
    setPendingDetail(null)
    if (card) {
      setScannedCondition(null)
      setDetailGrade(null)
      setDetailCard(card)
    }
  }, [pendingDetail, allCardsBySet])

  const getActiveStatus = useCallback(
    (cardId: string, variant: CardVariant): CardStatus =>
      activeSet ? getStatus(activeSet.id, cardId, variant) : 'missing',
    [activeSet, getStatus],
  )

  type EnrichedCard = {
    card: PokemonCard
    setId: string
    setName: string
    normalStatus: CardStatus
    reverseStatus: CardStatus
    normalCount: number
    reverseCount: number
  }

  const rarities = useMemo(() => {
    const set = new Set(cards.map((c) => c.rarity))
    return sortRarities([...set])
  }, [cards])

  // Objectif (Base / Full / Master / Reverses) : seulement ceux qui ont un sens pour la série.
  const goals = useMemo(() => goalsFor(cards), [cards])
  const activeGoal: CollectionGoal = isAllSets ? 'full' : goals.includes(goal) ? goal : 'full'

  const activeCatalogPopulation = useMemo(() => {
    if (!activeSet || activeSet.featured || !hunt) return null
    return buildCatalogSetPopulation(activeSet.id, hunt)
  }, [activeSet, hunt])

  const populationFile = activeSet
    ? (populationBySet[activeSet.id] ?? activeCatalogPopulation ?? null)
    : null
  const setHasPopulation = populationFile != null && Object.keys(populationFile.cards).length > 0
  const populationRank = useMemo(() => {
    if (!setHasPopulation || !populationFile) {
      return { rankById: new Map<string, number>(), comparable: 0 }
    }
    return rankByPsa10(
      cards.map((card) => ({
        id: card.id,
        printings: populationFile.cards[card.id]?.printings,
      })),
    )
  }, [cards, populationFile, setHasPopulation])

  const potentialByCardId = useMemo(() => {
    const map = new Map<string, CardPotential>()
    const huntSetId = activeSet
      ? (activeSet.huntSetId ?? COLLECTION_HUNT_SET[activeSet.id])
      : undefined
    if (!hunt || !huntSetId) return map
    const byNumber = new Map<string, PsaHuntData['cards']>()
    for (const row of hunt.cards) {
      if (row.set.id !== huntSetId || row.set.language === 'fr') continue
      const list = byNumber.get(row.number) ?? []
      list.push(row)
      byNumber.set(row.number, list)
    }
    for (const card of cards) {
      const rows = byNumber.get(card.number)
      if (!rows?.length) continue
      const primary = primaryPrinting(populationFile?.cards[card.id]?.printings)
      const match = (primary ? rows.find((row) => row.printing === primary.label) : null) ?? rows[0]
      const potential = cardPotential(
        match.psa10,
        match.total,
        toEur(match.psa10Usd),
        toEur(match.rawUsd),
      )
      if (potential.level !== 'unknown') map.set(card.id, potential)
    }
    return map
  }, [hunt, activeSet, cards, populationFile])

  const [preGradeIncoming, setPreGradeIncoming] = useState<{
    target: ScanTarget
    previewUrl: string | null
    backUrl: string | null
    surface?: SurfaceAuto | null
  } | null>(null)
  const needsScanTargets = tab === 'scan' || tab === 'pregrade'
  const scanTargets = useMemo(
    () => (needsScanTargets ? buildScanTargets(cardsBySet, hunt) : []),
    [needsScanTargets, cardsBySet, hunt],
  )

  const enriched = useMemo((): EnrichedCard[] => {
    if (isAllSets) {
      if (deferredQuery.trim().length < 2) return []
      const setRank = new Map(globalSearchSetIds.map((id, index) => [id, index]))
      const rows: EnrichedCard[] = []
      for (const set of trackedSets) {
        // Séries locales (déjà chargées) : cherchées même absentes du catalogue du jour.
        if (!setRank.has(set.id) && !set.featured) continue
        if (!showSpecialProducts && isSpecialProductSet(set)) continue
        for (const card of allCardsBySet[set.id] ?? []) {
          if (
            !matchesQuery(cardText(card, set.name), globalSearch.query)
          ) {
            continue
          }
          rows.push({
            card,
            setId: set.id,
            setName: set.name,
            normalStatus: getStatus(set.id, card.id, 'normal'),
            reverseStatus: card.hasReverse
              ? getStatus(set.id, card.id, 'reverse')
              : ('missing' as CardStatus),
            normalCount: getCount(set.id, card.id, 'normal'),
            reverseCount: card.hasReverse ? getCount(set.id, card.id, 'reverse') : 0,
          })
        }
      }
      rows.sort((a, b) => {
        const ra = setRank.get(a.setId) ?? 999
        const rb = setRank.get(b.setId) ?? 999
        if (ra !== rb) return ra - rb
        return a.card.number.localeCompare(b.card.number, undefined, { numeric: true })
      })
      return rows.slice(0, 180)
    }
    if (!activeSet) return []
    return cards.map((card) => ({
      card,
      setId: activeSet.id,
      setName: activeSet.name,
      normalStatus: getStatus(activeSet.id, card.id, 'normal'),
      reverseStatus: card.hasReverse
        ? getStatus(activeSet.id, card.id, 'reverse')
        : ('missing' as CardStatus),
      normalCount: getCount(activeSet.id, card.id, 'normal'),
      reverseCount: card.hasReverse ? getCount(activeSet.id, card.id, 'reverse') : 0,
    }))
  }, [
    isAllSets,
    deferredQuery,
    trackedSets,
    globalSearchSetIds,
    globalSearch.query,
    allCardsBySet,
    getStatus,
    getCount,
    activeSet,
    cards,
    showSpecialProducts,
  ])

  // Types de cartes présents (Méga-EX, GX, VMAX…), dans l'ordre de CARD_TYPES.
  const cardKinds = useMemo(() => {
    const present = new Set(enriched.map((e) => cardTypeOf(e.card.name)).filter(Boolean))
    return CARD_TYPES.filter((t) => present.has(t))
  }, [enriched])

  const stats = useMemo(() => {
    const acc = {
      owned: 0,
      missing: 0,
      ownedValue: 0,
      missingValue: 0,
      totalSlots: 0,
    }
    for (const { card, normalStatus, reverseStatus, normalCount, reverseCount } of enriched) {
      acc.totalSlots += 1
      trackSlot(normalStatus, euroValue(card, 'normal'), acc, normalCount)
      if (card.hasReverse) {
        acc.totalSlots += 1
        trackSlot(reverseStatus, euroValue(card, 'reverse'), acc, reverseCount)
      }
    }
    return {
      ...acc,
      progress: acc.totalSlots ? (acc.owned / acc.totalSlots) * 100 : 0,
    }
  }, [enriched])

  /** Nombre de cartes cochées, toutes séries confondues. */
  const ownedTotal = useMemo(
    () =>
      Object.values(collections).reduce(
        (sum, set) => sum + Object.values(set ?? {}).filter((v) => cardCount(v) > 0).length,
        0,
      ),
    [collections],
  )

  /** Noms des cartes possédées (une fois par carte), pour les compteurs de l'onglet Pokémon. */
  const ownedNames = useMemo(
    () =>
      trackedSets.flatMap((set) =>
        (allCardsBySet[set.id] ?? [])
          .filter((card) => getCount(set.id, card.id, 'normal') + getCount(set.id, card.id, 'reverse') > 0)
          .map((card) => card.name),
      ),
    [trackedSets, allCardsBySet, getCount],
  )

  const globalOwnedValue = useMemo(() => {
    let total = 0
    for (const set of trackedSets) {
      for (const card of allCardsBySet[set.id] ?? []) {
        for (const variant of ['normal', 'reverse'] as const) {
          if (variant === 'reverse' && !card.hasReverse) continue
          const copies = getCount(set.id, card.id, variant)
          if (copies <= 0) continue
          const graded = gradedMap[gradedKey(set.id, card.id, variant)]
          const unit =
            graded?.value != null && graded.value > 0 ? graded.value : euroValue(card, variant)
          total += unit * copies
        }
      }
    }
    return total
  }, [trackedSets, allCardsBySet, getCount, gradedMap])

  const visibleResult = useMemo(() => {
    const baseQuery = isAllSets ? globalSearch.query : deferredQuery
    const runFilter = (searchText: string) => {
      const q = searchText.trim().toLowerCase()
      return enriched.filter(({ card, setName, normalStatus, reverseStatus }) => {
        const row = { card, normalStatus, reverseStatus }
        if (!inGoal(card, activeGoal)) return false
        if (filter === 'owned' && !ownedForGoal(row, activeGoal)) return false
        if (filter === 'missing' && ownedForGoal(row, activeGoal)) return false

        if (rarity !== 'all' && card.rarity !== rarity) return false
        if (cardKind !== 'all' && cardTypeOf(card.name) !== cardKind) return false
        if (!q) return true
        // Le nom de la série compte aussi : « Dracaufeu Pokémon GO 10 ».
        return matchesQuery(cardText(card, setName), searchText)
      })
    }
    let list = runFilter(baseQuery)
    let corrected: string | null = isAllSets ? globalSearch.corrected : null
    if (!isAllSets && list.length === 0 && deferredQuery.trim().length >= 3) {
      const fixed = correctQuery(deferredQuery)
      if (fixed) {
        const retry = runFilter(fixed)
        if (retry.length) {
          list = retry
          corrected = fixed
        }
      }
    }

    const activePop = populationFile
    // Full set : on trie sur la version la moins chère, celle qu'on achètera.
    // Reverses : la cote de la reverse ; Full/Base manquantes : la version la moins chère.
    const price = (c: PokemonCard) =>
      activeGoal === 'reverse'
        ? euroValue(c, 'reverse')
        : filter === 'missing' && (activeGoal === 'full' || activeGoal === 'base')
          ? cheapestValue(c)
          : euroValue(c)
    list = [...list].sort((a, b) => {
      if (sort === 'name') return a.card.name.localeCompare(b.card.name, 'fr')
      if (sort === 'price-asc') return price(a.card) - price(b.card)
      if (sort === 'price-desc') return price(b.card) - price(a.card)
      if (sort === 'pop-asc' || sort === 'pop-desc') {
        const left = populationSortGroup(activePop?.cards[a.card.id]?.printings)
        const right = populationSortGroup(activePop?.cards[b.card.id]?.printings)
        if (left.group !== right.group) return left.group - right.group
        return sort === 'pop-asc' ? left.rate - right.rate : right.psa10 - left.psa10
      }
      return Number.parseInt(a.card.number, 10) - Number.parseInt(b.card.number, 10)
    })
    return { list, corrected }
  }, [
    enriched,
    deferredQuery,
    isAllSets,
    globalSearch.query,
    globalSearch.corrected,
    filter,
    activeGoal,
    rarity,
    cardKind,
    sort,
    populationFile,
  ])
  const visible = visibleResult.list

  // Valeur des cartes affichées pour l'objectif : ce qu'on a, et ce qu'il reste à payer.
  const shownValue = useMemo(() => {
    let owned = 0
    let missing = 0
    for (const row of visible) {
      owned += ownedValueForGoal(row, activeGoal)
      missing += missingValueForGoal(row, activeGoal)
    }
    return { owned, missing }
  }, [visible, activeGoal])

  useEffect(() => {
    setFilter('all')
    setGoal('full')
    setShowFilters(false)
    setShowProgress(false)
    setRarity('all')
    setCardKind('all')
    setSort('price-desc')
    setOpenTool(null)
    try {
      localStorage.setItem(LAST_TAB_KEY, tab)
      if (tab === 'collection') {
        localStorage.setItem(LAST_SET_KEY, selectedSetId)
      }
    } catch {
      /* ignore */
    }
  }, [tab, selectedSetId])

  useEffect(() => {
    const previous = previousSetIdRef.current
    previousSetIdRef.current = selectedSetId
    // Ne vide la recherche que quand on change d’une série à une autre série.
    if (selectedSetId !== 'all' && previous !== 'all' && previous !== selectedSetId) {
      setQuery('')
    }
  }, [selectedSetId])

  function searchInAllSets() {
    setSelectedSetId('all')
    setTab('collection')
  }

  function goHome() {
    setTab('accueil')
    setDetailCard(null)
    setDetailGrade(null)
    setCatalogCard(null)
    setCatalogGrade(null)
    setScannedCondition(null)
    setOpenTool(null)
    setQuery('')
    setFilter('all')
    setRarity('all')
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  function searchPokemonEverywhere(name: string) {
    const next = name.trim()
    if (next.length < 2) return
    // Fixe la requête avant de basculer sur « Toutes », pour ne pas arriver sur une page vide.
    setQuery(next)
    setFilter('all')
    setRarity('all')
    setTab('collection')
    setSelectedSetId('all')
  }


  const statusCounts = useMemo(() => {
    let all = 0
    let owned = 0
    for (const row of enriched) {
      if (!inGoal(row.card, activeGoal)) continue
      all += 1
      if (ownedForGoal(row, activeGoal)) owned += 1
    }
    return { all, owned, missing: all - owned }
  }, [enriched, activeGoal])

  const progressRows = useMemo(
    () => (isAllSets ? [] : rarityProgress(enriched, rarities)),
    [isAllSets, enriched, rarities],
  )

  const hasActiveCollectionFilters =
    query.trim() !== '' ||
    filter !== 'all' ||
    activeGoal !== 'full' ||
    rarity !== 'all' ||
    cardKind !== 'all' ||
    sort !== 'price-desc'

  const activeFilterCount = (rarity !== 'all' ? 1 : 0) + (cardKind !== 'all' ? 1 : 0)

  function clearCollectionFilters() {
    setQuery('')
    setFilter('all')
    setGoal('full')
    setRarity('all')
    setCardKind('all')
    setSort('price-desc')
  }

  const collectionSetIndex = useMemo(() => {
    const byId = new Map<string, string>()
    const byName = new Map<string, string>()
    const key = (n: string) =>
      n
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .replace(/[^a-z0-9]/g, '')
    for (const set of allCollectionSets) {
      byId.set(set.id, set.id)
      if (set.huntSetId) byId.set(set.huntSetId, set.id)
      if (!byName.has(key(set.name))) byName.set(key(set.name), set.id)
    }
    return { byId, byName, key }
  }, [allCollectionSets])

  // ---- Bouton « Retour » : historique de navigation (onglet, série, recherche, défilement).
  type NavSnap = { tab: AppTab; setId: string | 'all'; query: string; scroll: number }
  const navStack = useRef<NavSnap[]>([])
  const navCurrent = useRef<NavSnap | null>(null)
  const navRestoring = useRef(false)
  const [navDepth, setNavDepth] = useState(0)
  // Pages quittées avec « Retour » : la flèche « Suivant » y ramène.
  const navForward = useRef<NavSnap[]>([])
  const [fwdDepth, setFwdDepth] = useState(0)
  // Un historique par onglet : Retour / Suivant restent dans l'onglet en cours,
  // changer d'onglet n'ajoute rien à l'historique.
  const tabStacks = useRef(new Map<AppTab, { back: NavSnap[]; fwd: NavSnap[] }>())

  useEffect(() => {
    const onScroll = () => {
      if (navCurrent.current) navCurrent.current.scroll = window.scrollY
    }
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => window.removeEventListener('scroll', onScroll)
  }, [])

  useEffect(() => {
    const prev = navCurrent.current
    navCurrent.current = { tab, setId: selectedSetId, query, scroll: 0 }
    if (navRestoring.current) {
      navRestoring.current = false
      return
    }
    if (prev && prev.tab !== tab) {
      // Changement d'onglet : on garde l'historique de l'onglet quitté et on reprend celui du nouveau.
      tabStacks.current.set(prev.tab, { back: navStack.current, fwd: navForward.current })
      const st = tabStacks.current.get(tab) ?? { back: [], fwd: [] }
      navStack.current = st.back
      navForward.current = st.fwd
      setNavDepth(st.back.length)
      setFwdDepth(st.fwd.length)
      window.scrollTo({ top: 0 })
    } else if (prev && prev.setId !== selectedSetId) {
      // Nouvelle navigation : l'avant n'existe plus (comme dans un navigateur).
      navForward.current = []
      setFwdDepth(0)
      navStack.current.push(prev)
      if (navStack.current.length > 50) navStack.current.shift()
      setNavDepth(navStack.current.length)
      try {
        pushPage({ pokedoc: navStack.current.length })
      } catch {
        /* historique indisponible */
      }
      // Nouvelle page : on repart du haut (sinon on arrive au milieu, ou en bas, de la page).
      if (prev.tab !== tab) window.scrollTo({ top: 0 })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, selectedSetId])

  useEffect(() => {
    if (navCurrent.current) navCurrent.current.query = query
  }, [query])

  const goBackRef = useRef<() => void>(() => {})
  goBackRef.current = () => {
    const snap = navStack.current.pop()
    setNavDepth(navStack.current.length)
    if (!snap) return
    if (navCurrent.current) {
      navForward.current.push({ ...navCurrent.current, scroll: window.scrollY })
      setFwdDepth(navForward.current.length)
    }
    setDetailCard(null)
    setDetailGrade(null)
    setCatalogCard(null)
    setCatalogGrade(null)
    if (snap.tab !== tab || snap.setId !== selectedSetId) navRestoring.current = true
    setTab(snap.tab)
    setSelectedSetId(snap.setId)
    setQuery(snap.query)
    window.setTimeout(() => window.scrollTo({ top: snap.scroll }), 60)
  }

  useEffect(() => {
    const onPop = () => {
      if (!handleOverlayPop()) goBackRef.current()
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  const goForward = () => {
    const snap = navForward.current.pop()
    setFwdDepth(navForward.current.length)
    if (!snap) return
    if (navCurrent.current) {
      navStack.current.push({ ...navCurrent.current, scroll: window.scrollY })
      setNavDepth(navStack.current.length)
      try {
        pushPage({ pokedoc: navStack.current.length })
      } catch {
        /* historique indisponible */
      }
    }
    setDetailCard(null)
    setDetailGrade(null)
    setCatalogCard(null)
    setCatalogGrade(null)
    if (snap.tab !== tab || snap.setId !== selectedSetId) navRestoring.current = true
    setTab(snap.tab)
    setSelectedSetId(snap.setId)
    setQuery(snap.query)
    window.setTimeout(() => window.scrollTo({ top: snap.scroll }), 60)
  }

  // Dans une série sans historique (page rechargée, lien direct…) : Retour ramène à la liste des séries.
  const canGoUp = navDepth === 0 && selectedSetId !== 'all'
  const goBack = () => {
    if (navStack.current.length === 0) {
      if (selectedSetId !== 'all') {
        setDetailCard(null)
        setCatalogCard(null)
        setSelectedSetId('all')
        window.scrollTo({ top: 0 })
      }
      return
    }
    // Passe par l'historique du navigateur : le geste « retour » du téléphone fait pareil.
    window.history.back()
  }

  const navLinks = useMemo<NavLinksApi>(
    () => ({
      resolveSeries: (setId, name) => {
        const { byId, byName, key } = collectionSetIndex
        const alias = frenchPsaAlias(setId)
        return (
          byId.get(setId) ??
          (alias ? byId.get(alias) : undefined) ??
          (name ? byName.get(key(name)) : undefined) ??
          null
        )
      },
      openSeries: (collectionSetId) => {
        setDetailCard(null)
        setDetailGrade(null)
        setCatalogCard(null)
        setCatalogGrade(null)
        setReturnTab(null)
        setQuery('')
        setFilter('all')
        setRarity('all')
        setSelectedSetId(collectionSetId)
        setTab('collection')
        window.scrollTo({ top: 0 })
      },
      openPokemon: (name) => {
        setDetailCard(null)
        setDetailGrade(null)
        setCatalogCard(null)
        setCatalogGrade(null)
        setReturnTab(null)
        searchPokemonEverywhere(name)
        window.scrollTo({ top: 0 })
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [collectionSetIndex],
  )

  /** Même fiche partout (séries, collection, marché, recherche…). */
  const renderCardSheet = (
    sheetCard: PokemonCard,
    onClose: () => void,
    grade: 'normal' | 'reverse' | null,
    huntRef?: PsaHuntCard | null,
  ) => {
    // Carte du catalogue (même source que les opportunités du marché) : identifiant, rareté,
    // population et historique viennent d'elle, pour que la fiche et la liste soient d'accord.
    const ref =
      huntRef ??
      hunt?.cards.find((c) => c.cardId === sheetCard.id && !/reverse/i.test(c.printing)) ??
      null
    const catalogRef = ref
      ? {
          cardId: ref.cardId,
          setId: ref.set.id,
          language: ref.set.language,
          name: ref.name,
          number: ref.number,
          rarity: ref.rarity,
          total: ref.total,
          psa10: ref.psa10,
          sameRarityCount: new Set(
            (hunt?.cards ?? [])
              .filter(
                (c) =>
                  c.set.id === ref.set.id &&
                  c.rarity === ref.rarity &&
                  !/reverse/i.test(c.printing),
              )
              .map((c) => c.cardId),
          ).size,
        }
      : null
    const detailPop =
      populationBySet[sheetCard.setId] ??
      (sheetCard.setId === activeSet?.id ? populationFile : null)
    return (
      <CardDetailSheet
        hunt={hunt}
        frPrices={frPrices}
        card={sheetCard}
        setCards={allCardsBySet[sheetCard.setId] ?? null}
        setName={allCollectionSets.find((s) => s.id === sheetCard.setId)?.name ?? null}
        setLanguage={allCollectionSets.find((s) => s.id === sheetCard.setId)?.language ?? null}
        setYear={setReleaseYear(allCollectionSets.find((s) => s.id === sheetCard.setId))}
        catalogRef={catalogRef}
        onClose={onClose}
        onAddPurchase={(variant) => {
          const setName = allCollectionSets.find((s) => s.id === sheetCard.setId)?.name ?? null
          startQuickPurchase(pickEntryOf(sheetCard.setId, setName, sheetCard, variant))
          onClose()
          setTab('inventaire')
          window.scrollTo({ top: 0 })
        }}
        normalStatus={getStatus(sheetCard.setId, sheetCard.id, 'normal')}
        reverseStatus={
          sheetCard.hasReverse ? getStatus(sheetCard.setId, sheetCard.id, 'reverse') : 'missing'
        }
        normalCount={getCount(sheetCard.setId, sheetCard.id, 'normal')}
        reverseCount={sheetCard.hasReverse ? getCount(sheetCard.setId, sheetCard.id, 'reverse') : 0}
        onSetStatus={(variant, next) => setStatus(sheetCard.setId, sheetCard.id, next, variant)}
        onAdjustCount={(variant, delta) =>
          adjustCount(sheetCard.setId, sheetCard.id, delta, variant)
        }
        population={detailPop?.cards[sheetCard.id]?.printings ?? null}
        rank={
          sheetCard.setId === activeSet?.id
            ? (populationRank.rankById.get(sheetCard.id) ?? null)
            : null
        }
        comparableCount={sheetCard.setId === activeSet?.id ? populationRank.comparable : 0}
        sourceUrl={detailPop?.source ?? null}
        sourceName={detailPop?.sourceName ?? 'CardPrice'}
        censusDate={latestCensusDate(detailPop)}
        frenchSourceUrl={detailPop?.frenchSource ?? null}
        frenchSourceName={detailPop?.frenchSourceName ?? null}
        frenchCensusDate={detailPop?.frenchFetchedAt ?? null}
        potential={potentialByCardId.get(sheetCard.id) ?? null}
        scannedCondition={scannedCondition}
        initialGradeVariant={grade}
        listActions={
          <AddToListMenu
            compact
            lists={customLists.lists}
            setId={sheetCard.setId}
            cardId={sheetCard.id}
            createList={customLists.createList}
            addCard={customLists.addCard}
            removeCard={customLists.removeCard}
          />
        }
      />
    )
  }

  return (
    <LangProvider value="all">
      <NavLinksProvider value={navLinks}>
        <SearchSlotContext.Provider value={searchSlot}>
          <div
            className="app"
            data-veil={
              ['pepites', 'bulles', 'estimation', 'listes', 'doublons', 'inventaire', 'controle', 'liens'].includes(tab)
                ? ''
                : undefined
            }
          >
            <div
              className={
                isCollectionTab && (activeSet?.logo || activeSet?.chaseImage)
                  ? 'atmosphere has-set-art'
                  : 'atmosphere'
              }
              aria-hidden="true"
            >
              {isCollectionTab && activeSet?.logo ? (
                <img
                  src={activeSet.logo}
                  alt=""
                  className="set-page-logo"
                  onError={(e) => {
                    const img = e.currentTarget as HTMLImageElement
                    if (activeSet.logoFallback && img.dataset.fallbackTried !== '1') {
                      img.dataset.fallbackTried = '1'
                      img.src = activeSet.logoFallback
                    } else {
                      img.style.display = 'none'
                    }
                  }}
                />
              ) : null}
              {isCollectionTab && activeSet?.chaseImage ? (
                <img
                  src={activeSet.chaseImage}
                  alt=""
                  className="set-page-chase"
                  onError={(e) => {
                    ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                  }}
                />
              ) : null}
            </div>
            <MarketBubbleBackdrop />

            <header className={navCollapsed ? 'site-top is-collapsed' : 'site-top'}>
              <div className="site-top-head">
                <PokedocLogo onClick={goHome} />
              </div>
              <nav className="tabs" aria-label="Navigation">
                <button
                  type="button"
                  className={
                    tab === 'series' || tab === 'collection'
                      ? 'tab active nav-drop-trigger'
                      : 'tab nav-drop-trigger'
                  }
                  onClick={() => setTab('series')}
                  title="Séries"
                >
                  <NavIcon name="collection" />
                  <span className="tab-label">Séries</span>
                  {tab === 'collection' ? (
                    <span className="tab-series-pill">
                      {selectedSetId === 'all'
                        ? 'Toutes'
                        : (activeSet?.shortName ?? activeSet?.name ?? '')}
                    </span>
                  ) : null}
                </button>
                <button
                  type="button"
                  className={tab === 'pokemon' ? 'tab active tab-pokemon' : 'tab tab-pokemon'}
                  onClick={() => setTab('pokemon')}
                  title="Pokémon"
                >
                  <NavIcon name="pokemon" />
                  <span className="tab-label">Pokémon</span>
                </button>
                <button
                  type="button"
                  className={
                    tab === 'estimation' || tab === 'listes' || tab === 'doublons' || tab === 'inventaire' || tab === 'controle'
                      ? 'tab active tab-binder'
                      : 'tab tab-binder'
                  }
                  onClick={() => setTab('estimation')}
                  title="Collection"
                >
                  <NavIcon name="binder" />
                  <span className="tab-label">Collection</span>
                  <span className="tab-value">{money(globalOwnedValue)}</span>
                </button>
                <button
                  type="button"
                  className={
                    tab === 'pepites' || tab === 'bulles'
                      ? 'tab active tab-pepites'
                      : 'tab tab-pepites'
                  }
                  onClick={() => setTab('pepites')}
                  title="Marché"
                >
                  <NavIcon name="market" />
                  <span className="tab-label">Marché</span>
                </button>
                <button
                  type="button"
                  className={tab === 'liens' ? 'tab active' : 'tab'}
                  onClick={() => setTab('liens')}
                  title="Liens"
                >
                  <NavIcon name="links" />
                  <span className="tab-label">Liens</span>
                </button>
                <button
                  type="button"
                  className={tab === 'pregrade' ? 'tab active tab-pregrade' : 'tab tab-pregrade'}
                  onClick={() => setTab('pregrade')}
                  title="Pré-grade"
                >
                  <NavIcon name="pregrade" />
                  <span className="tab-label">Pré-grade</span>
                </button>
                <button
                  type="button"
                  className={tab === 'scan' ? 'tab active tab-scan' : 'tab tab-scan'}
                  onClick={() => setTab('scan')}
                  title="Scanner"
                >
                  <NavIcon name="scan" />
                  <span className="tab-label">Scanner</span>
                </button>
              </nav>
              <div className="nav-foot">
                <button
                  type="button"
                  className="tab nav-foot-btn"
                  onClick={() => window.dispatchEvent(new Event('bubbledex:grade-guide'))}
                  title="Guide de notation"
                  aria-label="Guide de notation"
                >
                  <NavIcon name="notes" />
                  <span className="tab-label">Notation</span>
                </button>
                <button
                  type="button"
                  className="tab nav-foot-btn"
                  data-music-toggle=""
                  onClick={() => window.dispatchEvent(new Event('bubbledex:music'))}
                  title="Musique (Spotify)"
                  aria-label="Musique (Spotify)"
                >
                  <NavIcon name="music" />
                  <span className="tab-label">Spotify</span>
                </button>
                <CloudSync owned={ownedTotal} />
                {/* Outil réservé à Doc : n'apparaît que là où l'extension a déjà rapporté des annonces. */}
                {allListingResults().length ? (
                  <button
                    type="button"
                    className={tab === 'controle' ? 'tab nav-foot-btn nav-tool is-on' : 'tab nav-foot-btn nav-tool'}
                    onClick={() => setTab('controle')}
                    title="Contrôle des séries et des prix"
                    aria-label="Contrôle"
                  >
                    <NavIcon name="check" />
                    <span className="tab-label">Contrôle</span>
                  </button>
                ) : null}
              </div>
              <button
                type="button"
                className="nav-collapse-btn"
                onClick={toggleNav}
                aria-label={navCollapsed ? 'Déplier le menu' : 'Replier le menu'}
                title={navCollapsed ? 'Déplier le menu' : 'Replier le menu'}
              >
                <NavIcon name={navCollapsed ? 'expand' : 'collapse'} />
                <span className="tab-label">Replier le menu</span>
              </button>
              <FullscreenButton />
            </header>
            <div key={tab} className="page-panel">
              {/* Barre du haut, identique sur chaque page : Retour à gauche, recherche à côté. */}
              {picking && pickSession ? (
                <InventoryPickBar
                  session={pickSession}
                  onFinish={(addToCollection) => {
                    if (addToCollection) {
                      for (const p of Object.values(pickSession.picks)) {
                        adjustCount(p.setId, p.cardId, p.qty, p.variant)
                      }
                    }
                    finishPick()
                    setTab('inventaire')
                    window.scrollTo({ top: 0 })
                  }}
                  onCancel={() => {
                    abandonPick()
                    setTab('inventaire')
                    window.scrollTo({ top: 0 })
                  }}
                />
              ) : null}
              <div className={tab === 'accueil' ? 'page-topbar is-home' : 'page-topbar'}>
                <button
                  type="button"
                  className="back-btn"
                  onClick={goBack}
                  disabled={navDepth === 0 && !canGoUp}
                  aria-hidden={navDepth === 0 && !canGoUp}
                  aria-label="Retour"
                  title="Retour"
                >
                  <svg
                    className="back-btn-icon"
                    viewBox="0 0 24 24"
                    width="22"
                    height="22"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M19 12H5" />
                    <path d="m11 6-6 6 6 6" />
                  </svg>
                </button>
                {fwdDepth > 0 ? (
                  <button
                    type="button"
                    className="back-btn forward-btn"
                    onClick={goForward}
                    aria-label="Suivant"
                    title="Revenir à la page suivante"
                  >
                    <svg
                      className="back-btn-icon"
                      viewBox="0 0 24 24"
                      width="22"
                      height="22"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.6"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      aria-hidden="true"
                    >
                      <path d="M5 12h14" />
                      <path d="m13 6 6 6-6 6" />
                    </svg>
                  </button>
                ) : null}
                <div className="page-search-slot" ref={setSearchSlot} />
              </div>

              {tab === 'pokemon' ? (
                <PokemonBrowser
                  ownedNames={ownedNames}
                  onOpenPokemon={(name) => {
                    searchPokemonEverywhere(name)
                    window.scrollTo({ top: 0 })
                  }}
                />
              ) : tab === 'series' ? (
                <SeriesBrowser
                  sets={allCollectionSets}
                  ownedCountBySet={ownedCountBySet}
                  ownedMasterBySet={ownedMasterBySet}
                  seriesValues={seriesValues}
                  catalogReady={huntReady}
                  activeSetId={activeSet?.id ?? null}
                  onPick={(setId) => {
                    setQuery('')
                    setFilter('all')
                    setRarity('all')
                    setSelectedSetId(setId)
                    setTab('collection')
                    window.scrollTo({ top: 0 })
                  }}
                  huntSearchIndex={visibleHuntSearchIndex}
                  showSpecialProducts={showSpecialProducts}
                  onOpenCard={(setId, number) => {
                    setQuery(number)
                    setFilter('all')
                    setRarity('all')
                    setSelectedSetId(setId)
                    setTab('collection')
                    window.scrollTo({ top: 0 })
                  }}
                  onSearchPokemon={(name) => {
                    searchPokemonEverywhere(name)
                    window.scrollTo({ top: 0 })
                  }}
                />
              ) : tab === 'accueil' ? (
                <HomePage
                  onOpenCollection={() => setTab('series')}
                  onOpenScan={() => setTab('scan')}
                  onOpenLists={() => setTab('listes')}
                  onOpenEstimate={() => setTab('estimation')}
                  onOpenPreGrade={() => setTab('pregrade')}
                  onOpenMarket={() => setTab('pepites')}
                  onOpenInventory={() => setTab('inventaire')}
                />
              ) : tab === 'pepites' || tab === 'bulles' ? (
                <Pepites
                  hunt={hunt}
                  frPrices={frPrices}
                  onOpenCard={(card) => {
                    setDetailCard(null)
                    setScannedCondition(null)
                    setCatalogGrade(null)
                    setCatalogCard(card)
                  }}
                  onOpenFrenchCard={openFrenchCard}
                  ownedCardIds={ownedCardIds}
                />
              ) : tab === 'liens' ? (
                <LinksPage />
              ) : tab === 'pregrade' ? (
                <>
                  <PreGradePage
                    hunt={hunt}
                    scanTargets={scanTargets}
                    scanReady={!loading}
                    incoming={preGradeIncoming}
                    onIncomingUsed={() => setPreGradeIncoming(null)}
                  />
                </>
              ) : tab === 'scan' ? (
                loading ? (
                  <p className="state-msg">Chargement des séries pour le scan…</p>
                ) : (
                  <CardScan
                    targets={scanTargets}
                    embedded
                    onAddToCollection={(target) => {
                      const ref = scanTargetRef(target)
                      if (ref) adjustCount(ref.setId, ref.cardId, 1, 'normal')
                    }}
                    lists={customLists.lists}
                    onCreateList={customLists.createList}
                    onAddToList={(listId, picked) => {
                      for (const target of picked) {
                        const ref = scanTargetRef(target)
                        if (ref) customLists.addCard(listId, ref.setId, ref.cardId, 'normal')
                      }
                    }}
                    secondaryAction={{
                      label: 'Pré-grader cette carte',
                      onClick: (target, meta) => {
                        setPreGradeIncoming({
                          target,
                          previewUrl: meta.previewUrl,
                          backUrl: meta.backUrl ?? null,
                          surface: meta.surface ?? null,
                        })
                        setTab('pregrade')
                        window.scrollTo({ top: 0 })
                      },
                    }}
                    onConfirm={(target, conditionId) => {
                      setScannedCondition(conditionId)
                      if (target.collectionCard) {
                        setCatalogCard(null)
                        setCatalogGrade(null)
                        setDetailGrade(null)
                        setDetailCard(target.collectionCard)
                      } else if (target.hunt) {
                        setDetailCard(null)
                        setDetailGrade(null)
                        setCatalogGrade(null)
                        setCatalogCard(target.hunt)
                      }
                    }}
                  />
                )
              ) : tab === 'gradees' ? (
                loading ? (
                  <p className="state-msg">Chargement des séries…</p>
                ) : error ? (
                  <p className="state-msg error">{error}</p>
                ) : (
                  <GradedSlabs
                    sets={trackedSets}
                    cardsBySet={allCardsBySet}
                    onOpenCard={(setId, card) => {
                      setCatalogCard(null)
                      setCatalogGrade(null)
                      setDetailGrade(null)
                      setDetailCard({ ...card, setId })
                    }}
                  />
                )
              ) : tab === 'estimation' || tab === 'listes' || tab === 'doublons' || tab === 'inventaire' || tab === 'controle' ? (
                <>
                  {/* Les listes d'achat font partie du Classeur : un seul onglet en bas. */}
                  <div className="page-tabs" role="group" aria-label="Collection">
                    <button
                      type="button"
                      className={tab === 'estimation' ? 'is-on' : undefined}
                      onClick={() => setTab('estimation')}
                    >
                      Mes cartes
                    </button>
                    <button
                      type="button"
                      className={tab === 'listes' ? 'is-on' : undefined}
                      onClick={() => setTab('listes')}
                    >
                      Mes listes{customLists.lists.length ? ` (${customLists.lists.length})` : ''}
                    </button>
                    <button
                      type="button"
                      className={tab === 'doublons' ? 'is-on' : undefined}
                      onClick={() => setTab('doublons')}
                    >
                      Mes doublons
                    </button>
                    <button
                      type="button"
                      className={tab === 'inventaire' ? 'is-on' : undefined}
                      onClick={() => setTab('inventaire')}
                    >
                      Inventaire
                    </button>
                  </div>
                  {tab === 'controle' && allListingResults().length ? (
                    <PriceCheck
                      cardsBySet={allCardsBySet}
                      sets={allCollectionSets}
                      hunt={hunt}
                      onOpenSet={(setId) => {
                        returnScroll.current = window.scrollY
                        setReturnTab(tab)
                        setQuery('')
                        setSelectedSetId(setId)
                        setTab('collection')
                        window.scrollTo({ top: 0 })
                      }}
                      onOpen={(card) => {
                        setScannedCondition(null)
                        setDetailGrade(null)
                        setDetailCard(card)
                      }}
                    />
                  ) : tab === 'inventaire' ? (
                    <Inventory
                      frPrices={frPrices}
                      onOpenCard={(set, num) => openFrenchCard(`${set}-${num}`, num)}
                      cardValue={inventoryCardValue}
                      cardId={inventoryCardId}
                      extraCatalog={inventoryJaCatalog}
                      fallbackCatalog={inventoryEnCatalog}
                      isOwned={inventoryOwned}
                      ownedCards={inventoryOwnedCards}
                      onPickInSeries={() => {
                        setTab('series')
                        window.scrollTo({ top: 0 })
                      }}
                    />
                  ) : tab === 'doublons' ? (
                    loading ? (
                      <p className="state-msg">Chargement des séries…</p>
                    ) : (
                      <Duplicates
                        sets={trackedSets}
                        cardsBySet={allCardsBySet}
                        getCount={getCount}
                        onOpenCard={(setId, card) => {
                          setCatalogCard(null)
                          setDetailGrade(null)
                          setDetailCard({ ...card, setId })
                        }}
                      />
                    )
                  ) : tab === 'listes' ? (
                    loading ? (
                      <p className="state-msg">Chargement des séries…</p>
                    ) : error ? (
                      <p className="state-msg error">{error}</p>
                    ) : (
                      <CustomLists
                        sets={trackedSets}
                        cardsBySet={allCardsBySet}
                        getStatus={getStatus}
                        lists={customLists.lists}
                        createList={customLists.createList}
                        renameList={customLists.renameList}
                        deleteList={customLists.deleteList}
                        removeCard={customLists.removeCard}
                        clearSelection={customLists.clearSelection}
                        onOpenCard={(setId, card) => {
                          setCatalogCard(null)
                          setDetailGrade(null)
                          setDetailCard({ ...card, setId })
                        }}
                      />
                    )
                  ) : loading ? (
                    <p className="state-msg">Chargement des séries…</p>
                  ) : error ? (
                    <p className="state-msg error">{error}</p>
                  ) : (
                    <GlobalEstimate
                      sets={trackedSets}
                      cardsBySet={allCardsBySet}
                      getCount={getCount}
                      onOpenCard={(setId, card, opts) => {
                        setCatalogCard(null)
                        setDetailGrade(opts?.grade ? (opts.variant ?? 'normal') : null)
                        setDetailCard({ ...card, setId })
                      }}
                      afterBinder={
                        <GradedSlabs
                          strip
                          sets={trackedSets}
                          cardsBySet={allCardsBySet}
                          onOpenCard={(setId, card) => {
                            setCatalogCard(null)
                            setCatalogGrade(null)
                            setDetailGrade(null)
                            setDetailCard({ ...card, setId })
                          }}
                        />
                      }
                    />
                  )}
                </>
              ) : (
                <>
                  <header
                    className={
                      isAllSets ? 'hero hero-compact panel is-hidden' : 'hero hero-compact panel'
                    }
                  >
                    <div className="hero-compact-main">
                      {activeSet?.logo ? (
                        <img
                          src={activeSet.logo}
                          alt=""
                          className="set-logo-mark"
                          onError={(e) => {
                            const img = e.currentTarget as HTMLImageElement
                            if (activeSet.logoFallback && img.dataset.fallbackTried !== '1') {
                              img.dataset.fallbackTried = '1'
                              img.src = activeSet.logoFallback
                            } else {
                              img.style.display = 'none'
                            }
                          }}
                        />
                      ) : null}
                      <div className="hero-compact-copy">
                        <div className="hero-title-row">
                          <h1>
                            {isAllSets ? 'Toutes les séries' : (activeSet?.name ?? 'Collection')}
                          </h1>
                        </div>
                        <p className="hero-sub">
                          {isAllSets ? (
                            <>
                              Tape un nom ou un numéro pour voir toutes les variantes · ajoute-les à
                              une liste d’achat avec « + Liste »
                            </>
                          ) : (
                            <>
                              {stats.owned}/{stats.totalSlots} cartes ·{' '}
                              <strong>{money(stats.ownedValue)}</strong> · reste{' '}
                              <strong>{money(stats.missingValue)}</strong>
                            </>
                          )}
                        </p>
                      </div>
                      {!isAllSets && (
                        <div
                          className="progress-ring-wrap"
                          title={`Tu as ${Math.round(stats.progress)} % des cartes de cette série`}
                        >
                          <SeriesProgressRing progress={stats.progress} />
                          <span className="progress-ring-caption">de la série</span>
                        </div>
                      )}
                    </div>

                    {!isAllSets && activeSet ? (
                      <SeriesTrend
                        setId={activeSet.id}
                        language={activeSet.language}
                        cards={cards}
                      />
                    ) : null}

                    {!isAllSets && (
                      <div className="hero-tools-bar">
                        <div className="hero-tool-actions">
                          <button
                            type="button"
                            className={
                              openTool === 'quick' ? 'btn ghost filter-btn-active' : 'btn ghost'
                            }
                            aria-expanded={openTool === 'quick'}
                            onClick={() => setOpenTool((t) => (t === 'quick' ? null : 'quick'))}
                            title="Cocher plusieurs cartes d’un coup en tapant leurs numéros (1, 4, 25…)"
                          >
                            Cocher par numéros
                            {openTool === 'quick' ? (
                              <span className="tool-close" aria-label="Fermer">
                                ×
                              </span>
                            ) : null}
                          </button>
                          <button
                            type="button"
                            className={
                              openTool === 'export' ? 'btn ghost filter-btn-active' : 'btn ghost'
                            }
                            aria-expanded={openTool === 'export'}
                            onClick={() => setOpenTool((t) => (t === 'export' ? null : 'export'))}
                            title="Télécharger la liste de tes cartes possédées ou manquantes de cette série"
                          >
                            Exporter la liste
                            {openTool === 'export' ? (
                              <span className="tool-close" aria-label="Fermer">
                                ×
                              </span>
                            ) : null}
                          </button>
                          <details className="series-more">
                            <summary aria-label="Plus d’options" title="Plus d’options">
                              •••
                            </summary>
                            <button
                              type="button"
                              className="series-more-item danger"
                              onClick={(e) => {
                                if (
                                  activeSet &&
                                  window.confirm(
                                    `Vider toutes tes cartes cochées dans « ${activeSet.name} » ?`,
                                  )
                                ) {
                                  resetSet(activeSet.id)
                                }
                                ;(
                                  e.currentTarget.closest('details') as HTMLDetailsElement | null
                                )?.removeAttribute('open')
                              }}
                              title="Décocher toutes tes cartes de cette série (demande confirmation)"
                            >
                              Tout décocher
                            </button>
                          </details>
                        </div>
                      </div>
                    )}
                  </header>

                  {openTool === 'quick' && activeSet && (
                    <QuickAdd
                      cards={cards}
                      onApply={(ids, status, variant) =>
                        markMany(activeSet.id, ids, status, variant)
                      }
                      onClose={() => setOpenTool(null)}
                    />
                  )}

                  {openTool === 'export' && activeSet && (
                    <ExportPanel
                      setName={activeSet.name}
                      initialShow={filter === 'all' ? 'owned' : filter}
                      initialGoal={activeGoal}
                      cards={cards}
                      getStatus={getActiveStatus}
                      onClose={() => setOpenTool(null)}
                    />
                  )}

                  <section className="controls-stack panel" id="grille">
                    {!isAllSets && (
                      <div className="bubbles-controls set-filter-row">
                        <div className="bubbles-seg" role="group" aria-label="Afficher">
                          {(
                            [
                              ['all', 'Toutes', statusCounts.all],
                              ['owned', 'Possédées', statusCounts.owned],
                              ['missing', 'Manquantes', statusCounts.missing],
                            ] as [FilterStatus, string, number][]
                          ).map(([id, label, count]) => (
                            <button
                              key={id}
                              type="button"
                              className={filter === id ? 'is-on' : undefined}
                              aria-pressed={filter === id}
                              onClick={() => setFilter(id)}
                            >
                              {label} <small>{count}</small>
                            </button>
                          ))}
                        </div>
                        {goals.length > 1 && (
                          <div className="bubbles-seg" role="group" aria-label="Objectif">
                            {goals.map((g) => (
                              <button
                                key={g}
                                type="button"
                                className={activeGoal === g ? 'is-on' : undefined}
                                aria-pressed={activeGoal === g}
                                onClick={() => setGoal(g)}
                              >
                                {GOAL_LABEL[g]}
                              </button>
                            ))}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="controls-row">
                      <div className="search-block">
                        <TopSearch>
                          <label className="search">
                            <span className="sr-only">Recherche</span>
                            <SearchField
                              value={query}
                              onChange={setQuery}
                              placeholder={
                                isAllSets ? 'Pokémon, numéro ou série…' : 'Pokémon ou numéro…'
                              }
                              autoComplete="off"
                              autoCorrect="off"
                              autoCapitalize="off"
                              spellCheck={false}
                            />
                          </label>
                        </TopSearch>
                        {!isAllSets && (
                          <>
                            {query.trim().length >= 2 && (
                              <button
                                type="button"
                                className="search-expand-link"
                                onClick={searchInAllSets}
                              >
                                Chercher « {query.trim()} » dans toutes les séries →
                              </button>
                            )}
                          </>
                        )}
                      </div>

                      <button
                        type="button"
                        className={
                          'filters-btn' + (showFilters || activeFilterCount ? ' is-active' : '')
                        }
                        aria-expanded={showFilters}
                        onClick={() => setShowFilters((v) => !v)}
                      >
                        Filtres
                        {activeFilterCount ? <small>{activeFilterCount}</small> : null}
                        <span aria-hidden="true">{showFilters ? '▴' : '▾'}</span>
                      </button>

                      {!isAllSets && progressRows.length > 0 && (
                        <button
                          type="button"
                          className={'filters-btn' + (showProgress ? ' is-active' : '')}
                          aria-expanded={showProgress}
                          onClick={() => setShowProgress((v) => !v)}
                        >
                          Ma progression
                        </button>
                      )}

                      <label className="bubbles-select">
                        Trier
                        <FilterSelect value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                          <option value="number">Numéro</option>
                          <option value="name">Nom (A à Z)</option>
                          <option value="price-desc">Cote : la plus élevée</option>
                          <option value="price-asc">Cote : la plus basse</option>
                          <option value="pop-asc">Population PSA 10 : la plus faible</option>
                          <option value="pop-desc">Population PSA 10 : la plus élevée</option>
                        </FilterSelect>
                      </label>

                      {narrowScreen ? (
                        <div className="size-stepper" role="group" aria-label="Taille des images">
                          <button
                            type="button"
                            onClick={() => setDensity(density === 'normal' ? 'compact' : 'list')}
                            disabled={density === 'list'}
                            aria-label="Images plus petites"
                          >
                            −
                          </button>
                          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                            <rect
                              x="4"
                              y="3.5"
                              width="16"
                              height="17"
                              rx="2.5"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                            />
                            <circle cx="9" cy="9" r="1.7" fill="currentColor" />
                            <path
                              d="m4.8 17.5 4.7-4.6 3.2 3 2.6-2.4 4 3.8"
                              fill="none"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeLinejoin="round"
                            />
                          </svg>
                          <button
                            type="button"
                            onClick={() => setDensity(density === 'list' ? 'compact' : 'normal')}
                            disabled={density === 'normal'}
                            aria-label="Images plus grandes"
                          >
                            +
                          </button>
                        </div>
                      ) : (
                        <div
                          className="density-toggle bubbles-seg"
                          role="group"
                          aria-label="Affichage des cartes"
                        >
                          <button
                            type="button"
                            className={density === 'normal' ? 'is-on' : ''}
                            aria-pressed={density === 'normal'}
                            onClick={() => setDensity('normal')}
                          >
                            Grandes
                          </button>
                          <button
                            type="button"
                            className={density === 'compact' ? 'is-on' : ''}
                            aria-pressed={density === 'compact'}
                            onClick={() => setDensity('compact')}
                          >
                            Petites
                          </button>
                          <button
                            type="button"
                            className={density === 'list' ? 'is-on' : ''}
                            aria-pressed={density === 'list'}
                            onClick={() => setDensity('list')}
                          >
                            Liste
                          </button>
                        </div>
                      )}
                    </div>

                    {showFilters && (
                      <div className="bubbles-controls filters-panel">
                        <label className="bubbles-select">
                          Rareté
                          <RaritySelect value={rarity} options={rarities} onChange={setRarity} />
                        </label>
                        {cardKinds.length > 0 ? (
                          <label className="bubbles-select">
                            Type
                            <FilterSelect value={cardKind} onChange={(e) => setCardKind(e.target.value)}>
                              <option value="all">Tous les types</option>
                              {cardKinds.map((k) => (
                                <option key={k} value={k}>
                                  {k}
                                </option>
                              ))}
                            </FilterSelect>
                          </label>
                        ) : null}
                      </div>
                    )}

                    {hasActiveCollectionFilters && (
                      <button
                        type="button"
                        className="filter-clear-link"
                        onClick={clearCollectionFilters}
                      >
                        Effacer les filtres
                      </button>
                    )}

                    {showProgress && !isAllSets && (
                      <RarityProgress
                        rows={progressRows}
                        onClose={() => setShowProgress(false)}
                        onPick={(key) => {
                          setShowProgress(false)
                          setFilter('missing')
                          if (key === 'reverse') {
                            setGoal('reverse')
                            setRarity('all')
                          } else {
                            setGoal('full')
                            setRarity(key)
                          }
                          setShowFilters(true)
                        }}
                      />
                    )}
                  </section>

                  {populationFile && !setHasPopulation && activeSet && (
                    <p className="pop-hint">
                      Pas encore de population PSA pour {activeSet.name} : les chiffres ne sont pas
                      encore publiés.
                    </p>
                  )}
                  {loading && <p className="state-msg">Chargement des séries…</p>}
                  {error && <p className="state-msg error">{error}</p>}

                  {isAllSets && deferredQuery.trim().length < 2 && !loading && (
                    <p className="state-msg">
                      Écris au moins 2 lettres pour chercher un Pokémon dans toutes les séries, ou
                      choisis une série dans le menu Collection.
                    </p>
                  )}

                  {!loading &&
                    (isAllSets ? deferredQuery.trim().length >= 2 : cards.length > 0) && (
                      <>
                        {visibleResult.corrected ? (
                          <p className="search-corrected">
                            Aucun résultat pour « {deferredQuery.trim()} ». Résultats pour «{' '}
                            <strong>{visibleResult.corrected}</strong> ».
                          </p>
                        ) : null}
                        <p className="result-count">
                          {visible.length} carte{visible.length > 1 ? 's' : ''} affichée
                          {visible.length > 1 ? 's' : ''}
                          {' · '}
                          {filter === 'missing' ? (
                            <>
                              il te manque pour <b>{money(shownValue.missing)}</b>
                              {activeGoal === 'full' || activeGoal === 'base' ? (
                                <> (version la moins chère)</>
                              ) : null}
                            </>
                          ) : filter === 'owned' ? (
                            <>
                              valeur de tes cartes : <b>{money(shownValue.owned)}</b>
                            </>
                          ) : (
                            <>
                              ta collection : <b>{money(shownValue.owned)}</b> · reste{' '}
                              <b>{money(shownValue.missing)}</b>
                            </>
                          )}
                        </p>
                        <div
                          className={
                            density === 'compact'
                              ? 'grid grid-compact'
                              : density === 'list'
                                ? 'grid grid-list'
                                : 'grid'
                          }
                        >
                          {visible.map(
                            ({
                              card,
                              setId,
                              setName,
                              normalStatus,
                              reverseStatus,
                              normalCount,
                              reverseCount,
                            }) => (
                              <PokemonCardTile
                                key={`${setId}:${card.id}`}
                                card={card}
                                pickMode={picking}
                                normalStatus={
                                  picking
                                    ? pickedQty(setId, card.id, 'normal') > 0
                                      ? 'owned'
                                      : 'missing'
                                    : normalStatus
                                }
                                reverseStatus={
                                  picking
                                    ? pickedQty(setId, card.id, 'reverse') > 0
                                      ? 'owned'
                                      : 'missing'
                                    : reverseStatus
                                }
                                normalCount={picking ? pickedQty(setId, card.id, 'normal') : normalCount}
                                reverseCount={
                                  picking ? pickedQty(setId, card.id, 'reverse') : reverseCount
                                }
                                setLabel={isAllSets ? setName : null}
                                onOpenSet={
                                  isAllSets
                                    ? () => {
                                        setSelectedSetId(setId)
                                        setQuery('')
                                        window.scrollTo({ top: 0, behavior: 'smooth' })
                                      }
                                    : undefined
                                }
                                onSetStatus={(variant, status) =>
                                  picking
                                    ? pickCard(setId, setName, card, variant, status === 'owned' ? 1 : -99)
                                    : setStatus(setId, card.id, status, variant)
                                }
                                onAdjustCount={(variant, delta) =>
                                  picking
                                    ? pickCard(setId, setName, card, variant, delta)
                                    : adjustCount(setId, card.id, delta, variant)
                                }
                                graded={Boolean(
                                  gradedMap[gradedKey(setId, card.id, 'normal')] ||
                                  (card.hasReverse &&
                                    gradedMap[gradedKey(setId, card.id, 'reverse')]),
                                )}
                                onOpenDetail={() => {
                                  setScannedCondition(null)
                                  setDetailGrade(null)
                                  setDetailCard(card)
                                }}
                                onOpenGrade={() => {
                                  const normalGraded = Boolean(
                                    gradedMap[gradedKey(setId, card.id, 'normal')],
                                  )
                                  const reverseGraded = Boolean(
                                    card.hasReverse &&
                                    gradedMap[gradedKey(setId, card.id, 'reverse')],
                                  )
                                  setScannedCondition(null)
                                  setDetailGrade(
                                    !normalGraded && reverseGraded ? 'reverse' : 'normal',
                                  )
                                  setDetailCard(card)
                                }}
                                population={
                                  !isAllSets && setHasPopulation
                                    ? (populationFile?.cards[card.id]?.printings ?? [])
                                    : null
                                }
                                potential={
                                  !isAllSets ? (potentialByCardId.get(card.id) ?? null) : null
                                }
                                listActions={
                                  <AddToListMenu
                                    compact
                                    lists={customLists.lists}
                                    setId={setId}
                                    cardId={card.id}
                                    createList={customLists.createList}
                                    addCard={customLists.addCard}
                                    removeCard={customLists.removeCard}
                                  />
                                }
                              />
                            ),
                          )}
                        </div>
                      </>
                    )}
                </>
              )}
            </div>

            {catalogCard &&
              (() => {
                const mappedSetId = HUNT_TO_COLLECTION_SET[catalogCard.set.id] ?? catalogCard.set.id
                const loadedCards = allCardsBySet[mappedSetId] ?? cardsBySet[mappedSetId]
                const huntSetId = COLLECTION_HUNT_SET[mappedSetId] ?? mappedSetId
                const setCards =
                  loadedCards && loadedCards.length > 0
                    ? loadedCards
                    : hunt
                      ? buildCatalogSetCards(
                          huntSetId,
                          hunt,
                          tcgdexFrBySet[mappedSetId],
                          tcgdexJaBySet[mappedSetId],
                        )
                      : []
                const mappedCard =
                  setCards.find((c) => c.id === catalogCard.cardId) ??
                  setCards.find((c) => sameCardNumber(c.number, catalogCard.number))
                const mappedCardId = mappedCard?.id ?? catalogCard.cardId
                const hasReverse = Boolean(mappedCard?.hasReverse)
                if (mappedCard) {
                  return renderCardSheet(
                    { ...mappedCard, setId: mappedSetId },
                    () => {
                      setCatalogCard(null)
                      setCatalogGrade(null)
                      setScannedCondition(null)
                    },
                    catalogGrade,
                    catalogCard,
                  )
                }
                return (
                  <CatalogCardSheet
                    hunt={hunt}
                    frPrices={frPrices}
                    card={catalogCard}
                    highlightedCondition={scannedCondition}
                    normalStatus={getStatus(mappedSetId, mappedCardId, 'normal')}
                    reverseStatus={
                      hasReverse ? getStatus(mappedSetId, mappedCardId, 'reverse') : 'missing'
                    }
                    normalCount={getCount(mappedSetId, mappedCardId, 'normal')}
                    reverseCount={hasReverse ? getCount(mappedSetId, mappedCardId, 'reverse') : 0}
                    hasReverse={hasReverse}
                    onSetStatus={(variant, next) =>
                      setStatus(mappedSetId, mappedCardId, next, variant)
                    }
                    onAdjustCount={(variant, delta) =>
                      adjustCount(mappedSetId, mappedCardId, delta, variant)
                    }
                    collectionSetId={mappedSetId}
                    collectionCardId={mappedCardId}
                    initialGradeVariant={catalogGrade}
                    listActions={
                      <AddToListMenu
                        compact
                        lists={customLists.lists}
                        setId={mappedSetId}
                        cardId={mappedCardId}
                        createList={customLists.createList}
                        addCard={customLists.addCard}
                        removeCard={customLists.removeCard}
                      />
                    }
                    onClose={() => {
                      setCatalogCard(null)
                      setCatalogGrade(null)
                      setScannedCondition(null)
                    }}
                  />
                )
              })()}

            {detailCard &&
              renderCardSheet(
                detailCard,
                () => {
                  setDetailCard(null)
                  setDetailGrade(null)
                  setScannedCondition(null)
                  // Ouverte depuis Pépites : on y revient en fermant la fiche.
                  if (returnTab) {
                    const from = navStack.current.at(-1)
                    if (from?.tab === returnTab) {
                      // L'aller n'était qu'un détour : on l'efface au lieu de l'empiler.
                      navStack.current.pop()
                      setNavDepth(navStack.current.length)
                      navRestoring.current = true
                      setSelectedSetId(from.setId)
                      setQuery(from.query)
                    }
                    setTab(returnTab)
                    setReturnTab(null)
                    const top = returnScroll.current
                    window.setTimeout(() => window.scrollTo({ top }), 60)
                  }
                },
                detailGrade,
              )}

            {showScrollTop && (
              <button
                type="button"
                className="scroll-top-btn"
                aria-label="Remonter en haut de la page"
                onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
              >
                ↑ Haut
              </button>
            )}

            <footer className="footer">
              <PokedocLogo compact onClick={goHome} />
              {/* Mention légale : site de fan, sans lien avec les ayants droit de Pokémon. */}
              <p className="footer-legal">
                BubbleDex est un site indépendant de collectionneur. Il n’est ni affilié, ni
                approuvé, ni sponsorisé par Nintendo, The Pokémon Company, Creatures ou GAME FREAK.
                Pokémon, les noms des Pokémon, les images des cartes et les logos des séries sont
                des marques et des œuvres de leurs propriétaires respectifs. ©Pokémon. ©Nintendo /
                Creatures Inc. / GAME FREAK inc.
              </p>
            </footer>
            <BackgroundMusic />
            <GradeGuide />
          </div>
        </SearchSlotContext.Provider>
      </NavLinksProvider>
    </LangProvider>
  )
}
