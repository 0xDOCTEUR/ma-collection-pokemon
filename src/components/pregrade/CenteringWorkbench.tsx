import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  clampInset,
  cloneFrame,
  frameToSvgPath,
  frameToSvgPoints,
  innerFrameCorners,
  measureCentering,
  moveFrame,
  normalizeFrame,
  setFrameCorner,
  type FrameCornerKey,
} from '../../utils/pregrade/centering'
import { formatGrade, GRADE_STEPS } from '../../utils/pregrade/scoring'
import type {
  BorderInsets,
  FrameCorners,
  FramePoint,
  PreGradeSide,
} from '../../utils/pregrade/types'
import { DEFAULT_FRAME } from '../../utils/pregrade/types'

interface Props {
  side: PreGradeSide
  title: string
  image: string | null
  insets: BorderInsets
  frame: FrameCorners
  grade: number
  onInsetsChange: (next: BorderInsets) => void
  onFrameChange: (next: FrameCorners) => void
  onGradeChange: (grade: number) => void
}

const ZOOM_MIN = 0.2
const ZOOM_MAX = 12
const ZOOM_FINE = 0.005
const ZOOM_COARSE = 0.05
const PAN_FINE = 1
const PAN_COARSE = 5
/** Distance max (px écran) pour attraper un coin. */
const CORNER_HIT_PX = 40

const CORNER_KEYS: Array<{ key: FrameCornerKey; label: string }> = [
  { key: 'tl', label: 'Coin haut gauche' },
  { key: 'tr', label: 'Coin haut droit' },
  { key: 'br', label: 'Coin bas droit' },
  { key: 'bl', label: 'Coin bas gauche' },
]

type EditMode = 'photo' | 'corners'

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 1000) / 1000))
}

function NudgeRow({
  label,
  onMinusFine,
  onMinusCoarse,
  onPlusFine,
  onPlusCoarse,
}: {
  label: string
  onMinusFine: () => void
  onMinusCoarse: () => void
  onPlusFine: () => void
  onPlusCoarse: () => void
}) {
  return (
    <div className="pregrade-nudge-row" role="group" aria-label={label}>
      <button type="button" className="pregrade-nudge" onClick={onMinusCoarse} title={`${label} −${PAN_COARSE}`}>
        −−
      </button>
      <button type="button" className="pregrade-nudge" onClick={onMinusFine} title={`${label} −${PAN_FINE}`}>
        −
      </button>
      <span>{label}</span>
      <button type="button" className="pregrade-nudge" onClick={onPlusFine} title={`${label} +${PAN_FINE}`}>
        +
      </button>
      <button type="button" className="pregrade-nudge" onClick={onPlusCoarse} title={`${label} +${PAN_COARSE}`}>
        ++
      </button>
    </div>
  )
}

function clientToArtPoint(
  clientX: number,
  clientY: number,
  stage: DOMRect,
  pan: { x: number; y: number },
  zoom: number,
): FramePoint {
  const sx = clientX - stage.left
  const sy = clientY - stage.top
  const ox = stage.width / 2
  const oy = stage.height / 2
  const safeZoom = zoom || 1
  return {
    x: ((sx - pan.x - ox) / safeZoom + ox) / stage.width,
    y: ((sy - pan.y - oy) / safeZoom + oy) / stage.height,
  }
}

function artToClientPoint(
  point: FramePoint,
  stage: DOMRect,
  pan: { x: number; y: number },
  zoom: number,
): { x: number; y: number } {
  const ox = stage.width / 2
  const oy = stage.height / 2
  const lx = point.x * stage.width
  const ly = point.y * stage.height
  const safeZoom = zoom || 1
  return {
    x: stage.left + (lx - ox) * safeZoom + ox + pan.x,
    y: stage.top + (ly - oy) * safeZoom + oy + pan.y,
  }
}

function nearestCorner(
  clientX: number,
  clientY: number,
  frame: FrameCorners,
  stage: DOMRect,
  pan: { x: number; y: number },
  zoom: number,
): FrameCornerKey | null {
  let best: FrameCornerKey | null = null
  let bestDist = CORNER_HIT_PX
  for (const { key } of CORNER_KEYS) {
    const screen = artToClientPoint(frame[key], stage, pan, zoom)
    const dist = Math.hypot(screen.x - clientX, screen.y - clientY)
    if (dist <= bestDist) {
      bestDist = dist
      best = key
    }
  }
  return best
}

