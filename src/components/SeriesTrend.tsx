import { useEffect, useState } from 'react'
import type { PokemonCard, PriceHistoryPoint, PriceRangeDays } from '../types'
import { euroValue } from '../api/pokemon'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import { PriceTrendChart } from './PriceTrendChart'
import { Sparkline } from './Sparkline'

/**
 * Courbe de la série : somme de l'historique de prix de toutes ses cartes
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
  const [open, setOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    setBySlot(null)
    const slots = cards
      .map((card) => ({
        id: `${setId}:${card.id}:normal`,
        setId,
        number: card.number,
        variant: 'normal' as const,
        currentEur: euroValue(card, 'normal'),
        language,
      }))
      .filter((s) => s.currentEur > 0)
    setTotal(slots.reduce((sum, s) => sum + s.currentEur, 0))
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
    // Dépend du nombre de cartes, pas de la référence du tableau (évite de recharger en boucle).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [setId, language, cards.length])

  if (bySlot == null)
    return <p className="muted series-trend-msg">Chargement de la courbe de la série…</p>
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
        <span className="series-trend-label">Valeur de la série</span>
        <strong>{money.format(last)}</strong>
        <span className={pct >= 0 ? 'series-trend-pct up' : 'series-trend-pct down'}>
          {pct >= 0 ? '+' : ''}
          {pct.toFixed(1)} % sur {label}
        </span>
        <Sparkline points={points} width={120} height={28} />
        <span className="series-trend-toggle">{open ? 'Masquer ▴' : 'Voir la courbe ▾'}</span>
      </button>
      {open ? (
        <PriceTrendChart
          points={points}
          range={range}
          onRangeChange={setRange}
          title="Valeur de la série (toutes les cartes)"
          emptyLabel="Pas encore d’historique pour cette série."
          compact
        />
      ) : null}
    </div>
  )
}
