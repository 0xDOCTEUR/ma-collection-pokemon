import { CARD_PLACEHOLDER } from '../utils/imageFallback'
import './SeriesBrowser.css'
import { TopSearch } from './TopSearch'
import type { SetValue } from '../utils/frPrices'
import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { waitForImages } from '../utils/preloadImages'
import { searchKey } from '../utils/frenchNames'
import { addSearchVocabulary, effectiveQuery, matchesQuery, searchCards } from '../search'
import { SERIES_ORDER, seriesLabel } from '../utils/psaHunt'
import type { CollectionSetInfo } from '../utils/collectionSets'
import { SearchField } from './SearchField'
import { FRENCH_SETS } from '../utils/frenchSets'
import { pokemonSearchName } from './NavLinks'
import { buildPokemonSuggestionsFromIndex, type HuntSearchEntry } from '../utils/huntSearchIndex'
import { frenchCardName } from '../utils/generations'
import RELEASE_DATES from '../data/setReleaseDates.json'
import SET_CODES from '../data/setCodes.json'
import { ScrollRow } from './ScrollRow'
import { SetPreviewPopover, useSetTopCards } from './SetPreview'
import { prefetchRareboxSet } from '../utils/rareboxHistory'
import { isSpecialProductSet } from '../utils/specialProducts'

/**
 * Page « Séries » : toutes les extensions en grille, avec leur logo, rangées par bloc
 * (Méga-Évolution, Écarlate et Violet…). Remplace le long menu déroulant.
 */

interface Props {
  sets: CollectionSetInfo[]
  ownedCountBySet: Record<string, number>
  /** Versions possédées par série (normales + reverse), pour le master set. */
  ownedMasterBySet?: Record<string, number>
  /** Coût du master set et variation sur 30 jours, par série. */
  seriesValues?: Record<string, SetValue>
  activeSetId: string | null
  onPick: (setId: string | 'all') => void
  onSearchPokemon: (name: string) => void
  /** Ouvre la série avec la recherche réglée sur la carte choisie. */
  onOpenCard: (setId: string, number: string) => void
  huntSearchIndex?: HuntSearchEntry[]
  /** Faux tant que le catalogue n’est pas là : évite d’afficher 2 séries puis toutes. */
  catalogReady?: boolean
  showSpecialProducts?: boolean
  onShowSpecialProducts?: (value: boolean) => void
}

function seriesArtUrl(url: string | undefined): string | undefined {
  return url?.replace('/high.webp', '/low.webp')
}

function formatSeriesEuro(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  })
}

const releaseDates = RELEASE_DATES as Record<string, string>
const setCodes = SET_CODES as Record<string, string>

/** Code français de la série (EV03, EB05, ME01…), quand il existe. */
function codeOf(set: CollectionSetInfo): string | undefined {
  return (set.huntSetId && setCodes[set.huntSetId]) || setCodes[set.id] || undefined
}

/** Date de sortie (AAAA ou AAAA-MM-JJ) d'une série, quand on la connaît. */
function releaseOf(set: CollectionSetInfo): string | undefined {
  return (
    (set.huntSetId && releaseDates[set.huntSetId]) ||
    releaseDates[set.id] ||
    (set.name.match(/\b(19|20)\d\d\b/)?.[0] ?? undefined)
  )
}

function codeNumber(set: CollectionSetInfo): number | null {
  const m = codeOf(set)?.match(/(\d+(?:\.\d+)?)$/)
  return m ? Number(m[1]) : null
}

/** 0 : le nom commence par la saisie ; 1 : il la contient ; 2 : trouvée autrement (bloc, code). */
function nameRank(name: string, query: string): number {
  const at = searchKey(name).indexOf(searchKey(query))
  return at === 0 ? 0 : at > 0 ? 1 : 2
}

/**
 * Dans un bloc : par code décroissant (ME06, ME05… ME01). Une sous-série sans code
 * (« Zénith Suprême — Galerie de Galar ») suit sa série mère ; le reste (promos, coffrets)
 * vient ensuite, de la plus récente à la plus ancienne.
 */
/**
 * Un numéro seul (« 169 », « SWSH052 ») cherche des cartes, pas des séries de 169 cartes ;
 * on garde seulement les séries dont le nom contient ce nombre (« 30ᵉ Anniversaire »).
 */