/** Point dans le quadrilatère (ray casting). */
function pointInFrame(point: FramePoint, frame: FrameCorners): boolean {
  const poly = [frame.tl, frame.tr, frame.br, frame.bl]
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x
    const yi = poly[i].y
    const xj = poly[j].x
    const yj = poly[j].y
    const intersect =
      yi > point.y !== yj > point.y &&
      point.x < ((xj - xi) * (point.y - yi)) / (yj - yi + Number.EPSILON) + xi
    if (intersect) inside = !inside
  }
  return inside
}

type ActiveDrag =
  | {
      kind: 'pan'
      pointerId: number
      startX: number
      startY: number
      panX: number
      panY: number
      fine: boolean
    }
  | { kind: 'corner'; pointerId: number; key: FrameCornerKey }
  | { kind: 'frame'; pointerId: number; start: FramePoint; origin: FrameCorners }

export function CenteringWorkbench({
  side,
  title,
  image,
  insets,
  frame,
  grade,
  onInsetsChange,
  onFrameChange,
  onGradeChange,
}: Props) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [editMode, setEditMode] = useState<EditMode>('photo')
  const [liveFrame, setLiveFrame] = useState(frame)
  const [activeCorner, setActiveCorner] = useState<FrameCornerKey | null>(null)

  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<ActiveDrag | null>(null)
  const liveFrameRef = useRef(liveFrame)
  const panRef = useRef(pan)
  const zoomRef = useRef(zoom)
  const onFrameChangeRef = useRef(onFrameChange)

  liveFrameRef.current = liveFrame
  panRef.current = pan
  zoomRef.current = zoom
  onFrameChangeRef.current = onFrameChange

  useEffect(() => {
    if (!dragRef.current) setLiveFrame(frame)
  }, [frame])

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(liveFrame, insets), [liveFrame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(liveFrame), [liveFrame])
  const outerPath = useMemo(() => frameToSvgPath(liveFrame), [liveFrame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  function bumpZoom(delta: number) {
    setZoom((z) => clampZoom(z + delta))
  }

  function commitFrame(next: FrameCorners) {
    liveFrameRef.current = next
    setLiveFrame(next)
    onFrameChangeRef.current(next)
  }

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const step = e.altKey ? ZOOM_FINE : e.shiftKey ? ZOOM_COARSE : 0.015
      const direction = e.deltaY > 0 ? -1 : 1
      setZoom((z) => clampZoom(z + direction * step))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image])

  // Drag 100 % géré au niveau fenêtre (fiable avec zoom/transforms).
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      const stageEl = stageRef.current
      if (!stageEl) return
      const stage = stageEl.getBoundingClientRect()

      if (drag.kind === 'pan') {
        const scale = drag.fine || e.altKey || e.shiftKey ? 0.2 : 1
        setPan({
          x: Math.round(drag.panX + (e.clientX - drag.startX) * scale),
          y: Math.round(drag.panY + (e.clientY - drag.startY) * scale),
        })
        return
      }

      const point = clientToArtPoint(
        e.clientX,
        e.clientY,
        stage,
        panRef.current,
        zoomRef.current,
      )

      if (drag.kind === 'corner') {
        const next = setFrameCorner(liveFrameRef.current, drag.key, point)
        liveFrameRef.current = next
        setLiveFrame(next)
        return
      }

      const next = moveFrame(drag.origin, point.x - drag.start.x, point.y - drag.start.y)
      liveFrameRef.current = next
      setLiveFrame(next)
    }

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.pointerId !== e.pointerId) return
      if (drag.kind === 'corner' || drag.kind === 'frame') {
        onFrameChangeRef.current(cloneFrame(liveFrameRef.current))
      }
      dragRef.current = null
      setActiveCorner(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  function onStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const stageEl = stageRef.current
    if (!stageEl) return
    const stage = stageEl.getBoundingClientRect()

    if (editMode === 'photo') {
      dragRef.current = {
        kind: 'pan',
        pointerId: e.pointerId,
        startX: e.clientX,
        startY: e.clientY,
        panX: panRef.current.x,
        panY: panRef.current.y,
        fine: e.altKey || e.shiftKey,
      }
      return
    }

    // Mode coins : détection par distance écran (les pastilles sont purement visuelles).
    const corner = nearestCorner(
      e.clientX,
      e.clientY,
      liveFrameRef.current,
      stage,
      panRef.current,
      zoomRef.current,
    )
    if (corner) {
      e.preventDefault()
      setActiveCorner(corner)
      dragRef.current = { kind: 'corner', pointerId: e.pointerId, key: corner }
      return
    }

    const point = clientToArtPoint(
      e.clientX,
      e.clientY,
      stage,
      panRef.current,
      zoomRef.current,
    )
    if (pointInFrame(point, liveFrameRef.current)) {
      e.preventDefault()
      dragRef.current = {
        kind: 'frame',
        pointerId: e.pointerId,
        start: point,
        origin: cloneFrame(liveFrameRef.current),
      }
      return
    }

    dragRef.current = {
      kind: 'pan',
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      panX: panRef.current.x,
      panY: panRef.current.y,
      fine: e.altKey || e.shiftKey,
    }
  }

  function setInset(key: keyof BorderInsets, value: number) {
    onInsetsChange({ ...insets, [key]: clampInset(value) })
  }

  function applySuggested() {
    onGradeChange(measure.suggestedGrade)
  }

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function resetFrame() {
    commitFrame(normalizeFrame(DEFAULT_FRAME))
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>{title}</h2>
        <p>
          1) Place la photo. 2) Clique « Régler les coins », puis tire près de chaque pastille jaune
          (sur le coin de la carte).
        </p>
      </header>

      {!image ? (
        <p className="pregrade-empty">
          Importe d’abord la photo {side === 'front' ? 'recto' : 'verso'}.
        </p>
      ) : (
        <div className="pregrade-center-layout">
          <div className="pregrade-stage-wrap">
            <div className="pregrade-edit-modes" role="tablist" aria-label="Mode de réglage">
              <button
                type="button"
                role="tab"
                aria-selected={editMode === 'photo'}
                className={editMode === 'photo' ? 'is-on' : undefined}
                onClick={() => {
                  dragRef.current = null
                  setActiveCorner(null)
                  setEditMode('photo')
                }}
              >
                1. Placer la photo
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={editMode === 'corners'}
                className={editMode === 'corners' ? 'is-on' : undefined}
                onClick={() => {
                  dragRef.current = null
                  setActiveCorner(null)
                  setEditMode('corners')
                }}
              >
                2. Régler les coins
              </button>
            </div>

            <div
              ref={stageRef}
              className={
                editMode === 'photo'
                  ? 'pregrade-stage is-photo-mode'
                  : 'pregrade-stage is-corners-mode'
              }
              onPointerDown={onStagePointerDown}
            >
              <div
                className="pregrade-stage-art"
                style={{
                  transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
                  ['--pregrade-zoom' as string]: String(zoom),
                }}
              >
                <img src={image} alt="" draggable={false} />

                <svg
                  className="pregrade-frame-svg"
                  viewBox="0 0 100 100"
                  preserveAspectRatio="none"
                  aria-hidden="true"
                >
                  <path
                    className="pregrade-frame-dim"
                    fillRule="evenodd"
                    d={`M0 0 H100 V100 H0 Z ${outerPath}`}
                  />
                  <polygon className="pregrade-frame-outer" points={outerPoints} />
                  <polygon className="pregrade-frame-inner" points={innerPoints} />
                </svg>

                {CORNER_KEYS.map(({ key, label }) => (
                  <span
                    key={key}
                    className={
                      activeCorner === key
                        ? 'pregrade-frame-handle is-active'
                        : 'pregrade-frame-handle'
                    }
                    aria-hidden="true"
                    title={label}
                    style={{
                      left: `${liveFrame[key].x * 100}%`,
                      top: `${liveFrame[key].y * 100}%`,
                    }}
                  />
                ))}
              </div>

              <p className="pregrade-stage-hint">
                {editMode === 'photo'
                  ? 'Glisse et zoome la photo, puis passe à « Régler les coins »'
                  : 'Attrape une pastille jaune (ou juste à côté) et tire-la sur le coin de la carte'}
              </p>
            </div>
          </div>

          <div className="pregrade-center-controls">
            <div className="pregrade-ratio-card">
              <span className="stat-label">Mesure</span>
              <strong>{measure.label}</strong>
              <small>Sous-note proposée : {measure.suggestedGrade}/10</small>
              <div className="pregrade-inline-actions">
                <button type="button" className="btn ghost" onClick={applySuggested}>
                  Appliquer {measure.suggestedGrade}
                </button>
                <button type="button" className="btn ghost" onClick={resetView}>
                  Recentrer la vue
                </button>
                <button type="button" className="btn ghost" onClick={resetFrame}>
                  Cadre droit
                </button>
              </div>
            </div>

            <div className="pregrade-borders-box">
              <span className="stat-label">Bordures (réglage principal)</span>
              {(
                [
                  ['left', 'Bordure gauche'],
                  ['right', 'Bordure droite'],
                  ['top', 'Bordure haut'],
                  ['bottom', 'Bordure bas'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="pregrade-slider">
                  <span>
                    {label}
                    <em>{(insets[key] * 100).toFixed(1)}%</em>
                  </span>
                  <input
                    type="range"
                    min={1}
                    max={35}
                    step={0.1}
                    value={insets[key] * 100}
                    onChange={(e) => setInset(key, Number(e.target.value) / 100)}
                  />
                </label>
              ))}
              <label className="pregrade-field">
                Sous-note centrage ({side === 'front' ? 'recto' : 'verso'})
                <select value={grade} onChange={(e) => onGradeChange(Number(e.target.value))}>
                  {GRADE_STEPS.map((n) => (
                    <option key={n} value={n}>
                      {formatGrade(n)}/10
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="pregrade-view-box">
              <span className="stat-label">Vue (zoom / décalage)</span>

              <label className="pregrade-slider">
                <span>
                  Zoom
                  <em>{zoom.toFixed(3)}×</em>
                </span>
                <input
                  type="range"
                  min={ZOOM_MIN}
                  max={ZOOM_MAX}
                  step={ZOOM_FINE}
                  value={zoom}
                  onChange={(e) => setZoom(clampZoom(Number(e.target.value)))}
                />
              </label>

              <div className="pregrade-nudge-row" role="group" aria-label="Zoom">
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(-ZOOM_COARSE)}
                  title={`Zoom −${ZOOM_COARSE}`}
                >
                  −−
                </button>
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(-ZOOM_FINE)}
                  title={`Zoom −${ZOOM_FINE}`}
                >
                  −
                </button>
                <input
                  className="pregrade-num"
                  type="number"
                  min={ZOOM_MIN}
                  max={ZOOM_MAX}
                  step={ZOOM_FINE}
                  value={zoom}
                  onChange={(e) => setZoom(clampZoom(Number(e.target.value) || 1))}
                  aria-label="Zoom exact"
                />
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(ZOOM_FINE)}
                  title={`Zoom +${ZOOM_FINE}`}
                >
                  +
                </button>
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(ZOOM_COARSE)}
                  title={`Zoom +${ZOOM_COARSE}`}
                >
                  ++
                </button>
              </div>

              <label className="pregrade-slider">
                <span>
                  Décalage horizontal
                  <em>{pan.x} px</em>
                </span>
                <input
                  type="range"
                  min={-800}
                  max={800}
                  step={1}
                  value={pan.x}
                  onChange={(e) => setPan((p) => ({ ...p, x: Number(e.target.value) }))}
                />
              </label>
              <div className="pregrade-nudge-with-num">
                <NudgeRow
                  label="G / D"
                  onMinusCoarse={() => setPan((p) => ({ ...p, x: p.x - PAN_COARSE }))}
                  onMinusFine={() => setPan((p) => ({ ...p, x: p.x - PAN_FINE }))}
                  onPlusFine={() => setPan((p) => ({ ...p, x: p.x + PAN_FINE }))}
                  onPlusCoarse={() => setPan((p) => ({ ...p, x: p.x + PAN_COARSE }))}
                />
                <input
                  className="pregrade-num"
                  type="number"
                  step={1}
                  value={pan.x}
                  onChange={(e) =>
                    setPan((p) => ({ ...p, x: Math.round(Number(e.target.value) || 0) }))
                  }
                  aria-label="Décalage X exact"
                />
              </div>

              <label className="pregrade-slider">
                <span>
                  Décalage vertical
                  <em>{pan.y} px</em>
                </span>
                <input
                  type="range"
                  min={-800}
                  max={800}
                  step={1}
                  value={pan.y}
                  onChange={(e) => setPan((p) => ({ ...p, y: Number(e.target.value) }))}
                />
              </label>
              <div className="pregrade-nudge-with-num">
                <NudgeRow
                  label="H / B"
                  onMinusCoarse={() => setPan((p) => ({ ...p, y: p.y - PAN_COARSE }))}
                  onMinusFine={() => setPan((p) => ({ ...p, y: p.y - PAN_FINE }))}
                  onPlusFine={() => setPan((p) => ({ ...p, y: p.y + PAN_FINE }))}
                  onPlusCoarse={() => setPan((p) => ({ ...p, y: p.y + PAN_COARSE }))}
                />
                <input
                  className="pregrade-num"
                  type="number"
                  step={1}
                  value={pan.y}
                  onChange={(e) =>
                    setPan((p) => ({ ...p, y: Math.round(Number(e.target.value) || 0) }))
                  }
                  aria-label="Décalage Y exact"
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  )
}
