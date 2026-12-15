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
  /** Sans cadre de panneau ni long texte d’aide. */
  embedded?: boolean
  /** Masque les ratios / sous-note tant qu’il n’y a pas de photo. */
  showMeasures?: boolean
}

const ZOOM_MIN = 0.25
const ZOOM_MAX = 8
const CORNER_HIT_PX = 44
const LOUPE_ZOOM = 3.4
const LOUPE_SIZE = 168
const LOUPE_GAP_PX = 8
const CORNER_DRAG_SCALE = 1 / 3
const STAGE_PAD = 16

const CORNERS: FrameCornerKey[] = ['tl', 'tr', 'br', 'bl']

const CORNER_LABEL: Record<FrameCornerKey, string> = {
  tl: 'haut gauche',
  tr: 'haut droit',
  br: 'bas droit',
  bl: 'bas gauche',
}

/** Les deux coins voisins reliés par les bords du cadre jaune. */
const CORNER_NEIGHBORS: Record<FrameCornerKey, [FrameCornerKey, FrameCornerKey]> = {
  tl: ['tr', 'bl'],
  tr: ['tl', 'br'],
  br: ['tr', 'bl'],
  bl: ['tl', 'br'],
}

const HANDLE_ORIGIN: Record<FrameCornerKey, string> = {
  tl: 'top left',
  tr: 'top right',
  br: 'bottom right',
  bl: 'bottom left',
}

const HANDLE_TRANSLATE: Record<FrameCornerKey, string> = {
  tl: 'translate(0, 0)',
  tr: 'translate(-100%, 0)',
  br: 'translate(-100%, -100%)',
  bl: 'translate(0, -100%)',
}

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100))
}

function clamp01(value: number): number {
  return Math.min(0.98, Math.max(0.02, value))
}

/** Taille d’affichage de la photo (letterbox) dans la scène. */
function fitPhotoSize(
  stageW: number,
  stageH: number,
  naturalW: number,
  naturalH: number,
): { w: number; h: number } {
  const maxW = Math.max(1, stageW - STAGE_PAD)
  const maxH = Math.max(1, stageH - STAGE_PAD)
  if (!naturalW || !naturalH) return { w: maxW, h: maxH }
  const scale = Math.min(maxW / naturalW, maxH / naturalH)
  return {
    w: Math.max(1, naturalW * scale),
    h: Math.max(1, naturalH * scale),
  }
}

function cornerScreenFromPhoto(
  point: FramePoint,
  photoRect: DOMRect,
): { x: number; y: number } {
  return {
    x: photoRect.left + point.x * photoRect.width,
    y: photoRect.top + point.y * photoRect.height,
  }
}

