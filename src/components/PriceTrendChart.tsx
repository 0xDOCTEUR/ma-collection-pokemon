import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatEuro } from '../api/pokemon'
import type { PriceHistoryPoint, PriceRangeDays } from '../types'

interface Props {
  points: PriceHistoryPoint[]
  range: PriceRangeDays
  onRangeChange: (range: PriceRangeDays) => void
  /** Titre au-dessus de la courbe (défaut : cote Cardmarket). */
  title?: string
  emptyLabel?: string
  /** Graphique plus bas, pour le classeur. */
  compact?: boolean
}

function formatShortDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'short' }).format(
    new Date(y, m - 1, d),
  )
}

/** Libellés d’axe : garder les centimes pour les petites cotes. */
function formatAxisEuro(value: number): string {
  const abs = Math.abs(value)
  if (abs >= 100) return Math.round(value).toLocaleString('fr-FR')
  if (abs >= 10) {
    return value.toLocaleString('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    })
  }
  return value.toLocaleString('fr-FR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
}

export function PriceTrendChart({
  points,
  range,
  onRangeChange,
  title = 'Cote Cardmarket',
  emptyLabel = 'Pas encore de moyenne Cardmarket pour cette carte.',
  compact = false,
}: Props) {
  const width = 420
  const height = compact ? 112 : 160
  const pad = compact
    ? { top: 10, right: 12, bottom: 22, left: 44 }
    : { top: 14, right: 14, bottom: 26, left: 50 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const svgRef = useRef<SVGSVGElement>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const values = points.map((p) => p.value)
  const minV = values.length ? Math.min(...values) : 0
  const maxV = values.length ? Math.max(...values) : 1
  const span = Math.max(maxV - minV, Math.max(maxV, 0.05) * 0.12, 0.02)
  const yMin = Math.max(0, minV - span * 0.15)
  const yMax = maxV + span * 0.15

  const xAt = (i: number) =>
    pad.left + (points.length <= 1 ? innerW / 2 : (i / (points.length - 1)) * innerW)
  const yAt = (v: number) => pad.top + ((yMax - v) / (yMax - yMin || 1)) * innerH

  const line =
    points.length > 1
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAt(i)} ${yAt(p.value)}`).join(' ')
      : ''

  const area =
    points.length > 1
      ? `${line} L ${xAt(points.length - 1)} ${pad.top + innerH} L ${xAt(0)} ${pad.top + innerH} Z`
      : ''

  const ticks = [yMin, (yMin + yMax) / 2, yMax]
  const hasApprox = points.some((p) => !p.recorded)

  const hoverPoint = hoverIndex != null ? points[hoverIndex] : null

  let tooltipStyle: { left: string; top: string; transform: string } | undefined
  if (hoverIndex != null && hoverPoint) {
    const xPct = (xAt(hoverIndex) / width) * 100
    const yPct = (yAt(hoverPoint.value) / height) * 100
    const alignLeft = xPct > 72
    tooltipStyle = {
      left: `${xPct}%`,
      top: `${Math.max(8, yPct - 6)}%`,
      transform: alignLeft ? 'translate(-100%, -100%)' : 'translate(0, -100%)',
    }
  }

  function indexFromClientX(clientX: number): number | null {
    const svg = svgRef.current
    if (!svg || points.length === 0) return null
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0) return null
    const localX = ((clientX - rect.left) / rect.width) * width
    if (points.length === 1) return 0
    const t = (localX - pad.left) / innerW
    const i = Math.round(t * (points.length - 1))
    return Math.max(0, Math.min(points.length - 1, i))
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    setHoverIndex(indexFromClientX(event.clientX))
  }

  function onPointerLeave() {
    setHoverIndex(null)
  }

  return (
    <div className={compact ? 'price-chart is-compact' : 'price-chart'}>
      <div className="price-chart-head">
        <h3>{title}</h3>
        <div className="price-chart-range" role="group" aria-label="Période">
          <button
            type="button"
            className={range === 30 ? 'chip active-owned' : 'chip'}
            onClick={() => onRangeChange(30)}
          >
            30 j
          </button>
          <button
            type="button"
            className={range === 90 ? 'chip active-owned' : 'chip'}
            onClick={() => onRangeChange(90)}
          >
            90 j
          </button>
        </div>
      </div>

      {points.length === 0 ? (
        <p className="muted price-chart-empty">{emptyLabel}</p>
      ) : (
        <>
          <div className="price-chart-plot">
            <svg
              ref={svgRef}
              className="price-chart-svg"
              viewBox={`0 0 ${width} ${height}`}
              role="img"
              aria-label={`Courbe de cote sur ${range} jours. Survole pour voir la valeur.`}
              onPointerMove={onPointerMove}
              onPointerLeave={onPointerLeave}
            >
              {ticks.map((t, idx) => (
                <g key={`${idx}-${t}`}>
                  <line
                    x1={pad.left}
                    x2={width - pad.right}
                    y1={yAt(t)}
                    y2={yAt(t)}
                    className="price-chart-grid"
                  />
                  <text
                    x={pad.left - 6}
                    y={yAt(t) + 3}
                    textAnchor="end"
                    className="price-chart-label"
                  >
                    {formatAxisEuro(t)}
                  </text>
                </g>
              ))}

              {area && <path d={area} className="price-chart-area" />}
              {line && (
                <path
                  d={line}
                  className={hasApprox ? 'price-chart-line approx' : 'price-chart-line'}
                  fill="none"
                />
              )}

              {hoverIndex != null && hoverPoint && (
                <g className="price-chart-hover" pointerEvents="none">
                  <line
                    x1={xAt(hoverIndex)}
                    x2={xAt(hoverIndex)}
                    y1={pad.top}
                    y2={pad.top + innerH}
                    className="price-chart-cross"
                  />
                  <circle
                    cx={xAt(hoverIndex)}
                    cy={yAt(hoverPoint.value)}
                    r={5.5}
                    className="price-chart-dot active"
                  />
                </g>
              )}

              {points.map((p, i) => (
                <g key={`${p.date}-${i}`}>
                  <circle
                    cx={xAt(i)}
                    cy={yAt(p.value)}
                    r={compact ? 2.5 : 3.2}
                    className={
                      p.recorded
                        ? hoverIndex === i
                          ? 'price-chart-dot is-muted'
                          : 'price-chart-dot'
                        : hoverIndex === i
                          ? 'price-chart-dot approx is-muted'
                          : 'price-chart-dot approx'
                    }
                  />
                  {(i === 0 || i === points.length - 1) && (
                    <text
                      x={xAt(i)}
                      y={height - 6}
                      textAnchor={i === 0 ? 'start' : 'end'}
                      className="price-chart-label"
                    >
                      {formatShortDate(p.date)}
                    </text>
                  )}
                </g>
              ))}

              {/* Zone invisible pour capter le pointeur sur toute la courbe */}
              <rect
                x={pad.left}
                y={pad.top}
                width={innerW}
                height={innerH}
                fill="transparent"
                className="price-chart-hit"
              />
            </svg>

            {hoverPoint && tooltipStyle && (
              <div className="price-chart-tooltip" style={tooltipStyle} role="status">
                <strong>{formatEuro(hoverPoint.value)}</strong>
                <span>{formatShortDate(hoverPoint.date)}</span>
              </div>
            )}
          </div>

          <div className="price-chart-legend">
            <span>
              {hoverPoint ? (
                <>
                  {formatShortDate(hoverPoint.date)} :{' '}
                  <strong>{formatEuro(hoverPoint.value)}</strong>
                </>
              ) : (
                <>
                  Dernier point :{' '}
                  <strong>{formatEuro(points[points.length - 1]?.value)}</strong>
                </>
              )}
            </span>
            {hasApprox && !compact && (
              <span className="muted">
                Courbe basée sur les moyennes 1 / 7 / 30 jours (pas chaque vente jour par jour).
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
