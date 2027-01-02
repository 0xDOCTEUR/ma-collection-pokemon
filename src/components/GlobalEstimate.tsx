import { TopSearch } from './TopSearch'
import { cardText, filterCards } from '../search'
import { ScrollRow } from './ScrollRow'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
  type TouchEvent as ReactTouchEvent,
} from 'react'
import { useNarrow } from '../hooks/useNarrow'
import { gradedKey, gradedLabel, useGraded, type GradedInfo } from '../utils/graded'
import { GradeBadgeButton } from './PokemonCardTile'
import { Sparkline } from './Sparkline'
import { SeriesLink } from './NavLinks'
import { SearchField } from './SearchField'
import { createPortal } from 'react-dom'
import { euroValue, fetchCardmarketLive, formatPrice } from '../api/pokemon'
import { purchaseGain, usePurchases } from '../utils/purchases'
import { SETS } from '../sets'
import { PRICE_RANGE_OPTIONS } from '../types'
import type { CardmarketLiveStats, PokemonCard, PriceRangeDays } from '../types'
import {
  buildCollectionTrendPoints,
  deltaFromPoints,
  getCollectionValueDelta,
  recordCollectionValueSnapshot,
} from '../utils/collectionValueHistory'
import { recordPriceSnapshot } from '../utils/priceHistory'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import type { PriceHistoryPoint } from '../types'
import { PriceTrendChart } from './PriceTrendChart'
import { FilterSelect } from './FilterSelect'
import { layoutWidth } from '../utils/layoutWidth'

export interface OwnedSlot {
  card: PokemonCard
  variant: 'normal' | 'reverse'
  setId: string
  setName: string
  value: number
  historyKey: string
  language?: 'fr' | 'en' | 'ja'
  /** Carte gradée (société + note) : sa valeur remplace le prix sans note. */
  graded?: GradedInfo
  copies: number
  /** Carte en plusieurs morceaux (V-UNION, LÉGENDE) : les morceaux, dans l'ordre. */
  parts?: OwnedSlot[]
}

/** Carte en plusieurs morceaux : V-UNION (4 cartes) ou LÉGENDE (haut + bas). */
function multipartKey(slot: OwnedSlot): string | null {
  const name = slot.card.name
  if (/V[\s-]?UNION/i.test(name)) return `${slot.setId}|${name.toLowerCase()}|vunion`
  if (/L[ÉE]GENDE|LEGEND/i.test(name)) return `${slot.setId}|${name.toLowerCase()}|legend`
  return null
}

/** Regroupe les morceaux possédés d'une même carte en un seul emplacement du classeur. */
function mergeMultipart(slots: OwnedSlot[]): OwnedSlot[] {
  const groups = new Map<string, OwnedSlot[]>()
  for (const slot of slots) {
    const key = multipartKey(slot)
    if (!key) continue
    const g = groups.get(key) ?? []
    g.push(slot)
    groups.set(key, g)
  }
  const out: OwnedSlot[] = []
  const done = new Set<string>()
  for (const slot of slots) {
    const key = multipartKey(slot)
    const group = key ? groups.get(key) : undefined
    if (!key || !group || group.length < 2) {
      out.push(slot)
      continue
    }
    if (done.has(key)) continue
    done.add(key)
    const parts = [...group].sort((a, b) =>
      a.card.number.localeCompare(b.card.number, undefined, { numeric: true }),
    )
    out.push({
      ...parts[0],
      value: parts.reduce((sum, p) => sum + p.value, 0),
      copies: parts[0]?.copies ?? 1,
      parts,
    })
  }
  return out
}

interface SetBreakdown {
  setId: string
  setName: string
  logo?: string
  art?: string
  ownedCount: number
  ownedValue: number
  totalSlots: number
}

interface SetOption {
  id: string
  name: string
  logo?: string
  chaseImage?: string
  language?: 'fr' | 'en' | 'ja'
}

