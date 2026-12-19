import { useEffect, useState } from 'react'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import { formatEuro } from '../api/pokemon'
import { cardmarketEuroValue } from '../api/pokemon'
import type { CardmarketLiveStats, PokemonCard } from '../types'
import { fetchPsaPrices, loosePrices, type PsaPriceQuote } from '../utils/advicePrice'
import { formatCensusDate } from '../utils/population'

function nearMintEuro(card: PokemonCard, stats: CardmarketLiveStats | null): number | null {
  const live = stats?.trend ?? stats?.avg7 ?? stats?.avg30 ?? null
  if (live != null && live > 0) return live
  const stored = cardmarketEuroValue(card, 'normal')
  if (stored > 0) return stored
  const reverse = cardmarketEuroValue(card, 'reverse')
  return reverse > 0 ? reverse : null
}

export function AdvicePrices({
  card,
  stats,
  highlightedCondition = null,
}: {
  card: PokemonCard
  stats: CardmarketLiveStats | null
  /** État choisi après un scan, pour le mettre en avant dans le tableau. */
  highlightedCondition?: string | null
}) {
  const [quote, setQuote] = useState<PsaPriceQuote | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const base = nearMintEuro(card, stats)
  const loose = base == null ? [] : loosePrices(base)

  useEffect(() => {
    let cancelled = false
    setState('loading')
    setQuote(null)
    fetchPsaPrices(card.id)
      .then((next) => {
        if (cancelled) return
        setQuote(next)
        setState(next ? 'ready' : 'empty')
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })
    return () => {
      cancelled = true
    }
  }, [card.id])

  const condition = (id: string) => LOOSE_CONDITIONS.find((c) => c.id === id)
  return (
    <section className="advice-block">
      <div className="advice-head">
        <h3>Carte sans note</h3>
        <p className="muted">Prix conseillé selon l’état · Near Mint = prix Cardmarket</p>
      </div>
      {loose.length === 0 ? (
        <p className="pop-note">Pas de prix Near Mint pour cette carte.</p>
      ) : (
        <div className="advice-grid">
          {loose.map((row) => {
            const highlighted = highlightedCondition === row.id
            return (
              <div
                key={row.id}
                className={
                  highlighted
                    ? 'advice-cell is-scan'
                    : row.reference
                      ? 'advice-cell is-ref'
                      : 'advice-cell'
                }
                title={row.hint}
              >
                <span className="advice-abbr">{condition(row.id)?.abbr ?? ''}</span>
                <span className="advice-label">{row.label}</span>
                <strong>{formatEuro(row.eur)}</strong>
                {highlighted ? <small>état du scan</small> : null}
              </div>
            )
          })}
        </div>
      )}

      <div className="advice-head">
        <h3>Carte notée PSA</h3>
        <p className="muted">
          Prix du marché anglais en euros
          {quote?.date && formatCensusDate(quote.date)
            ? ` · relevé du ${formatCensusDate(quote.date)}`
            : ''}
        </p>
      </div>
      {state === 'loading' && <p className="pop-note">Chargement des prix notés…</p>}
      {state === 'error' && <p className="pop-note">Les prix notés n’ont pas pu être chargés.</p>}
      {state === 'empty' && <p className="pop-note">Pas encore de prix noté pour cette carte.</p>}
      {state === 'ready' && quote && (
        <div className="advice-grid is-psa">
          {quote.rows.map((row) => (
            <div
              key={row.label}
              className={row.label === 'PSA 10' ? 'advice-cell is-ref' : 'advice-cell'}
            >
              <span className="advice-abbr">{row.label.replace('PSA ', '')}</span>
              <span className="advice-label">{row.label}</span>
              <strong>{formatEuro(row.eur)}</strong>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