function setMatchesQuery(set: CollectionSetInfo, q: string): boolean {
  if (/^[a-z]{0,6}\s?\d+$/i.test(q)) {
    if (!/^\d+$/.test(q)) return false
    const name = `${set.name} ${set.shortName}`.replace(/ᵉ/g, 'e')
    return new RegExp(`(^|\\D)${q}(e|\\b|\\D)`).test(name)
  }
  return matchesQuery(set.searchText, q)
}

function sortBlocByCode(items: CollectionSetInfo[]): CollectionSetInfo[] {
  const keyOf = (set: CollectionSetInfo): number | null => {
    const own = codeNumber(set)
    if (own != null) return own
    const parent = items.find(
      (other) =>
        other !== set &&
        codeNumber(other) != null &&
        set.name.startsWith(other.name) &&
        set.name.length > other.name.length,
    )
    return parent ? (codeNumber(parent) as number) - 0.001 : null
  }
  return [...items].sort((a, b) => {
    // Date de sortie d’abord : une série sans code (30ᵉ Anniversaire) se range à sa place.
    const ra = releaseOf(a)
    const rb = releaseOf(b)
    if (ra && rb && ra.length >= 10 && rb.length >= 10 && ra !== rb) return rb.localeCompare(ra)
    const ka = keyOf(a)
    const kb = keyOf(b)
    if (ka != null && kb != null && ka !== kb) return kb - ka
    if (ka != null && kb == null) return -1
    if (ka == null && kb != null) return 1
    return (releaseOf(b) ?? '').localeCompare(releaseOf(a) ?? '')
  })
}

function releaseYear(set: CollectionSetInfo): number | null {
  const r = releaseOf(set)
  return r ? Number(r.slice(0, 4)) : null
}

function yearSpan(items: CollectionSetInfo[]): string | null {
  const years = items.map(releaseYear).filter((y): y is number => y != null)
  if (years.length === 0) return null
  const min = Math.min(...years)
  const max = Math.max(...years)
  // Plus récente d'abord, comme l'ordre des tuiles.
  return min === max ? String(min) : `${max} – ${min}`
}

function blocId(series: string): string {
  return `bloc-${series.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`
}

const lastView: {
  mineOnly: boolean
  query: string
  lang: 'all' | 'fr' | 'en' | 'ja'
  suggestLang?: 'fr' | 'en' | 'ja' | 'all'
  /** Dernière série ouverte : on y revient au retour arrière. */
  pickedId?: string
} = {
  mineOnly: false,
  query: '',
  lang: 'fr',
}

/**
 * Progression graduée : une barre jusqu'au master set, avec un repère à chaque palier
 * (set de base, full set, master set). Un palier atteint passe en vert avec une coche.
 */
