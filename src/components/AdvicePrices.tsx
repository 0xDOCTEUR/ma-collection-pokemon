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

/** Prix d'une gradation PSA, envoi compris (ordre de grandeur). */
const GRADING_FEE = 25

/** « Ça vaut le coup de la faire grader ? » : gain si la carte brute sort en 9 ou en 10. */
function GradeWorth({ raw, quote }: { raw: number; quote: PsaPriceQuote }) {
  const price = (label: string) => quote.rows.find((r) => r.label === label)?.eur ?? null
  const p10 = price('PSA 10')
  const p9 = price('PSA 9')
  if (p10 == null) return null
  const gain = (p: number) => p - raw - GRADING_FEE
  const g10 = gain(p10)
  const g9 = p9 != null ? gain(p9) : null
  const verdict =
    g9 != null && g9 > 0
      ? { cls: 'is-good', text: 'Rentable, même si elle sort en 9.' }
      : g10 > 0
        ? { cls: 'is-mid', text: 'Rentable seulement si elle sort en 10 : pari risqué.' }
        : { cls: 'is-bad', text: 'Pas rentable : garde-la brute.' }
  const signed = (v: number) => `${v >= 0 ? '+' : '−'}${formatEuro(Math.abs(v))}`
  return (
    <div className={`grade-worth ${verdict.cls}`}>
      <strong>Faire grader cette carte ?</strong>
      <span>{verdict.text}</span>
      <small>
        Brute {formatEuro(raw)} + gradation ~{GRADING_FEE} € → PSA 10 {signed(g10)}
        {g9 != null ? ` · PSA 9 ${signed(g9)}` : ''}
      </small>
    </div>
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
        {state === 'ready' && quote && base != null ? (
          <GradeWorth raw={base} quote={quote} />
        ) : null}
        {children}
      </section>
    </>
  )
}
