import { useEffect, useMemo, useRef, useState } from 'react'
import {
  buildVerdictText,
  formatGrade,
  GRADE_STEPS,
  potentialGrade,
  psaEstimatedGrade,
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

function ZoneCrop({
  image,
  focus,
  zoom,
  label,
}: {
  image: string
  focus: FramePoint
  zoom: number
  label: string
}) {
  // background-position en % place le point focus dans la tuile (avec size > 100%).
  const size = Math.max(120, zoom * 100)
  return (
    <div
      className="pregrade-zone-crop"
      title={label}
      role="img"
      aria-label={label}
      style={{
        backgroundImage: `url(${image})`,
        backgroundRepeat: 'no-repeat',
        backgroundSize: `${size}%`,
        backgroundPosition: `${focus.x * 100}% ${focus.y * 100}%`,
      }}
    />
  )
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
  /** Multiplicateur de zoom sur les gros plans (1 = normal, 4 = très serré). */
  const [inspectZoom, setInspectZoom] = useState(1.6)
  const focusCropRef = useRef<HTMLDivElement>(null)

  const groupZones = useMemo(() => zonesForGroup(group, face), [group, face])
  const active = ZONE_DEFS.find((z) => z.id === activeId) ?? groupZones[0]
  const activeScore = zones[active.id]
  const faceImage = face === 'back' ? backImage : frontImage
  const faceFrame = face === 'back' ? backFrame : frontFrame
  const thumbZoom = (base: number) => base * Math.min(inspectZoom, 2.4)
  const focusZoom = active.zoom * inspectZoom

  useEffect(() => {
    const el = focusCropRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const step = e.shiftKey ? 0.25 : 0.12
      setInspectZoom((z) => Math.min(5, Math.max(1, Math.round((z + (e.deltaY > 0 ? -step : step)) * 100) / 100)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [faceImage, activeId])

  const potential = potentialGrade(
    [centering, corners.grade, edges.grade, surface.grade],
    estimatedGrade,
  )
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
      [id]: { ...zones[id], ...partial },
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

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>4. Inspection coins / tranches / surface</h2>
          <p>
            Gros plans selon le cadre de centrage. Clique une zone, note-la, le compte rendu se met
            à jour.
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
              <label className="pregrade-slider pregrade-inspect-zoom">
                <span>
                  Zoom inspection
                  <em>{inspectZoom.toFixed(2)}×</em>
                </span>
                <input
                  type="range"
                  min={1}
                  max={5}
                  step={0.05}
                  value={inspectZoom}
                  onChange={(e) => setInspectZoom(Number(e.target.value))}
                />
              </label>

              <div className={group === 'surface' ? 'pregrade-zone-grid is-surface' : 'pregrade-zone-grid'}>
                {groupZones.map((zone) => {
                  const focus = focusForZone(zone, faceFrame)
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
                        focus={focus}
                        zoom={thumbZoom(zone.zoom)}
                        label={zone.label}
                      />
                      <span>
                        {zone.shortLabel}
                        <em>{formatGrade(zones[zone.id].grade)}</em>
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="pregrade-zone-focus">
                <div ref={focusCropRef} className="pregrade-zone-focus-crop">
                  <ZoneCrop
                    image={faceImage}
                    focus={focusForZone(active, faceFrame)}
                    zoom={focusZoom}
                    label={active.label}
                  />
                  <p className="pregrade-zone-focus-hint">Molette ici = zoom</p>
                </div>
                <div className="pregrade-zone-meta">
                  <strong>{active.label}</strong>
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
                  <p className="pregrade-center-tip">
                    Monte le zoom pour bien voir le coin. Un bon cadre en étape 3 aide aussi.
                  </p>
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
                    PSA ≈ 60 % mini + 40 % moyenne ={' '}
                    {formatGrade(
                      psaEstimatedGrade([
                        centering,
                        corners.grade,
                        edges.grade,
                        surface.grade,
                      ]),
                    )}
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