function SeriesGauge({
  v,
  owned,
  ownedMaster,
  cardCount,
  open = false,
  onToggle,
}: {
  v: SetValue | undefined
  owned: number
  ownedMaster: number
  cardCount?: number
  /** Détail des paliers (base, full, master) déplié. */
  open?: boolean
  onToggle?: () => void
}) {
  const full = v?.fullCount ?? cardCount ?? 0
  if (!full) return <span className="series-gauge is-empty" aria-hidden="true" />
  const base = v?.baseCount && v.baseCount < full ? v.baseCount : 0
  const master = v?.masterCount && v.masterCount > full ? v.masterCount : full
  const fullOwned = Math.min(owned, full)
  const masterOwned = master > full ? Math.min(ownedMaster, master) : fullOwned
  const steps = [
    base ? { key: 'base', label: 'Set de base', at: base, done: Math.min(v?.baseOwned ?? 0, base) } : null,
    { key: 'full', label: 'Full set', at: full, done: fullOwned },
    master > full ? { key: 'master', label: 'Master set', at: master, done: masterOwned } : null,
  ].filter((x): x is { key: string; label: string; at: number; done: number } => !!x)
  // Chaque tronçon entre deux paliers se remplit avec ses propres cartes : on n'atteint le
  // repère « Base » qu'une fois le set de base complet, même si l'on a déjà des secrètes.
  const baseOwned = base ? Math.min(v?.baseOwned ?? 0, base) : 0
  const segments = [
    base ? { from: 0, to: base, done: baseOwned } : null,
    { from: base, to: full, done: Math.max(0, fullOwned - baseOwned) },
    master > full ? { from: full, to: master, done: Math.max(0, masterOwned - fullOwned) } : null,
  ].filter((x): x is { from: number; to: number; done: number } => !!x)
  const title = steps.map((st) => `${st.label} ${st.done}/${st.key === 'base' ? base : st.at}`).join(' · ')
  return (
    <span className="series-gauge" title={title} aria-label={title}>
      {onToggle ? (
        <span
          role="button"
          tabIndex={0}
          className={open ? 'series-gauge-toggle is-open' : 'series-gauge-toggle'}
          aria-expanded={open}
          aria-label={open ? 'Masquer le détail de progression' : 'Voir le détail de progression'}
          onClick={(e) => {
            e.stopPropagation()
            onToggle()
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              e.stopPropagation()
              onToggle()
            }
          }}
        >
          <span>
            {open ? 'Progression' : (() => {
              const last = steps[steps.length - 1]
              const goal = last.key === 'base' ? base : last.at
              return `${last.label} ${last.done}/${goal}`
            })()}
          </span>
          <svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true">
            <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
      ) : null}
      {!onToggle || open ? (
        <>
      <span className="series-gauge-track">
        {segments.map((g) => (
          <span
            key={g.from}
            className="series-gauge-fill"
            style={{
              left: `${(g.from / master) * 100}%`,
              width: `${(Math.min(g.done, g.to - g.from) / master) * 100}%`,
            }}
          />
        ))}
        {steps.map((st) => {
          const reached = st.done >= (st.key === 'base' ? base : st.at)
          return (
            <i
              key={st.key}
              className={reached ? 'is-reached' : undefined}
              style={{ left: `${(st.at / master) * 100}%` }}
            />
          )
        })}
      </span>
      <span className="series-gauge-steps">
        {steps.map((st) => {
          const goal = st.key === 'base' ? base : st.at
          const reached = st.done >= goal
          return (
            <span key={st.key} className={reached ? 'is-reached' : undefined}>
              <span>
                {reached ? '✓ ' : ''}
                {st.label}
              </span>
              <b>
                {st.done}/{goal}
              </b>
            </span>
          )
        })}
      </span>
        </>
      ) : null}
    </span>
  )
}

