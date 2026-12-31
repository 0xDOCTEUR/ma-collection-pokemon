import { useEffect, useMemo, useState } from 'react'
import { euroValue } from '../api/pokemon'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import { sharpness, type LooseConditionId } from '../utils/cardScan'
import { autoGradeFace } from '../utils/pregrade/autoGrade'
import { detectCentering } from '../utils/pregrade/autoDetect'
import { formatRatio, innerFrameCorners, measureCentering } from '../utils/pregrade/centering'
import type { BorderInsets, CenteringMeasure, FrameCorners } from '../utils/pregrade/types'
import { ZONE_DEFS } from '../utils/pregrade/zones'
import { USD_TO_EUR } from '../utils/psaHunt'
import type { ScanTarget } from '../utils/scanTargets'
import { GRADES, GradeGuidePanel } from './GradeGuide'

export type ScanWant = 'price' | 'report'

/** État (prix) ↔ note du guide : le guide aide à choisir l'état. */
const COND_TO_GRADE: Record<string, string> = { mint: '9', nm: '8', ex: '6', gd: '5', lp: '4', pl: '3', po: '1' }
function gradeToCond(id: string): LooseConditionId {
  if (id === '10+' || id === '10' || id === '9') return 'mint' as LooseConditionId
  if (id === '8' || id === '7') return 'nm' as LooseConditionId
  if (id === '6') return 'ex' as LooseConditionId
  if (id === '5') return 'gd' as LooseConditionId
  if (id === '4') return 'lp' as LooseConditionId
  if (id === '3' || id === '2') return 'pl' as LooseConditionId
  return 'po' as LooseConditionId
}

/** Prix Near Mint de référence de la carte (Cardmarket, sinon prix brut converti). */
export function nearMintEur(target: ScanTarget): number | null {
  if (target.collectionCard) {
    const v = euroValue(target.collectionCard, 'normal') || euroValue(target.collectionCard, 'reverse')
    if (v > 0) return v
  }
  if (target.hunt?.rawUsd) return target.hunt.rawUsd * USD_TO_EUR
  return null
}

interface Quality {
  sharp: number
  glare: number
  verdict: 'ok' | 'meh' | 'bad'
  reasons: string[]
}

async function photoQuality(url: string): Promise<Quality> {
  const img = new Image()
  await new Promise<void>((res, rej) => {
    img.onload = () => res()
    img.onerror = () => rej(new Error('image'))
    img.src = url
  })
  const c = document.createElement('canvas')
  const scale = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
  c.width = Math.round(img.naturalWidth * scale)
  c.height = Math.round(img.naturalHeight * scale)
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, c.width, c.height)
  const sharp = sharpness(c)
  // Reflet : pixels « brûlés » (blanc pur) au centre de la carte.
  const d = ctx.getImageData(Math.round(c.width * 0.1), Math.round(c.height * 0.1), Math.round(c.width * 0.8), Math.round(c.height * 0.8)).data
  let burnt = 0
  for (let i = 0; i < d.length; i += 4) if (d[i]! >= 252 && d[i + 1]! >= 252 && d[i + 2]! >= 252) burnt += 1
  const glare = burnt / (d.length / 4)
  const reasons: string[] = []
  if (sharp < 150) reasons.push('photo floue (la carte ou le téléphone a bougé, ou l’objectif est sale)')
  else if (sharp < 330) reasons.push('netteté moyenne')
  if (glare > 0.03) reasons.push('reflet qui cache une partie de la carte')
  if (img.naturalWidth < 500) reasons.push('carte trop petite sur la photo (rapproche-toi)')
  const verdict: Quality['verdict'] =
    sharp < 150 || glare > 0.06 || img.naturalWidth < 400 ? 'bad' : reasons.length ? 'meh' : 'ok'
  return { sharp, glare, verdict, reasons }
}

