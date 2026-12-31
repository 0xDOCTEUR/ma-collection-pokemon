import { useEffect, useState } from 'react'
import { defectColor, type DefectMark } from '../../utils/pregrade/defects'
import type { FrameCorners } from '../../utils/pregrade/types'
import { markShape } from './MarkGlyph'

/** Une face de la carte, recadrée sur la carte, avec ses défauts numérotés. */
export function FaceThumb({
  image,
  frame,
  marks,
  label,
  startAt = 1,
  onOpen,
}: {
  image: string | null
  frame: FrameCorners
  marks: DefectMark[]
  label: string
  startAt?: number
  onOpen?: () => void
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  useEffect(() => {
    if (!image) return
    const img = new Image()
    img.onload = () => setSize({ w: img.naturalWidth, h: img.naturalHeight })
    img.src = image
  }, [image])
  if (!image) return <div className="face-thumb is-empty">{label} manquant</div>
  const W = size?.w ?? 630
  const H = size?.h ?? 880
  const xs = [frame.tl.x, frame.tr.x, frame.br.x, frame.bl.x]
  const ys = [frame.tl.y, frame.tr.y, frame.br.y, frame.bl.y]
  const m = 0.02
  let x0 = Math.max(0, Math.min(...xs) - m)
  let x1 = Math.min(1, Math.max(...xs) + m)
  let y0 = Math.max(0, Math.min(...ys) - m)
  let y1 = Math.min(1, Math.max(...ys) + m)
  if (x1 - x0 < 0.2 || y1 - y0 < 0.2) {
    x0 = 0
    y0 = 0
    x1 = 1
    y1 = 1
  }
  const sw = (x1 - x0) * W * 0.006
  return (
    <figure className="face-thumb">
      <button type="button" onClick={onOpen} disabled={!onOpen} title={onOpen ? `Revoir les défauts ${label.toLowerCase()}` : undefined}>
        <svg viewBox={`${x0 * W} ${y0 * H} ${(x1 - x0) * W} ${(y1 - y0) * H}`} preserveAspectRatio="xMidYMid meet">
          <image href={image} x={0} y={0} width={W} height={H} />
          {marks.map((mk, i) => {
            const c = defectColor(mk.type)
            const cx = mk.x * W
            const cy = mk.y * H
            const shape = markShape(mk)
            let body: React.ReactNode
            let lx = cx
            let ly = cy
            if (shape === 'box') {
              const w = (mk.w ?? mk.r * 2) * W
              const h = (mk.h ?? mk.r * 2) * W
              body = <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} fill={c} fillOpacity={0.22} stroke={c} strokeWidth={sw} />
              lx = cx + w / 2
              ly = cy - h / 2
            } else if (shape === 'line') {
              const a = ((mk.angle ?? -35) * Math.PI) / 180
              const half = mk.r * W
              body = (
                <line x1={cx - Math.cos(a) * half} y1={cy - Math.sin(a) * half} x2={cx + Math.cos(a) * half}
                  y2={cy + Math.sin(a) * half} stroke={c} strokeWidth={sw * 1.6} strokeLinecap="round" />
              )
              ly = cy - Math.abs(Math.sin(a) * half)
              lx = cx + Math.abs(Math.cos(a) * half)
            } else {
              const r = mk.r * W
              body = <circle cx={cx} cy={cy} r={r} fill={c} fillOpacity={0.15} stroke={c} strokeWidth={sw} />
              lx = cx + r * 0.72
              ly = cy - r * 0.72
            }
            const fs = (x1 - x0) * W * 0.045
            return (
              <g key={i}>
                {body}
                <circle cx={lx} cy={ly} r={fs * 0.75} fill={c} />
                <text x={lx} y={ly} fontSize={fs} fontWeight={800} textAnchor="middle" dominantBaseline="central" fill="#0a0e14">
                  {startAt + i}
                </text>
              </g>
            )
          })}
        </svg>
      </button>
      <figcaption>
        {label} · {marks.length ? `${marks.length} défaut${marks.length > 1 ? 's' : ''}` : 'aucun défaut'}
      </figcaption>
    </figure>
  )
}
