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

const ZOOM_MIN = 0.25
const ZOOM_MAX = 8
const CORNER_HIT_PX = 44
const LOUPE_ZOOM = 3.4
const LOUPE_SIZE = 168

const CORNERS: FrameCornerKey[] = ['tl', 'tr', 'br', 'bl']

const CORNER_LABEL: Record<FrameCornerKey, string> = {
  tl: 'haut gauche',
  tr: 'haut droit',
  br: 'bas droit',
  bl: 'bas gauche',
}


function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100))
}

function toStage(clientX: number, clientY: number, rect: DOMRect): FramePoint {
  return {
    x: (clientX - rect.left) / rect.width,
    y: (clientY - rect.top) / rect.height,
  }
}

function cornerScreen(
  point: FramePoint,
  rect: DOMRect,
): { x: number; y: number } {
  return {
    x: rect.left + point.x * rect.width,
    y: rect.top + point.y * rect.height,
  }
}

function nearestCorner(
  clientX: number,
  clientY: number,
  frame: FrameCorners,
  rect: DOMRect,
): FrameCornerKey | null {
  let best: FrameCornerKey | null = null
  let bestDist = CORNER_HIT_PX
  for (const key of CORNERS) {
    const p = cornerScreen(frame[key], rect)
    const d = Math.hypot(p.x - clientX, p.y - clientY)
    if (d <= bestDist) {
      bestDist = d
      best = key
    }
  }
  return best
}

type Drag =
  | { kind: 'pan'; id: number; x: number; y: number; panX: number; panY: number }
  | { kind: 'corner'; id: number; key: FrameCornerKey }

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
  const [activeCorner, setActiveCorner] = useState<FrameCornerKey | null>(null)
  const [stageSize, setStageSize] = useState({ w: 1, h: 1 })

  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const frameRef = useRef(liveFrame)
  const onFrameChangeRef = useRef(onFrameChange)

  frameRef.current = liveFrame
  onFrameChangeRef.current = onFrameChange

  useEffect(() => {
    if (!dragRef.current) setLiveFrame(normalizeFrame(frame))
  }, [frame])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const sync = () => {
      const rect = el.getBoundingClientRect()
      setStageSize({ w: Math.max(1, rect.width), h: Math.max(1, rect.height) })
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [image])

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(liveFrame, insets), [liveFrame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(liveFrame), [liveFrame])
  const outerPath = useMemo(() => frameToSvgPath(liveFrame), [liveFrame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const step = e.shiftKey ? 0.08 : 0.04
      setZoom((z) => clampZoom(z + (e.deltaY > 0 ? -step : step)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.id !== e.pointerId) return
      const rect = stageRef.current?.getBoundingClientRect()
      if (!rect) return

      if (drag.kind === 'pan') {
        setPan({
          x: Math.round(drag.panX + (e.clientX - drag.x)),
          y: Math.round(drag.panY + (e.clientY - drag.y)),
        })
        return
      }

      const point = toStage(e.clientX, e.clientY, rect)
      const next = setFrameCorner(frameRef.current, drag.key, point)
      frameRef.current = next
      setLiveFrame(next)
    }

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.id !== e.pointerId) return
      if (drag.kind === 'corner') {
        onFrameChangeRef.current(cloneFrame(frameRef.current))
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

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const rect = stageRef.current?.getBoundingClientRect()
    if (!rect) return

    const corner = nearestCorner(e.clientX, e.clientY, frameRef.current, rect)
    if (corner) {
      e.preventDefault()
      dragRef.current = { kind: 'corner', id: e.pointerId, key: corner }
      setActiveCorner(corner)
      return
    }

    dragRef.current = {
      kind: 'pan',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    }
  }

  function setInset(key: keyof BorderInsets, value: number) {
    onInsetsChange({ ...insets, [key]: clampInset(value) })
  }

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function resetFrame() {
    const next = normalizeFrame(DEFAULT_FRAME)
    frameRef.current = next
    setLiveFrame(next)
    onFrameChange(cloneFrame(next))
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>{title}</h2>
          <p>
            Molette = zoom global · glisser = déplacer la photo · tenir un coin jaune = loupe pour
            l’aligner précisément · curseurs = bordures.
          </p>
        </div>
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
              className={activeCorner ? 'pregrade-stage is-corner-drag' : 'pregrade-stage'}
              onPointerDown={onPointerDown}
            >
              <div
                className="pregrade-stage-art"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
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

              {CORNERS.map((key) => (
                <span
                  key={key}
                  className={
                    activeCorner === key
                      ? `pregrade-frame-handle pregrade-frame-handle-${key} is-active`
                      : `pregrade-frame-handle pregrade-frame-handle-${key}`
                  }
                  aria-hidden="true"
                  style={{
                    left: `${liveFrame[key].x * 100}%`,
                    top: `${liveFrame[key].y * 100}%`,
                  }}
                />
              ))}

              {activeCorner ? (
                <div
                  className={`pregrade-corner-loupe pregrade-corner-loupe-${activeCorner}`}
                  aria-hidden="true"
                >
                  <div
                    className="pregrade-corner-loupe-world"
                    style={{
                      width: stageSize.w,
                      height: stageSize.h,
                      transform: `translate(${LOUPE_SIZE / 2 - liveFrame[activeCorner].x * stageSize.w * LOUPE_ZOOM}px, ${LOUPE_SIZE / 2 - liveFrame[activeCorner].y * stageSize.h * LOUPE_ZOOM}px) scale(${LOUPE_ZOOM})`,
                    }}
                  >
                    <div
                      className="pregrade-stage-art"
                      style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
                    >
                      <img src={image} alt="" draggable={false} />
                    </div>
                  </div>
                  <span className="pregrade-corner-loupe-cross" />
                  <span className="pregrade-corner-loupe-label">
                    {CORNER_LABEL[activeCorner]} · {LOUPE_ZOOM}×
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="pregrade-center-controls">
            <div className="pregrade-ratio-card">
              <span className="stat-label">Mesure</span>
              <strong>{measure.label}</strong>
              <small>Sous-note proposée : {measure.suggestedGrade}/10</small>
              <div className="pregrade-inline-actions">
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => onGradeChange(measure.suggestedGrade)}
                >
                  Appliquer {measure.suggestedGrade}
                </button>
                <button type="button" className="btn ghost" onClick={resetView}>
                  Recentrer
                </button>
                <button type="button" className="btn ghost" onClick={resetFrame}>
                  Cadre initial
                </button>
              </div>
            </div>

            <div className="pregrade-borders-box">
              <span className="stat-label">Bordures de la carte</span>
              {(
                [
                  ['left', 'Gauche'],
                  ['right', 'Droite'],
                  ['top', 'Haut'],
                  ['bottom', 'Bas'],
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
            </div>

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

            <label className="pregrade-slider">
              <span>
                Zoom
                <em>{zoom.toFixed(2)}×</em>
              </span>
              <input
                type="range"
                min={ZOOM_MIN}
                max={ZOOM_MAX}
                step={0.01}
                value={zoom}
                onChange={(e) => setZoom(clampZoom(Number(e.target.value)))}
              />
            </label>

            {activeCorner ? (
              <p className="pregrade-center-tip">
                Coin {CORNER_LABEL[activeCorner]} : la loupe montre le détail — aligne la croix sur
                le coin exact de la carte.
              </p>
            ) : (
              <p className="pregrade-center-tip">
                Maintiens un coin du cadre jaune : une loupe apparaît pour le placer précisément.
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