interface Analysis {
  quality: Quality
  centering: CenteringMeasure | null
  centeringTrust: number
  defects: Array<{ label: string; note: string; grade: number; trust: number }>
  suggested: LooseConditionId
  suggestedTrust: number
  /** Note équivalente du guide (id : '9', '8'…), déduite du centrage et des défauts. */
  grade: string
  why: string[]
  /** Repères à dessiner sur la photo : cadre de la carte, bordures mesurées, défauts proposés. */
  frame: FrameCorners | null
  insets: BorderInsets | null
  spots: Array<{ x: number; y: number; r: number }>
}

/** Analyse indicative d'une photo de carte : netteté, centrage, défauts, note équivalente. */
export async function analyzePhoto(photo: string, face: 'front' | 'back' = 'front'): Promise<Analysis> {
  const quality = await photoQuality(photo)
  const det = await detectCentering(photo, null, face)
  const qualityPenalty = quality.verdict === 'bad' ? 30 : quality.verdict === 'meh' ? 12 : 0
  const centering = det.insets ? measureCentering(det.insets, face) : null
  // Fiabilité : contour sûr + photo nette. Une photo prise à la main reste ±3 points.
  const centeringTrust = centering ? Math.max(20, (det.confident === false ? 50 : 75) - qualityPenalty) : 0
  const auto = await autoGradeFace(photo, det.frame, face)
  const spots = Object.values(auto.zones).flatMap((z) =>
    z && z.inspected && z.grade < 10 ? (z.marks ?? []).map((m) => ({ x: m.x, y: m.y, r: m.r ?? 0.04 })) : [],
  )
  const defects = Object.entries(auto.zones)
    .filter(([, z]) => z && z.inspected && z.grade < 10)
    .map(([id, z]) => {
      const def = ZONE_DEFS.find((d) => d.id === id)
      return {
        label: def?.label.replace(/^Recto\s*·\s*/i, '') ?? id,
        note: (z!.note || '').replace(/^Auto\s*:\s*/i, '').replace(/,?\s*à confirmer à la loupe/i, ''),
        grade: z!.grade,
        trust: Math.max(15, (det.confident === false ? 40 : 60) - qualityPenalty),
      }
    })
    .sort((a, b) => a.grade - b.grade)
  // Note équivalente : une photo ne prouve jamais un 10 (micro-défauts invisibles), donc 9
  // au mieux ; puis le centrage et chaque défaut repéré la plafonnent, comme dans le guide.
  const why: string[] = []
  let g = 9
  if (centering && centering.suggestedGrade < g) {
    g = centering.suggestedGrade
    why.push(`centrage ${formatRatio(centering.lr)} · ${formatRatio(centering.tb)} → ${g} max`)
  }
  for (const d of defects) {
    const cap = Math.floor(d.grade)
    if (cap < g) {
      g = cap
      why.push(`${d.label.toLowerCase()} → ${cap} max`)
    }
  }
  if (defects.length >= 3 && g > 7) {
    g = 7
    why.push(`${defects.length} défauts repérés → 7 max`)
  }
  if (!why.length) why.push('aucun défaut visible, centrage correct (un 10 ne se vérifie pas sur photo)')
  g = Math.max(1, Math.min(9, g))
  const grade = String(g)
  const suggested = gradeToCond(grade)
  const suggestedTrust = Math.max(15, 55 - qualityPenalty - (det.confident === false ? 15 : 0))
  return { quality, centering, centeringTrust, defects, suggested, suggestedTrust, grade, why, frame: det.frame, insets: det.insets, spots }
}

