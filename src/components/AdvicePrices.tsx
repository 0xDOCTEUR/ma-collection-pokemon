import { useEffect, useState, type ReactNode } from 'react'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import { formatEuro } from '../api/pokemon'
import { cardmarketEuroValue } from '../api/pokemon'
import type { CardmarketLiveStats, PokemonCard } from '../types'
import { fetchPsaPrices, gradeAdvice, loosePrices, type PsaPriceQuote } from '../utils/advicePrice'

function nearMintEuro(card: PokemonCard, stats: CardmarketLiveStats | null): number | null {
  const live = stats?.trend ?? stats?.avg7 ?? stats?.avg30 ?? null
  if (live != null && live > 0) return live
  const stored = cardmarketEuroValue(card, 'normal')
  if (stored > 0) return stored
  const reverse = cardmarketEuroValue(card, 'reverse')
  return reverse > 0 ? reverse : null
}

/** Prix conseillé selon l'état, en tableau (Near Mint en doré). */
export function ConditionTable({
  rows,
  highlighted = null,
}: {
  rows: ReturnType<typeof loosePrices>
  highlighted?: string | null
}) {
  return (
    <table className="pop-table advice-table">
      <tbody>
        {rows.map((row) => {
          const abbr = LOOSE_CONDITIONS.find((c) => c.id === row.id)?.abbr ?? ''
          const cls = highlighted === row.id ? 'is-scan' : row.reference ? 'is-compared' : undefined
          return (
            <tr key={row.id} className={cls} title={row.hint}>
              <td>
                <span className="advice-abbr">{abbr}</span> {row.label}
                {highlighted === row.id ? <small> état du scan</small> : null}
              </td>
              <td>{formatEuro(row.eur)}</td>
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}

/** Prix conseillé par note PSA (PSA 10 en doré). */
export function PsaPriceTable({ quote }: { quote: PsaPriceQuote }) {
  const advice = gradeAdvice(quote.rows)
  return (
    <>
      {advice ? (
        <p className="grade-advice" title="Indicateur d'après l'écart de prix entre les notes.">
          <strong>Meilleur achat : {advice.best}</strong>
          <span>{advice.text}</span>
        </p>
      ) : null}
      <table className="pop-table advice-table">
        <tbody>
          {quote.rows.map((row) => (
            <tr key={row.label} className={row.label === 'PSA 10' ? 'is-compared' : undefined}>
              <td>
                {row.label}
                {advice?.best === row.label ? (
                  <small className="grade-advice-tag"> conseillé</small>
                ) : null}
              </td>
              <td>{formatEuro(row.eur)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  )
}

export function AdvicePrices({
  card,
  stats,
  highlightedCondition = null,
  children,
}: {
  card: PokemonCard
  stats: CardmarketLiveStats | null
  /** État choisi après un scan, pour le mettre en avant dans le tableau. */
  highlightedCondition?: string | null
  /** Population PSA, affichée dans le même bloc que les prix PSA. */
  children?: ReactNode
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

  return (
    <>
      <section className="advice-block">
        <h3>Prix selon l’état</h3>
        {loose.length === 0 ? (
          <p className="pop-note">Pas de prix pour cette carte.</p>
        ) : (
          <ConditionTable rows={loose} highlighted={highlightedCondition} />
        )}
      </section>

      <section className="advice-block psa-block">
        <h3>PSA</h3>
        {state === 'loading' && <p className="pop-note">Chargement…</p>}
        {state === 'ready' && quote && <PsaPriceTable quote={quote} />}
        {children}
      </section>
    </>
  )
}
