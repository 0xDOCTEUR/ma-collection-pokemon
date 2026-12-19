import { useEffect, useState } from 'react'
import type { PokemonCard, PriceHistoryPoint, PriceRangeDays } from '../types'
import { euroValue } from '../api/pokemon'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import { PriceTrendChart } from './PriceTrendChart'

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
  const [range, setRange] = useState<PriceRangeDays>(365)
  const [total, setTotal] = useState(0)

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
  return (
    <div className="series-trend">
      <PriceTrendChart
        points={points}
        range={range}
        onRangeChange={setRange}
        title="Valeur de la série (toutes les cartes)"
        emptyLabel="Pas encore d’historique pour cette série."
        compact
      />
    </div>
  )
}