export function ScanReport({
  want,
  onWant,
  target,
  photo,
  conditionId,
  onCondition,
  onRetake,
  onStudio,
}: {
  want: ScanWant
  onWant: (w: ScanWant) => void
  target: ScanTarget
  photo: string | null
  conditionId: LooseConditionId
  onCondition: (id: LooseConditionId) => void
  onRetake: () => void
  /** Si fourni : pas de mini rapport ici, on renvoie vers le Studio photo pour un vrai pré-grade. */
  onStudio?: () => void
}) {
  const [analysis, setAnalysis] = useState<Analysis | null>(null)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (want !== 'report' || !photo) return
    let cancelled = false
    setBusy(true)
    setAnalysis(null)
    void (async () => {
      try {
        const full = await analyzePhoto(photo)
        const { suggested } = full
        if (!cancelled) {
          setAnalysis(full)
          // Présélection : l'état et la note du guide conseillés, l'utilisateur garde la main.
          setGuideIdx(Math.max(0, GRADES.findIndex((x) => x.id === full.grade)))
          onCondition(suggested)
        }
      } catch {
        if (!cancelled) setAnalysis(null)
      } finally {
        if (!cancelled) setBusy(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [want, photo])

  const nm = useMemo(() => nearMintEur(target), [target])
  const cond = LOOSE_CONDITIONS.find((c) => c.id === conditionId) ?? LOOSE_CONDITIONS[1]
  const est = nm != null ? Math.round(nm * cond.ratio * 100) / 100 : null
  const mapped = Math.max(0, GRADES.findIndex((g) => g.id === (COND_TO_GRADE[conditionId] ?? '8')))
  // Le guide se parcourt note par note ; il ne se recale que si l'état choisi ne correspond plus.
  const [guideIdx, setGuideIdx] = useState(mapped)
  useEffect(() => {
    setGuideIdx((i) => (gradeToCond(GRADES[i]?.id ?? '8') === conditionId ? i : mapped))
  }, [conditionId, mapped])

  return (
    <div className="scan-report">
      {onStudio ? (
        <button type="button" className="scan-to-studio" onClick={onStudio}>
          <b>📸 Connaître l’état réel de ta carte ?</b>
          <small>Une photo rapide ne suffit pas : fais un pré-grade avec le Studio photo (recto + verso guidés).</small>
        </button>
      ) : (
      <div className="scan-want" role="radiogroup" aria-label="Ce que tu veux">
        <button type="button" role="radio" aria-checked={want === 'price'} className={want === 'price' ? 'is-on' : undefined} onClick={() => onWant('price')}>
          <b>💶 Juste le prix</b>
          <small>Tu choisis l’état, on affiche le prix</small>
        </button>
        <button type="button" role="radio" aria-checked={want === 'report'} className={want === 'report' ? 'is-on' : undefined} onClick={() => onWant('report')}>
          <b>📋 Mini rapport + prix</b>
          <small>Netteté, centrage, défauts repérés</small>
        </button>
      </div>
      )}

      {want === 'report' ? (
        <div className="scan-mini">
          {busy || !analysis ? (
            <p className="muted">{busy ? 'Analyse de la photo…' : 'Analyse impossible sur cette photo.'}</p>
          ) : (
            <>
              <div className={`scan-q is-${analysis.quality.verdict}`}>
                <strong>
                  {analysis.quality.verdict === 'ok'
                    ? '✓ Photo nette : analyse possible'
                    : analysis.quality.verdict === 'meh'
                      ? 'Photo correcte, analyse moins sûre'
                      : '✕ Photo pas assez bonne pour juger l’état'}
                </strong>
                {analysis.quality.reasons.length ? <span>{analysis.quality.reasons.join(' · ')}</span> : null}
                {analysis.quality.verdict !== 'ok' ? (
                  <button type="button" className="btn ghost" onClick={onRetake}>
                    ↺ Reprendre une photo
                  </button>
                ) : null}
              </div>

              <div className="scan-mini-grid">
                <div className="scan-mini-tile">
                  <span className="scan-mini-k">Centrage</span>
                  {analysis.centering ? (
                    <>
                      <strong>
                        {formatRatio(analysis.centering.lr)} · {formatRatio(analysis.centering.tb)}
                      </strong>
                      <small>
                        gauche/droite · haut/bas → pas mieux que {analysis.centering.suggestedGrade}/10
                      </small>
                    </>
                  ) : (
                    <strong>Non mesuré</strong>
                  )}
                  <em className="scan-trust">Fiabilité ~{analysis.centeringTrust} %</em>
                </div>
                <div className="scan-mini-tile">
                  <span className="scan-mini-k">Défauts repérés</span>
                  {analysis.defects.length ? (
                    <ul>
                      {analysis.defects.slice(0, 4).map((d) => (
                        <li key={d.label}>
                          <b>{d.label}</b> {d.note ? `— ${d.note}` : ''} <em className="scan-trust">~{d.trust} %</em>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <strong>Rien de visible sur la photo</strong>
                  )}
                  <small>Rayures fines et petites bosses ne se voient pas sur une photo : vérifie sous une lampe.</small>
                </div>
              </div>
              <div className="scan-mini-sugg">
                <div>
                  Note équivalente conseillée :{' '}
                  <b>
                    {analysis.grade} · {GRADES.find((x) => x.id === analysis.grade)?.name}
                  </b>{' '}
                  → état <b>{LOOSE_CONDITIONS.find((c) => c.id === analysis.suggested)?.label}</b>{' '}
                  <em className="scan-trust">fiabilité ~{analysis.suggestedTrust} %</em>
                </div>
                <small>Pourquoi : {analysis.why.join(' · ')}. Présélectionné ci-dessous, à toi de confirmer ou changer avec le guide.</small>
                {conditionId !== analysis.suggested ? (
                  <button
                    type="button"
                    className="pregrade-link-btn"
                    onClick={() => {
                      setGuideIdx(Math.max(0, GRADES.findIndex((x) => x.id === analysis.grade)))
                      onCondition(analysis.suggested)
                    }}
                  >
                    Revenir au conseil
                  </button>
                ) : null}
              </div>
            </>
          )}
        </div>
      ) : null}

      <div className="scan-cond-pick">
        <div>
          <p className="stat-label">État de ta carte</p>
          <div className="scan-condition-list">
            {LOOSE_CONDITIONS.map((c) => (
              <button
                key={c.id}
                type="button"
                className={conditionId === c.id ? 'chip active-owned' : 'chip'}
                title={c.hint}
                onClick={() => onCondition(c.id as LooseConditionId)}
              >
                {c.label}
              </button>
            ))}
          </div>
          <p className="muted scan-cond-hint">{cond.hint}</p>
          {est != null ? (
            <p className="scan-est">
              Prix estimé en {cond.label} : <b>≈ {est.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €</b>
              {nm != null && cond.id !== 'nm' ? (
                <small> (Near Mint ≈ {nm.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €)</small>
              ) : null}
            </p>
          ) : null}
        </div>
        <details className="scan-guide" open>
          <summary>Guide des états (aide au choix)</summary>
          <GradeGuidePanel
            idx={guideIdx}
            setIdx={(i) => {
              setGuideIdx(i)
              onCondition(gradeToCond(GRADES[i]?.id ?? '8'))
            }}
            compact
          />
        </details>
      </div>
    </div>
  )
}

/** Analyse automatique d'une photo (Studio libre) : netteté, centrage, défauts, note équivalente. */
export function PhotoAnalysis({ photo, face }: { photo: string; face: 'front' | 'back' }) {
  const [a, setA] = useState<Analysis | null>(null)
  const [state, setState] = useState<'busy' | 'done' | 'fail'>('busy')
  const [gIdx, setGIdx] = useState(0)
  useEffect(() => {
    let cancelled = false
    setState('busy')
    setA(null)
    analyzePhoto(photo, face)
      .then((r) => {
        if (!cancelled) {
          setA(r)
          setGIdx(Math.max(0, GRADES.findIndex((x) => x.id === r.grade)))
          setState('done')
        }
      })
      .catch(() => {
        if (!cancelled) setState('fail')
      })
    return () => {
      cancelled = true
    }
  }, [photo, face])
  if (state !== 'done' || !a)
    return <p className="muted ps-ana-msg">{state === 'busy' ? 'Analyse de la photo…' : 'Analyse impossible sur cette photo.'}</p>
  const g = GRADES.find((x) => x.id === a.grade)
  return (
    <div className="scan-mini ps-analysis">
      <div className={`scan-q is-${a.quality.verdict}`}>
        <strong>
          {a.quality.verdict === 'ok'
            ? '✓ Photo nette : analyse possible'
            : a.quality.verdict === 'meh'
              ? 'Photo correcte, analyse moins sûre'
              : '✕ Photo pas assez bonne pour juger l’état'}
        </strong>
        {a.quality.reasons.length ? <span>{a.quality.reasons.join(' · ')}</span> : null}
      </div>
      <div className="scan-mini-grid">
        <div className="scan-mini-tile">
          <span className="scan-mini-k">Centrage {face === 'front' ? 'recto' : 'verso'}</span>
          {a.centering ? (
            <>
              <strong>
                {formatRatio(a.centering.lr)} · {formatRatio(a.centering.tb)}
              </strong>
              <small>gauche/droite · haut/bas → pas mieux que {a.centering.suggestedGrade}/10</small>
            </>
          ) : (
            <strong>Non mesuré</strong>
          )}
          <em className="scan-trust">Fiabilité ~{a.centeringTrust} %</em>
        </div>
        <div className="scan-mini-tile">
          <span className="scan-mini-k">Défauts repérés</span>
          {a.defects.length ? (
            <ul>
              {a.defects.slice(0, 6).map((d) => (
                <li key={d.label}>
                  <b>{d.label}</b> {d.note ? `— ${d.note}` : ''} <em className="scan-trust">~{d.trust} %</em>
                </li>
              ))}
            </ul>
          ) : (
            <strong>Rien de visible sur la photo</strong>
          )}
          <small>Rayures fines et petites bosses ne se voient pas sur une photo : vérifie avec les filtres ou en vidéo.</small>
        </div>
      </div>
      {a.quality.verdict === 'bad' ? (
        <div className="scan-mini-grade">
          <strong>Pas de note : photo trop floue ou abîmée par un reflet.</strong>
          <small>Refais la photo (stabilisateur activé, lumière douce de côté) puis relance l’analyse.</small>
        </div>
      ) : (
      <>
      <div className="scan-mini-grade">
        <strong>
          Note équivalente : {a.grade}
          {g ? ` · ${g.name}` : ''}
        </strong>{' '}
        <em className="scan-trust">fiabilité ~{a.suggestedTrust} %</em>
        <small>Pourquoi : {a.why.join(' · ')}. Indicatif : seul un pré-grade complet (recto + verso, à la loupe) est fiable.</small>
      </div>
      <details className="ps-ana-guide" open>
        <summary>Guide des notes (présélectionné, à toi de juger)</summary>
        <GradeGuidePanel idx={gIdx} setIdx={setGIdx} compact />
      </details>
      </>
      )}
    </div>
  )
}

function MarkedPhoto({ url, a, label }: { url: string; a: Analysis | null; label: string }) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const pts = (f: FrameCorners) => [f.tl, f.tr, f.br, f.bl].map((p) => `${p.x * (size?.w ?? 1)},${p.y * (size?.h ?? 1)}`).join(' ')
  return (
    <div className="srep-photo">
      <img src={url} alt={label} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} />
      {size && a?.frame ? (
        <svg viewBox={`0 0 ${size.w} ${size.h}`} preserveAspectRatio="none" aria-hidden="true">
          <polygon points={pts(a.frame)} className="srep-outer" />
          {a.insets ? <polygon points={pts(innerFrameCorners(a.frame, a.insets))} className="srep-inner" /> : null}
          {a.spots.map((s, i) => (
            <g key={i}>
              <circle cx={s.x * size.w} cy={s.y * size.h} r={s.r * size.w * 1.3} className="srep-spot" />
              <text x={s.x * size.w} y={s.y * size.h} dy="0.35em" textAnchor="middle" fontSize={size.w * 0.045} className="srep-num">
                {i + 1}
              </text>
            </g>
          ))}
        </svg>
      ) : null}
    </div>
  )
}

/** Compte-rendu du studio : centrage et défauts proposés, avec repères sur les deux faces. */
export function StudioReport({ front, back, name, onClose, onUse, useLabel }: {
  front: string | null
  back: string | null
  name: string
  onClose: () => void
  onUse?: () => void
  useLabel?: string
}) {
  const [res, setRes] = useState<{ front?: Analysis | 'fail'; back?: Analysis | 'fail' }>({})
  const [gIdx, setGIdx] = useState(0)
  useEffect(() => {
    let cancelled = false
    setRes({})
    for (const [face, url] of [['front', front], ['back', back]] as const) {
      if (!url) continue
      analyzePhoto(url, face)
        .then((a) => !cancelled && setRes((r) => ({ ...r, [face]: a })))
        .catch(() => !cancelled && setRes((r) => ({ ...r, [face]: 'fail' })))
    }
    return () => {
      cancelled = true
    }
  }, [front, back])
  const faces = ([['front', 'Recto', front], ['back', 'Verso', back]] as const).filter((f) => f[2])
  const done = faces.every(([face]) => res[face])
  const ok = faces.flatMap(([face]) => {
    const a = res[face]
    return a && a !== 'fail' && a.quality.verdict !== 'bad' ? [a] : []
  })
  const grade = done && ok.length === faces.length && ok.length ? String(Math.min(...ok.map((a) => Number(a.grade)))) : null
  useEffect(() => {
    if (grade) setGIdx(Math.max(0, GRADES.findIndex((x) => x.id === grade)))
  }, [grade])
  return (
    <div className="srep" role="dialog" aria-label="Compte-rendu">
      <div className="srep-head">
        <strong>Compte-rendu · {name}</strong>
        <button type="button" className="btn ghost" onClick={onClose}>
          Fermer
        </button>
      </div>
      <div className="srep-body">
        <div className="srep-grade">
          {!done ? (
            <strong>Analyse des photos…</strong>
          ) : grade ? (
            <>
              <strong>
                Note proposée : {grade}
                {GRADES.find((x) => x.id === grade) ? ` · ${GRADES.find((x) => x.id === grade)!.name}` : ''}
              </strong>
              <small>Indicatif : une photo ne montre ni les rayures fines ni les petites bosses.</small>
            </>
          ) : (
            <>
              <strong>Pas de note</strong>
              <small>Au moins une photo est trop floue ou gênée par un reflet : refais-la.</small>
            </>
          )}
        </div>
        <div className="srep-faces">
          {faces.map(([face, label, url]) => {
            const r = res[face]
            const a = r && r !== 'fail' ? r : null
            return (
              <section key={face}>
                <h4>{label}</h4>
                <MarkedPhoto url={url!} a={a} label={label} />
                {r === 'fail' ? <p className="muted">Analyse impossible sur cette photo.</p> : null}
                {a ? (
                  <>
                    <p className="srep-ratio">
                      <span>Centrage</span>
                      {a.centering ? (
                        <>
                          <b>{formatRatio(a.centering.lr)} · {formatRatio(a.centering.tb)}</b>
                          <small>gauche/droite · haut/bas, {a.centering.suggestedGrade}/10 au mieux</small>
                        </>
                      ) : (
                        <b>Non mesuré</b>
                      )}
                    </p>
                    <p className="srep-ratio">
                      <span>Défauts proposés</span>
                      {a.defects.length ? null : <b>Aucun visible</b>}
                    </p>
                    {a.defects.length ? (
                      <ul>
                        {a.defects.map((d) => (
                          <li key={d.label}>{d.label}{d.note ? ` : ${d.note}` : ''}</li>
                        ))}
                      </ul>
                    ) : null}
                    {a.quality.reasons.length ? <small className="srep-warn">{a.quality.reasons.join(' · ')}</small> : null}
                  </>
                ) : null}
              </section>
            )
          })}
        </div>
        <p className="srep-note">Trait jaune : bord de la carte. Pointillé vert : bord de l’illustration. Cercles : blanchiment possible, à vérifier (un reflet peut tromper).</p>
        {grade ? (
          <details className="ps-ana-guide">
            <summary>Guide des notes</summary>
            <GradeGuidePanel idx={gIdx} setIdx={setGIdx} compact />
          </details>
        ) : null}
      </div>
      {onUse ? (
        <div className="srep-foot">
          <button type="button" className="btn primary" onClick={onUse}>
            {useLabel}
          </button>
        </div>
      ) : null}
    </div>
  )
}
