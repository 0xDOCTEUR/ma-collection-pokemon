import { forwardRef, useEffect, useId, useRef, useState } from 'react'
import { PokedocLogo } from '../PokedocLogo'
import { formatRatio, psa10CenteringLimit } from '../../utils/pregrade/centering'
import { severityInfo } from '../../utils/pregrade/defects'
import { drawPhotoCrop, loadHtmlImage } from '../../utils/pregrade/photoCrop'
import {
  buildVerdictLine,
  formatGrade,
  gradeBand,
  incompleteEstimateMessage,
} from '../../utils/pregrade/scoring'
import type {
  CenteringMeasure,
  FrameCorners,
  PreGradeDraft,
  PreGradeLanguage,
} from '../../utils/pregrade/types'
import {
  focusForZone,
  ZONE_DEFS,
  type ZoneDef,
  type ZoneId,
  type ZoneScoreMap,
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

function zoneTone(grade: number, inspected: boolean): 'todo' | 'ok' | 'warn' | 'bad' {
  if (!inspected) return 'todo'
  if (grade >= 10) return 'ok'
  if (grade >= 8) return 'warn'
  return 'bad'
}

function ZoneThumb({
  image,
  zone,
  frame,
  score,
}: {
  image: string | null
  zone: ZoneDef
  frame: FrameCorners
  score: ZoneScoreMap[ZoneId]
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const marks = score.marks ?? []
  // Avec des cercles : la vignette se centre sur les défauts entourés.
  const focus = marks.length
    ? {
        x: marks.reduce((a, m) => a + m.x, 0) / marks.length,
        y: marks.reduce((a, m) => a + m.y, 0) / marks.length,
      }
    : focusForZone(zone, frame)
  const tone = zoneTone(score.grade, score.inspected)
  const marksKey = JSON.stringify(marks)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    let cancelled = false
    void loadHtmlImage(image)
      .then((img) => {
        if (cancelled) return
        let tileZoom = zone.zoom * 0.8
        if (marks.length) {
          // Fenêtre ajustée aux cercles : ils prennent environ un tiers de la vignette.
          const nw = img.naturalWidth
          const nh = img.naturalHeight
          const aspect = (canvas.clientWidth || 4) / (canvas.clientHeight || 3)
          const spanX = Math.max(...marks.map((m) => Math.abs(m.x - focus.x) * nw + m.r * nw))
          const spanY = Math.max(...marks.map((m) => Math.abs(m.y - focus.y) * nh + m.r * nw))
          const srcW = Math.max(spanX * 2 * 1.6, spanY * 2 * 1.6 * aspect, nw * 0.08)
          tileZoom = Math.max(1.2, nh / (srcW / aspect))
        }
        const view = drawPhotoCrop(canvas, img, focus, tileZoom)
        const ctx = canvas.getContext('2d')
        if (!view || !ctx) return
        marks.forEach((m, i) => {
          const x = (m.x * view.nw - view.sx) * view.scale
          const y = (m.y * view.nh - view.sy) * view.scale
          const r = Math.max(7, m.r * view.nw * view.scale)
          const color = severityInfo(m.severity).color
          ctx.lineWidth = 5
          ctx.strokeStyle = 'rgba(5, 8, 12, 0.75)'
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.lineWidth = 2.5
          ctx.strokeStyle = color
          ctx.beginPath()
          ctx.arc(x, y, r, 0, Math.PI * 2)
          ctx.stroke()
          ctx.font = `700 ${Math.round(canvas.width / 11)}px "DM Sans", system-ui, sans-serif`
          ctx.lineWidth = 3
          ctx.strokeStyle = 'rgba(5, 8, 12, 0.85)'
          ctx.fillStyle = color
          const tx = x + r * 0.75
          const ty = y - r * 0.75
          ctx.strokeText(String(i + 1), tx, ty)
          ctx.fillText(String(i + 1), tx, ty)
        })
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focus.x, focus.y, image, zone.zoom, marksKey])

  return (
    <div className="pgr-def">
      <div className="pgr-zoom">
        {image ? (
          <canvas ref={canvasRef} className="pgr-zoom-canvas" aria-hidden="true" />
        ) : (
          <div className="pgr-zoom-empty">Photo manquante</div>
        )}
        <span className={`pgr-def-g is-${tone}`}>
          {score.inspected ? formatGrade(score.grade) : 'À voir'}
        </span>
      </div>
      <div className="pgr-def-l">{zone.label}</div>
      <div className="pgr-def-n">
        {[
          marks
            .map((m, i) => `${i + 1}. ${m.type} (${severityInfo(m.severity).label.toLowerCase()})`)
            .join(' · '),
          score.note,
        ]
          .filter(Boolean)
          .join(' — ') ||
          (!score.inspected ? 'Pas encore inspectée' : score.grade >= 10 ? 'Sans défaut' : '')}
      </div>
    </div>
  )
}

/** Marge autour de la carte dans le visuel du rapport (fraction de sa taille). */
const CARD_VIEW_MARGIN = 0.1
const CARD_VIEW_RATIO = 63 / 88

/**
 * Photo rognée sur la carte (cadre extérieur + petite marge) : l'arrière-plan
 * de la photo disparaît du rapport. Le cadre intérieur est tracé en pointillés.
 */
function CroppedCard({
  image,
  frame,
}: {
  image: string
  frame: FrameCorners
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
}: {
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
          <CroppedCard image={image} frame={frame} />
        ) : (
          <div className="pgr-card-empty">{missingLabel}</div>
        )}
      </div>
      <div className="pgr-meas">
        <div className="pgr-meas-t">{title}</div>
        <div className="pgr-ratios">
          <div className="pgr-ratio">
            <span>Gauche / droite</span>
            <b className={lrWarn}>{formatRatio(measure.lr)}</b>
          </div>
          <div className="pgr-ratio">
            <span>Haut / bas</span>
            <b className={tbWarn}>{formatRatio(measure.tb)}</b>
          </div>
        </div>
        <p className="pgr-note">
          {over > 0 ? (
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
    const shownDefects = defects.slice(0, 4)
    // Toujours 4 images : les défauts d'abord, puis des zones vérifiées sans
    // défaut (coins en priorité), sinon les coins du recto pas encore vus.
    const cleanZones = ZONE_DEFS.filter(
      (z) => draft.zones[z.id].inspected && draft.zones[z.id].grade >= 10,
    )
    const todoCorners = ZONE_DEFS.filter(
      (z) => z.group === 'corners' && !draft.zones[z.id].inspected,
    )
    const gallery = [...shownDefects, ...cleanZones, ...todoCorners].slice(0, 4)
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
    const thumb = (zone: ZoneDef) => (
      <ZoneThumb
        key={zone.id}
        image={zone.face === 'front' ? draft.frontImage : draft.backImage}
        zone={zone}
        frame={zone.face === 'front' ? draft.frontFrame : draft.backFrame}
        score={draft.zones[zone.id]}
      />
    )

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
          frontMeasure.suggestedGrade <= backMeasure.suggestedGrade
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
          <h2 className="pgr-h2">Centrage</h2>
          <div className="pgr-photos">
            <CenteringSide
              title="Recto"
              image={draft.frontImage}
              missingLabel="Ajoute la photo recto"
              frame={draft.frontFrame}
              measure={frontMeasure}
              side="front"
            />
            <CenteringSide
              title="Verso"
              image={draft.backImage}
              missingLabel="Ajoute la photo verso"
              frame={draft.backFrame}
              measure={backMeasure}
              side="back"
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
              ? defects.length > shownDefects.length
                ? `Les ${shownDefects.length} défauts les plus marqués sur ${defects.length}`
                : `${defects.length} défaut${defects.length > 1 ? 's' : ''} relevé${defects.length > 1 ? 's' : ''}`
              : inspectedCount === 0
                ? 'Aucune zone inspectée pour l’instant : coins, bords et surface comptent 9 par défaut.'
                : `Aucun défaut relevé sur les ${inspectedCount} zones inspectées.`}
          </div>
          <div className="pgr-defs">{gallery.map(thumb)}</div>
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
