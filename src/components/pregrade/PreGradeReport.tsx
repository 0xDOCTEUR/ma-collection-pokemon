import { forwardRef, useEffect, useId, useState } from 'react'
import { PokedocLogo } from '../PokedocLogo'
import { formatRatio, innerFrameCorners, psa10CenteringLimit } from '../../utils/pregrade/centering'
import { severityInfo } from '../../utils/pregrade/defects'
import { loadHtmlImage } from '../../utils/pregrade/photoCrop'
import {
  buildVerdictLine,
  formatGrade,
  gradeBand,
  incompleteEstimateMessage,
} from '../../utils/pregrade/scoring'
import type {
  BorderInsets,
  CenteringMeasure,
  FrameCorners,
  PreGradeDraft,
  PreGradeLanguage,
} from '../../utils/pregrade/types'
import {
  focusForZone,
  ZONE_DEFS,
} from '../../utils/pregrade/zones'
import './PreGradeReport.css'

export interface PreGradeReportProps {
  draft: PreGradeDraft
  frontMeasure: CenteringMeasure
  backMeasure: CenteringMeasure
  estimatedGrade: number
  potentialGrade: number | null
  centeringGrade: number
}

function languageLabel(lang: PreGradeLanguage): string {
  const map: Record<PreGradeLanguage, string> = {
    fr: 'Français',
    en: 'Anglais',
    ja: 'Japonais',
    de: 'Allemand',
    es: 'Espagnol',
    it: 'Italien',
    other: 'Autre',
  }
  return map[lang] ?? lang
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('fr-FR')
  return d.toLocaleDateString('fr-FR')
}

function ratioClass(major: number, limit: number): 'ok' | 'warn' {
  return major <= limit ? 'ok' : 'warn'
}

function gaugePct(grade: number): number {
  const clamped = Math.min(10, Math.max(6, grade))
  return ((clamped - 6) / 4) * 100
}

/** Marge autour de la carte dans le visuel du rapport (fraction de sa taille). */
const CARD_VIEW_MARGIN = 0.1
const CARD_VIEW_RATIO = 63 / 88

/**
 * Photo rognée sur la carte (cadre extérieur + petite marge) : l'arrière-plan
 * de la photo disparaît du rapport. Le cadre intérieur est tracé en pointillés.
 */
interface Pin {
  /** Position dans la photo (0..1). */
  x: number
  y: number
  /** Rayon, en fraction de la largeur de la photo. */
  r: number
  n: number
  color: string
}

