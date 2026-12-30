import { useEffect, useMemo, useState } from 'react'
import { formatEuro } from '../api/pokemon'
import { fetchPsaPrices } from '../utils/advicePrice'
import {
  COMPANIES,
  gradeLabel,
  toFrGraded,
  usGap,
  type FrGradedFile,
  type GradedSeries,
} from '../utils/frGraded'

const round = (eur: number) =>
  Math.round(eur).toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  })
/** Une estimation n'a pas la précision d'un prix : arrondie à 5 € (10 € au-dessus de 200 €). */
const roughly = (eur: number) =>
  round(eur < 200 ? Math.round(eur / 5) * 5 : Math.round(eur / 10) * 10)
const quarterLabel = (q: number) => `T${(q % 4) + 1} ${2024 + Math.floor(q / 4)}`

const W = 320
const H = 170
const LEFT = 46
const BOTTOM = 22

/** Graduations rondes : 3 à 5 traits. */
function niceStep(max: number): number {
  const base = 10 ** Math.floor(Math.log10(max / 3))
  return [1, 2, 2.5, 5, 10].map((k) => k * base).find((s) => max / s <= 4)!
}

/** Prix médian par trimestre : un point n'existe que s'il y a eu au moins deux ventes. */
function GradedChart({ series }: { series: GradedSeries[] }) {
  const all = series.flatMap((s) => s.points)
  const from = Math.min(...all.map((p) => p.quarter))
  const to = Math.max(...all.map((p) => p.quarter))
  const step = niceStep(Math.max(...all.map((p) => p.eur)))
  const ticks = Array.from(
    { length: Math.ceil(Math.max(...all.map((p) => p.eur)) / step) + 1 },
    (_, i) => i * step,
  )
  const top = ticks.at(-1)!
  const x = (q: number) => LEFT + ((q - from) / Math.max(1, to - from)) * (W - LEFT - 10)
  const y = (eur: number) => 8 + (1 - eur / top) * (H - BOTTOM - 8)
  return (
    <svg
      className="fr-graded-chart"
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={`Prix par trimestre : ${series.map((s) => s.label).join(', ')}`}
    >
      {ticks.map((t) => (
        <g key={t}>
          <line x1={LEFT} x2={W - 6} y1={y(t)} y2={y(t)} className="fr-graded-grid" />
          <text x={LEFT - 5} y={y(t) + 3} textAnchor="end">
            {round(t)}
          </text>
        </g>
      ))}
      {[from, to].map((q, i) => (
        <text key={q} x={x(q)} y={H - 6} textAnchor={i ? 'end' : 'start'}>
          {quarterLabel(q)}
        </text>
      ))}
      {series.map((s, i) => (
        <g key={s.key} stroke={s.color} fill={s.color}>
          {s.points.slice(1).map((p, k) => {
            const prev = s.points[k]
            // Plus de six mois sans assez de ventes : on ne relie pas, ce serait inventer.
            return p.quarter - prev.quarter > 2 ? null : (
              <line
                key={p.quarter}
                x1={x(prev.quarter)}
                y1={y(prev.eur)}
                x2={x(p.quarter)}
                y2={y(p.eur)}
                strokeWidth="1.6"
                strokeDasharray={i ? '4 3' : undefined}
              />
            )
          })}
          {s.points.map((p) => (
            <circle
              key={p.quarter}
              cx={x(p.quarter)}
              cy={y(p.eur)}
              r={Math.min(6, 2 + p.sales / 2.5)}
              stroke="none"
            >
              <title>{`${s.label}, ${quarterLabel(p.quarter)} : ${round(p.eur)} (${p.sales} ventes)`}</title>
            </circle>
          ))}
        </g>
      ))}
    </svg>
  )
}

