import type React from 'react'
import { useId, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { useNarrow } from '../hooks/useNarrow'
import { formatEuro } from '../api/pokemon'
import { PRICE_RANGE_OPTIONS, type PriceHistoryPoint, type PriceRangeDays } from '../types'
import { periodLabelFromDates } from '../utils/pricePeriod'

interface Props {
  points: PriceHistoryPoint[]
  range: PriceRangeDays
  onRangeChange: (range: PriceRangeDays) => void
  title?: string
  emptyLabel?: string
  compact?: boolean
  /** Petite ligne sous le graphique : d'où viennent les prix. */
  note?: string
}

interface AxisTick {
  value: number
  label: string
}

interface DateTick {
  iso: string
  label: string
  major?: boolean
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
  let num: string
  if (abs >= 100) {
    num = Math.round(value).toLocaleString('fr-FR')
  } else if (abs >= 10) {
    num = value.toLocaleString('fr-FR', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 1,
    })
  } else {
    num = value.toLocaleString('fr-FR', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  }
  return `${num} €`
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

function isoFromUtc(ms: number): string {
  const d = new Date(ms)
  const y = d.getUTCFullYear()
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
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

/** Pas « ronds » pour un axe prix (1, 2, 5 × 10^n). */
function niceStep(span: number, targetGaps: number): number {
  const safe = Math.max(span, 1e-6)
  const raw = safe / Math.max(targetGaps, 1)
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10
  return nice * pow
}

function buildYTicks(yMin: number, yMax: number): AxisTick[] {
  const span = Math.max(yMax - yMin, 1e-6)
  const step = niceStep(span, 4)
  const start = Math.ceil(yMin / step) * step
  const ticks: AxisTick[] = []
  for (let v = start; v <= yMax + step * 1e-9; v += step) {
    const rounded = Math.round(v / step) * step
    ticks.push({ value: rounded, label: formatAxisEuro(rounded) })
  }
  if (ticks.length < 2) {
    return [
      { value: yMin, label: formatAxisEuro(yMin) },
      { value: yMax, label: formatAxisEuro(yMax) },
    ]
  }
  return ticks
}

function monthLabel(y: number, m: number, withYear: boolean): string {
  const base = new Intl.DateTimeFormat('fr-FR', {
    month: 'short',
    ...(withYear ? { year: '2-digit' as const } : {}),
  }).format(new Date(y, m - 1, 1))
  return base
}

function buildXTicks(rangeStart: string, rangeEnd: string, rangeDays: number): DateTick[] {
  const t0 = parseDay(rangeStart)
  const t1 = parseDay(rangeEnd)
  const dayMs = 24 * 60 * 60 * 1000
  const spanDays = Math.max(1, Math.round((t1 - t0) / dayMs))
  const withYear = rangeDays >= 365 || rangeStart.slice(0, 4) !== rangeEnd.slice(0, 4)
  const ticks: DateTick[] = []

  const pushUnique = (iso: string, label: string, major = false) => {
    if (parseDay(iso) < t0 || parseDay(iso) > t1) return
    if (ticks.some((t) => t.iso === iso)) return
    ticks.push({ iso, label, major })
  }

  if (spanDays <= 10) {
    for (let t = t0; t <= t1; t += dayMs) {
      const iso = isoFromUtc(t)
      pushUnique(iso, formatShortDate(iso, false), t === t0 || t === t1)
    }
  } else if (spanDays <= 45) {
    const step = spanDays <= 21 ? 3 : 5
    for (let t = t0; t <= t1; t += step * dayMs) {
      const iso = isoFromUtc(t)
      pushUnique(iso, formatShortDate(iso, false))
    }
    pushUnique(rangeEnd, formatShortDate(rangeEnd, withYear), true)
  } else if (spanDays <= 420) {
    const start = new Date(t0)
    let y = start.getUTCFullYear()
    let m = start.getUTCMonth() + 1
    // Premier mois complet (ou le début si on est déjà le 1).
    if (start.getUTCDate() !== 1) {
      m += 1
      if (m > 12) {
        m = 1
        y += 1
      }
    }
    pushUnique(rangeStart, formatShortDate(rangeStart, withYear), true)
    while (Date.UTC(y, m - 1, 1) <= t1) {
      const iso = `${y}-${String(m).padStart(2, '0')}-01`
      pushUnique(iso, monthLabel(y, m, withYear), m === 1)
      m += 1
      if (m > 12) {
        m = 1
        y += 1
      }
    }
    pushUnique(rangeEnd, formatShortDate(rangeEnd, withYear), true)
  } else {
    // Longue période : trimestres (janv. / avr. / juil. / oct.).
    pushUnique(rangeStart, formatShortDate(rangeStart, true), true)
    const start = new Date(t0)
    let y = start.getUTCFullYear()
    let m = Math.floor(start.getUTCMonth() / 3) * 3 + 1
    if (Date.UTC(y, m - 1, 1) < t0) {
      m += 3
      if (m > 12) {
        m = 1
        y += 1
      }
    }
    while (Date.UTC(y, m - 1, 1) <= t1) {
      const iso = `${y}-${String(m).padStart(2, '0')}-01`
      pushUnique(iso, monthLabel(y, m, true), m === 1)
      m += 3
      if (m > 12) {
        m = 1
        y += 1
      }
    }
    pushUnique(rangeEnd, formatShortDate(rangeEnd, true), true)
  }

  // Évite les libellés trop serrés : garde ~6–8 max selon la largeur.
  const maxLabels = spanDays <= 10 ? 8 : spanDays <= 45 ? 7 : 8
  if (ticks.length <= maxLabels) return ticks

  const kept: DateTick[] = []
  const lastIdx = ticks.length - 1
  for (let i = 0; i < ticks.length; i += 1) {
    const isEdge = i === 0 || i === lastIdx
    const major = Boolean(ticks[i]!.major)
    if (isEdge || major) {
      kept.push(ticks[i]!)
      continue
    }
    const stride = Math.ceil(ticks.length / maxLabels)
    if (i % stride === 0) kept.push(ticks[i]!)
  }
  // Garantit le dernier point.
  if (kept[kept.length - 1]?.iso !== ticks[lastIdx]!.iso) {
    kept.push(ticks[lastIdx]!)
  }
  return kept
}

export function PriceTrendChart({
  points,
  range,
  onRangeChange,
  title = 'Cote Cardmarket',
  emptyLabel = 'Pas encore de moyenne Cardmarket pour cette carte.',
  compact = false,
  note,
}: Props) {
  // Téléphone : un repère plus étroit, pour que les dates et le prix restent lisibles.
  const narrow = useNarrow(600)
  const width = narrow ? 400 : 720
  const height = narrow ? (compact ? 190 : 250) : compact ? 228 : 248
  const pad = narrow
    ? { top: 12, right: 92, bottom: 40, left: 66 }
    : { top: 12, right: 72, bottom: 42, left: 58 }
  const innerW = width - pad.left - pad.right
  const innerH = height - pad.top - pad.bottom

  const gradientId = `trend-${useId().replace(/:/g, '')}`
  const svgRef = useRef<SVGSVGElement>(null)
  const [hoverIndex, setHoverIndex] = useState<number | null>(null)

  const rangeEnd = todayIso()
  // Axe X = période demandée, mais pas avant le premier vrai point (évite un vide inutile).
  const firstData = points[0]?.date
  const wantedStart = daysAgoIso(range)
  const rangeStart = firstData && firstData > wantedStart ? firstData : wantedStart
  const t0 = parseDay(rangeStart)
  const t1 = parseDay(rangeEnd)
  const spanMs = Math.max(t1 - t0, 24 * 60 * 60 * 1000)

  const values = points.map((p) => p.value)
  const minV = values.length ? Math.min(...values) : 0
  const maxV = values.length ? Math.max(...values) : 1
  const roughSpan = Math.max(maxV - minV, Math.max(maxV, 0.05) * 0.12, 0.02)
  const step = niceStep(roughSpan, 4)
  const yMin = Math.max(0, Math.floor((minV - roughSpan * 0.12) / step) * step)
  const yMax = Math.ceil((maxV + roughSpan * 0.12) / step) * step

  const xAtDate = (iso: string) => {
    const t = parseDay(iso)
    const ratio = Math.min(1, Math.max(0, (t - t0) / spanMs))
    return pad.left + ratio * innerW
  }
  const yAt = (v: number) => pad.top + ((yMax - v) / (yMax - yMin || 1)) * innerH

  /** Positions HTML stables (SVG étiré = mapping linéaire viewBox → %). */
  function pct(x: number, y: number) {
    return {
      left: `${(x / width) * 100}%`,
      top: `${(y / height) * 100}%`,
    }
  }

  const line =
    points.length > 1
      ? points.map((p, i) => `${i === 0 ? 'M' : 'L'} ${xAtDate(p.date)} ${yAt(p.value)}`).join(' ')
      : ''

  const area =
    points.length > 1
      ? `${line} L ${xAtDate(points[points.length - 1]!.date)} ${pad.top + innerH} L ${xAtDate(points[0]!.date)} ${pad.top + innerH} Z`
      : ''

  const yTicks = buildYTicks(yMin, yMax)
  // Pas deux dates collées : un écart minimal entre deux libellés, la dernière date toujours gardée.
  const xTicks = (() => {
    const all = buildXTicks(rangeStart, rangeEnd, range)
    const minGap = narrow ? 95 : 70
    const kept: typeof all = []
    for (const tick of all) {
      const prev = kept[kept.length - 1]
      if (!prev || xAtDate(tick.iso) - xAtDate(prev.iso) >= minGap) kept.push(tick)
    }
    const last = all[all.length - 1]
    if (last && kept[kept.length - 1] !== last) {
      while (kept.length && xAtDate(last.iso) - xAtDate(kept[kept.length - 1]!.iso) < minGap)
        kept.pop()
      kept.push(last)
    }
    return kept
  })()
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
    periodDelta == null ? '' : periodDelta > 0 ? 'is-up' : periodDelta < 0 ? 'is-down' : 'is-flat'
  const periodLabel =
    firstPoint && activePoint ? periodLabelFromDates(firstPoint.date, activePoint.date) : null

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

  const priceBadgePos = activePoint ? pct(width - pad.right, yAt(activePoint.value)) : undefined
  const dateBadgePos = hoverPoint ? pct(xAtDate(hoverPoint.date), pad.top + innerH) : undefined

  // Couleur de la courbe selon la tendance de toute la période : verte si elle monte, rouge sinon.
  const trendFirst = points[0]?.value
  const trendLast = points[points.length - 1]?.value
  const trendClass =
    trendFirst == null || trendLast == null || trendLast === trendFirst
      ? 'trend-flat'
      : trendLast > trendFirst
        ? 'trend-up'
        : 'trend-down'

  return (
    <div className={`${compact ? 'price-chart is-compact' : 'price-chart'} ${trendClass}`}>
      <div className="price-chart-head">
        <h3>{title}</h3>
        <div
          className="price-chart-range"
          role="group"
          aria-label="Période"
          style={
            {
              '--range-i': Math.max(
                0,
                PRICE_RANGE_OPTIONS.findIndex((o) => o.days === range),
              ),
              '--range-n': PRICE_RANGE_OPTIONS.length,
            } as React.CSSProperties
          }
        >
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
              {periodDelta != null && periodLabel ? (
                <span className="price-period">{periodLabel}</span>
              ) : null}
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
              {yTicks.map((tick) => (
                <line
                  key={`hy-${tick.value}`}
                  x1={pad.left}
                  x2={width - pad.right}
                  y1={yAt(tick.value)}
                  y2={yAt(tick.value)}
                  className="price-chart-grid"
                />
              ))}

              {xTicks.map((tick) => (
                <line
                  key={`vx-${tick.iso}`}
                  x1={xAtDate(tick.iso)}
                  x2={xAtDate(tick.iso)}
                  y1={pad.top}
                  y2={pad.top + innerH}
                  className={
                    tick.major ? 'price-chart-grid price-chart-grid-major' : 'price-chart-grid-v'
                  }
                />
              ))}

              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor="currentColor" stopOpacity="0.32" />
                  <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                </linearGradient>
              </defs>
              {area && (
                <path
                  d={area}
                  className="price-chart-area"
                  style={{ fill: `url(#${gradientId})` }}
                />
              )}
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

              <rect
                x={pad.left}
                y={pad.top}
                width={innerW}
                height={innerH}
                fill="transparent"
                className="price-chart-hit"
              />
            </svg>

            <div className="price-chart-axis-y" aria-hidden="true">
              {yTicks.map((tick) => (
                <span
                  key={`yl-${tick.value}`}
                  className="price-chart-axis-y-label"
                  style={pct(pad.left, yAt(tick.value))}
                >
                  {tick.label}
                </span>
              ))}
            </div>

            <div className="price-chart-axis-x" aria-hidden="true">
              {xTicks.map((tick, index) => {
                const isFirst = index === 0
                const isLast = index === xTicks.length - 1
                return (
                  <span
                    key={`xl-${tick.iso}`}
                    className={
                      tick.major ? 'price-chart-axis-x-label is-major' : 'price-chart-axis-x-label'
                    }
                    style={{
                      ...pct(xAtDate(tick.iso), pad.top + innerH),
                      transform: isFirst
                        ? 'translate(0, 8px)'
                        : isLast
                          ? 'translate(-100%, 8px)'
                          : 'translate(-50%, 8px)',
                    }}
                  >
                    {tick.label}
                  </span>
                )
              })}
            </div>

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
            {note ? <span className="muted">{note}</span> : null}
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