function CroppedCard({
  image,
  frame,
  pins = [],
  insets,
}: {
  image: string
  frame: FrameCorners
  pins?: Pin[]
  /** Bordures mesurées : tracées sur la photo, pour voir d'où vient le centrage. */
  insets?: BorderInsets | null
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const clipId = `pgr-clip-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`

  useEffect(() => {
    let cancelled = false
    setSize(null)
    void loadHtmlImage(image)
      .then((img) => {
        if (!cancelled) setSize({ w: img.naturalWidth, h: img.naturalHeight })
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      cancelled = true
    }
  }, [image])

  if (!size) return null
  const pts = [frame.tl, frame.tr, frame.br, frame.bl].map((p) => ({ x: p.x * size.w, y: p.y * size.h }))
  const minX = Math.min(...pts.map((p) => p.x))
  const maxX = Math.max(...pts.map((p) => p.x))
  const minY = Math.min(...pts.map((p) => p.y))
  const maxY = Math.max(...pts.map((p) => p.y))
  const cardW = Math.max(1, maxX - minX)
  const cardH = Math.max(1, maxY - minY)
  let w = cardW * (1 + 2 * CARD_VIEW_MARGIN)
  let h = cardH + cardW * 2 * CARD_VIEW_MARGIN
  // Même proportion que l'emplacement (63/88) : on élargit le côté trop court.
  if (w / h > CARD_VIEW_RATIO) h = w / CARD_VIEW_RATIO
  else w = h * CARD_VIEW_RATIO
  const x0 = (minX + maxX) / 2 - w / 2
  const y0 = (minY + maxY) / 2 - h / 2
  // Photo découpée sur le bord de la carte : le fond (table, polystyrène…) disparaît.
  const outerPts = pts.map((p) => `${p.x},${p.y}`).join(' ')

  return (
    <svg
      className="pgr-card-svg"
      viewBox={`${x0} ${y0} ${w} ${h}`}
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={clipId}>
          <polygon points={outerPts} />
        </clipPath>
      </defs>
      <rect x={x0} y={y0} width={w} height={h} fill="#1a2330" />
      <image
        href={image}
        x={0}
        y={0}
        width={size.w}
        height={size.h}
        clipPath={`url(#${clipId})`}
      />
      {/* Centrage : bord de la carte (trait plein) et bord intérieur mesuré (pointillés). */}
      <polygon points={outerPts} fill="none" stroke="rgba(111,231,183,0.9)" strokeWidth={cardW * 0.007} />
      {insets ? (
        <polygon
          points={(() => {
            const inner = innerFrameCorners(frame, insets)
            return [inner.tl, inner.tr, inner.br, inner.bl].map((p) => `${p.x * size.w},${p.y * size.h}`).join(' ')
          })()}
          fill="none"
          stroke="rgba(111,231,183,0.95)"
          strokeWidth={cardW * 0.007}
          strokeDasharray={`${cardW * 0.015} ${cardW * 0.01}`}
        />
      ) : null}
      {pins.map((p) => {
        const cx = p.x * size.w
        const cy = p.y * size.h
        const r = Math.max(p.r * size.w, cardW * 0.035)
        const fs = cardW * 0.075
        const lx = cx + r * 0.8
        const ly = cy - r * 0.8
        return (
          <g key={p.n}>
            <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(5,8,12,0.8)" strokeWidth={cardW * 0.016} />
            <circle cx={cx} cy={cy} r={r} fill="none" stroke={p.color} strokeWidth={cardW * 0.008} />
            <circle cx={lx} cy={ly} r={fs * 0.72} fill={p.color} stroke="rgba(5,8,12,0.85)" strokeWidth={cardW * 0.006} />
            <text
              x={lx}
              y={ly}
              fontSize={fs}
              fontWeight={700}
              fill="#0a0e14"
              textAnchor="middle"
              dominantBaseline="central"
              fontFamily='"DM Sans", system-ui, sans-serif'
            >
              {p.n}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

function CenteringSide({
  title,
  image,
  missingLabel,
  frame,
  measure,
  side,
  pins,
  measured = true,
  insets,
}: {
  insets?: BorderInsets | null
  measured?: boolean
  pins: Pin[]
  title: string
  image: string | null
  missingLabel: string
  frame: FrameCorners
  measure: CenteringMeasure
  side: 'front' | 'back'
}) {
  const limit = psa10CenteringLimit(side)
  const lrWarn = ratioClass(measure.lr.major, limit)
  const tbWarn = ratioClass(measure.tb.major, limit)
  const over = Math.max(measure.lr.major, measure.tb.major) - limit

  return (
    <div className="pgr-side">
      <div className="pgr-card">
        {image ? (
          <CroppedCard image={image} frame={frame} pins={pins} insets={measured ? insets : null} />
        ) : (
          <div className="pgr-card-empty">{missingLabel}</div>
        )}
      </div>
      <div className="pgr-meas">
        <div className="pgr-meas-t">{title}</div>
        <div className="pgr-ratios">
          <div className="pgr-ratio">
            <span>Gauche / droite</span>
            <b className={measured ? lrWarn : 'warn'}>{measured ? formatRatio(measure.lr) : '—'}</b>
          </div>
          <div className="pgr-ratio">
            <span>Haut / bas</span>
            <b className={measured ? tbWarn : 'warn'}>{measured ? formatRatio(measure.tb) : '—'}</b>
          </div>
        </div>
        <p className="pgr-note">
          {!measured ? (
            <>
              <b>Centrage non mesuré :</b> bordures introuvables sur cette photo (compté 9).
            </>
          ) : over > 0 ? (
            <>
              <b>Limite du 10 : {limit}/{100 - limit}.</b> Dépassement de {over} point
              {over > 1 ? 's' : ''}.
            </>
          ) : (
            <>
              Limite du 10 : {limit}/{100 - limit}.{' '}
              {limit - measure.worstMajor <= 0
                ? 'Pile à la limite.'
                : limit - measure.worstMajor <= 2
                  ? `Marge de ${limit - measure.worstMajor} point${limit - measure.worstMajor > 1 ? 's' : ''}.`
                  : 'Large marge.'}
            </>
          )}
        </p>
      </div>
    </div>
  )
}

export const PreGradeReport = forwardRef<HTMLDivElement, PreGradeReportProps>(
  function PreGradeReport(
    {
      draft,
      frontMeasure,
      backMeasure,
      estimatedGrade,
      potentialGrade,
      centeringGrade,
    },
    ref,
  ) {
    const incomplete = incompleteEstimateMessage(draft.zones)
    const verdict = buildVerdictLine({
      estimated: estimatedGrade,
      potential: potentialGrade,
      front: frontMeasure,
      back: backMeasure,
      corners: draft.corners,
      edges: draft.edges,
      surface: draft.surface,
      incomplete,
    })

    const limitKey: 'centering' | 'corners' | 'edges' | 'surface' =
      centeringGrade <= draft.corners.grade &&
      centeringGrade <= draft.edges.grade &&
      centeringGrade <= draft.surface.grade
        ? 'centering'
        : draft.corners.grade <= draft.edges.grade &&
            draft.corners.grade <= draft.surface.grade
          ? 'corners'
          : draft.edges.grade <= draft.surface.grade
            ? 'edges'
            : 'surface'

    const gauge = gaugePct(estimatedGrade)
    const GROUP_LABELS = { corners: 'Coins', edges: 'Bords', surface: 'Surface' } as const
    const defects = ZONE_DEFS.filter((z) => {
      const sc = draft.zones[z.id]
      return sc.inspected && sc.grade < 10
    }).sort((a, b) => draft.zones[a.id].grade - draft.zones[b.id].grade)
    // Un repère numéroté par défaut, posé sur la photo de sa face (recto ou verso).
    const defectItems = defects.map((zone, i) => {
      const score = draft.zones[zone.id]
      const frame = zone.face === 'front' ? draft.frontFrame : draft.backFrame
      const color = severityInfo(score.grade >= 9 ? 'light' : score.grade >= 8 ? 'medium' : 'strong').color
      const marks = score.marks ?? []
      const points = marks.length
        ? marks.map((m) => ({ x: m.x, y: m.y, r: m.r }))
        : [{ ...focusForZone(zone, frame), r: zone.group === 'surface' ? 0.12 : 0.05 }]
      return { zone, score, n: i + 1, color, points }
    })
    const pinsFor = (face: 'front' | 'back'): Pin[] =>
      defectItems
        .filter((d) => d.zone.face === face)
        .flatMap((d) => d.points.map((p) => ({ ...p, n: d.n, color: d.color })))
    const notJudged = ZONE_DEFS.filter((z) => !draft.zones[z.id].inspected).length
    const inspectedCount = ZONE_DEFS.filter((z) => draft.zones[z.id].inspected).length
    const groupStats = (['corners', 'edges', 'surface'] as const).map((id) => {
      const zones = ZONE_DEFS.filter((z) => z.group === id)
      const inspected = zones.filter((z) => draft.zones[z.id].inspected).length
      const n = zones.filter((z) => defects.includes(z)).length
      const tone: 'ok' | 'warn' | 'todo' =
        n > 0 ? 'warn' : inspected === 0 ? 'todo' : 'ok'
      const status =
        n > 0
          ? `${n} défaut${n > 1 ? 's' : ''}`
          : inspected === 0
            ? 'À inspecter'
            : inspected === zones.length
              ? 'Aucun défaut'
              : 'Aucun défaut vu'
      return { id, label: GROUP_LABELS[id], total: zones.length, inspected, tone, status }
    })
    const groupDetail = (id: 'corners' | 'edges' | 'surface') => {
      const g = groupStats.find((x) => x.id === id)!
      return `${g.status} · ${g.inspected}/${g.total} vue${g.inspected > 1 ? 's' : ''}`
    }
    const subs: Array<{
      key: typeof limitKey
      label: string
      grade: number
      detail: string
    }> = [
      {
        key: 'centering',
        label: 'Centrage',
        grade: centeringGrade,
        detail:
          draft.centeringMeasured?.front === false && draft.centeringMeasured?.back === false
            ? 'Non mesuré (bordures introuvables)'
            : draft.centeringMeasured?.front === false
              ? `Recto non mesuré · verso ${formatRatio(backMeasure.lr)}`
              : draft.centeringMeasured?.back === false
                ? `Verso non mesuré · recto ${formatRatio(frontMeasure.tb)}`
                : frontMeasure.suggestedGrade <= backMeasure.suggestedGrade
                  ? `Recto ${formatRatio(frontMeasure.tb)} en haut/bas`
                  : `Verso ${formatRatio(backMeasure.tb)} en haut/bas`,
      },
      {
        key: 'corners',
        label: 'Coins',
        grade: draft.corners.grade,
        detail: groupDetail('corners'),
      },
      {
        key: 'edges',
        label: 'Bords',
        grade: draft.edges.grade,
        detail: groupDetail('edges'),
      },
      {
        key: 'surface',
        label: 'Surface',
        grade: draft.surface.grade,
        detail: groupDetail('surface'),
      },
    ]

    const chips = [
      draft.identity.setName || null,
      draft.identity.rarity || null,
      languageLabel(draft.identity.language),
      draft.frontImage && draft.backImage
        ? 'Recto + verso analysés'
        : draft.frontImage
          ? 'Recto seul'
          : draft.backImage
            ? 'Verso seul'
            : 'Photos manquantes',
    ].filter(Boolean) as string[]

    return (
      <div className="pgr-page" ref={ref}>
        <div className="pgr-top">
          <PokedocLogo />
          <div className="pgr-kicker">
            <b>Rapport de pré-gradation</b> · standard PSA · {formatDate(draft.updatedAt)}
          </div>
        </div>

        <div className="pgr-hero">
          <div className="pgr-id">
            <h1>
              {draft.identity.name || 'Carte sans nom'}{' '}
              <span className="pgr-num">{draft.identity.number || '—'}</span>
            </h1>
            <div className="pgr-chips">
              {chips.map((c) => (
                <span key={c} className="pgr-chip">
                  {c}
                </span>
              ))}
            </div>
            <p className="pgr-verdict">
              {verdict.split(/(56\/44|55\/45|\d{2}\/\d{2})/g).map((part, i) =>
                /^\d{2}\/\d{2}$/.test(part) ? <em key={i}>{part}</em> : <span key={i}>{part}</span>,
              )}
            </p>
            {incomplete ? <p className="pgr-incomplete">{incomplete}</p> : null}
          </div>

          <div className="pgr-slab">
            <div>
              <div className="pgr-slab-lbl">Note estimée</div>
              <div className="pgr-slab-grade">
                <small>PSA</small>
                {formatGrade(estimatedGrade)}
              </div>
              <div className="pgr-slab-name">{gradeBand(estimatedGrade)}</div>
            </div>
            <div className="pgr-range">
              <div className="pgr-range-bar">
                <div className="pgr-range-fill" style={{ left: `${gauge}%` }} />
                <div className="pgr-range-dot" style={{ left: `${gauge}%` }} />
              </div>
              <div className="pgr-range-ticks">
                <span>6</span>
                <span>7</span>
                <span>8</span>
                <span>9</span>
                <span>10</span>
              </div>
              {potentialGrade ? (
                <div className="pgr-range-pot">
                  Potentiel PSA {formatGrade(potentialGrade)} si le centrage passe
                </div>
              ) : null}
            </div>
          </div>
        </div>

        <div className="pgr-panel">
          <h2 className="pgr-h2">{defects.length ? 'Centrage et défauts' : 'Centrage'}</h2>
          <div className="pgr-photos">
            <CenteringSide
              title="Recto"
              image={draft.frontImage}
              missingLabel="Ajoute la photo recto"
              frame={draft.frontFrame}
              measure={frontMeasure}
              side="front"
              pins={pinsFor('front')}
              measured={draft.centeringMeasured?.front !== false}
              insets={draft.frontInsets}
            />
            <CenteringSide
              title="Verso"
              image={draft.backImage}
              missingLabel="Ajoute la photo verso"
              frame={draft.backFrame}
              measure={backMeasure}
              side="back"
              pins={pinsFor('back')}
              measured={draft.centeringMeasured?.back !== false}
              insets={draft.backInsets}
            />
          </div>
        </div>

        <div className="pgr-subs">
          {subs.map((s) => {
            const isLimit = s.key === limitKey && estimatedGrade < 10
            const warn = s.grade < 10
            return (
              <div key={s.key} className={isLimit ? 'pgr-sub limit' : 'pgr-sub'}>
                <div className="pgr-sub-txt">
                  <div className="pgr-sub-k">
                    {s.label}
                    {isLimit ? <span className="pgr-tag">Limite</span> : null}
                  </div>
                  <div className="pgr-sub-d">{s.detail}</div>
                </div>
                <div className={warn ? 'pgr-sub-v warn' : 'pgr-sub-v ok'}>
                  {formatGrade(s.grade)}
                </div>
              </div>
            )
          })}
        </div>

        <div className="pgr-panel">
          <h2 className="pgr-h2">{defects.length ? 'Défauts relevés' : 'Zones inspectées'}</h2>
          <div className="pgr-def-t">
            {defects.length
              ? `${defects.length} défaut${defects.length > 1 ? 's' : ''}, numéroté${defects.length > 1 ? 's' : ''} sur les photos ci-dessus`
              : inspectedCount === 0
                ? 'Aucune zone inspectée pour l’instant : coins, bords et surface comptent 9 par défaut.'
                : `Aucun défaut relevé sur les ${inspectedCount} zones inspectées.`}
            {notJudged > 0 ? ` · ${notJudged} zone${notJudged > 1 ? 's' : ''} à vérifier à la loupe` : ''}
          </div>
          {defectItems.length ? (
            <ol className="pgr-legend">
              {defectItems.map((d) => (
                <li key={d.zone.id}>
                  <span className="pgr-legend-n" style={{ background: d.color }}>
                    {d.n}
                  </span>
                  <span className="pgr-legend-txt">
                    <b>{d.zone.label}</b>
                    {d.score.note ? ` — ${d.score.note}` : ''}
                  </span>
                  <span className="pgr-legend-g">{formatGrade(d.score.grade)}</span>
                </li>
              ))}
            </ol>
          ) : null}
        </div>

        <div className="pgr-foot">
          <PokedocLogo compact />
          <span className="pgr-foot-note">
            Estimation personnelle à partir de photos — pas un avis officiel PSA, PCA ou CGC.
          </span>
        </div>
      </div>
    )
  },
)
