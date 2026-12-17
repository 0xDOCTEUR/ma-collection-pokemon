import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { formatGrade, GRADE_STEPS } from '../../utils/pregrade/scoring'
import type { FrameCorners, FramePoint } from '../../utils/pregrade/types'
import {
  ZONE_DEFS,
  focusForZone,
  zonesForGroup,
  type ZoneDef,
  type ZoneFace,
  type ZoneGroup,
  type ZoneId,
  type ZoneScoreMap,
} from '../../utils/pregrade/zones'

interface Props {
  frontImage: string | null
  backImage: string | null
  frontFrame: FrameCorners
  backFrame: FrameCorners
  zones: ZoneScoreMap
  onZonesChange: (next: ZoneScoreMap) => void
  /** Sans en-tête de panneau (parcours étape). */
  embedded?: boolean
}

const GROUPS: Array<{ id: ZoneGroup; label: string }> = [
  { id: 'corners', label: 'Coins' },
  { id: 'edges', label: 'Tranches' },
  { id: 'surface', label: 'Surface' },
]

const FACES: Array<{ id: ZoneFace; label: string }> = [
  { id: 'front', label: 'Recto' },
  { id: 'back', label: 'Verso' },
]

/** Boutons de note rapide : un clic note la zone et passe à la suivante. */
const QUICK_GRADES = [
  { grade: 10, label: 'Parfait', tone: 'ok' },
  { grade: 9, label: 'Léger', tone: 'warn' },
  { grade: 8, label: 'Visible', tone: 'warn' },
  { grade: 7, label: 'Net', tone: 'bad' },
] as const

const ZOOM_MIN = 1.2
const ZOOM_MAX = 10

type ViewState = { zoom: number; focus: FramePoint }

function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100))
}

function clampFocus(p: FramePoint): FramePoint {
  return {
    x: Math.min(1, Math.max(0, p.x)),
    y: Math.min(1, Math.max(0, p.y)),
  }
}

/** Gros plan fiable via <img> (data URL OK) + object-position/origin. */
function ZoneCrop({
  image,
  focus,
  zoom,
  label,
  interactive,
  onFocusChange,
  onZoomChange,
}: {
  image: string
  focus: FramePoint
  zoom: number
  label: string
  interactive?: boolean
  onFocusChange?: (next: FramePoint) => void
  onZoomChange?: (next: number) => void
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<{
    id: number
    x: number
    y: number
    focus: FramePoint
  } | null>(null)

  const pos = `${focus.x * 100}% ${focus.y * 100}%`

  useEffect(() => {
    if (!interactive) return
    const el = rootRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const step = e.shiftKey ? 0.35 : 0.18
      onZoomChange?.(clampZoom(zoom + (e.deltaY > 0 ? -step : step)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [interactive, zoom, onZoomChange])

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!interactive || e.button !== 0) return
    e.preventDefault()
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      focus: { ...focus },
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.id !== e.pointerId || !rootRef.current) return
    const rect = rootRef.current.getBoundingClientRect()
    // Déplacer le focus dans le sens inverse du doigt (effet « loupe »).
    const dx = (e.clientX - drag.x) / rect.width / zoom
    const dy = (e.clientY - drag.y) / rect.height / zoom
    onFocusChange?.(
      clampFocus({
        x: drag.focus.x - dx,
        y: drag.focus.y - dy,
      }),
    )
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.id === e.pointerId) dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      ref={rootRef}
      className={interactive ? 'pregrade-zone-crop is-interactive' : 'pregrade-zone-crop'}
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <img
        src={image}
        alt={label}
        draggable={false}
        style={{
          objectPosition: pos,
          transform: `scale(${zoom})`,
          transformOrigin: pos,
        }}
      />
    </div>
  )
}

function defaultView(zone: ZoneDef, frame: FrameCorners): ViewState {
  return {
    zoom: zone.zoom,
    focus: focusForZone(zone, frame),
  }
}

