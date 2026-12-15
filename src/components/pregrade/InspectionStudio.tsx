import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  buildVerdictText,
  formatGrade,
  GRADE_STEPS,
  potentialGrade,
  riskForGrade,
  riskLabel,
} from '../../utils/pregrade/scoring'
import type {
  CenteringMeasure,
  CriterionScore,
  FrameCorners,
  FramePoint,
} from '../../utils/pregrade/types'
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
  centering: number
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
  frontMeasure: CenteringMeasure
  backMeasure: CenteringMeasure
  cardName: string
  estimatedGrade: number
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
  centering,
  corners,
  edges,
  surface,
  frontMeasure,
  backMeasure,
  cardName,
  estimatedGrade,
}: Props) {
  const [group, setGroup] = useState<ZoneGroup>('corners')
  const [face, setFace] = useState<ZoneFace>('front')
  const [activeId, setActiveId] = useState<ZoneId>('front-corner-tl')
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

  const potential = potentialGrade({
    estimated: estimatedGrade,
    front: frontMeasure,
    back: backMeasure,
    corners: corners.grade,
    edges: edges.grade,
    surface: surface.grade,
  })
  const risk = riskForGrade(estimatedGrade)
  const verdict = buildVerdictText({
    identityName: cardName,
    estimated: estimatedGrade,
    potential,
    front: frontMeasure,
    back: backMeasure,
    corners,
    edges,
    surface,
  })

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

  function resetActiveView() {
    const fresh = defaultView(active, faceFrame)
    setViews((prev) => ({ ...prev, [active.id]: fresh }))
  }

  const activeView = viewFor(active)

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>4. Inspection coins / tranches / surface</h2>
          <p>
            Clique un coin, puis zoome (molette ou curseur) et glisse pour cadrer. Tu dois clairement
            voir le coin de la carte.
          </p>
        </div>
      </header>

      <div className="pregrade-inspect">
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

              <div className="pregrade-zone-focus">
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
                  <strong>{active.label}</strong>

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
                    Note de la zone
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

        <aside className={`pregrade-report risk-${risk}`}>
          <p className="stat-label">Compte rendu live</p>
          <h3>
            PSA {formatGrade(estimatedGrade)}
            {potential ? (
              <span className="pregrade-report-pot"> · potentiel {formatGrade(potential)}</span>
            ) : null}
          </h3>
          <p className="pregrade-report-risk">{riskLabel(risk)}</p>

          <table className="pregrade-report-table">
            <tbody>
              <tr>
                <th>Centrage</th>
                <td>
                  {formatGrade(centering)}/10
                  <small>
                    Recto {frontMeasure.label}
                    <br />
                    Verso {backMeasure.label}
                  </small>
                </td>
              </tr>
              <tr>
                <th>Coins</th>
                <td>
                  {formatGrade(corners.grade)}/10
                  {corners.note ? <small>{corners.note}</small> : null}
                </td>
              </tr>
              <tr>
                <th>Tranches</th>
                <td>
                  {formatGrade(edges.grade)}/10
                  {edges.note ? <small>{edges.note}</small> : null}
                </td>
              </tr>
              <tr>
                <th>Surface</th>
                <td>
                  {formatGrade(surface.grade)}/10
                  {surface.note ? <small>{surface.note}</small> : null}
                </td>
              </tr>
              <tr>
                <th>Formule</th>
                <td>
                  <small>
                    Note = minimum des 5 critères (centrage R/V, coins, bords, surface)
                  </small>
                </td>
              </tr>
            </tbody>
          </table>

          <div className="pregrade-report-verdict">
            <span className="stat-label">Synthèse</span>
            <p>{verdict}</p>
          </div>
        </aside>
      </div>
    </section>
  )
}