interface Props {
  /** Affiché sous le classeur (bande des cartes gradées). */
  afterBinder?: ReactNode
  sets?: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  getCount: (setId: string, id: string, variant: 'normal' | 'reverse') => number
  onOpenCard?: (
    setId: string,
    card: PokemonCard,
    opts?: { grade?: boolean; variant?: 'normal' | 'reverse' },
  ) => void
}

type SortKey = 'value-desc' | 'value-asc' | 'name' | 'set' | 'number'

/** Une page de classeur = 3 × 3 ; une double page ouverte = 18 cartes. */
const BINDER_PAGE_SIZE = 9
const BINDER_SPREAD_SIZE = BINDER_PAGE_SIZE * 2

function money(n: number) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n)
}

/** Prix affiché : une carte seule, ou la somme des morceaux d’une V-UNION / LÉGENDE. */
function slotPriceLabel(slot: OwnedSlot): string {
  if (!slot.parts || slot.parts.length < 2) return formatPrice(slot.card, slot.variant)
  const total = slot.parts.reduce((sum, part) => sum + euroValue(part.card, part.variant), 0)
  return total > 0 ? money(total) : '—'
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-')
  if (!y || !m || !d) return iso
  return `${d}/${m}/${y}`
}

async function mapPool<T, R>(
  items: T[],
  concurrency: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let next = 0
  async function run() {
    while (next < items.length) {
      const i = next
      next += 1
      results[i] = await worker(items[i] as T)
    }
  }
  const runners = Array.from({ length: Math.min(concurrency, items.length) }, () => run())
  await Promise.all(runners)
  return results
}

