import { useEffect, useMemo, useState } from 'react'
import { euroValue, fetchCardmarketLive, formatPrice } from '../api/pokemon'
import { SETS } from '../sets'
import type { CardmarketLiveStats, CardStatus, PokemonCard, PriceRangeDays } from '../types'
import {
  buildCollectionTrendPoints,
  deltaFromPoints,
  getCollectionValueDelta,
  recordCollectionValueSnapshot,
} from '../utils/collectionValueHistory'
import { recordPriceSnapshot } from '../utils/priceHistory'
import { PriceTrendChart } from './PriceTrendChart'

export interface OwnedSlot {
  card: PokemonCard
  variant: 'normal' | 'reverse'
  setId: string
  setName: string
  value: number
  historyKey: string
}

interface SetBreakdown {
  setId: string
  setName: string
  ownedCount: number
  ownedValue: number
  totalSlots: number
}

interface SetOption {
  id: string
  name: string
}

interface Props {
  sets?: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  getStatus: (setId: string, id: string, variant: 'normal' | 'reverse') => CardStatus
  onOpenCard?: (setId: string, card: PokemonCard) => void
}

type SortKey = 'value-desc' | 'value-asc' | 'name' | 'set' | 'number'

function money(n: number) {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n)
}

function formatDelta(delta: number, pct: number): string {
  const sign = delta > 0 ? '+' : ''
  return `${sign}${money(delta)} (${sign}${pct.toFixed(1).replace('.', ',')} %)`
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

export function GlobalEstimate({ sets = SETS, cardsBySet, getStatus, onOpenCard }: Props) {
  const [query, setQuery] = useState('')
  const [sort, setSort] = useState<SortKey>('value-desc')
  const [setFilter, setSetFilter] = useState<string>('all')
  const [range, setRange] = useState<PriceRangeDays>(30)
  const [liveByKey, setLiveByKey] = useState<Record<string, CardmarketLiveStats | null>>({})
  const [chartLoading, setChartLoading] = useState(false)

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
        ownedCount: 0,
        ownedValue: 0,
        totalSlots: 0,
      }

      for (const card of cards) {
        const variants: Array<'normal' | 'reverse'> = ['normal']
        if (card.hasReverse) variants.push('reverse')

        for (const variant of variants) {
          row.totalSlots += 1
          const status = getStatus(set.id, card.id, variant)
          const value = euroValue(card, variant)
          if (status !== 'owned') continue
          row.ownedCount += 1
          row.ownedValue += value
          ownedTotal += 1
          ownedValue += value
          ownedSlots.push({
            card,
            variant,
            setId: set.id,
            setName: set.name,
            value,
            historyKey: card.tcgdexId || card.id,
          })
        }
      }
      breakdowns.push(row)
    }

    return { breakdowns, ownedSlots, ownedTotal, ownedValue }
  }, [sets, cardsBySet, getStatus])

  useEffect(() => {
    if (ownedTotal === 0 && ownedValue === 0) return
    recordCollectionValueSnapshot(ownedValue, ownedTotal)
  }, [ownedValue, ownedTotal])

  const ownedChartKeys = useMemo(() => {
    const ranked = [...ownedSlots].sort((a, b) => b.value - a.value)
    return [...new Set(ranked.slice(0, 60).map((s) => s.historyKey).filter(Boolean))]
  }, [ownedSlots])

  // Charge les moyennes Cardmarket des cartes les plus chères pour peupler la courbe.
  useEffect(() => {
    if (ownedChartKeys.length === 0) return

    let cancelled = false
    setChartLoading(true)
    ;(async () => {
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
  }, [ownedChartKeys])

  const history = useMemo(
    () =>
      buildCollectionTrendPoints(
        ownedSlots.map((slot) => ({
          key: slot.historyKey,
          value: slot.value,
          stats: liveByKey[slot.historyKey] ?? null,
        })),
        range,
      ),
    [ownedSlots, liveByKey, range],
  )

  const snapshotDelta = useMemo(() => getCollectionValueDelta(ownedValue), [ownedValue])
  const chartDelta = useMemo(() => deltaFromPoints(history), [history])
  const delta =
    snapshotDelta.delta != null ? snapshotDelta : chartDelta

  const setsWithOwned = useMemo(
    () => breakdowns.filter((b) => b.ownedCount > 0),
    [breakdowns],
  )

  const visibleSlots = useMemo(() => {
    const q = query.trim().toLowerCase()
    let rows = ownedSlots
    if (setFilter !== 'all') rows = rows.filter((s) => s.setId === setFilter)
    if (q) {
      rows = rows.filter((s) => {
        const hay = `${s.card.name} ${s.card.number} ${s.setName}`.toLowerCase()
        return hay.includes(q)
      })
    }
    const sorted = [...rows]
    sorted.sort((a, b) => {
      if (sort === 'value-desc') return b.value - a.value
      if (sort === 'value-asc') return a.value - b.value
      if (sort === 'name') return a.card.name.localeCompare(b.card.name, 'fr')
      if (sort === 'set') {
        const bySet = a.setName.localeCompare(b.setName, 'fr')
        if (bySet !== 0) return bySet
        return a.card.number.localeCompare(b.card.number, undefined, { numeric: true })
      }
      return a.card.number.localeCompare(b.card.number, undefined, { numeric: true })
    })
    return sorted
  }, [ownedSlots, query, sort, setFilter])

  return (
    <section className="estimate-page binder-page">
      <header className="estimate-hero panel">
        <div>
          <p className="eyebrow">Mon classeur</p>
          <h2>Toute ta collection</h2>
          <p className="muted">
            Toutes les cartes marquées « possédées », avec le prix unitaire et la valeur totale.
            La courbe utilise les côtes Cardmarket de tes cartes.
          </p>
        </div>
        <div className="estimate-hero-value">
          <span>Valeur estimée</span>
          <strong>{money(ownedValue)}</strong>
          <small>
            {ownedTotal} version{ownedTotal > 1 ? 's' : ''} possédée{ownedTotal > 1 ? 's' : ''}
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
              {formatDelta(delta.delta, delta.pct)}
              {delta.previousDate ? ` · depuis le ${formatDay(delta.previousDate)}` : ''}
            </small>
          ) : null}
        </div>
      </header>

      <section className="panel binder-chart">
        <div className="binder-chart-head">
          <h3>Évolution de la collection</h3>
          <p className="muted">Survole la courbe pour voir la valeur à une date.</p>
        </div>
        {ownedSlots.length === 0 ? (
          <p className="muted binder-chart-empty">
            Marque des cartes « possédées » pour voir l’évolution de la valeur.
          </p>
        ) : history.length === 0 ? (
          <p className="muted binder-chart-empty">
            {chartLoading ? 'Chargement des côtes Cardmarket…' : 'Pas encore de données de prix.'}
          </p>
        ) : (
          <>
            {chartLoading && (
              <p className="muted binder-chart-loading">Mise à jour des côtes en cours…</p>
            )}
            <PriceTrendChart
              points={history}
              range={range}
              onRangeChange={setRange}
              title="Valeur"
              emptyLabel="Pas encore d’historique pour le classeur."
              compact
            />
          </>
        )}
      </section>

      <section className="panel estimate-table-wrap">
        <h3>Par série</h3>
        <p className="muted">Uniquement les extensions où tu as au moins une carte possédée.</p>
        <table className="estimate-table">
          <thead>
            <tr>
              <th>Extension</th>
              <th>Possédées</th>
              <th>Valeur</th>
            </tr>
          </thead>
          <tbody>
            {breakdowns
              .filter((row) => row.ownedCount > 0)
              .sort((a, b) => b.ownedValue - a.ownedValue)
              .map((row) => (
                <tr key={row.setId}>
                  <td>{row.setName}</td>
                  <td>
                    {row.ownedCount}/{row.totalSlots}
                  </td>
                  <td>{money(row.ownedValue)}</td>
                </tr>
              ))}
          </tbody>
        </table>
      </section>

      <section className="panel binder-cards">
        <div className="binder-cards-head">
          <div>
            <h3>Mes cartes</h3>
            <p className="muted">
              {visibleSlots.length} carte{visibleSlots.length > 1 ? 's' : ''}
              {query || setFilter !== 'all' ? ' (filtre actif)' : ''}
            </p>
          </div>
          <div className="binder-filters">
            <label className="binder-filter">
              <span className="sr-only">Rechercher</span>
              <input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Nom, numéro, série…"
              />
            </label>
            <label className="binder-filter">
              <span className="sr-only">Série</span>
              <select value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
                <option value="all">Toutes les séries</option>
                {setsWithOwned.map((s) => (
                  <option key={s.setId} value={s.setId}>
                    {s.setName}
                  </option>
                ))}
              </select>
            </label>
            <label className="binder-filter">
              <span className="sr-only">Trier</span>
              <select value={sort} onChange={(e) => setSort(e.target.value as SortKey)}>
                <option value="value-desc">Prix décroissant</option>
                <option value="value-asc">Prix croissant</option>
                <option value="name">Nom</option>
                <option value="set">Série</option>
                <option value="number">Numéro</option>
              </select>
            </label>
          </div>
        </div>

        {visibleSlots.length === 0 ? (
          <p className="muted">
            {ownedSlots.length === 0
              ? 'Marque des cartes « possédées » dans Collection pour les voir ici.'
              : 'Aucune carte ne correspond à ce filtre.'}
          </p>
        ) : (
          <ul className="binder-list">
            {visibleSlots.map((slot) => (
              <li key={`${slot.setId}-${slot.card.id}-${slot.variant}`}>
                <button
                  type="button"
                  className="binder-row"
                  onClick={() => onOpenCard?.(slot.setId, slot.card)}
                  disabled={!onOpenCard}
                >
                  <img
                    src={slot.card.imageSmall}
                    alt=""
                    width={48}
                    height={68}
                    loading="lazy"
                  />
                  <div className="binder-row-meta">
                    <strong>{slot.card.name}</strong>
                    <span>
                      {slot.setName} · #{slot.card.number}
                      {slot.variant === 'reverse' ? ' · reverse' : ''}
                    </span>
                  </div>
                  <em className="binder-row-price">{formatPrice(slot.card, slot.variant)}</em>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </section>
  )
}