export function SeriesBrowser({
  sets,
  ownedCountBySet,
  ownedMasterBySet = {},
  seriesValues = {},
  activeSetId,
  onPick,
  onSearchPokemon,
  onOpenCard,
  huntSearchIndex,
  catalogReady = true,
  showSpecialProducts = false,
  onShowSpecialProducts,
}: Props) {
  const [logosReady, setLogosReady] = useState(false)
  const hasMine = useMemo(
    () => sets.some((s) => (ownedCountBySet[s.id] ?? 0) > 0),
    [sets, ownedCountBySet],
  )
  const [lang, setLangState] = useState<'all' | 'fr' | 'en' | 'ja'>(lastView.lang)
  const setLang = (v: 'all' | 'fr' | 'en' | 'ja') => {
    lastView.lang = v
    setLangState(v)
  }
  const [mineOnly, setMineOnlyState] = useState(lastView.mineOnly)
  const setMineOnly = (v: boolean) => {
    lastView.mineOnly = v
    setMineOnlyState(v)
  }
  const [query, setQueryState] = useState(lastView.query)
  const setQuery = (q: string) => {
    lastView.query = q
    setQueryState(q)
  }

  const groups = useMemo(() => {
    const q = effectiveQuery(query.trim(), (next) => sets.some((set) => setMatchesQuery(set, next)))
    const filtered = sets.filter((set) => {
      if (!showSpecialProducts && isSpecialProductSet(set)) return false
      // Un numéro de carte (« 169 ») cherche des cartes, pas des séries de 169 cartes.
      if (q) return setMatchesQuery(set, q)
      // « Mes séries » : seulement celles où l'on possède au moins une carte (les séries mises
      // en avant par le site n'y entrent plus d'office).
      if (mineOnly && !((ownedCountBySet[set.id] ?? 0) > 0)) return false
      if (lang === 'all') return true
      if (lang === 'fr') return set.language === 'fr' || Boolean(FRENCH_SETS[set.id])
      return set.language === lang
    })
    const map = new Map<string, CollectionSetInfo[]>()
    for (const set of filtered) {
      const bucket = map.get(set.series) ?? []
      bucket.push(set)
      map.set(set.series, bucket)
    }
    return [...map.keys()]
      .sort((a, b) => {
        const ia = SERIES_ORDER.indexOf(a)
        const ib = SERIES_ORDER.indexOf(b)
        return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib)
      })
      .map((series) => ({
        series,
        label: seriesLabel(series),
        items: sortBlocByCode(map.get(series) ?? []),
      }))
  }, [sets, query, mineOnly, lang, ownedCountBySet, showSpecialProducts])

  const total = groups.reduce((n, g) => n + g.items.length, 0)
  const q = query.trim()

  // Pokémon correspondant à la saisie (« dracau » → Dracaufeu) : un clic montre toutes ses cartes.
  const [suggestOpen, setSuggestOpen] = useState(false)
  // Détail de progression (base / full / master) replié par défaut, déplié tuile par tuile.
  const [openGauges, setOpenGauges] = useState<Set<string>>(() => new Set())
  // Aperçu des cartes phares au survol d'une tuile (ou via le bouton œil sur mobile).
  const [preview, setPreview] = useState<{ id: string; name: string; rect: DOMRect } | null>(null)
  const previewTimer = useRef<number | null>(null)
  const hoverMutedUntil = useRef(0)
  const previewCards = useSetTopCards(preview?.id ?? null, huntSearchIndex)
  const openPreview = (set: CollectionSetInfo, el: HTMLElement, delay: number) => {
    if (previewTimer.current) window.clearTimeout(previewTimer.current)
    previewTimer.current = window.setTimeout(
      () =>
        setPreview({
          id: set.id,
          name: [set.name, releaseOf(set)?.slice(0, 4)].filter(Boolean).join(' · '),
          rect: el.getBoundingClientRect(),
        }),
      delay,
    )
  }
  const closePreview = () => {
    if (previewTimer.current) window.clearTimeout(previewTimer.current)
    setPreview(null)
  }
  useEffect(() => {
    if (!preview) return
    // Le tap fait parfois défiler la rangée pour montrer la tuile : on l'ignore juste après l'ouverture.
    const openedAt = Date.now()
    const inside = (t: EventTarget | null) =>
      t instanceof Element && Boolean(t.closest('.set-preview'))
    const close = (e: Event) => {
      // Sur téléphone, on fait glisser les cartes dans l'aperçu : il reste ouvert.
      if (Date.now() - openedAt > 500 && !inside(e.target)) setPreview(null)
    }
    // Un toucher ailleurs que sur le bouton œil ferme l'aperçu.
    const onDown = (e: PointerEvent) => {
      if (!(e.target as Element | null)?.closest?.('.series-peek') && !inside(e.target))
        setPreview(null)
    }
    window.addEventListener('scroll', close, true)
    window.addEventListener('pointerdown', onDown)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('pointerdown', onDown)
    }
  }, [preview])
  type SuggestLang = 'fr' | 'en' | 'ja' | 'all'
  const [suggestLang, setSuggestLangState] = useState<SuggestLang>(lastView.suggestLang ?? 'fr')
  const setSuggestLang = (v: SuggestLang) => {
    lastView.suggestLang = v
    setSuggestLangState(v)
  }
  const pokemonMatches = useMemo(() => {
    if (q.length < 2 || !huntSearchIndex) return []
    const seen = new Set<string>()
    const out: string[] = []
    for (const item of buildPokemonSuggestionsFromIndex(huntSearchIndex, q, 60)) {
      const base = frenchCardName(item.name).split(/\s+-\s+|\s*[[(]|\s+&/)[0]
      const name = pokemonSearchName(base).replace(/\s+(G|C|FB|GL|M|E4|4|Lv\.?\s*\d+)$/i, '')
      const key = name.toLowerCase()
      if (name.length < 2 || seen.has(key)) continue
      seen.add(key)
      out.push(name)
      if (out.length >= 6) break
    }
    return out
  }, [q, huntSearchIndex])
  // Suggestions sous la recherche : noms complets avec leur type (GX, VMAX, Méga, ex…),
  // ceux qui commencent par le texte tapé d'abord ; un numéro donne les cartes de ce numéro.
  useEffect(() => {
    addSearchVocabulary(sets.flatMap((set) => [set.name, set.searchText]))
  }, [sets])

  const setSuggestions = useMemo(() => {
    if (q.length < 2) return [] as CollectionSetInfo[]
    const typed = effectiveQuery(q, (next) => sets.some((set) => setMatchesQuery(set, next)))
    return sets
      .filter((set) => !isSpecialProductSet(set) && setMatchesQuery(set, typed))
      .filter((set) =>
        suggestLang === 'all'
          ? true
          : suggestLang === 'fr'
            ? set.language === 'fr' || Boolean(FRENCH_SETS[set.id])
            : set.language === suggestLang,
      )
      // La série dont le nom commence par la saisie passe devant, puis celle qui la contient.
      .sort((a, b) => nameRank(a.name, typed) - nameRank(b.name, typed))
      .slice(0, 3)
  }, [q, sets, suggestLang])
  const setById = useMemo(() => new Map(sets.map((set) => [set.id, set])), [sets])
  const setNames = useMemo(() => new Map(sets.map((set) => [set.id, set.name])), [sets])
  // Cartes proposées : tous les mots doivent correspondre, dans la langue choisie.
  const cardIndexes = useMemo(() => {
    const all = (huntSearchIndex ?? []).filter((e) => setById.has(e.collectionSetId))
    return {
      all,
      ja: all.filter((e) => e.language === 'ja'),
      en: all.filter((e) => e.language !== 'ja'),
      // Sorties en France (le 151 porte un identifiant différent d'un catalogue à l'autre).
      fr: all.filter(
        (e) =>
          e.language !== 'ja' &&
          Boolean(FRENCH_SETS[e.huntSetId] || FRENCH_SETS[e.collectionSetId] || setById.get(e.collectionSetId)?.language === 'fr'),
      ),
    }
  }, [huntSearchIndex, setById])
  const cardSuggestions = useMemo(
    () => searchCards(q, { entries: cardIndexes[suggestLang], setNames, limit: 8 }),
    [cardIndexes, suggestLang, q, setNames],
  )
  // Navigation au clavier : les séries, puis les cartes. -1 = aucune (Entrée cherche partout).
  const [active, setActive] = useState(-1)
  useEffect(() => setActive(-1), [q, suggestLang])
  useEffect(() => {
    document.querySelector('.search-suggest-list button.is-active')?.scrollIntoView({ block: 'nearest' })
  }, [active])
  const picks = [
    ...setSuggestions.map((set) => () => {
      lastView.pickedId = set.id
      onPick(set.id)
    }),
    ...cardSuggestions.map((card) => () => onOpenCard(card.collectionSetId, card.number)),
  ]
  const choose = (index: number) => {
    setSuggestOpen(false)
    picks[index]?.()
  }

  useEffect(() => {
    if (!catalogReady || logosReady) return
    const firstLogos = sets.slice(0, 24).map((set) => set.logo)
    let cancelled = false
    void waitForImages(firstLogos, 700).then(() => {
      if (!cancelled) setLogosReady(true)
    })
    return () => {
      cancelled = true
    }
  }, [catalogReady, logosReady, sets])

  // Retour depuis une série : on remet sous les yeux la tuile de la série ouverte juste avant.
  const ready = catalogReady && logosReady
  useEffect(() => {
    if (!ready || !lastView.pickedId) return
    const id = lastView.pickedId
    const raf = window.requestAnimationFrame(() => {
      const tile = document.querySelector<HTMLElement>(
        `.series-tile[data-set-id="${CSS.escape(id)}"]`,
      )
      if (!tile) return
      // Le défilement place une autre tuile sous la souris : pas d'aperçu tant qu'elle ne bouge pas.
      hoverMutedUntil.current = Date.now() + 1500
      tile.scrollIntoView({ block: 'center', inline: 'center' })
      tile.classList.add('is-returned')
      window.setTimeout(() => tile.classList.remove('is-returned'), 1600)
    })
    return () => window.cancelAnimationFrame(raf)
  }, [ready])

  if (!catalogReady || !logosReady) {
    return (
      <section className="series-page is-loading">
        <p className="state-msg">Chargement des séries…</p>
      </section>
    )
  }

  return (
    <section className="series-page">
      <div className="series-toolbar">
        <TopSearch>
          <div
            className="search-suggest"
            onFocusCapture={() => setSuggestOpen(true)}
            onBlurCapture={() => window.setTimeout(() => setSuggestOpen(false), 150)}
          >
            <SearchField
              value={query}
              onChange={setQuery}
              placeholder="Série ou Pokémon…"
              aria-label="Chercher une série"
              onKeyDown={(e) => {
                // Entrée : tous les résultats (cartes de toutes les séries).
                const value = (e.target as HTMLInputElement).value.trim()
                if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && picks.length) {
                  e.preventDefault()
                  setSuggestOpen(true)
                  const step = e.key === 'ArrowDown' ? 1 : -1
                  setActive((i) => (i < 0 && step < 0 ? picks.length - 1 : (i + step + picks.length) % picks.length))
                  return
                }
                if (e.key === 'Escape') return setSuggestOpen(false)
                // `value === q` : la liste affichée correspond bien au texte tapé.
                if (e.key === 'Enter' && suggestOpen && active >= 0 && value === q) {
                  e.preventDefault()
                  return choose(active)
                }
                if (e.key === 'Enter' && value.length >= 2) {
                  setSuggestOpen(false)
                  onSearchPokemon(value)
                }
              }}
            />
            {suggestOpen && q.length >= 2 ? (
              <ul className="search-suggest-list" role="listbox" aria-label="Pokémon suggérés">
                <li className="search-suggest-head">
                  {(
                    [
                      ['fr', 'Françaises'],
                      ['en', 'Anglaises'],
                      ['ja', 'Japonaises'],
                      ['all', 'Toutes'],
                    ] as const
                  ).map(([v, label]) => (
                    <button
                      key={v}
                      type="button"
                      className={suggestLang === v ? 'is-active' : ''}
                      aria-pressed={suggestLang === v}
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => setSuggestLang(v)}
                    >
                      {label}
                    </button>
                  ))}
                  {cardSuggestions.length === 0 && setSuggestions.length === 0 ? (
                    <small>Aucun résultat</small>
                  ) : null}
                </li>
                {setSuggestions.length ? <li className="search-suggest-group">Séries</li> : null}
                {setSuggestions.map((set, i) => (
                  <li key={'set-' + set.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={active === i}
                      className={active === i ? 'is-set is-active' : 'is-set'}
                      onMouseDown={(e) => e.preventDefault()}
                      onMouseEnter={() => setActive(i)}
                      onClick={() => choose(i)}
                    >
                      <span className="search-suggest-img is-logo">
                        {set.logo ? <img src={set.logo} alt="" loading="lazy" /> : null}
                      </span>
                      <span className="search-suggest-name">{set.name}</span>
                      <small>Série →</small>
                    </button>
                  </li>
                ))}
                {cardSuggestions.length ? <li className="search-suggest-group">Cartes</li> : null}
                {cardSuggestions.map((card, i) => {
                  const index = setSuggestions.length + i
                  return (
                    <li key={`${card.huntSetId}:${card.cardId}:${card.name}`}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={active === index}
                        className={active === index ? 'is-active' : undefined}
                        onMouseDown={(e) => e.preventDefault()}
                        onMouseEnter={() => setActive(index)}
                        onClick={() => choose(index)}
                      >
                        <span className="search-suggest-img">
                          <img src={card.image || CARD_PLACEHOLDER} alt="" loading="lazy" />
                        </span>
                        <span className="search-suggest-name">{card.name}</span>
                        <small>
                          {setById.get(card.collectionSetId)?.name ?? card.setName} · {card.number}
                        </small>
                      </button>
                    </li>
                  )
                })}
                {q.length >= 2 ? (
                  <li className="search-suggest-all">
                    <button
                      type="button"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        setSuggestOpen(false)
                        onSearchPokemon(q)
                      }}
                    >
                      Voir tous les résultats pour « {q} » →
                    </button>
                  </li>
                ) : null}
              </ul>
            ) : null}
          </div>
        </TopSearch>
        {!q ? (
          <div className="bubbles-seg" role="group" aria-label="Langue">
            {(
              [
                ['all', 'Toutes'],
                ['fr', 'FR'],
                ['en', 'EN'],
                ['ja', 'JP'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                className={lang === id ? 'is-on' : undefined}
                onClick={() => setLang(id)}
              >
                {label}
              </button>
            ))}
          </div>
        ) : null}
        {onShowSpecialProducts ? (
          <button
            type="button"
            className={
              showSpecialProducts ? 'btn ghost series-all-btn is-on' : 'btn ghost series-all-btn'
            }
            aria-pressed={showSpecialProducts}
            onClick={() => onShowSpecialProducts(!showSpecialProducts)}
          >
            Afficher les produits spéciaux
          </button>
        ) : null}
        {!q && hasMine ? (
          <div className="bubbles-seg" role="group" aria-label="Séries affichées">
            <button
              type="button"
              className={!mineOnly ? 'is-on' : undefined}
              onClick={() => setMineOnly(false)}
            >
              Toutes
            </button>
            <button
              type="button"
              className={mineOnly ? 'is-on' : undefined}
              onClick={() => setMineOnly(true)}
            >
              Mes séries
            </button>
          </div>
        ) : null}
        {q.length >= 2 ? (
          <div className="series-poke-row is-inline">
            {pokemonMatches.map((name) => (
              <button
                key={name}
                type="button"
                className="series-poke-search"
                onClick={() => onSearchPokemon(name)}
              >
                Toutes les cartes {name} →
              </button>
            ))}
            {pokemonMatches.length === 0 ? (
              <button
                type="button"
                className="series-poke-search"
                onClick={() => onSearchPokemon(q)}
              >
                Chercher « {q} » dans toutes les cartes →
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {total === 0 && pokemonMatches.length === 0 ? (
        <p className="state-msg">Aucune série ne correspond.</p>
      ) : null}

      {preview ? (
        <SetPreviewPopover rect={preview.rect} title={preview.name} cards={previewCards} />
      ) : null}
      {groups.map((g) => (
        <section key={g.series} className="series-bloc" id={blocId(g.series)}>
          <h3>
            {g.label} <small>{g.items.length}</small>
            {yearSpan(g.items) ? (
              <span className="series-bloc-years">{yearSpan(g.items)}</span>
            ) : null}
          </h3>
          <ScrollRow className="series-grid is-row">
            {g.items.map((set) => {
              const owned = ownedCountBySet[set.id] ?? 0
              return (
                <button
                  key={set.id}
                  type="button"
                  className={set.id === activeSetId ? 'series-tile is-active' : 'series-tile'}
                  data-set-id={set.id}
                  onClick={() => {
                    closePreview()
                    lastView.pickedId = set.id
                    onPick(set.id)
                  }}
                  onPointerDown={() => prefetchRareboxSet(set.id, set.language)}
                  onMouseEnter={(e) => {
                    prefetchRareboxSet(set.id, set.language)
                    if (
                      window.matchMedia('(hover: hover)').matches &&
                      Date.now() > hoverMutedUntil.current
                    )
                      openPreview(set, e.currentTarget, 350)
                  }}
                  onMouseLeave={() => {
                    if (window.matchMedia('(hover: hover)').matches) closePreview()
                  }}
                >
                  <span
                    role="button"
                    tabIndex={0}
                    className="series-peek"
                    aria-label={`Aperçu des cartes phares de ${set.name}`}
                    onClick={(e) => {
                      e.stopPropagation()
                      const tile = e.currentTarget.closest('.series-tile') as HTMLElement
                      if (preview?.id === set.id) closePreview()
                      else openPreview(set, tile, 0)
                    }}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                      <path
                        d="M12 5C6.5 5 2.7 9.3 1.5 12c1.2 2.7 5 7 10.5 7s9.3-4.3 10.5-7C21.3 9.3 17.5 5 12 5Zm0 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8Z"
                        fill="currentColor"
                      />
                    </svg>
                  </span>
                  <span
                    className="series-logo"
                    style={
                      set.chaseImage
                        ? ({
                            ['--art' as string]: `url("${seriesArtUrl(set.chaseImage)}")`,
                            ...(set.chaseFallback
                              ? { ['--art2' as string]: `url("${set.chaseFallback}")` }
                              : {}),
                          } as CSSProperties)
                        : undefined
                    }
                  >
                    {set.logo ? (
                      <img
                        src={set.logo}
                        alt=""
                        decoding="async"
                        onError={(e) => {
                          const img = e.currentTarget
                          if (set.logoFallback && img.dataset.fb !== '1') {
                            img.dataset.fb = '1'
                            img.src = set.logoFallback
                          } else {
                            img.style.display = 'none'
                            img.parentElement?.classList.add('no-logo')
                          }
                        }}
                      />
                    ) : null}
                    <span className="series-logo-text">{set.name}</span>
                  </span>
                  <span className="series-name">{set.name}</span>
                  {releaseYear(set) || codeOf(set) ? (
                    <span className="series-year">
                      {codeOf(set) ? <b className="series-code">{codeOf(set)}</b> : null}
                      {releaseYear(set) ?? ''}
                    </span>
                  ) : null}
                  <span
                    className={set.frEquivalent ? 'series-equiv' : 'series-equiv is-empty'}
                    aria-hidden={set.frEquivalent ? undefined : true}
                  >
                    {set.frEquivalent ? `≈ ${set.frEquivalent}` : '\u00a0'}
                  </span>
                  <span className="series-meta">
                    {owned > 0 && !seriesValues[set.id]?.fullCount ? (
                      <b>
                        {set.cardCount
                          ? `${Math.min(owned, set.cardCount)} / ${set.cardCount}`
                          : `${owned} possédée${owned > 1 ? 's' : ''}`}
                      </b>
                    ) : set.cardCount && !seriesValues[set.id]?.fullCount ? (
                      <span>
                        {set.cardCount} carte{set.cardCount > 1 ? 's' : ''}
                      </span>
                    ) : null}
                  </span>
                  {seriesValues[set.id] ? (
                    <span
                      className="series-value"
                      title={`Valeur de tes cartes de la série et prix du master set complet (normales et reverses), à la cote${
                        set.language === 'fr' ? '' : ' (marché américain converti en euros)'
                      }.`}
                    >
                      {(() => {
                        const v = seriesValues[set.id]!
                        // Valeur des cartes possédées (à la cote) / prix du master set complet.
                        const mine = v.left ? Math.max(0, v.value - v.left.master) : 0
                        const change = v.change30
                        return (
                          <span className="series-worth">
                            {v.left ? (
                              <>
                                <b>{formatSeriesEuro(mine)}</b>
                                <span> / {formatSeriesEuro(v.value)}</span>
                                <small className="series-worth-legend">tes cartes / master set</small>
                              </>
                            ) : (
                              <>
                                <b>{formatSeriesEuro(v.value)}</b>
                                <span />
                              </>
                            )}
                            {change != null ? (
                              <em
                                className={`series-change ${change >= 0 ? 'is-up' : 'is-down'}`}
                                title="Évolution du prix de la série complète sur 30 jours"
                              >
                                {change >= 0 ? '▲' : '▼'}{' '}
                                {Math.abs(change).toLocaleString('fr-FR', {
                                  maximumFractionDigits: 1,
                                })}
                                {'\u00a0'}% <span className="price-period">30 j</span>
                              </em>
                            ) : null}
                          </span>
                        )
                      })()}
                    </span>
                  ) : (
                    <span className="series-value is-empty" aria-hidden="true">
                      <span>{'\u00a0'}</span>
                      <b>{'\u00a0'}</b>
                      <em className="is-empty">{'\u00a0'}</em>
                    </span>
                  )}
                  <SeriesGauge
                    v={seriesValues[set.id]}
                    owned={owned}
                    ownedMaster={ownedMasterBySet[set.id] ?? 0}
                    cardCount={set.cardCount}
                    open={openGauges.has(set.id)}
                    onToggle={() =>
                      setOpenGauges((prev) => {
                        const next = new Set(prev)
                        if (next.has(set.id)) next.delete(set.id)
                        else next.add(set.id)
                        return next
                      })
                    }
                  />
                </button>
              )
            })}
          </ScrollRow>
        </section>
      ))}
    </section>
  )
}
