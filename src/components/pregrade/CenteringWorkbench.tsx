import { useMemo, useRef, useState, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react'
import { clampInset, measureCentering } from '../../utils/pregrade/centering'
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

export function CenteringWorkbench({
  side,
  title,
  image,
  insets,
  grade,
  onInsetsChange,
  onGradeChange,
}: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const dragRef = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null)

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])

  function onWheel(e: WheelEvent<HTMLDivElement>) {
    e.preventDefault()
    const delta = e.deltaY > 0 ? -0.08 : 0.08
    setZoom((z) => Math.min(4, Math.max(0.5, z + delta)))
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    dragRef.current = { x: e.clientX, y: e.clientY, panX: pan.x, panY: pan.y }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!dragRef.current) return
    const dx = e.clientX - dragRef.current.x
    const dy = e.clientY - dragRef.current.y
    setPan({ x: dragRef.current.panX + dx, y: dragRef.current.panY + dy })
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

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>{title}</h2>
        <p>
          Zoome (molette), déplace la photo, puis règle les 4 bordures pour coller au cadre imprimé.
          Le ratio et la sous-note se mettent à jour.
        </p>
      </header>

      {!image ? (
        <p className="pregrade-empty">Importe d’abord la photo {side === 'front' ? 'recto' : 'verso'}.</p>
      ) : (
        <div className="pregrade-center-layout">
          <div
            ref={stageRef}
            className="pregrade-stage"
            onWheel={onWheel}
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
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setZoom(1)
                    setPan({ x: 0, y: 0 })
                  }}
                >
                  Recentrer la vue
                </button>
              </div>
            </div>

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
                  <em>{Math.round(insets[key] * 100)}%</em>
                </span>
                <input
                  type="range"
                  min={1}
                  max={35}
                  step={0.5}
                  value={insets[key] * 100}
                  onChange={(e) => setInset(key, Number(e.target.value) / 100)}
                />
              </label>
            ))}

            <label className="pregrade-field">
              Sous-note centrage ({side === 'front' ? 'recto' : 'verso'})
              <select value={grade} onChange={(e) => onGradeChange(Number(e.target.value))}>
                {Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => (
                  <option key={n} value={n}>
                    {n}/10
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>
      )}
    </section>
  )
}
