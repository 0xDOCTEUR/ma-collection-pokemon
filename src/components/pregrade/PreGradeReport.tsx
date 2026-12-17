import { forwardRef, useEffect, useId, useRef, useState } from 'react'
import { PokedocLogo } from '../PokedocLogo'
import {
  formatRatio,
  innerFrameCorners,
  psa10CenteringLimit,
} from '../../utils/pregrade/centering'
import { drawPhotoCrop, loadHtmlImage } from '../../utils/pregrade/photoCrop'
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
  const focus = focusForZone(zone, frame)
  const tone = zoneTone(score.grade, score.inspected)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    let cancelled = false
    void loadHtmlImage(image)
      .then((img) => {
        if (cancelled) return
        drawPhotoCrop(canvas, img, focus, zone.zoom)
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      cancelled = true
    }
  }, [focus.x, focus.y, image, zone.zoom])

  return (
    <div className="pgr-cz">
      <div className="pgr-zoom">
        {image ? (
          <canvas ref={canvasRef} className="pgr-zoom-canvas" aria-hidden="true" />
        ) : (
          <div className="pgr-zoom-empty">Photo manquante</div>
        )}
      </div>
      <div className={`pgr-cz-s is-${tone}`}>
        {zone.group === 'surface' ? `Surface ${zone.shortLabel}` : zone.shortLabel}
        {score.inspected && score.grade < 10 ? ` · ${formatGrade(score.grade)}` : ''}
      </div>
    </div>
  )
}

/** Marge autour de la carte dans le visuel du rapport (fraction de sa taille). */
const CARD_VIEW_MARGIN = 0.04
const CARD_VIEW_RATIO = 63 / 88

/**
 * Photo rognée sur la carte (cadre extérieur + petite marge) : l'arrière-plan
 * de la photo disparaît du rapport. Le cadre intérieur est tracé en pointillés.
 */
function CroppedCard({
  image,
  frame,
  insets,
}: {
  image: string
  frame: FrameCorners
  insets: BorderInsets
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
  const inner = innerFrameCorners(frame, insets)
  const innerPts = [inner.tl, inner.tr, inner.br, inner.bl]
    .map((p) => `${p.x * size.w},${p.y * size.h}`)
    .join(' ')
  const stroke = Math.max(1, w / 190)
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
      <polygon
        points={innerPts}
        fill="none"
        stroke="#3dd6c6"
        strokeWidth={stroke * 1.5}
        strokeDasharray={`${stroke * 4} ${stroke * 3}`}
      />
    </svg>
  )
}

function CenteringSide({
  title,
  image,
  missingLabel,
  frame,
  insets,
  measure,
  side,
}: {
  title: string
  image: string | null
  missingLabel: string
  frame: FrameCorners
  insets: BorderInsets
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
          <CroppedCard image={image} frame={frame} insets={insets} />
        ) : (
          <div className="pgr-card-empty">{missingLabel}</div>
        )}
      </div>
      <div className="pgr-meas">
        <div className="pgr-meas-t">{title}</div>
        <div className="pgr-ratio">
          <span>Gauche / droite</span>
          <b className={lrWarn}>{formatRatio(measure.lr)}</b>
        </div>
        <div className="pgr-ratio">
          <span>Haut / bas</span>
          <b className={tbWarn}>{formatRatio(measure.tb)}</b>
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
    const cornerZones = ZONE_DEFS.filter((z) => z.group === 'corners')
    const edgeSurfaceZones = [
      ...ZONE_DEFS.filter((z) => z.group === 'edges'),
      ...ZONE_DEFS.filter((z) => z.group === 'surface'),
    ]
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
        detail: draft.corners.note || 'Inspection des 8 coins',
      },
      {
        key: 'edges',
        label: 'Bords',
        grade: draft.edges.grade,
        detail: draft.edges.note || 'Inspection des 8 bords',
      },
      {
        key: 'surface',
        label: 'Surface',
        grade: draft.surface.grade,
        detail: draft.surface.note || 'Recto et verso',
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
              insets={draft.frontInsets}
              measure={frontMeasure}
              side="front"
            />
            <CenteringSide
              title="Verso"
              image={draft.backImage}
              missingLabel="Ajoute la photo verso"
              frame={draft.backFrame}
              insets={draft.backInsets}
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
          <h2 className="pgr-h2">Zones inspectées</h2>
          <div className="pgr-zone-row-t">Coins</div>
          <div className="pgr-corners">{cornerZones.map(thumb)}</div>
          <div className="pgr-zone-row-t">Bords (tranches) · Surface</div>
          <div className="pgr-corners is-edges">{edgeSurfaceZones.map(thumb)}</div>
          <div className="pgr-legend">
            <span className="g">Sans défaut</span>
            <span className="o">Défaut léger</span>
            <span className="r">Défaut net</span>
            <span className="n">Pas encore inspectée</span>
          </div>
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
