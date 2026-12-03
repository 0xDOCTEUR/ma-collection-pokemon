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
import type { CenteringMeasure, CriterionScore } from '../../utils/pregrade/types'
import {
  ZONE_DEFS,
  type ZoneGroup,
  type ZoneId,
  type ZoneScoreMap,
} from '../../utils/pregrade/zones'

interface Props {
  frontImage: string | null
  backImage: string | null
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

function ZoneCrop({
  image,
  position,
  origin,
  scale,
  label,
}: {
  image: string
  position: string
  origin: string
  scale: number
  label: string
}) {
  return (
    <div className="pregrade-zone-crop" title={label}>
      <img
        src={image}
        alt={label}
        style={{
          objectPosition: position,
          transform: `scale(${scale})`,
          transformOrigin: origin,
        }}
      />
    </div>
  )
}

export function InspectionStudio({
  frontImage,
  backImage,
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
  const [activeId, setActiveId] = useState<ZoneId>('corner-tl')

  const groupZones = useMemo(
    () => ZONE_DEFS.filter((z) => z.group === group),
    [group],
  )

  const active = ZONE_DEFS.find((z) => z.id === activeId) ?? groupZones[0]
  const activeScore = zones[active.id]
  const preferredImage =
    active.preferredSide === 'back' ? backImage || frontImage : frontImage || backImage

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
    const first = ZONE_DEFS.find((z) => z.group === next)
    if (first) setActiveId(first.id)
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>4. Inspection & compte rendu</h2>
        <p>
          À gauche : gros plans indépendants (coins, tranches, surface). À droite : le compte rendu
          se met à jour tout seul selon tes notes et le centrage mesuré.
        </p>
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

          {!preferredImage ? (
            <p className="pregrade-empty">Importe le recto et le verso pour inspecter les zones.</p>
          ) : (
            <>
              <div className="pregrade-zone-grid">
                {groupZones.map((zone) => {
                  const img =
                    zone.preferredSide === 'back'
                      ? backImage || frontImage
                      : frontImage || backImage
                  if (!img) return null
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      className={
                        activeId === zone.id
                          ? 'pregrade-zone-thumb is-on'
                          : 'pregrade-zone-thumb'
                      }
                      onClick={() => setActiveId(zone.id)}
                    >
                      <ZoneCrop
                        image={img}
                        position={zone.position}
                        origin={zone.origin}
                        scale={zone.scale}
                        label={zone.label}
                      />
                      <span>
                        {zone.label}
                        <em>{formatGrade(zones[zone.id].grade)}</em>
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="pregrade-zone-focus">
                <ZoneCrop
                  image={preferredImage}
                  position={active.position}
                  origin={active.origin}
                  scale={active.scale * 1.15}
                  label={active.label}
                />
                <div className="pregrade-zone-meta">
                  <strong>{active.label}</strong>
                  <label className="pregrade-field">
                    Note de la zone
                    <select
                      value={activeScore.grade}
                      onChange={(e) =>
                        patchZone(active.id, { grade: Number(e.target.value) })
                      }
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
              <span className="pregrade-report-pot">
                {' '}
                · potentiel {formatGrade(potential)}
              </span>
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
                    PSA ≈ 60 % mini + 40 % moyenne (plafonné) ={' '}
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
