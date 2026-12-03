import { useMemo, useState } from 'react'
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

  const groupZones = useMemo(() => zonesForGroup(group, face), [group, face])
  const active = ZONE_DEFS.find((z) => z.id === activeId) ?? groupZones[0]
  const activeScore = zones[active.id]
  const faceImage = face === 'back' ? backImage : frontImage
  const faceFrame = face === 'back' ? backFrame : frontFrame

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
                        zoom={zone.zoom}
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
                <ZoneCrop
                  image={faceImage}
                  focus={focusForZone(active, faceFrame)}
                  zoom={active.zoom * 1.25}
                  label={active.label}
                />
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
                    Astuce : un bon cadre en étape 3 améliore ces gros plans.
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
