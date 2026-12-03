import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { clampInset, measureCentering } from '../../utils/pregrade/centering'
import { formatGrade, GRADE_STEPS } from '../../utils/pregrade/scoring'
import type { BorderInsets, PreGradeSide } from '../../utils/pregrade/types'

interface Props {
  side: PreGradeSide
  title: string
  image: string | null
  insets: BorderInsets
  grade: number
  onInsetsChange: (next: BorderInsets) => void
  onGradeChange: (grade: number) => void
}

const ZOOM_MIN = 0.2
const ZOOM_MAX = 12
/** Pas très fin (centième de zoom). */
const ZOOM_FINE = 0.005
const ZOOM_COARSE = 0.05
const PAN_FINE = 1
const PAN_COARSE = 5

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

export function CenteringWorkbench({
  side,
  title,
  image,
  insets,
  grade,
  onInsetsChange,
  onGradeChange,
}: Props) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const stageRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    x: number
    y: number
    panX: number
    panY: number
    fine: boolean
  } | null>(null)

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])

  function bumpZoom(delta: number) {
    setZoom((z) => clampZoom(z + delta))
  }

  // Listener non-passif : empêche le scroll de la page pendant le zoom molette.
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

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    dragRef.current = {
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
      fine: e.altKey || e.shiftKey,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return
    const scale = dragRef.current.fine || e.altKey || e.shiftKey ? 0.2 : 1
    const dx = (e.clientX - dragRef.current.x) * scale
    const dy = (e.clientY - dragRef.current.y) * scale
    setPan({
      x: Math.round(dragRef.current.panX + dx),
      y: Math.round(dragRef.current.panY + dy),
    })
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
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

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>{title}</h2>
        <p>
          La carte reste visible à gauche pendant que tu règles les bordures à droite. Molette =
          zoom (Alt = très fin), glisser = déplacer.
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
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
          >
            <div
              className="pregrade-stage-art"
              style={{
                transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
              }}
            >
              <img src={image} alt="" draggable={false} />
            </div>
            <div className="pregrade-stage-frame" aria-hidden="true">
              <div
                className="pregrade-stage-inset"
                style={{
                  left: `${insets.left * 100}%`,
                  right: `${insets.right * 100}%`,
                  top: `${insets.top * 100}%`,
                  bottom: `${insets.bottom * 100}%`,
                }}
              />
              <span className="pregrade-guide pregrade-guide-l" />
              <span className="pregrade-guide pregrade-guide-r" />
              <span className="pregrade-guide pregrade-guide-t" />
              <span className="pregrade-guide pregrade-guide-b" />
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