/** Cartes gradées vendues en France : prix par société et par note. */
export function FrGradedBlock({
  file,
  cardId,
  quoteId,
  rawEur,
  detailsOnly = false,
}: {
  /** Seulement « Quelle société se revend le mieux » et la source (le tableau est ailleurs). */
  detailsOnly?: boolean
  file: FrGradedFile | null
  cardId: string | undefined
  /** Identifiant de la carte pour les prix américains. */
  quoteId: string
  /** Prix français de la carte non gradée, d'après les ventes. */
  rawEur: number | null
}) {
  const data = useMemo(
    () => (file && cardId ? toFrGraded(file, cardId, rawEur) : null),
    [file, cardId, rawEur],
  )
  const [us, setUs] = useState<{ id: string; prices: Record<string, number> } | null>(null)
  const known = data != null
  useEffect(() => {
    if (!known) return
    let alive = true
    fetchPsaPrices(quoteId)
      .then((quote) => {
        const prices: Record<string, number> = {}
        for (const grade of ['9', '10']) {
          const row = quote?.rows.find((r) => r.label === `PSA ${grade}`)
          if (row) prices[grade] = row.eur
        }
        if (alive) setUs({ id: quoteId, prices })
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [known, quoteId])
  const [picked, setPicked] = useState<{ id?: string; keys: string[] }>({ keys: [] })
  if (!file || !data) return null
  const keys = picked.id === cardId ? picked.keys : data.series.slice(0, 2).map((s) => s.key)
  const shown = data.series.filter((s) => keys.includes(s.key))
  const toggle = (key: string) => {
    const next = keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]
    if (next.length) setPicked({ id: cardId, keys: next })
  }
  const usPrices = us?.id === quoteId && Object.keys(us.prices).length ? us.prices : null
  const gap = usPrices ? usGap(data, usPrices) : null
  const day = new Date(`${data.updated}T12:00:00`).toLocaleDateString('fr-FR')
  return (
    <section className="advice-block fr-graded">
      {detailsOnly ? null : <h3>Cartes gradées en France</h3>}
      {!detailsOnly && data.rows.length ? (
        <table className="pop-table fr-graded-table">
          <thead>
            <tr>
              <th>Note</th>
              {data.grades.map((g) => (
                <th
                  key={g}
                  title={g === '10+' ? '10 Gold, Black, Perfect ou Collector' : undefined}
                >
                  {gradeLabel(g)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.id}>
                <td>{r.label}</td>
                {r.prices.map((p, i) => (
                  <td key={data.grades[i]} className={p && !p.sales ? 'is-estimate' : undefined}>
                    {p == null ? (
                      '–'
                    ) : p.sales ? (
                      <>
                        {round(p.eur)}
                        <small>{p.sales} ventes</small>
                      </>
                    ) : (
                      `≈ ${roughly(p.eur)}`
                    )}
                  </td>
                ))}
              </tr>
            ))}
            {usPrices ? (
              <tr className="is-us">
                <td>États-Unis</td>
                {data.grades.map((g) => (
                  <td key={g}>{usPrices[g] ? round(usPrices[g]) : '–'}</td>
                ))}
              </tr>
            ) : null}
          </tbody>
        </table>
      ) : null}
      {gap ? <p className="fr-graded-gap">{gap}</p> : null}
      {!detailsOnly && data.estimated ? (
        <p className="pop-note">
          ≈ : pas assez de ventes, estimé d’après la carte non gradée ({formatEuro(rawEur!)}). Le
          vrai prix s’en écarte souvent de 15 à 25&nbsp;%.
        </p>
      ) : null}
      {!detailsOnly && data.series.length ? (
        <>
          <div className="fr-graded-picks" role="group" aria-label="Courbes affichées">
            {data.series.map((s) => (
              <button
                key={s.key}
                type="button"
                aria-pressed={keys.includes(s.key)}
                onClick={() => toggle(s.key)}
              >
                <i style={{ background: s.color }} />
                {s.label}
              </button>
            ))}
          </div>
          <GradedChart series={shown} />
          <p className="pop-note">
            Prix médian par trimestre. Plus le point est gros, plus il y a eu de ventes.
          </p>
        </>
      ) : null}
      <details className="fr-graded-compare">
        <summary>Quelle société se revend le mieux ?</summary>
        <p>Prix d’une carte gradée, en multiple de la même carte non gradée :</p>
        <table className="pop-table fr-graded-table">
          <thead>
            <tr>
              <th>Note</th>
              {['9', '9.5', '10'].map((g) => (
                <th key={g}>{gradeLabel(g)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {COMPANIES.map((c) => (
              <tr key={c.id}>
                <td>{c.label}</td>
                {['9', '9.5', '10'].map((g) => {
                  const m = file.multiples[c.id]?.[g]
                  return <td key={g}>{m ? `× ${m[0].toLocaleString('fr-FR')}` : '–'}</td>
                })}
              </tr>
            ))}
          </tbody>
        </table>
        <p>Cartes rares à plus de 20&nbsp;€, ventes des 18 derniers mois.</p>
      </details>
      <p className="pop-note">
        Ventes eBay France jusqu’au {day}, 3 au minimum par prix, sur 6 ou 12 mois.
        {usPrices ? ' États-Unis : carte anglaise, prix convertis en euros.' : ''}
      </p>
    </section>
  )
}
