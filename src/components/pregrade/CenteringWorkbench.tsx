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
  frameEdgeMidpoint,
  frameToSvgPath,
  frameToSvgPoints,
  innerFrameCorners,
  measureCentering,
  moveFrame,
  normalizeFrame,
  setFrameCorner,
  setFrameEdge,
  type FrameCornerKey,
  type FrameEdgeKey,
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
  { key: 'tl', label: 'Haut gauche' },
  { key: 'tr', label: 'Haut droit' },
  { key: 'br', label: 'Bas droit' },
  { key: 'bl', label: 'Bas gauche' },
]

const EDGE_KEYS: Array<{ key: FrameEdgeKey; label: string }> = [
  { key: 'top', label: 'Bord haut' },
  { key: 'right', label: 'Bord droit' },
  { key: 'bottom', label: 'Bord bas' },
  { key: 'left', label: 'Bord gauche' },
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

/** Coords 0–1 dans la zone (cadre indépendant du zoom photo). */
function pointerToStage(clientX: number, clientY: number, stage: DOMRect): FramePoint {
  return {
    x: (clientX - stage.left) / stage.width,
    y: (clientY - stage.top) / stage.height,
  }
}

type DragState =
  | {
      type: 'pan'
      pointerId: number
      originX: number
      originY: number
      panX: number
      panY: number
      fine: boolean
    }
  | { type: 'corner'; pointerId: number; key: FrameCornerKey }
  | { type: 'edge'; pointerId: number; key: FrameEdgeKey }
  | {
      type: 'frame'
      pointerId: number
      origin: FramePoint
      frame: FrameCorners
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
  const [liveFrame, setLiveFrame] = useState(() => normalizeFrame(frame))
  const [draggingCorner, setDraggingCorner] = useState<FrameCornerKey | null>(null)
  const [draggingEdge, setDraggingEdge] = useState<FrameEdgeKey | null>(null)

  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const frameRef = useRef(liveFrame)
  const saveTimer = useRef<number | null>(null)

  frameRef.current = liveFrame

  // Sync externe → local seulement au repos.
  useEffect(() => {
    if (!dragRef.current) setLiveFrame(normalizeFrame(frame))
  }, [frame])

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(liveFrame, insets), [liveFrame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(liveFrame), [liveFrame])
  const outerPath = useMemo(() => frameToSvgPath(liveFrame), [liveFrame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  function bumpZoom(delta: number) {
    setZoom((z) => clampZoom(z + delta))
  }

  function pushFrame(next: FrameCorners, immediate = false) {
    frameRef.current = next
    setLiveFrame(next)
    if (saveTimer.current) window.clearTimeout(saveTimer.current)
    if (immediate) {
      onFrameChange(cloneFrame(next))
      return
    }
    saveTimer.current = window.setTimeout(() => {
      onFrameChange(cloneFrame(frameRef.current))
      saveTimer.current = null
    }, 120)
  }

  useEffect(() => {
    return () => {
      if (saveTimer.current) window.clearTimeout(saveTimer.current)
    }
  }, [])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const step = e.altKey ? ZOOM_FINE : e.shiftKey ? ZOOM_COARSE : 0.015
      setZoom((z) => clampZoom(z + (e.deltaY > 0 ? -step : step)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image])

  function endDrag(pointerId: number) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== pointerId) return
    if (drag.type === 'corner' || drag.type === 'edge' || drag.type === 'frame') {
      pushFrame(frameRef.current, true)
    }
    dragRef.current = null
    setDraggingCorner(null)
    setDraggingEdge(null)
  }

  function onStagePointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    // Laisser les poignées gérer leur propre drag.
    if ((e.target as HTMLElement).closest('[data-corner], [data-edge]')) return

    const stage = stageRef.current?.getBoundingClientRect()
    if (!stage) return
    const point = pointerToStage(e.clientX, e.clientY, stage)

    // Clic dans le cadre (mais pas sur une poignée) → déplacer tout le cadre.
    const xs = [liveFrame.tl.x, liveFrame.tr.x, liveFrame.br.x, liveFrame.bl.x]
    const ys = [liveFrame.tl.y, liveFrame.tr.y, liveFrame.br.y, liveFrame.bl.y]
    const inBox =
      point.x >= Math.min(...xs) &&
      point.x <= Math.max(...xs) &&
      point.y >= Math.min(...ys) &&
      point.y <= Math.max(...ys)

    if (e.shiftKey && inBox) {
      dragRef.current = {
        type: 'frame',
        pointerId: e.pointerId,
        origin: point,
        frame: cloneFrame(frameRef.current),
      }
      e.currentTarget.setPointerCapture(e.pointerId)
      return
    }

    dragRef.current = {
      type: 'pan',
      pointerId: e.pointerId,
      originX: e.clientX,
      originY: e.clientY,
      panX: pan.x,
      panY: pan.y,
      fine: e.altKey,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onStagePointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.pointerId !== e.pointerId) return
    const stage = stageRef.current?.getBoundingClientRect()
    if (!stage) return

    if (drag.type === 'pan') {
      const scale = drag.fine || e.altKey ? 0.2 : 1
      setPan({
        x: Math.round(drag.panX + (e.clientX - drag.originX) * scale),
        y: Math.round(drag.panY + (e.clientY - drag.originY) * scale),
      })
      return
    }

    if (drag.type === 'frame') {
      const point = pointerToStage(e.clientX, e.clientY, stage)
      pushFrame(moveFrame(drag.frame, point.x - drag.origin.x, point.y - drag.origin.y))
      return
    }

    // corner drags are handled on the handle itself
  }

  function onStagePointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.type === 'corner' || dragRef.current?.type === 'edge') return
    endDrag(e.pointerId)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function onCornerPointerDown(key: FrameCornerKey, e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    dragRef.current = { type: 'corner', pointerId: e.pointerId, key }
    setDraggingCorner(key)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onCornerPointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.type !== 'corner' || drag.pointerId !== e.pointerId) return
    const stage = stageRef.current?.getBoundingClientRect()
    if (!stage) return
    const point = pointerToStage(e.clientX, e.clientY, stage)
    pushFrame(setFrameCorner(frameRef.current, drag.key, point))
  }

  function onCornerPointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    endDrag(e.pointerId)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function onEdgePointerDown(key: FrameEdgeKey, e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    dragRef.current = { type: 'edge', pointerId: e.pointerId, key }
    setDraggingEdge(key)
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onEdgePointerMove(e: ReactPointerEvent<HTMLButtonElement>) {
    const drag = dragRef.current
    if (!drag || drag.type !== 'edge' || drag.pointerId !== e.pointerId) return
    const stage = stageRef.current?.getBoundingClientRect()
    if (!stage) return
    const point = pointerToStage(e.clientX, e.clientY, stage)
    pushFrame(setFrameEdge(frameRef.current, drag.key, point))
  }

  function onEdgePointerUp(e: ReactPointerEvent<HTMLButtonElement>) {
    endDrag(e.pointerId)
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function nudgeCorner(key: FrameCornerKey, dx: number, dy: number) {
    const cur = frameRef.current[key]
    pushFrame(setFrameCorner(frameRef.current, key, { x: cur.x + dx, y: cur.y + dy }), true)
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
    pushFrame(normalizeFrame(DEFAULT_FRAME), true)
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>{title}</h2>
        <p>
          Place la photo, puis agrandis le cadre jaune : tire les <strong>gros coins</strong> ou les
          <strong> bords</strong> (carrés) jusqu’aux bords de la carte.
        </p>
      </header>

      {!image ? (
        <p className="pregrade-empty">
          Importe d’abord la photo {side === 'front' ? 'recto' : 'verso'}.
        </p>
      ) : (
        <div className="pregrade-center-layout">
          <div className="pregrade-stage-wrap">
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
                <polygon className="pregrade-frame-outer" points={outerPoints} />
                <polygon className="pregrade-frame-inner" points={innerPoints} />
              </svg>

              {EDGE_KEYS.map(({ key, label }) => {
                const mid = frameEdgeMidpoint(liveFrame, key)
                return (
                  <button
                    key={`edge-${key}`}
                    type="button"
                    data-edge={key}
                    className={
                      draggingEdge === key
                        ? 'pregrade-frame-edge is-active'
                        : 'pregrade-frame-edge'
                    }
                    aria-label={label}
                    title={`${label} — tirer pour agrandir`}
                    style={{
                      left: `${mid.x * 100}%`,
                      top: `${mid.y * 100}%`,
                    }}
                    onPointerDown={(e) => onEdgePointerDown(key, e)}
                    onPointerMove={onEdgePointerMove}
                    onPointerUp={onEdgePointerUp}
                    onPointerCancel={onEdgePointerUp}
                  />
                )
              })}

              {CORNER_KEYS.map(({ key, label }) => (
                <button
                  key={key}
                  type="button"
                  data-corner={key}
                  className={
                    draggingCorner === key
                      ? 'pregrade-frame-handle is-active'
                      : 'pregrade-frame-handle'
                  }
                  aria-label={`Coin ${label}`}
                  title={`Coin ${label} — glisser`}
                  style={{
                    left: `${liveFrame[key].x * 100}%`,
                    top: `${liveFrame[key].y * 100}%`,
                  }}
                  onPointerDown={(e) => onCornerPointerDown(key, e)}
                  onPointerMove={onCornerPointerMove}
                  onPointerUp={onCornerPointerUp}
                  onPointerCancel={onCornerPointerUp}
                />
              ))}

              <div className="pregrade-stage-toolbar">
                <button type="button" className="btn ghost" onClick={resetFrame}>
                  Cadre grand
                </button>
              </div>

              <p className="pregrade-stage-hint">
                Cercles = coins · carrés = bords pour agrandir · « Cadre grand » remet un grand
                rectangle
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

            <div className="pregrade-corners-box">
              <span className="stat-label">Coins du cadre (si le glisser bloque)</span>
              {CORNER_KEYS.map(({ key, label }) => (
                <div key={key} className="pregrade-corner-nudge">
                  <strong>{label}</strong>
                  <div className="pregrade-nudge-row" role="group" aria-label={`Coin ${label}`}>
                    <button
                      type="button"
                      className="pregrade-nudge"
                      onClick={() => nudgeCorner(key, -0.01, 0)}
                    >
                      ←
                    </button>
                    <button
                      type="button"
                      className="pregrade-nudge"
                      onClick={() => nudgeCorner(key, 0, -0.01)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="pregrade-nudge"
                      onClick={() => nudgeCorner(key, 0, 0.01)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="pregrade-nudge"
                      onClick={() => nudgeCorner(key, 0.01, 0)}
                    >
                      →
                    </button>
                  </div>
                </div>
              ))}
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
                >
                  −−
                </button>
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(-ZOOM_FINE)}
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
                >
                  +
                </button>
                <button
                  type="button"
                  className="pregrade-nudge"
                  onClick={() => bumpZoom(ZOOM_COARSE)}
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