export function GlobalEstimate({
  sets = SETS,
  cardsBySet,
  getCount,
  onOpenCard,
  afterBinder,
}: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('value-desc')
  const [setFilter, setSetFilter] = useState<string>('all')
  const [range, setRange] = useState<PriceRangeDays>(1825)
  const [liveByKey, setLiveByKey] = useState<Record<string, CardmarketLiveStats | null>>({})
  const [rareboxBySlot, setRareboxBySlot] = useState<Record<string, PriceHistoryPoint[]>>({})
  const [chartLoading, setChartLoading] = useState(false)
  const [spreadIndex, setSpreadIndex] = useState(0)
  const [binderFullscreen, setBinderFullscreen] = useState(false)
  const binderSectionRef = useRef<HTMLElement>(null)

  // Prix d'achat notés sur les fiches : total payé et gain si tout était revendu à la cote.
  const purchases = usePurchases()
  const paid = useMemo(() => {
    let cost = 0
    let worth = 0
    let count = 0
    for (const [key, info] of Object.entries(purchases)) {
      const [setId, cardId, variant] = key.split('|')
      const card = (cardsBySet[setId] ?? []).find((c) => c.id === cardId)
      if (!card) continue
      const g = purchaseGain(info, euroValue(card, variant === 'reverse' ? 'reverse' : 'normal'))
      cost += g.cost
      worth += g.worth
      count += g.n
    }
    return count ? { cost, gain: worth - cost, count } : null
  }, [purchases, cardsBySet])
  const gradedMap = useGraded()
  const { breakdowns, ownedSlots, ownedTotal, ownedValue } = useMemo(() => {
    const breakdowns: SetBreakdown[] = []
    const ownedSlots: OwnedSlot[] = []
    let ownedTotal = 0
    let ownedValue = 0

    for (const set of sets) {
      const cards = cardsBySet[set.id] ?? []
      const row: SetBreakdown = {
        setId: set.id,
        setName: set.name,
        // Pas de logo officiel (beaucoup de produits japonais) : la carte phare de la série.
        logo: set.logo || set.chaseImage || undefined,
        art: set.chaseImage?.replace('/high.webp', '/low.webp') || undefined,
        ownedCount: 0,
        ownedValue: 0,
        totalSlots: 0,
      }

      for (const card of cards) {
        const variants: Array<'normal' | 'reverse'> = ['normal']
        if (card.hasReverse) variants.push('reverse')

        for (const variant of variants) {
          row.totalSlots += 1
          const copies = getCount(set.id, card.id, variant)
          if (copies <= 0) continue
          const graded = gradedMap[gradedKey(set.id, card.id, variant)]
          const unit =
            graded?.value != null && graded.value > 0 ? graded.value : euroValue(card, variant)
          const value = unit * copies
          row.ownedCount += copies
          row.ownedValue += value
          ownedTotal += copies
          ownedValue += value
          ownedSlots.push({
            card,
            variant,
            setId: set.id,
            setName: set.name,
            value: unit,
            copies,
            graded,
            historyKey: card.tcgdexId || card.id,
            language: set.language === 'ja' ? 'ja' : set.language === 'fr' ? 'fr' : 'en',
          })
        }
      }
      breakdowns.push(row)
    }

    return { breakdowns, ownedSlots, ownedTotal, ownedValue }
  }, [sets, cardsBySet, getCount, gradedMap])

  useEffect(() => {
    if (ownedTotal === 0 && ownedValue === 0) return
    recordCollectionValueSnapshot(ownedValue, ownedTotal)
  }, [ownedValue, ownedTotal])

  const ownedChartKeys = useMemo(() => {
    const ranked = [...ownedSlots].sort((a, b) => b.value - a.value)
    return [
      ...new Set(
        ranked
          .slice(0, 60)
          .map((s) => s.historyKey)
          .filter(Boolean),
      ),
    ]
  }, [ownedSlots])

  // Historique long : Rarebox (TCGPlayer, depuis 2024) + moyennes Cardmarket en secours.
  useEffect(() => {
    if (ownedSlots.length === 0) return

    let cancelled = false
    setChartLoading(true)
    ;(async () => {
      const rarebox = await loadRareboxSeriesForSlots(
        ownedSlots.map((slot) => ({
          id: `${slot.setId}:${slot.card.id}:${slot.variant}`,
          setId: slot.setId,
          number: slot.card.number,
          variant: slot.variant,
          currentEur: slot.value,
          language: slot.language,
        })),
      )
      if (cancelled) return
      setRareboxBySlot(rarebox)

      // Cardmarket avg1/7/30 : utile si Rarebox n’a rien pour certaines cartes.
      const next: Record<string, CardmarketLiveStats | null> = {}
      await mapPool(ownedChartKeys, 4, async (key) => {
        try {
          const live = await fetchCardmarketLive(key)
          if (live) recordPriceSnapshot(key, live)
          next[key] = live
        } catch {
          next[key] = null
        }
      })
      if (cancelled) return
      setLiveByKey((prev) => ({ ...prev, ...next }))
      setChartLoading(false)
    })()

    return () => {
      cancelled = true
    }
  }, [ownedSlots, ownedChartKeys])

  const history = useMemo(() => {
    const fromRarebox = buildCollectionTrendFromRarebox(rareboxBySlot, ownedValue, range)
    if (fromRarebox.length >= 2) return fromRarebox
    return buildCollectionTrendPoints(
      ownedSlots.map((slot) => ({
        key: slot.historyKey,
        value: slot.value,
        stats: liveByKey[slot.historyKey] ?? null,
      })),
      range,
    )
  }, [rareboxBySlot, ownedValue, range, ownedSlots, liveByKey])

  const snapshotDelta = useMemo(() => getCollectionValueDelta(ownedValue), [ownedValue])
  const chartDelta = useMemo(() => deltaFromPoints(history), [history])
  const delta = snapshotDelta.delta != null ? snapshotDelta : chartDelta

  const setsWithOwned = useMemo(() => breakdowns.filter((b) => b.ownedCount > 0), [breakdowns])

  const visibleSlots = useMemo(() => {
    const q = query.trim()
    let rows = ownedSlots
    if (setFilter !== 'all') rows = rows.filter((s) => s.setId === setFilter)
    // Ces lignes sont déjà la collection : même recherche que partout ailleurs.
    rows = filterCards(rows, q, { text: (s) => cardText(s.card, s.setName) })
    const sorted = [...rows]
    sorted.sort((a, b) => {
      if (sort === 'value-desc') {
        if (b.value !== a.value) return b.value - a.value
        return a.card.name.localeCompare(b.card.name, 'fr')
      }
      if (sort === 'value-asc') {
        if (a.value !== b.value) return a.value - b.value
        return a.card.name.localeCompare(b.card.name, 'fr')
      }
      if (sort === 'name') return a.card.name.localeCompare(b.card.name, 'fr')
      if (sort === 'set') {
        const bySet = a.setName.localeCompare(b.setName, 'fr')
        if (bySet !== 0) return bySet
        if (b.value !== a.value) return b.value - a.value
        return a.card.number.localeCompare(b.card.number, undefined, { numeric: true })
      }
      return a.card.number.localeCompare(b.card.number, undefined, { numeric: true })
    })
    return mergeMultipart(sorted)
  }, [ownedSlots, query, sort, setFilter])

  // Téléphone : une seule page à la fois (en grand), qu'on tourne en glissant le doigt.
  const narrow = useNarrow(720)
  const viewSize = narrow ? BINDER_PAGE_SIZE : BINDER_SPREAD_SIZE
  const spreadCount = Math.max(1, Math.ceil(visibleSlots.length / viewSize))
  const swipeStart = useRef<{ x: number; y: number } | null>(null)
  function onSwipeStart(e: ReactTouchEvent) {
    const t = e.touches[0]
    swipeStart.current = t ? { x: t.clientX, y: t.clientY } : null
  }
  function onSwipeEnd(e: ReactTouchEvent) {
    const start = swipeStart.current
    const t = e.changedTouches[0]
    swipeStart.current = null
    if (!start || !t) return
    const dx = t.clientX - start.x
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(t.clientY - start.y) * 1.3) return
    setSpreadIndex((n) => (dx < 0 ? Math.min(spreadCount - 1, n + 1) : Math.max(0, n - 1)))
  }
  const safeSpread = Math.min(spreadIndex, spreadCount - 1)

  useEffect(() => {
    setSpreadIndex(0)
  }, [query, sort, setFilter])

  useEffect(() => {
    if (spreadIndex > spreadCount - 1) setSpreadIndex(Math.max(0, spreadCount - 1))
  }, [spreadIndex, spreadCount])

  useEffect(() => {
    if (!binderFullscreen) return
    const prevOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBinderFullscreen(false)
      if (event.key === 'ArrowLeft') {
        event.preventDefault()
        setSpreadIndex((n) => Math.max(0, n - 1))
      }
      if (event.key === 'ArrowRight') {
        event.preventDefault()
        setSpreadIndex((n) => Math.min(spreadCount - 1, n + 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = prevOverflow
      window.removeEventListener('keydown', onKey)
    }
  }, [binderFullscreen, spreadCount])

  const spreadSlots = useMemo(() => {
    const start = safeSpread * viewSize
    return visibleSlots.slice(start, start + viewSize)
  }, [visibleSlots, safeSpread, viewSize])

  const leftPage = spreadSlots.slice(0, BINDER_PAGE_SIZE)
  const rightPage = spreadSlots.slice(BINDER_PAGE_SIZE, BINDER_SPREAD_SIZE)

  function renderBinderPage(slots: OwnedSlot[], pageLabel: string) {
    const cells: Array<OwnedSlot | null> = [...slots]
    while (cells.length < BINDER_PAGE_SIZE) cells.push(null)
    return (
      <div className="binder-page">
        <div className="binder-page-label">{pageLabel}</div>
        <div className="binder-page-grid">
          {cells.map((slot, index) =>
            slot ? (
              <div key={`${slot.setId}-${slot.card.id}-${slot.variant}`} className="binder-slot">
                <button
                  type="button"
                  className="binder-slot-open"
                  onClick={() => onOpenCard?.(slot.setId, slot.card)}
                  disabled={!onOpenCard}
                  title={`${slot.card.name} · ${slotPriceLabel(slot)}`}
                >
                  {slot.parts ? (
                    <span
                      className={`binder-multi is-${slot.parts.length >= 3 ? 'grid' : 'row'}`}
                      title={slot.parts.map((p) => `${p.card.name} ${p.card.number}`).join(' + ')}
                    >
                      {slot.parts.map((p) => (
                        <img key={p.card.id} src={p.card.imageSmall} alt="" loading="lazy" />
                      ))}
                    </span>
                  ) : (
                    <img src={slot.card.imageSmall} alt="" loading="lazy" />
                  )}
                  <span className="binder-slot-meta">
                    {slot.graded ? (
                      <span className="graded-badge">{gradedLabel(slot.graded)}</span>
                    ) : null}
                    <strong>
                      {slot.card.name}
                      {slot.parts ? ` (${slot.parts.length} morceaux)` : ''}
                    </strong>
                    <em>{slotPriceLabel(slot)}</em>
                  </span>
                </button>
                {slot.graded ? (
                  <GradeBadgeButton
                    graded
                    reverse={slot.variant === 'reverse'}
                    onClick={() =>
                      onOpenCard?.(slot.setId, slot.card, {
                        grade: true,
                        variant: slot.variant,
                      })
                    }
                  />
                ) : null}
              </div>
            ) : (
              <div
                key={`empty-${pageLabel}-${index}`}
                className="binder-slot is-empty"
                aria-hidden="true"
              />
            ),
          )}
        </div>
      </div>
    )
  }

  const binderBody = (
    <>
      <div className="binder-cards-head" id="binder-cards">
        <div>
          <h3>Mes cartes</h3>
          <p className="muted">
            {visibleSlots.length} carte{visibleSlots.length > 1 ? 's' : ''}
            {query || setFilter !== 'all' ? ' (filtre actif)' : ''}
            {binderFullscreen && !narrow ? ' · flèches ← → pour tourner les pages' : ''}
          </p>
        </div>
        <div className="binder-filters">
          <label className="binder-filter">
            <span className="sr-only">Rechercher</span>
            <TopSearch>
              <SearchField
                value={query}
                onChange={setQuery}
                placeholder="Nom ou numéro d’une carte…"
              />
            </TopSearch>
          </label>
          <label className="binder-filter">
            <span className="sr-only">Série</span>
            <FilterSelect value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
              <option value="all">Toutes les séries</option>
              {setsWithOwned.map((s) => (
                <option key={s.setId} value={s.setId}>
                  {s.setName}
                </option>
              ))}
            </FilterSelect>
          </label>
          <label className="binder-filter">
            <span className="sr-only">Trier</span>
            <FilterSelect value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
              <option value="value-desc">Cote : la plus élevée</option>
              <option value="value-asc">Cote : la plus basse</option>
              <option value="name">Nom (A à Z)</option>
              <option value="set">Série</option>
              <option value="number">Numéro</option>
            </FilterSelect>
          </label>
          <button
            type="button"
            className="btn ghost binder-fullscreen-btn"
            onClick={() => setBinderFullscreen((open) => !open)}
          >
            {binderFullscreen ? (narrow ? 'Fermer' : 'Quitter le plein écran') : 'Plein écran'}
          </button>
        </div>
      </div>

      {visibleSlots.length === 0 ? (
        <p className="muted">
          {ownedSlots.length === 0
            ? 'Marque des cartes « possédées » dans Collection pour les voir ici.'
            : 'Aucune carte ne correspond à ce filtre.'}
        </p>
      ) : (
        <>
          <div className="binder-nav">
            <button
              type="button"
              className="btn ghost"
              disabled={safeSpread <= 0}
              aria-label="Page précédente"
              onClick={() => setSpreadIndex((n) => Math.max(0, n - 1))}
            >
              {narrow ? '←' : '← Page précédente'}
            </button>
            <span className="binder-nav-status">
              {narrow ? 'Page' : 'Double page'} {safeSpread + 1} / {spreadCount}
              <small>
                {' '}
                · cartes {safeSpread * viewSize + 1}–
                {Math.min((safeSpread + 1) * viewSize, visibleSlots.length)}
              </small>
            </span>
            <button
              type="button"
              className="btn ghost"
              disabled={safeSpread >= spreadCount - 1}
              aria-label="Page suivante"
              onClick={() => setSpreadIndex((n) => Math.min(spreadCount - 1, n + 1))}
            >
              {narrow ? '→' : 'Page suivante →'}
            </button>
          </div>

          <div
            className={narrow ? 'binder-book is-single' : 'binder-book'}
            aria-label={narrow ? 'Classeur, une page 3×3' : 'Classeur ouvert sur deux pages 3×3'}
            onTouchStart={onSwipeStart}
            onTouchEnd={onSwipeEnd}
          >
            {narrow ? (
              renderBinderPage(leftPage, `Page ${safeSpread + 1} · glisse pour tourner`)
            ) : (
              <>
                {renderBinderPage(leftPage, `Page ${safeSpread * 2 + 1}`)}
                <div className="binder-spine" aria-hidden="true" />
                {renderBinderPage(rightPage, `Page ${safeSpread * 2 + 2}`)}
              </>
            )}
          </div>
        </>
      )}
    </>
  )

  const binderSection = (
    <section
      ref={binderSectionRef}
      className={binderFullscreen ? 'panel binder-cards is-fullscreen' : 'panel binder-cards'}
      role={binderFullscreen ? 'dialog' : undefined}
      aria-modal={binderFullscreen ? true : undefined}
      aria-label={binderFullscreen ? 'Classeur en plein écran' : undefined}
    >
      {binderBody}
    </section>
  )

  // Mini-courbe par série : historique des cartes possédées de chaque série.
  const trendBySet = useMemo(() => {
    const bySet = new Map<string, Record<string, PriceHistoryPoint[]>>()
    for (const [slotId, pts] of Object.entries(rareboxBySlot)) {
      const setId = slotId.slice(0, slotId.indexOf(':'))
      const group = bySet.get(setId) ?? {}
      group[slotId] = pts
      bySet.set(setId, group)
    }
    const out = new Map<string, PriceHistoryPoint[]>()
    for (const row of breakdowns) {
      const group = bySet.get(row.setId)
      if (!group || row.ownedValue <= 0) continue
      out.set(row.setId, buildCollectionTrendFromRarebox(group, row.ownedValue, range))
    }
    return out
  }, [rareboxBySlot, breakdowns, range])

  // Les séries qui ont une courbe d'abord (par valeur), celles sans historique (japonaises surtout) en dernier.
  const hasTrend = (setId: string) => (trendBySet.get(setId)?.length ?? 0) >= 2
  const ownedSets = breakdowns
    .filter((row) => row.ownedCount > 0)
    .sort(
      (a, b) =>
        Number(hasTrend(b.setId)) - Number(hasTrend(a.setId)) || b.ownedValue - a.ownedValue,
    )

  const pickSet = (setId: string) => {
    setSetFilter(setId)
    setQuery('')
    setSpreadIndex(0)
    // Sur petit écran, les cartes sont sous la liste : on y descend.
    if (layoutWidth() < 1100) {
      window.setTimeout(
        () =>
          document
            .getElementById('binder-cards')
            ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        50,
      )
    }
  }

  return (
    <section className="estimate-page">
      <header className="estimate-top panel">
        <div className="estimate-top-value">
          <p className="eyebrow">Ma collection</p>
          <strong>{money(ownedValue)}</strong>
          <small>
            {ownedTotal} version{ownedTotal > 1 ? 's' : ''} possédée{ownedTotal > 1 ? 's' : ''} ·{' '}
            {ownedSets.length} série{ownedSets.length > 1 ? 's' : ''}
          </small>
          {delta.delta != null && delta.pct != null ? (
            <small
              className={
                delta.delta > 0
                  ? 'binder-delta up'
                  : delta.delta < 0
                    ? 'binder-delta down'
                    : 'binder-delta'
              }
            >
              {/* Le % et la durée sont dans le graphique juste à côté : ici, le gain en euros seulement. */}
              {delta.delta >= 0 ? '+' : '−'}
              {money(Math.abs(delta.delta))}
              {delta.previousDate ? ` depuis le ${formatDay(delta.previousDate)}` : ''}
            </small>
          ) : null}
          {paid ? (
            <p className="estimate-paid">
              Total payé <strong>{money(paid.cost)}</strong>
              {' · '}
              <span className={paid.gain >= 0 ? 'is-up' : 'is-down'}>
                {paid.gain >= 0 ? '+' : '−'}
                {money(Math.abs(paid.gain))} à la cote
              </span>
              <small>
                {' '}
                ({paid.count} carte{paid.count > 1 ? 's' : ''} avec un prix d’achat)
              </small>
            </p>
          ) : null}
        </div>
        <div className="estimate-top-chart">
          {ownedSlots.length === 0 ? (
            <p className="muted binder-chart-empty">
              Marque des cartes « possédées » pour voir l’évolution de la valeur.
            </p>
          ) : history.length === 0 ? (
            <p className="muted binder-chart-empty">
              {chartLoading ? 'Chargement des côtes…' : 'Pas encore de données de prix.'}
            </p>
          ) : (
            <PriceTrendChart
              points={history}
              range={range}
              onRangeChange={setRange}
              title="Évolution"
              emptyLabel="Pas encore d’historique pour le classeur."
              compact
            />
          )}
        </div>
      </header>

      <div className="estimate-body is-stacked">
        <aside className="panel estimate-sets is-band" aria-label="Mes séries">
          <h3>
            Mes séries
            {/* Les petites courbes suivent la période choisie au-dessus du graphique. */}
            <span className="estimate-sets-range">
              Évolution sur{' '}
              {PRICE_RANGE_OPTIONS.find((o) => o.days === range)?.label ?? `${range} j`}
            </span>
          </h3>
          <ScrollRow as="ul">
            <li>
              <button
                type="button"
                className={setFilter === 'all' ? 'estimate-set is-on' : 'estimate-set'}
                onClick={() => pickSet('all')}
              >
                <span className="estimate-set-name">Toutes les séries</span>
                <span className="estimate-set-meta">
                  {ownedTotal} carte{ownedTotal > 1 ? 's' : ''}
                </span>
                <b>{money(ownedValue)}</b>
              </button>
            </li>
            {ownedSets.map((row) => (
              <li key={row.setId}>
                <button
                  type="button"
                  className={setFilter === row.setId ? 'estimate-set is-on' : 'estimate-set'}
                  style={
                    row.art
                      ? ({ ['--art' as string]: `url("${row.art}")` } as CSSProperties)
                      : undefined
                  }
                  onClick={() => pickSet(row.setId)}
                  title="Voir mes cartes de cette série"
                >
                  <span className="estimate-set-logo" aria-hidden="true">
                    {row.logo ? (
                      <img src={row.logo} alt="" loading="lazy" />
                    ) : (
                      <span className="estimate-set-logo-empty">
                        {row.setName.slice(0, 2).toUpperCase()}
                      </span>
                    )}
                  </span>
                  <span className="estimate-set-name">{row.setName}</span>
                  <span className="estimate-set-meta">
                    {row.ownedCount}/{row.totalSlots} cartes
                  </span>
                  <b>{money(row.ownedValue)}</b>
                  {hasTrend(row.setId) ? (
                    <span className="estimate-set-spark">
                      <Sparkline points={trendBySet.get(row.setId) ?? []} />
                    </span>
                  ) : null}
                </button>
                {setFilter === row.setId ? (
                  <SeriesLink setId={row.setId} name={row.setName}>
                    <span className="estimate-set-open">Ouvrir la série complète ↗</span>
                  </SeriesLink>
                ) : null}
              </li>
            ))}
          </ScrollRow>
        </aside>

        <div className="estimate-cards">
          {binderFullscreen ? (
            <>
              <div className="panel binder-cards binder-cards-placeholder" aria-hidden="true" />
              {createPortal(binderSection, document.body)}
            </>
          ) : (
            binderSection
          )}
          {afterBinder}
        </div>
      </div>
    </section>
  )
}
