import type { PointerEvent as ReactPointerEvent } from 'react'
import { defaultShape, defectColor, type DefectMark } from '../../utils/pregrade/defects'

/** Forme réelle d'un repère (les anciens repères sans forme restent des cercles). */
export function markShape(m: DefectMark) {
  return m.shape ?? (m.w ? 'box' : 'circle')
}

/** Taille par défaut d'un nouveau repère, selon sa forme. */
export function newMarkSize(type: string) {
  const shape = defaultShape(type)
  if (shape === 'box') return { shape, r: 0.03, w: 0.06, h: 0.06 }
  if (shape === 'line') return { shape, r: 0.05, angle: -35 }
  return { shape, r: 0.025 }
}

/**
 * Dessine un repère : cercle, zone colorée transparente ou trait.
 * `k` = pixels pour une largeur d'image entière (les tailles sont en fraction de largeur).
 */
export function MarkGlyph({
  mark,
  cx,
  cy,
  k,
  n,
  selected = false,
  interactive = false,
  minPx = 6,
  stroke = 2,
  hideLabel = false,
  onPointerDown,
}: {
  mark: DefectMark
  cx: number
  cy: number
  k: number
  n: number
  selected?: boolean
  interactive?: boolean
  minPx?: number
  stroke?: number
  hideLabel?: boolean
  onPointerDown?: (e: ReactPointerEvent<SVGElement>) => void
}) {
  const color = defectColor(mark.type)
  const shape = markShape(mark)
  const sw = selected ? stroke * 1.5 : stroke
  const dash = selected ? `${stroke * 3} ${stroke * 1.5}` : undefined
  const pe = interactive ? ('all' as const) : ('none' as const)
  let body: React.ReactNode
  let label = { x: cx, y: cy }
  if (shape === 'box') {
    const w = Math.max(minPx * 2, (mark.w ?? mark.r * 2) * k)
    const h = Math.max(minPx * 2, (mark.h ?? mark.r * 2) * k)
    body = (
      <>
        <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={stroke} className="pregrade-mark-halo" />
        <rect
          x={cx - w / 2}
          y={cy - h / 2}
          width={w}
          height={h}
          rx={stroke}
          fill={color}
          fillOpacity={0.2}
          stroke={color}
          strokeOpacity={0.9}
          strokeWidth={sw}
          strokeDasharray={dash}
          style={{ pointerEvents: pe, cursor: interactive ? 'move' : undefined }}
          onPointerDown={onPointerDown}
        />
      </>
    )
    label = { x: cx + w / 2, y: cy - h / 2 }
  } else if (shape === 'line') {
    const len = Math.max(minPx * 2, mark.r * k)
    const a = ((mark.angle ?? -35) * Math.PI) / 180
    const dx = Math.cos(a) * len
    const dy = Math.sin(a) * len
    body = (
      <>
        {/* Trait large et transparent, comme un surligneur : le défaut reste visible dessous. */}
        <line
          x1={cx - dx}
          y1={cy - dy}
          x2={cx + dx}
          y2={cy + dy}
          stroke={color}
          strokeOpacity={0.28}
          strokeWidth={Math.max(10, sw * 5)}
          strokeLinecap="round"
          style={{ pointerEvents: pe, cursor: interactive ? 'move' : undefined }}
          onPointerDown={onPointerDown}
        />
        <line
          x1={cx - dx}
          y1={cy - dy}
          x2={cx + dx}
          y2={cy + dy}
          stroke={color}
          strokeOpacity={0.95}
          strokeWidth={Math.max(1.5, sw * 0.8)}
          strokeDasharray={dash}
          strokeLinecap="round"
          style={{ pointerEvents: 'none' }}
        />
      </>
    )
    label = { x: cx + Math.abs(dx) * 0.2 + len * 0.15 + 8, y: cy - Math.abs(dy) - 6 }
  } else {
    const r = Math.max(minPx, mark.r * k)
    body = (
      <>
        <circle cx={cx} cy={cy} r={r} className="pregrade-mark-halo" />
        <circle
          cx={cx}
          cy={cy}
          r={r}
          fill={color}
          fillOpacity={0.12}
          stroke={color}
          strokeWidth={sw}
          strokeDasharray={dash}
          style={{ pointerEvents: pe, cursor: interactive ? 'move' : undefined }}
          onPointerDown={onPointerDown}
        />
      </>
    )
    label = { x: cx + r * 0.72, y: cy - r * 0.72 }
  }
  return (
    <g>
      {body}
      {hideLabel ? null : <text x={label.x} y={label.y} className="pregrade-mark-num" fill={color} style={{ pointerEvents: 'none' }}>
        {n}
      </text>}
    </g>
  )
}