export function InspectionStudio({
  frontImage,
  backImage,
  frontFrame,
  backFrame,
  zones,
  onZonesChange,
  embedded = false,
}: Props) {
  /** Parcours guidé : toutes les zones dans l'ordre (recto puis verso). */
  const sequence = useMemo(
    () =>
      ZONE_DEFS.filter((z) => (z.face === 'front' ? frontImage : backImage)).length
        ? ZONE_DEFS.filter((z) => (z.face === 'front' ? frontImage : backImage))
        : ZONE_DEFS,
    [frontImage, backImage],
  )
  const firstTodo = sequence.find((z) => !zones[z.id].inspected) ?? sequence[0]!
  const [group, setGroup] = useState<ZoneGroup>(firstTodo.group)
  const [face, setFace] = useState<ZoneFace>(firstTodo.face)
  const [activeId, setActiveId] = useState<ZoneId>(firstTodo.id)
  const [views, setViews] = useState<Partial<Record<ZoneId, ViewState>>>({})

  const groupZones = useMemo(() => zonesForGroup(group, face), [group, face])
  const active = ZONE_DEFS.find((z) => z.id === activeId) ?? groupZones[0]
  const activeScore = zones[active.id]
  const faceImage = face === 'back' ? backImage : frontImage
  const faceFrame = face === 'back' ? backFrame : frontFrame

  function viewFor(zone: ZoneDef): ViewState {
    return views[zone.id] ?? defaultView(zone, faceFrame)
  }

  function patchView(id: ZoneId, partial: Partial<ViewState>) {
    setViews((prev) => {
      const base = prev[id] ?? defaultView(ZONE_DEFS.find((z) => z.id === id)!, faceFrame)
      return { ...prev, [id]: { ...base, ...partial } }
    })
  }

  function patchZone(id: ZoneId, partial: Partial<ZoneScoreMap[ZoneId]>) {
    onZonesChange({
      ...zones,
      [id]: {
        ...zones[id],
        ...partial,
        inspected: partial.inspected ?? true,
      },
    })
  }

  function selectGroup(next: ZoneGroup) {
    setGroup(next)
    const first = zonesForGroup(next, face)[0]
    if (first) setActiveId(first.id)
  }

  function selectFace(next: ZoneFace) {
    setFace(next)
    const first = zonesForGroup(group, next)[0]
    if (first) setActiveId(first.id)
  }

  const focusRef = useRef<HTMLDivElement>(null)

  function goTo(zone: ZoneDef) {
    requestAnimationFrame(() =>
      focusRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
    setGroup(zone.group)
    setFace(zone.face)
    setActiveId(zone.id)
  }

  const seqIndex = Math.max(0, sequence.findIndex((z) => z.id === activeId))
  const doneCount = sequence.filter((z) => zones[z.id].inspected).length

  function step(delta: number) {
    const next = sequence[seqIndex + delta]
    if (next) goTo(next)
  }

  /** Note la zone puis passe directement à la suivante. */
  function gradeAndNext(grade: number) {
    patchZone(active.id, { grade })
    const next = sequence[seqIndex + 1]
    if (next) goTo(next)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function resetActiveView() {
    const fresh = defaultView(active, faceFrame)
    setViews((prev) => ({ ...prev, [active.id]: fresh }))
  }

  const activeView = viewFor(active)

  const content = (
      <div className={embedded ? 'pregrade-inspect is-embedded' : 'pregrade-inspect'}>
        <div className="pregrade-inspect-left">
          <div className="pregrade-inspect-tabs" role="tablist" aria-label="Zones">
            {GROUPS.map((row) => (
              <button
                key={row.id}
                type="button"
                role="tab"
                aria-selected={group === row.id}
                className={group === row.id ? 'is-on' : undefined}
                onClick={() => selectGroup(row.id)}
              >
                {row.label}
              </button>
            ))}
          </div>

          <div className="pregrade-inspect-faces" role="tablist" aria-label="Face">
            {FACES.map((row) => (
              <button
                key={row.id}
                type="button"
                role="tab"
                aria-selected={face === row.id}
                className={face === row.id ? 'is-on' : undefined}
                onClick={() => selectFace(row.id)}
              >
                {row.label}
                {!(row.id === 'front' ? frontImage : backImage) ? <em>manquant</em> : null}
              </button>
            ))}
          </div>

          {!faceImage ? (
            <p className="pregrade-empty">
              Importe d’abord la photo {face === 'front' ? 'recto' : 'verso'}.
            </p>
          ) : (
            <>
              <div
                className={
                  group === 'surface' ? 'pregrade-zone-grid is-surface' : 'pregrade-zone-grid'
                }
              >
                {groupZones.map((zone) => {
                  const view = viewFor(zone)
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      className={
                        activeId === zone.id ? 'pregrade-zone-thumb is-on' : 'pregrade-zone-thumb'
                      }
                      onClick={() => setActiveId(zone.id)}
                    >
                      <ZoneCrop
                        image={faceImage}
                        focus={view.focus}
                        zoom={Math.min(view.zoom, 5)}
                        label={zone.label}
                      />
                      <span>
                        {zone.shortLabel}
                        <em>
                          {zones[zone.id].inspected
                            ? formatGrade(zones[zone.id].grade)
                            : '—'}
                        </em>
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="pregrade-zone-focus" ref={focusRef}>
                <div className="pregrade-zone-focus-crop">
                  <ZoneCrop
                    image={faceImage}
                    focus={activeView.focus}
                    zoom={activeView.zoom}
                    label={active.label}
                    interactive
                    onFocusChange={(focus) => patchView(active.id, { focus })}
                    onZoomChange={(zoom) => patchView(active.id, { zoom })}
                  />
                  <p className="pregrade-zone-focus-hint">Glisser = déplacer · molette = zoom</p>
                </div>
                <div className="pregrade-zone-meta">
                  <div className="pregrade-seq">
                    <span>
                      Zone {seqIndex + 1}/{sequence.length} · {doneCount} notée
                      {doneCount > 1 ? 's' : ''}
                    </span>
                    <div className="pregrade-seq-bar">
                      <i style={{ width: `${(doneCount / sequence.length) * 100}%` }} />
                    </div>
                  </div>
                  <strong>{active.label}</strong>

                  <div className="pregrade-quick" role="group" aria-label="Note rapide">
                    <span>Note et passe à la suivante</span>
                    <div>
                      {QUICK_GRADES.map((q) => (
                        <button
                          key={q.grade}
                          type="button"
                          className={
                            activeScore.inspected && activeScore.grade === q.grade
                              ? `pregrade-quick-b is-${q.tone} is-on`
                              : `pregrade-quick-b is-${q.tone}`
                          }
                          onClick={() => gradeAndNext(q.grade)}
                        >
                          <b>{formatGrade(q.grade)}</b>
                          <small>{q.label}</small>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pregrade-seq-nav">
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={seqIndex === 0}
                      onClick={() => step(-1)}
                    >
                      ← Précédente
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={seqIndex >= sequence.length - 1}
                      onClick={() => step(1)}
                    >
                      Suivante →
                    </button>
                  </div>

                  <label className="pregrade-slider">
                    <span>
                      Zoom
                      <em>{activeView.zoom.toFixed(2)}×</em>
                    </span>
                    <input
                      type="range"
                      min={ZOOM_MIN}
                      max={ZOOM_MAX}
                      step={0.05}
                      value={activeView.zoom}
                      onChange={(e) =>
                        patchView(active.id, { zoom: clampZoom(Number(e.target.value)) })
                      }
                    />
                  </label>

                  <div className="pregrade-inline-actions">
                    <button type="button" className="btn ghost" onClick={resetActiveView}>
                      Recadrer
                    </button>
                  </div>

                  <label className="pregrade-field">
                    Autre note
                    <select
                      value={activeScore.grade}
                      onChange={(e) => patchZone(active.id, { grade: Number(e.target.value) })}
                    >
                      {GRADE_STEPS.map((n) => (
                        <option key={n} value={n}>
                          {formatGrade(n)}/10
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="pregrade-field">
                    Observation
                    <textarea
                      rows={3}
                      value={activeScore.note}
                      onChange={(e) => patchZone(active.id, { note: e.target.value })}
                      placeholder="Ex. micro-blanchiment sur la pointe…"
                    />
                  </label>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
  )

  if (embedded) return content

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>Inspection coins / tranches / surface</h2>
          <p>
            Clique un coin, puis zoome (molette ou curseur) et glisse pour cadrer. Tu dois clairement
            voir le coin de la carte.
          </p>
        </div>
      </header>
      {content}
    </section>
  )
}
