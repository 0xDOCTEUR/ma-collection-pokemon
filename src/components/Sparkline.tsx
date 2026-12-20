import type { PriceHistoryPoint } from '../types'
import { periodLabelFromDates } from '../utils/pricePeriod'

/** Mini-courbe de prix (aperçu d'un coup d'œil), verte si ça monte, rouge si ça baisse. */
export function Sparkline({
  points,
  width = 84,
  height = 26,
}: {
  points: PriceHistoryPoint[]
  width?: number
  height?: number
}) {
  if (points.length < 2) return <span className="sparkline is-empty" aria-hidden="true" />
  const values = points.map((p) => p.value)
  const min = Math.min(...values)
  const max = Math.max(...values)
  const span = max - min || 1
  const step = width / (points.length - 1)
  const d = points
    .map((p, i) => {
      const x = i * step
      const y = height - 2 - ((p.value - min) / span) * (height - 4)
      return `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const first = values[0]
  const last = values[values.length - 1]
  const pct = first > 0 ? ((last - first) / first) * 100 : 0
  const tone = pct > 0.5 ? 'up' : pct < -0.5 ? 'down' : 'flat'
  const period = periodLabelFromDates(points[0]!.date, points[points.length - 1]!.date)
  const pctText = `${pct >= 0 ? '+' : ''}${pct.toFixed(1)} %`
  return (
    <span
      className={`sparkline is-${tone}`}
      title={period ? `${pctText} · ${period}` : pctText}
    >
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <path d={d} fill="none" strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" />
      </svg>
      <small>
        {pct >= 0 ? '+' : ''}
        {pct.toFixed(Math.abs(pct) < 10 ? 1 : 0)} %
        {period ? <span className="price-period"> {period}</span> : null}
      </small>
    </span>
  )
}
