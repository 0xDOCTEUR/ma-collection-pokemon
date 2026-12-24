import { useEffect, useState } from 'react'
import type { PokemonCard, PriceHistoryPoint, PriceRangeDays } from '../types'
import { euroValue, masterSetValue } from '../api/pokemon'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import { PriceTrendChart } from './PriceTrendChart'
import { Sparkline } from './Sparkline'

/**
 * Courbe du master set : normales et reverse, même cote que le tableau
 * (Rarebox / TCGplayer, recalé sur les côtes en euros du site).
 */
export function SeriesTrend({
  setId,
  language,
  cards,
}: {
  setId: string
  language: string
  cards: PokemonCard[]
}) {
  const [bySlot, setBySlot] = useState<Record<string, PriceHistoryPoint[]> | null>(null)
  const [range, setRange] = useState<PriceRangeDays>(1825)
  const [total, setTotal] = useState(0)
  const [open, setOpen] = useState(true)

  useEffect(() => {
    let cancelled = false
    // La liste des cartes se complète en plusieurs temps (prix FR, cartes ajoutées) : on garde
    // la courbe déjà affichée pendant le recalcul au lieu de la faire disparaître.
    const slots = cards
      .flatMap((card) => {
        const next: Array<{
          id: string
          setId: string
          number: string
          variant: 'normal' | 'reverse'
          currentEur: number
          language: string
        }> = [
          {
            id: `${setId}:${card.id}:normal`,
            setId,
            number: card.number,
            variant: 'normal',
            currentEur: euroValue(card, 'normal'),
            language,
          },
        ]
        if (card.hasReverse) {
          next.push({
            id: `${setId}:${card.id}:reverse`,
            setId,
            number: card.number,
            variant: 'reverse',
            currentEur: euroValue(card, 'reverse'),
            language,
          })
        }
        return next
      })
      .filter((s) => s.currentEur > 0)
    setTotal(masterSetValue(cards))
    if (slots.length === 0) {
      setBySlot({})
      return
    }
    loadRareboxSeriesForSlots(slots)
      .then((res) => {
        if (!cancelled) setBySlot(res)
      })
      .catch(() => {
        if (!cancelled) setBySlot({})
      })
    return () => {
      cancelled = true
    }
  }, [setId, language, cards])

  if (bySlot == null)
    return (
      <div className="series-trend is-open is-loading" aria-busy="true">
        <div className="series-trend-summary">
          <span className="series-trend-label">Master set</span>
          <span className="series-trend-toggle">Chargement de la courbe…</span>
        </div>
        <div className="series-trend-skeleton" />
      </div>
    )
  const points = buildCollectionTrendFromRarebox(bySlot, total, range)
  if (points.length < 2) return null
  const first = points[0].value
  const last = points[points.length - 1].value
  const pct = first > 0 ? ((last - first) / first) * 100 : 0
  const money = new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  })
  const label = range === 7 ? '7 j' : range === 30 ? '30 j' : range === 365 ? '1 an' : '5 ans'
  return (
    <div className={open ? 'series-trend is-open' : 'series-trend'}>
      <button
        type="button"
        className="series-trend-summary"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="series-trend-label">Master set</span>
        {/* Courbe ouverte : ses chiffres sont déjà dans le graphique, on ne les répète pas. */}
        {open ? null : (
          <>
            <strong>{money.format(last)}</strong>
            <span className={pct >= 0 ? 'series-trend-pct up' : 'series-trend-pct down'}>
              {pct >= 0 ? '+' : ''}
              {pct.toFixed(1)} % sur {label}
            </span>
            <Sparkline points={points} width={120} height={28} />
          </>
        )}
        <span className="series-trend-toggle">{open ? 'Masquer ▴' : 'Voir la courbe ▾'}</span>
      </button>
      {open ? (
        <PriceTrendChart
          points={points}
          range={range}
          onRangeChange={setRange}
          title="Master set (normales et reverse)"
          emptyLabel="Pas encore d’historique pour cette série."
          compact
        />
      ) : null}
    </div>
  )
}