function nearestCorner(
  clientX: number,
  clientY: number,
  frame: FrameCorners,
  photoRect: DOMRect,
): FrameCornerKey | null {
  let best: FrameCornerKey | null = null
  let bestDist = CORNER_HIT_PX
  for (const key of CORNERS) {
    const p = cornerScreenFromPhoto(frame[key], photoRect)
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
  | {
      kind: 'corner'
      id: number
      key: FrameCornerKey
      startClientX: number
      startClientY: number
      startPoint: FramePoint
    }

/** Direction unitaire en pixels photo (aspect réel). */
function edgeUnit(
  from: FramePoint,
  to: FramePoint,
  photoW: number,
  photoH: number,
): { x: number; y: number } {
  const dx = (to.x - from.x) * photoW
  const dy = (to.y - from.y) * photoH
  const len = Math.hypot(dx, dy) || 1
  return { x: dx / len, y: dy / len }
}

function loupeRay(
  ux: number,
  uy: number,
  outward: boolean,
): { x1: number; y1: number; x2: number; y2: number } {
  const cx = LOUPE_SIZE / 2
  const cy = LOUPE_SIZE / 2
  const sign = outward ? 1 : -1
  const reach = LOUPE_SIZE
  return {
    x1: cx + sign * ux * LOUPE_GAP_PX,
    y1: cy + sign * uy * LOUPE_GAP_PX,
    x2: cx + sign * ux * reach,
    y2: cy + sign * uy * reach,
  }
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
  embedded = false,
  showMeasures = true,
}: Props) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [liveFrame, setLiveFrame] = useState(() => normalizeFrame(frame))
  const [activeCorner, setActiveCorner] = useState<FrameCornerKey | null>(null)
  const [stageSize, setStageSize] = useState({ w: 1, h: 1 })
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 })
  const [helpOpen, setHelpOpen] = useState(false)

  const stageRef = useRef<HTMLDivElement>(null)
  const photoBoxRef = useRef<HTMLDivElement>(null)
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

  useEffect(() => {
    if (!image) {
      setNaturalSize({ w: 0, h: 0 })
      return
    }
    const img = new Image()
    img.onload = () => {
      setNaturalSize({
        w: img.naturalWidth || img.width,
        h: img.naturalHeight || img.height,
      })
    }
    img.src = image
  }, [image])

  const photoSize = useMemo(
    () => fitPhotoSize(stageSize.w, stageSize.h, naturalSize.w, naturalSize.h),
    [naturalSize.h, naturalSize.w, stageSize.h, stageSize.w],
  )

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(liveFrame, insets), [liveFrame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(liveFrame), [liveFrame])
  const outerPath = useMemo(() => frameToSvgPath(liveFrame), [liveFrame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  const loupeAngleLines = useMemo(() => {
    if (!activeCorner) return []
    const corner = liveFrame[activeCorner]
    const [n1, n2] = CORNER_NEIGHBORS[activeCorner]
    return [n1, n2].flatMap((neighborKey) => {
      const unit = edgeUnit(corner, liveFrame[neighborKey], photoSize.w, photoSize.h)
      const solid = loupeRay(unit.x, unit.y, true)
      const dashed = loupeRay(unit.x, unit.y, false)
      return [
        { key: `${neighborKey}-solid`, kind: 'solid' as const, ...solid },
        { key: `${neighborKey}-dash`, kind: 'dash' as const, ...dashed },
      ]
    })
  }, [activeCorner, liveFrame, photoSize.h, photoSize.w])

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

      if (drag.kind === 'pan') {
        setPan({
          x: Math.round(drag.panX + (e.clientX - drag.x)),
          y: Math.round(drag.panY + (e.clientY - drag.y)),
        })
        return
      }

      const photoRect = photoBoxRef.current?.getBoundingClientRect()
      if (!photoRect || photoRect.width <= 0 || photoRect.height <= 0) return

      // Delta écran × 1/3, converti en coords photo (photoRect inclut déjà le zoom).
      const dx = (e.clientX - drag.startClientX) * CORNER_DRAG_SCALE
      const dy = (e.clientY - drag.startClientY) * CORNER_DRAG_SCALE
      const point = {
        x: clamp01(drag.startPoint.x + dx / photoRect.width),
        y: clamp01(drag.startPoint.y + dy / photoRect.height),
      }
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
    const photoRect = photoBoxRef.current?.getBoundingClientRect()
    if (!photoRect) return

    const corner = nearestCorner(e.clientX, e.clientY, frameRef.current, photoRect)
    if (corner) {
      e.preventDefault()
      const startPoint = { ...frameRef.current[corner] }
      dragRef.current = {
        kind: 'corner',
        id: e.pointerId,
        key: corner,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPoint,
      }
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

  const invZoom = 1 / Math.max(0.01, zoom)

  const helpText =
    'Molette = zoom · glisser = déplacer la photo · tenir un coin jaune = loupe pour l’aligner · curseurs = bordures.'

  const head = embedded ? (
    <div className="pregrade-center-embedded-head">
      <h3>{title}</h3>
      <div className="pregrade-help-pop">
        <button
          type="button"
          className="pregrade-help-btn"
          aria-expanded={helpOpen}
          aria-label="Aide centrage"
          onClick={() => setHelpOpen((v) => !v)}
        >
          ?
        </button>
        {helpOpen ? (
          <div className="pregrade-help-bubble" role="dialog">
            <p>{helpText}</p>
            <p>
              {activeCorner
                ? `Coin ${CORNER_LABEL[activeCorner]} : aligne les traits jaunes sur les bords (trou central = pixel du coin).`
                : 'Maintiens un coin du cadre jaune : une loupe apparaît pour le placer précisément.'}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  ) : (
    <header className="pregrade-panel-head">
      <div>
        <h2>{title}</h2>
        <p>{helpText}</p>
      </div>
    </header>
  )

  const body = !image ? (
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
              style={{ ['--stage-zoom' as string]: String(zoom) }}
            >
              <div
                className="pregrade-stage-art"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              >
                <div
                  ref={photoBoxRef}
                  className="pregrade-photo-box"
                  style={{ width: photoSize.w, height: photoSize.h }}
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
                        transform: `${HANDLE_TRANSLATE[key]} scale(${invZoom})`,
                        transformOrigin: HANDLE_ORIGIN[key],
                      }}
                    />
                  ))}
                </div>
              </div>

              {activeCorner ? (
                <div
                  className={`pregrade-corner-loupe pregrade-corner-loupe-${activeCorner}`}
                  aria-hidden="true"
                >
                  <div
                    className="pregrade-corner-loupe-world"
                    style={{
                      width: photoSize.w,
                      height: photoSize.h,
                      transform: `translate(${LOUPE_SIZE / 2 - liveFrame[activeCorner].x * photoSize.w * LOUPE_ZOOM}px, ${LOUPE_SIZE / 2 - liveFrame[activeCorner].y * photoSize.h * LOUPE_ZOOM}px) scale(${LOUPE_ZOOM})`,
                    }}
                  >
                    <div className="pregrade-photo-box is-loupe" style={{ width: '100%', height: '100%' }}>
                      <img src={image} alt="" draggable={false} />
                    </div>
                  </div>
                  <svg
                    className="pregrade-corner-loupe-angle"
                    viewBox={`0 0 ${LOUPE_SIZE} ${LOUPE_SIZE}`}
                    width={LOUPE_SIZE}
                    height={LOUPE_SIZE}
                    aria-hidden="true"
                  >
                    {loupeAngleLines.map((line) => (
                      <g key={line.key}>
                        <line
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          className={
                            line.kind === 'solid'
                              ? 'pregrade-corner-loupe-edge-outline'
                              : 'pregrade-corner-loupe-edge-outline is-dash'
                          }
                        />
                        <line
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          className={
                            line.kind === 'solid'
                              ? 'pregrade-corner-loupe-edge'
                              : 'pregrade-corner-loupe-edge is-dash'
                          }
                        />
                      </g>
                    ))}
                  </svg>
                  <span className="pregrade-corner-loupe-label">
                    {CORNER_LABEL[activeCorner]} · {LOUPE_ZOOM}×
                  </span>
                </div>
              ) : null}
            </div>
          </div>

          <div className="pregrade-center-controls">
            {showMeasures ? (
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
            ) : (
              <div className="pregrade-inline-actions">
                <button type="button" className="btn ghost" onClick={resetView}>
                  Recentrer
                </button>
                <button type="button" className="btn ghost" onClick={resetFrame}>
                  Cadre initial
                </button>
              </div>
            )}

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

            {showMeasures ? (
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
            ) : null}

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

            {!embedded ? (
              activeCorner ? (
                <p className="pregrade-center-tip">
                  Coin {CORNER_LABEL[activeCorner]} : aligne les traits jaunes sur les bords de la
                  carte (trou central = pixel du coin).
                </p>
              ) : (
                <p className="pregrade-center-tip">
                  Maintiens un coin du cadre jaune : une loupe apparaît pour le placer précisément.
                </p>
              )
            ) : null}
          </div>
        </div>
  )

  if (embedded) {
    return (
      <div className="pregrade-center-embedded">
        {head}
        {body}
      </div>
    )
  }

  return (
    <section className="pregrade-panel">
      {head}
      {body}
    </section>
  )
}
