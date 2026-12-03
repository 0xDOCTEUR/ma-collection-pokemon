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

const CORNER_KEYS: Array<{ key: FrameCornerKey; label: string }> = [
  { key: 'tl', label: 'Coin haut gauche' },
  { key: 'tr', label: 'Coin haut droit' },
  { key: 'br', label: 'Coin bas droit' },
  { key: 'bl', label: 'Coin bas gauche' },
]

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

type DragMode =
  | { kind: 'pan'; startX: number; startY: number; panX: number; panY: number; fine: boolean }
  | {
      kind: 'corner'
      key: FrameCornerKey
      pointerId: number
    }
  | {
      kind: 'frame'
      startX: number
      startY: number
      origin: FrameCorners
      pointerId: number
    }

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
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragMode | null>(null)

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(frame, insets), [frame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(frame), [frame])
  const outerPath = useMemo(() => frameToSvgPath(frame), [frame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  function bumpZoom(delta: number) {
    setZoom((z) => clampZoom(z + delta))
  }

  function clientToStage(clientX: number, clientY: number): FramePoint | null {
    const el = stageRef.current
    if (!el) return null
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return null
    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    }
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

  function onStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    if ((e.target as HTMLElement).closest('[data-frame-handle], [data-frame-move]')) return
    dragRef.current = {
      kind: 'pan',
      startX: e.clientX,
      startY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      fine: e.altKey || e.shiftKey,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onStagePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.kind !== 'pan') return
    const scale = drag.fine || e.altKey || e.shiftKey ? 0.2 : 1
    const dx = (e.clientX - drag.startX) * scale
    const dy = (e.clientY - drag.startY) * scale
    setPan({
      x: Math.round(drag.panX + dx),
      y: Math.round(drag.panY + dy),
    })
  }

  function onStagePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.kind === 'pan') dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function onCornerPointerDown(key: FrameCornerKey, e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    e.preventDefault()
    dragRef.current = { kind: 'corner', key, pointerId: e.pointerId }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onCornerPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.kind !== 'corner' || drag.pointerId !== e.pointerId) return
    e.stopPropagation()
    const point = clientToStage(e.clientX, e.clientY)
    if (!point) return
    onFrameChange(setFrameCorner(frame, drag.key, point))
  }

  function onCornerPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    if (dragRef.current?.kind === 'corner' && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null
    }
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function onFrameMovePointerDown(e: ReactPointerEvent<SVGPolygonElement>) {
    if (e.button !== 0) return
    e.stopPropagation()
    const point = clientToStage(e.clientX, e.clientY)
    if (!point) return
    dragRef.current = {
      kind: 'frame',
      startX: point.x,
      startY: point.y,
      origin: cloneFrame(frame),
      pointerId: e.pointerId,
    }
    ;(e.currentTarget as Element).setPointerCapture?.(e.pointerId)
  }

  function onFrameMovePointerMove(e: ReactPointerEvent<SVGPolygonElement>) {
    const drag = dragRef.current
    if (!drag || drag.kind !== 'frame' || drag.pointerId !== e.pointerId) return
    e.stopPropagation()
    const point = clientToStage(e.clientX, e.clientY)
    if (!point) return
    onFrameChange(moveFrame(drag.origin, point.x - drag.startX, point.y - drag.startY))
  }

  function onFrameMovePointerUp(e: ReactPointerEvent<SVGPolygonElement>) {
    if (dragRef.current?.kind === 'frame' && dragRef.current.pointerId === e.pointerId) {
      dragRef.current = null
    }
    try {
      ;(e.currentTarget as Element).releasePointerCapture?.(e.pointerId)
    } catch {
      /* ignore */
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
    onFrameChange(normalizeFrame(DEFAULT_FRAME))
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>{title}</h2>
        <p>
          Place les 4 coins jaunes sur les coins de la carte (même si la photo est de travers). Puis
          règle les bordures. Molette = zoom, glisser hors cadre = déplacer la photo.
        </p>
      </header>

      {!image ? (
        <p className="pregrade-empty">
          Importe d’abord la photo {side === 'front' ? 'recto' : 'verso'}.
        </p>
      ) : (
        <div className="pregrade-center-layout">
          <div
            ref={stageRef}
            className="pregrade-stage"
            onPointerDown={onStagePointerDown}
            onPointerMove={onStagePointerMove}
            onPointerUp={onStagePointerUp}
            onPointerCancel={onStagePointerUp}
          >
            <div
              className="pregrade-stage-art"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              <img src={image} alt="" draggable={false} />
            </div>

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
              <polygon
                className="pregrade-frame-outer"
                points={outerPoints}
                data-frame-move="1"
                onPointerDown={onFrameMovePointerDown}
                onPointerMove={onFrameMovePointerMove}
                onPointerUp={onFrameMovePointerUp}
                onPointerCancel={onFrameMovePointerUp}
              />
              <polygon className="pregrade-frame-inner" points={innerPoints} />
            </svg>

            {CORNER_KEYS.map(({ key, label }) => (
              <button
                key={key}
                type="button"
                className={`pregrade-frame-handle pregrade-frame-handle-${key}`}
                data-frame-handle={key}
                aria-label={label}
                title={label}
                style={{
                  left: `${frame[key].x * 100}%`,
                  top: `${frame[key].y * 100}%`,
                }}
                onPointerDown={(e) => onCornerPointerDown(key, e)}
                onPointerMove={onCornerPointerMove}
                onPointerUp={onCornerPointerUp}
                onPointerCancel={onCornerPointerUp}
              />
            ))}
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
