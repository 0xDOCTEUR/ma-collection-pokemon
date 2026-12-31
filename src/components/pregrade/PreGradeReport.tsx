import { reliefImage } from '../../utils/cardFilters'
import { forwardRef, useEffect, useId, useState } from 'react'
import { PokedocLogo } from '../PokedocLogo'
import { formatRatio, innerFrameCorners, psa10CenteringLimit } from '../../utils/pregrade/centering'
import {
  DEFECT_CATEGORIES,
  defectCategory,
  defectColor,
  markCap,
  severityInfo,
  type DefectMark,
} from '../../utils/pregrade/defects'
import { MarkGlyph, markShape } from './MarkGlyph'
import { focusForZone, ZONE_DEFS } from '../../utils/pregrade/zones'
import { loadHtmlImage } from '../../utils/pregrade/photoCrop'
import {
  formatGrade,
  gradeBand,
} from '../../utils/pregrade/scoring'
import type {
  BorderInsets,
  CenteringMeasure,
  FrameCorners,
  PreGradeDraft,
  PreGradeLanguage,
} from '../../utils/pregrade/types'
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
  /** Repère posé à la main : sa forme (zone, trait…) est redessinée sur le rapport. */
  mark?: DefectMark
}

function CroppedCard({
  image,
  frame,
  pins = [],
  insets,
  plain = false,
}: {
  image: string
  frame: FrameCorners
  pins?: Pin[]
  /** Photo d'origine, sans aucun tracé (première page). */
  plain?: boolean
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
      {plain ? null : (
        <polygon points={outerPts} fill="none" stroke="rgba(111,231,183,0.9)" strokeWidth={cardW * 0.007} />
      )}
      {insets && !plain ? (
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
      {(plain ? [] : pins).map((p) => {
        const cx = p.x * size.w
        const cy = p.y * size.h
        const r = Math.max(p.r * size.w, cardW * 0.035)
        const fs = cardW * 0.075
        const lx = cx + r * 0.8
        const ly = cy - r * 0.8
        return (
          <g key={`${p.n}-${cx}-${cy}`}>
            {p.mark && markShape(p.mark) !== 'circle' ? (
              <MarkGlyph mark={p.mark} cx={cx} cy={cy} k={size.w} n={p.n} hideLabel stroke={cardW * 0.008} minPx={cardW * 0.02} />
            ) : (
              <>
                <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(5,8,12,0.8)" strokeWidth={cardW * 0.016} />
                <circle cx={cx} cy={cy} r={r} fill="none" stroke={p.color} strokeWidth={cardW * 0.008} />
              </>
            )}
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

/** Gros plan d'une zone de la photo (coin, bord ou surface), sans le fond. */
function ZoneZoom({
  image,
  frame,
  point,
  span,
  label,
  wide = false,
}: {
  image: string
  frame: FrameCorners
  point: { x: number; y: number }
  /** Côté du gros plan, en fraction de la largeur de la carte. */
  span: number
  label: string
  wide?: boolean
}) {
  const [size, setSize] = useState<{ w: number; h: number } | null>(null)
  const clipId = `pgr-zz-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
  useEffect(() => {
    let cancelled = false
    void loadHtmlImage(image)
      .then((img) => {
        if (!cancelled) setSize({ w: img.naturalWidth, h: img.naturalHeight })
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [image])
  if (!size) return <div className="pgr-zz" />
  const pts = [frame.tl, frame.tr, frame.br, frame.bl].map((p) => ({ x: p.x * size.w, y: p.y * size.h }))
  const cardW = Math.max(1, Math.max(...pts.map((p) => p.x)) - Math.min(...pts.map((p) => p.x)))
  const w = cardW * span * (wide ? 2 : 1)
  const h = cardW * span
  // Coin ou bord un peu décalé vers l'intérieur : on voit plus de carte que de fond.
  const mx = pts.reduce((a, p) => a + p.x, 0) / 4
  const my = pts.reduce((a, p) => a + p.y, 0) / 4
  const px = point.x * size.w
  const py = point.y * size.h
  const d = Math.hypot(mx - px, my - py) || 1
  const shift = wide ? 0 : Math.min(d, h * 0.16)
  const cx = px + ((mx - px) / d) * shift
  const cy = py + ((my - py) / d) * shift
  return (
    <figure className={wide ? 'pgr-zz is-wide' : 'pgr-zz'}>
      <svg viewBox={`${cx - w / 2} ${cy - h / 2} ${w} ${h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true">
        <defs>
          <clipPath id={clipId}>
            <polygon points={pts.map((p) => `${p.x},${p.y}`).join(' ')} />
          </clipPath>
        </defs>
        <rect x={cx - w} y={cy - h} width={w * 2} height={h * 2} fill="#0a0e14" />
        <image href={image} x={0} y={0} width={size.w} height={size.h} clipPath={`url(#${clipId})`} />
      </svg>
      <figcaption>{label}</figcaption>
    </figure>
  )
}

/** Vue « relief » (rayures, plis, bosses) : image calculée, lissage adapté à la netteté. */
function ReliefCard({ image, frame, label }: { image: string | null; frame: FrameCorners; label: string }) {
  const [relief, setRelief] = useState<string | null>(null)
  useEffect(() => {
    let cancelled = false
    setRelief(null)
    if (!image) return
    void reliefImage(image).then(
      (u) => {
        if (!cancelled) setRelief(u)
      },
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [image])
  return (
    <div className="pgr-side pgr-relief-side">
      {relief ? (
        <div className="pgr-card">
          <CroppedCard image={relief} frame={frame} plain />
        </div>
      ) : <div className="pgr-relief-wait">{image ? 'Calcul du relief…' : 'Photo manquante'}</div>}
      <span className="pgr-relief-k">{label}</span>
    </div>
  )
}

function FaceZooms({ image, frame, face }: { image: string | null; frame: FrameCorners; face: 'front' | 'back' }) {
  if (!image) return null
  const zones = ZONE_DEFS.filter((z) => z.face === face)
  const corners = zones.filter((z) => z.group === 'corners')
  const edges = zones.filter((z) => z.group === 'edges')
  const surface = zones.find((z) => z.group === 'surface')
  const short = (label: string) => label.replace(/^(Recto|Verso)\s*·\s*/i, '')
  return (
    <div className="pgr-zooms">
      <div className="pgr-zooms-t">{face === 'front' ? 'Recto' : 'Verso'}</div>
      <div className="pgr-zooms-k">Coins</div>
      <div className="pgr-zooms-row">
        {corners.map((z) => (
          <ZoneZoom key={z.id} image={image} frame={frame} point={focusForZone(z, frame)} span={0.26} label={short(z.label)} />
        ))}
      </div>
      <div className="pgr-zooms-k">Bords</div>
      <div className="pgr-zooms-row">
        {edges.map((z) => (
          <ZoneZoom key={z.id} image={image} frame={frame} point={focusForZone(z, frame)} span={0.26} label={short(z.label)} />
        ))}
      </div>
      {surface ? (
        <>
          <div className="pgr-zooms-k">Surface</div>
          <ZoneZoom image={image} frame={frame} point={focusForZone(surface, frame)} span={0.42} label="Centre de la carte" wide />
        </>
      ) : null}
    </div>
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
  plain = false,
}: {
  plain?: boolean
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
          <CroppedCard image={image} frame={frame} pins={pins} insets={measured ? insets : null} plain={plain} />
        ) : (
          <div className="pgr-card-empty">{missingLabel}</div>
        )}
      </div>
      {plain ? <div className="pgr-meas-t">{title}</div> : null}
      {plain ? null : (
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
      )}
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
    const incomplete = draft.globalGradeId ? null : 'Note conseillée, pas encore confirmée à l’étape Note.'

    // Un numéro par défaut marqué, recto puis verso, posé sur la photo de sa face.
    const defectItems = (['front', 'back'] as const).flatMap((face) =>
      (draft.faceMarks?.[face] ?? []).map((mark) => ({ face, mark })),
    ).map((d, i) => ({ ...d, n: i + 1, color: defectColor(d.mark.type) }))
    const pinsFor = (face: 'front' | 'back'): Pin[] =>
      defectItems
        .filter((d) => d.face === face)
        .map((d) => ({ x: d.mark.x, y: d.mark.y, r: d.mark.r, n: d.n, color: d.color, mark: d.mark }))
    const worstOf = (face: 'front' | 'back') => {
      const list = draft.faceMarks?.[face] ?? []
      if (!list.length) return null
      return Math.min(...list.map(markCap))
    }
    const faceDetail = (face: 'front' | 'back') => {
      const list = draft.faceMarks?.[face] ?? []
      if (!list.length) return 'Aucun défaut relevé'
      const by = (['factory', 'handling', 'damage'] as const)
        .map((c) => {
          const n = list.filter((m) => defectCategory(m.type) === c).length
          return n ? `${n} ${c === 'factory' ? 'd’usine' : c === 'handling' ? 'de manipulation' : 'dommage'}${n > 1 && c === 'damage' ? 's' : ''}` : ''
        })
        .filter(Boolean)
      return by.join(' · ')
    }
    const subs: Array<{ key: string; label: string; value: string; warn: boolean; detail: string }> = [
      {
        key: 'centering',
        label: 'Centrage',
        value: formatGrade(centeringGrade),
        warn: centeringGrade < 10,
        detail:
          draft.centeringMeasured?.front === false && draft.centeringMeasured?.back === false
            ? 'Non mesuré (bordures introuvables)'
            : `Recto ${formatRatio(frontMeasure.lr)} · ${formatRatio(frontMeasure.tb)}\nVerso ${formatRatio(backMeasure.lr)} · ${formatRatio(backMeasure.tb)}`,
      },
      ...(['front', 'back'] as const).map((face) => {
        const n = (draft.faceMarks?.[face] ?? []).length
        const worst = worstOf(face)
        return {
          key: face,
          label: face === 'front' ? 'Recto' : 'Verso',
          value: n ? String(n) : '✓',
          warn: worst != null && worst < 10,
          detail: faceDetail(face),
        }
      }),
    ]

    const chips = [languageLabel(draft.identity.language), draft.identity.rarity || null].filter(Boolean) as string[]
    const idLine = [draft.identity.setName, draft.identity.number ? `n° ${draft.identity.number}` : ''].filter(Boolean).join(' · ')

    const pageTop = (n: number) => (
      <div className="pgr-top">
        <PokedocLogo />
        <div className="pgr-kicker">
          <b>Pré-grade</b> · {formatDate(draft.updatedAt)} · page {n}/2
        </div>
      </div>
    )
    const pageFoot = (
      <div className="pgr-foot">
        <PokedocLogo compact />
        <span className="pgr-foot-note">Estimation personnelle à partir de photos.</span>
      </div>
    )

    return (
      <div className="pgr-doc" ref={ref}>
      <div className="pgr-page">
        {pageTop(1)}

        <div className="pgr-hero">
          <div className="pgr-id">
            <h1>{draft.identity.name || 'Carte sans nom'}</h1>
            {idLine ? <p className="pgr-idline">{idLine}</p> : null}
            <div className="pgr-chips">
              {chips.map((c) => (
                <span key={c} className="pgr-chip">
                  {c}
                </span>
              ))}
            </div>
            {incomplete ? <p className="pgr-incomplete">{incomplete}</p> : null}
          </div>

          <div className="pgr-slab">
            <div>
              <div className="pgr-slab-lbl">Note estimée</div>
              <div className="pgr-slab-grade">
                {formatGrade(estimatedGrade)}
              </div>
              <div className="pgr-slab-name">{gradeBand(estimatedGrade)}</div>
            </div>
            {potentialGrade && potentialGrade > estimatedGrade ? (
              <div className="pgr-range-pot">Peut viser PSA {formatGrade(potentialGrade)} si le centrage passe</div>
            ) : null}
          </div>
        </div>

        <div className="pgr-subs">
          {subs.map((s) => (
            <div key={s.key} className="pgr-sub">
              <div className="pgr-sub-k">{s.label}</div>
              <div className={s.warn ? 'pgr-sub-v warn' : 'pgr-sub-v ok'}>{s.value}</div>
              <div className="pgr-sub-d">{s.detail}</div>
            </div>
          ))}
        </div>

        <div className="pgr-panel pgr-originals">
          <h2 className="pgr-h2">Recto et verso</h2>
          <div className="pgr-photos">
            <CenteringSide title="Recto" image={draft.frontImage} missingLabel="Ajoute la photo recto"
              frame={draft.frontFrame} measure={frontMeasure} side="front" pins={[]} plain />
            <CenteringSide title="Verso" image={draft.backImage} missingLabel="Ajoute la photo verso"
              frame={draft.backFrame} measure={backMeasure} side="back" pins={[]} plain />
          </div>
        </div>

        {pageFoot}
      </div>

      <div className="pgr-page pgr-page-2">
        {pageTop(2)}
        <div className="pgr-panel">
          <h2 className="pgr-h2">Centrage et défauts</h2>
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

        {defectItems.length ? (
          <div className="pgr-panel">
            <h2 className="pgr-h2">Défauts relevés</h2>
            <ol className="pgr-legend">
              {defectItems.map((d) => (
                <li key={d.n}>
                  <span className="pgr-legend-n" style={{ background: d.color }}>
                    {d.n}
                  </span>
                  <span className="pgr-legend-txt">
                    <b>{d.mark.type}</b> — {d.face === 'front' ? 'recto' : 'verso'},{' '}
                    {DEFECT_CATEGORIES[defectCategory(d.mark.type)].label.toLowerCase()}
                  </span>
                  <span className="pgr-legend-g">{severityInfo(d.mark.severity).label}</span>
                </li>
              ))}
            </ol>
          </div>
        ) : (
          <div className="pgr-panel pgr-nodef">
            <span aria-hidden="true">✓</span> Aucun défaut relevé au recto ni au verso.
          </div>
        )}

        <div className="pgr-panel">
          <h2 className="pgr-h2">Relief : rayures, plis et bosses</h2>
          <div className="pgr-relief">
            <ReliefCard image={draft.frontImage} frame={draft.frontFrame} label="Recto" />
            <ReliefCard image={draft.backImage} frame={draft.backFrame} label="Verso" />
          </div>
        </div>

        <div className="pgr-panel">
          <h2 className="pgr-h2">Gros plans : coins, bords et surface</h2>
          <div className="pgr-zooms-wrap">
            <FaceZooms image={draft.frontImage} frame={draft.frontFrame} face="front" />
            <FaceZooms image={draft.backImage} frame={draft.backFrame} face="back" />
          </div>
        </div>

        {pageFoot}
      </div>
      </div>
    )
  },
)
