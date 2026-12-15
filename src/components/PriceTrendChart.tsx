import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatEuro } from '../api/pokemon'
import {
  PRICE_RANGE_OPTIONS,
  type PriceHistoryPoint,
  type PriceRangeDays,
} from '../types'

interface Props {
  points: PriceHistoryPoint[]
  range: PriceRangeDays
  onRangeChange: (range: PriceRangeDays) => void
  title?: string
  emptyLabel?: string
  compact?: boolean
}

function formatShortDate(iso: string, withYear = false): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Intl.DateTimeFormat('fr-FR', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: '2-digit' as const } : {}),
  }).format(new Date(y, m - 1, d))
}

function formatFullDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return iso
  return new Intl.DateTimeFormat('fr-FR', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(new Date(y, m - 1, d))
}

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

function formatDeltaPct(pct: number): string {
  const sign = pct > 0 ? '+' : ''
  return `${sign}${pct.toFixed(2).replace('.', ',')} %`
}

function parseDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return 0
  return Date.UTC(y, m - 1, d)
}

function daysAgoIso(days: number): string {
  const d = new Date()
  d.setHours(12, 0, 0, 0)
  d.setDate(d.getDate() - days)
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function todayIso(): string {
  return daysAgoIso(0)
}

function rangeLabel(days: PriceRangeDays): string {
  return PRICE_RANGE_OPTIONS.find((o) => o.days === days)?.label ?? `${days} j`
}

export function PriceTrendChart({
  points,
  range,
  onRangeChange,
  title = 'Cote Cardmarket',
  emptyLabel = 'Pas encore de moyenne Cardmarket pour cette carte.',
  compact = false,
}: Props) {
  const width = 720
  const height = compact ? 220 : 240
  const pad = { top: 12, right: 64, bottom: 36, left: 52 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const svgRef = useRef<SVGSVGElement>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const rangeEnd = todayIso()
  // Axe X = période demandée, mais pas avant le premier vrai point (évite un vide inutile).
  const firstData = points[0]?.date
  const wantedStart = daysAgoIso(range)
  const rangeStart =
    firstData && firstData > wantedStart ? firstData : wantedStart
  const t0 = parseDay(rangeStart)
  const t1 = parseDay(rangeEnd)
  const spanMs = Math.max(t1 - t0, 24 * 60 * 60 * 1000)
  const axisWithYear = range >= 365 || rangeStart.slice(0, 4) !== rangeEnd.slice(0, 4)

  const values = points.map((p) => p.value)
  const minV = values.length ? Math.min(...values) : 0
  const maxV = values.length ? Math.max(...values) : 1
  const span = Math.max(maxV - minV, Math.max(maxV, 0.05) * 0.12, 0.02)
  const yMin = Math.max(0, minV - span * 0.18)
  const yMax = maxV + span * 0.18

  const xAtDate = (iso: string) => {
    const t = parseDay(iso)
    const ratio = Math.min(1, Math.max(0, (t - t0) / spanMs))
    return pad.left + ratio * innerW
  }
  const yAt = (v: number) => pad.top + ((yMax - v) / (yMax - yMin || 1)) * innerH

  const line =
    points.length > 1
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAtDate(p.date)} ${yAt(p.value)}`).join(' ')
      : ''

  const area =
    points.length > 1
      ? `${line} L ${xAtDate(points[points.length - 1]!.date)} ${pad.top + innerH} L ${xAtDate(points[0]!.date)} ${pad.top + innerH} Z`
      : ''

  const ticks = [yMin, (yMin + yMax) / 2, yMax]
  const hasApprox = points.some((p) => !p.recorded)
  const lastPoint = points[points.length - 1] ?? null
  const firstPoint = points[0] ?? null
  const hoverPoint = hoverIndex != null ? points[hoverIndex] : null
  const activePoint = hoverPoint ?? lastPoint
  const showAllDots = points.length > 0 && points.length <= 24

  const periodDelta =
    firstPoint && activePoint && firstPoint.value > 0
      ? ((activePoint.value - firstPoint.value) / firstPoint.value) * 100
      : null
  const periodDeltaClass =
    periodDelta == null
      ? ''
      : periodDelta > 0
        ? 'is-up'
        : periodDelta < 0
          ? 'is-down'
          : 'is-flat'

  const dataSpanDays =
    points.length >= 2
      ? Math.max(
          1,
          Math.round(
            (parseDay(points[points.length - 1]!.date) - parseDay(points[0]!.date)) /
              (24 * 60 * 60 * 1000),
          ),
        )
      : 0

  /** Convertit la position souris → coordonnées viewBox (tient compte du rescale SVG). */
  function clientToSvg(clientX: number, clientY: number): { x: number; y: number } | null {
    const svg = svgRef.current
    if (!svg) return null
    const ctm = svg.getScreenCTM()
    if (!ctm) return null
    const pt = svg.createSVGPoint()
    pt.x = clientX
    pt.y = clientY
    const local = pt.matrixTransform(ctm.inverse())
    return { x: local.x, y: local.y }
  }

  /** Positionne un badge HTML en % du conteneur, via le CTM. */
  function overlayAt(
    svgX: number,
    svgY: number,
  ): { left: string; top: string } | undefined {
    const svg = svgRef.current
    const plot = svg?.parentElement
    if (!svg || !plot) return undefined
    const ctm = svg.getScreenCTM()
    if (!ctm) return undefined
    const pt = svg.createSVGPoint()
    pt.x = svgX
    pt.y = svgY
    const screen = pt.matrixTransform(ctm)
    const rect = plot.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return undefined
    return {
      left: `${((screen.x - rect.left) / rect.width) * 100}%`,
      top: `${((screen.y - rect.top) / rect.height) * 100}%`,
    }
  }

  const priceBadgePos =
    hoverPoint != null
      ? overlayAt(width - pad.right, yAt(hoverPoint.value))
      : lastPoint != null
        ? overlayAt(width - pad.right, yAt(lastPoint.value))
        : undefined

  const dateBadgePos =
    hoverPoint != null
      ? overlayAt(xAtDate(hoverPoint.date), pad.top + innerH)
      : undefined

  function indexFromClient(clientX: number, clientY: number): number | null {
    if (points.length === 0) return null
    const local = clientToSvg(clientX, clientY)
    if (!local) return null
    let best = 0
    let bestDist = Infinity
    for (let i = 0; i < points.length; i += 1) {
      const dist = Math.abs(xAtDate(points[i]!.date) - local.x)
      if (dist < bestDist) {
        bestDist = dist
        best = i
      }
    }
    return best
  }

  function onPointerMove(event: ReactPointerEvent<SVGSVGElement>) {
    setHoverIndex(indexFromClient(event.clientX, event.clientY))
  }

  function onPointerLeave() {
    setHoverIndex(null)
  }

  return (
    <div className={compact ? 'price-chart is-compact' : 'price-chart'}>
      <div className="price-chart-head">
        <h3>{title}</h3>
        <div className="price-chart-range" role="group" aria-label="Période">
          {PRICE_RANGE_OPTIONS.map((option) => (
            <button
              key={option.days}
              type="button"
              className={range === option.days ? 'chip active-owned' : 'chip'}
              aria-pressed={range === option.days}
              onClick={() => {
                setHoverIndex(null)
                onRangeChange(option.days)
              }}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      {points.length === 0 ? (
        <p className="muted price-chart-empty">{emptyLabel}</p>
      ) : (
        <>
          {activePoint && (
            <div className="price-chart-ticker" role="status" aria-live="polite">
              <strong className={`price-chart-ticker-price ${periodDeltaClass}`}>
                {formatEuro(activePoint.value)}
              </strong>
              {periodDelta != null && (
                <span className={`price-chart-ticker-delta ${periodDeltaClass}`}>
                  {formatDeltaPct(periodDelta)}
                </span>
              )}
              <span className="price-chart-ticker-date">
                {hoverPoint
                  ? formatFullDate(hoverPoint.date)
                  : `Dernier · ${formatFullDate(activePoint.date)}`}
              </span>
            </div>
          )}

          <div
            className="price-chart-plot"
            style={{
              ['--chart-h' as string]: `${height}px`,
              aspectRatio: `${width} / ${height}`,
            }}
          >
            <svg
              ref={svgRef}
              className="price-chart-svg"
              viewBox={`0 0 ${width} ${height}`}
              preserveAspectRatio="none"
              role="img"
              aria-label={`Courbe sur ${rangeLabel(range)}. Survole pour voir la valeur.`}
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

              {lastPoint && (
                <line
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={yAt(lastPoint.value)}
                  y2={yAt(lastPoint.value)}
                  className="price-chart-last-line"
                />
              )}

              {hoverIndex != null && hoverPoint && (
                <g className="price-chart-hover" pointerEvents="none">
                  <line
                    x1={xAtDate(hoverPoint.date)}
                    x2={xAtDate(hoverPoint.date)}
                    y1={pad.top}
                    y2={pad.top + innerH}
                    className="price-chart-cross"
                  />
                  <line
                    x1={pad.left}
                    x2={width - pad.right}
                    y1={yAt(hoverPoint.value)}
                    y2={yAt(hoverPoint.value)}
                    className="price-chart-cross"
                  />
                  <circle
                    cx={xAtDate(hoverPoint.date)}
                    cy={yAt(hoverPoint.value)}
                    r={5.5}
                    className="price-chart-dot active"
                  />
                </g>
              )}

              {showAllDots &&
                points.map((p, i) => (
                  <circle
                    key={`${p.date}-${i}`}
                    cx={xAtDate(p.date)}
                    cy={yAt(p.value)}
                    r={compact ? 3 : 3.4}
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
                ))}

              <text
                x={pad.left}
                y={height - 8}
                textAnchor="start"
                className="price-chart-label"
              >
                {formatShortDate(rangeStart, axisWithYear)}
              </text>
              <text
                x={width - pad.right}
                y={height - 8}
                textAnchor="end"
                className="price-chart-label"
              >
                {formatShortDate(rangeEnd, axisWithYear)}
              </text>

              <rect
                x={pad.left}
                y={pad.top}
                width={innerW}
                height={innerH}
                fill="transparent"
                className="price-chart-hit"
              />
            </svg>

            {activePoint && priceBadgePos && (
              <div
                className={`price-chart-axis-price ${hoverPoint ? 'is-hover' : 'is-last'} ${periodDeltaClass}`}
                style={priceBadgePos}
                aria-hidden="true"
              >
                {formatEuro(activePoint.value)}
              </div>
            )}

            {hoverPoint && dateBadgePos && (
              <div className="price-chart-axis-date" style={dateBadgePos} aria-hidden="true">
                {formatShortDate(hoverPoint.date, true)}
              </div>
            )}
          </div>

          <div className="price-chart-legend">
            {dataSpanDays > 0 && dataSpanDays < range * 0.8 && (
              <span className="muted">
                Historique marché ≈ {dataSpanDays} j (souvent depuis début 2024). Au-delà, pas de
                cote fiable à afficher.
              </span>
            )}
            {hasApprox && !compact && (
              <span className="muted">
                Secours : moyennes Cardmarket 1 / 7 / 30 j quand l’historique long est absent.
              </span>
            )}
          </div>
        </>
      )}
    </div>
  )
}
