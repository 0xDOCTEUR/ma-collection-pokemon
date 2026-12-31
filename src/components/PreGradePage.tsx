import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreGradeDraft } from '../hooks/usePreGradeDraft'
import { autoGradeFace } from '../utils/pregrade/autoGrade'
import type { SurfaceAuto } from './CardScan'
import { frenchCardName } from '../utils/generations'
import { measureCentering } from '../utils/pregrade/centering'
import { detectCentering, findEdgeNicks } from '../utils/pregrade/autoDetect'
import { downloadPreGradePdf, downloadPreGradePng } from '../utils/pregrade/reportPdf'
import {
  criteriaFromZones,
  finalGrade,
  formatGrade,
  potentialGrade,
} from '../utils/pregrade/scoring'
import type {
  CardIdentity,
  PreGradeLanguage,
  PreGradeSide,
  PreGradeWizardStep,
} from '../utils/pregrade/types'
import type { PsaHuntData } from '../utils/psaHunt'
import type { ScanTarget } from '../utils/scanTargets'
import {
  countUninspectedZones,
  groupNotInspected,
  mergeZoneScores,
  zonesForGroup,
  type ZoneFace,
  type ZoneGroup,
  type ZoneScoreMap,
} from '../utils/pregrade/zones'
import { DEFAULT_INSETS, type FrameCorners } from '../utils/pregrade/types'
import { WARP_MARGIN } from '../utils/cardScan'
import { CardScan } from './CardScan'
import { CardIdentityForm } from './pregrade/CardIdentityForm'
import { CenteringWorkbench } from './pregrade/CenteringWorkbench'
import { InspectionStudio } from './pregrade/InspectionStudio'
import { PhotoImport } from './pregrade/PhotoImport'
import { PreGradeReport } from './pregrade/PreGradeReport'
import { GradeGuidePanel, gradeIndex } from './GradeGuide'

interface Props {
  hunt: PsaHuntData | null
  scanTargets: ScanTarget[]
  scanReady: boolean
  /** Carte envoyée depuis le Scanner (« Pré-grader cette carte ») : remplit l'identité et les photos. */
  incoming?: {
    target: ScanTarget
    previewUrl: string | null
    backUrl: string | null
    /** Surface notée au Scanner en comparant avec et sans flash. */
    surface?: SurfaceAuto | null
  } | null
  onIncomingUsed?: () => void
}

const ENABLE_EDGE_NICKS = false

// Identité et photos réunies sur une seule étape « Carte » (l'étape 1 de l'ancien parcours
// s'affiche donc comme la 0).
/**
 * Parcours strictement dans l'ordre : on ne passe à l'étape suivante qu'en validant
 * la précédente, pour n'oublier aucun centrage ni aucune zone.
 */
type FlowStep =
  | { kind: 'card'; label: string }
  | { kind: 'centering'; side: PreGradeSide; label: string }
  | { kind: 'zones'; face: ZoneFace; group: ZoneGroup; label: string }
  | { kind: 'report'; label: string }

const FLOW: FlowStep[] = [
  { kind: 'card', label: 'Carte' },
  { kind: 'centering', side: 'front', label: 'Centrage recto' },
  { kind: 'centering', side: 'back', label: 'Centrage verso' },
  { kind: 'zones', face: 'front', group: 'corners', label: 'Recto · coins' },
  { kind: 'zones', face: 'front', group: 'edges', label: 'Recto · tranches' },
  { kind: 'zones', face: 'front', group: 'surface', label: 'Recto · surface' },
  { kind: 'zones', face: 'back', group: 'corners', label: 'Verso · coins' },
  { kind: 'zones', face: 'back', group: 'edges', label: 'Verso · tranches' },
  { kind: 'zones', face: 'back', group: 'surface', label: 'Verso · surface' },
  { kind: 'report', label: 'Rapport' },
]

/** Repères du fil d'étapes : chaque bloc couvre plusieurs étapes du parcours. */
const STAGES: Array<{ label: string; from: number; to: number }> = [
  { label: 'Carte', from: 0, to: 0 },
  { label: 'Centrage recto', from: 1, to: 1 },
  { label: 'Centrage verso', from: 2, to: 2 },
  { label: 'Recto', from: 3, to: 5 },
  { label: 'Verso', from: 6, to: 8 },
  { label: 'Rapport', from: 9, to: 9 },
]

const GROUP_HELP: Record<ZoneGroup, string> = {
  corners: 'Regarde chaque coin : pointe nette, pas de blanc, pas d’écrasement.',
  edges: 'Suis chaque tranche : pas de blanc, d’éclat ni d’entaille sur le bord.',
  surface: 'Cherche rayures, griffes, traces, creux ou défauts d’impression.',
}

function languageFromScan(value: string): PreGradeLanguage {
  if (
    value === 'fr' ||
    value === 'en' ||
    value === 'ja' ||
    value === 'de' ||
    value === 'es' ||
    value === 'it'
  ) {
    return value
  }
  return 'other'
}

function identityFromScan(target: ScanTarget, previous: CardIdentity): CardIdentity {
  // Total imprimé seulement s'il est sûr : pour les cartes japonaises il est
  // déduit du catalogue et souvent faux (ex. 212/131 au lieu de 212/172).
  const printed =
    target.printedTotal > 0 && target.language !== 'ja'
      ? `${target.number}/${target.printedTotal}`
      : target.number
  return {
    ...previous,
    name: frenchCardName(target.name),
    number: printed,
    setName: target.setLabel,
    rarity: target.rarity || previous.rarity,
    language: languageFromScan(target.language),
    catalogId: `${target.setId}:${target.number}`,
  }
}

function stepComplete(
  step: PreGradeWizardStep,
  draft: ReturnType<typeof usePreGradeDraft>['draft'],
): boolean {
  switch (step) {
    case 0:
    case 1:
      return draft.identity.name.trim().length > 0 && Boolean(draft.frontImage && draft.backImage)
    case 2:
      return Boolean(draft.frontImage && draft.backImage)
    case 3:
      return true
    case 4:
      return true
    default:
      return false
  }
}

export function PreGradePage({ hunt, scanTargets, scanReady, incoming, onIncomingUsed }: Props) {
  const { draft, patch, setIdentity, reset } = usePreGradeDraft()
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const reportRef = useRef<HTMLDivElement>(null)
  const offscreenRef = useRef<HTMLDivElement>(null)

  const flowIdx = Math.min(FLOW.length - 1, Math.max(0, draft.flowStep ?? 0))
  const flowMax = Math.max(flowIdx, draft.flowMax ?? 0)
  const cur = FLOW[flowIdx]!
  const step: PreGradeWizardStep =
    cur.kind === 'card' ? 0 : cur.kind === 'centering' ? 2 : cur.kind === 'zones' ? 3 : 4
  const [guideIdx, setGuideIdx] = useState(1)
  // Dernières zones connues : les analyses auto du recto et du verso arrivent en même temps.
  const zonesRef = useRef(draft.zones)
  zonesRef.current = draft.zones
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [autoGradeNote, setAutoGradeNote] = useState<{ front?: string; back?: string }>({})

  const hasPhotos = Boolean(draft.frontImage || draft.backImage)
  const hasBothPhotos = Boolean(draft.frontImage && draft.backImage)

  const frontMeasure = useMemo(
    () => measureCentering(draft.frontInsets, 'front'),
    [draft.frontInsets],
  )
  const backMeasure = useMemo(() => measureCentering(draft.backInsets, 'back'), [draft.backInsets])

  // Bordures non détectées : pas de mesure, la face compte 9 (comme une zone non inspectée)
  // au lieu d'un faux 50/50 qui donnait 10.
  const frontCenterGrade = draft.centeringMeasured?.front === false ? 9 : frontMeasure.suggestedGrade
  const backCenterGrade = draft.centeringMeasured?.back === false ? 9 : backMeasure.suggestedGrade
  const centeringGrade = hasPhotos
    ? // Sous-note toujours calculée depuis les mesures (plus de saisie manuelle).
      Math.min(frontCenterGrade, backCenterGrade)
    : null

  const estimatedGrade = hasPhotos
    ? finalGrade(
        frontCenterGrade,
        backCenterGrade,
        draft.corners.grade,
        draft.edges.grade,
        draft.surface.grade,
        {
          corners: groupNotInspected('corners', draft.zones),
          edges: groupNotInspected('edges', draft.zones),
          surface: groupNotInspected('surface', draft.zones),
        },
      )
    : null

  const potential =
    estimatedGrade != null
      ? potentialGrade({
          estimated: estimatedGrade,
          front: frontMeasure,
          back: backMeasure,
          corners: draft.corners.grade,
          edges: draft.edges.grade,
          surface: draft.surface.grade,
        })
      : null

  const uninspected = countUninspectedZones(draft.zones)
  // Le guide suit la note estimée (on peut ensuite le parcourir librement).
  const estRounded = estimatedGrade != null ? Math.floor(estimatedGrade) : null
  useEffect(() => {
    if (estRounded != null) setGuideIdx(gradeIndex(estRounded))
  }, [estRounded])
  const canNext =
    cur.kind === 'card'
      ? stepComplete(0, draft)
      : cur.kind === 'centering'
        ? Boolean(cur.side === 'front' ? draft.frontImage : draft.backImage)
        : true

  function goFlow(next: number) {
    const idx = Math.min(FLOW.length - 1, Math.max(0, next))
    patch({ flowStep: idx, flowMax: Math.max(flowMax, idx) })
    requestAnimationFrame(() =>
      document.querySelector('.pregrade-steps')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
  }

  /** Valider : les zones de la fenêtre sont confirmées avec leur note actuelle. */
  function validateStep() {
    if (!canNext) return
    if (cur.kind === 'zones') {
      const next = { ...draft.zones }
      for (const z of zonesForGroup(cur.group, cur.face)) {
        next[z.id] = { ...next[z.id], inspected: true }
      }
      applyZones(next)
    }
    goFlow(flowIdx + 1)
  }

  /** Message affiché sous le centrage après une détection automatique. */
  const [autoStatus, setAutoStatus] = useState<Record<PreGradeSide, string | null>>({
    front: null,
    back: null,
  })

  async function runAutoDetect(
    side: PreGradeSide,
    image: string | null,
    knownFrame: FrameCorners | null = null,
  ) {
    if (!image) return
    setAutoStatus((s) => ({ ...s, [side]: 'Détection des bords…' }))
    const result = await detectCentering(image, knownFrame, side)
    // Coins et tranches notés automatiquement (blanchiment), sans écraser une zone déjà
    // inspectée à la main. Sans contour détecté, la photo est supposée recadrée sur la carte.
    void (async () => {
      try {
        // Contour incertain : les coins et les tranches seraient cherchés à côté de la carte
        // (faux blanchiment, fausses déchirures). On les laisse à vérifier.
        if (result.confident === false) {
          setAutoGradeNote((n) => ({
            ...n,
            [side]: `${side === 'front' ? 'Recto' : 'Verso'} : contour de la carte incertain sur cette photo, coins et tranches à vérifier à la loupe (ou refais le scan sur un fond uni).`,
          }))
          return
        }
        const auto = await autoGradeFace(image, result.frame, side)
        const merged = { ...zonesRef.current }
        for (const [id, score] of Object.entries(auto.zones)) {
          const key = id as keyof typeof merged
          if (score && !merged[key]?.inspected) merged[key] = score
        }
        // Éclats, entailles, déchirures : le contour de la carte n'est plus droit.
        // Éclats / déchirures repérés sur la photo entière : trop de fausses alertes sur de
        // vraies photos (bord de l'illustration, reflet du tapis), désactivé pour l'instant.
        if (ENABLE_EDGE_NICKS && result.frame) {
          const nicks = await findEdgeNicks(image, result.frame, side)
          for (const nick of nicks) {
            const key = nick.zone as keyof typeof merged
            const zone = merged[key]
            if (!zone || zone.note?.startsWith('Manuel')) continue
            const kind =
              nick.depth >= 0.012
                ? 'Déchirure ou gros éclat probable'
                : nick.depth >= 0.007
                  ? 'Éclat / entaille'
                  : 'Petit éclat'
            // Vu sur une photo : la note ne descend pas sous 7 sans confirmation à la loupe.
            const grade = nick.depth >= 0.012 ? 7 : nick.depth >= 0.007 ? 8 : 8.5
            const mark = {
              x: nick.x,
              y: nick.y,
              r: 0.035,
              type: kind,
              severity: grade >= 8.5 ? ('light' as const) : grade >= 7 ? ('medium' as const) : ('strong' as const),
            }
            merged[key] = {
              ...zone,
              inspected: true,
              grade: Math.min(zone.inspected ? zone.grade : 10, grade),
              note: `Auto : ${kind.toLowerCase()} sur le bord, à confirmer à la loupe`,
              marks: [...(zone.marks ?? []), mark],
            }
          }
        }
        zonesRef.current = merged
        applyZones(merged)
        setAutoGradeNote((n) => ({ ...n, [side]: auto.summary }))
      } catch {
        setAutoGradeNote((n) => ({ ...n, [side]: 'Analyse automatique impossible sur cette photo.' }))
      }
    })()
    const frameKey = side === 'front' ? 'frontFrame' : 'backFrame'
    const insetsKey = side === 'front' ? 'frontInsets' : 'backInsets'
    const gradeKey = side === 'front' ? 'centeringFront' : 'centeringBack'
    const measuredNow = { ...(draftRef.current.centeringMeasured ?? {}), [side]: Boolean(result.insets) }
    draftRef.current = { ...draftRef.current, centeringMeasured: measuredNow }
    patch({ centeringMeasured: measuredNow })
    if (result.frame && result.insets) {
      patch({
        [frameKey]: result.frame,
        [insetsKey]: result.insets,
        [gradeKey]: measureCentering(result.insets, side).suggestedGrade,
      })
      setAutoStatus((s) => ({
        ...s,
        [side]: 'Bords détectés automatiquement. Vérifie-les à la loupe avant de valider.',
      }))
    } else if (result.frame) {
      patch({ [frameKey]: result.frame })
      setAutoStatus((s) => ({
        ...s,
        [side]:
          'Contour de la carte trouvé, mais pas la bordure de l’illustration (carte full art ou reflet ?). Règle les bordures à la main.',
      }))
    } else {
      setAutoStatus((s) => ({
        ...s,
        [side]:
          'Détection impossible sur cette photo. Place le cadre à la main, ou reprends la photo sur un fond uni et sombre.',
      }))
    }
  }

  function applyZones(zones: ZoneScoreMap) {
    const derived = criteriaFromZones(zones)
    patch({
      zones,
      corners: derived.corners,
      edges: derived.edges,
      surface: derived.surface,
    })
  }

  function applyScanResult(
    target: ScanTarget,
    previewUrl: string | null,
    backUrl: string | null = null,
  ) {
    const identity = identityFromScan(target, draft.identity)
    const useFront = Boolean(previewUrl && !draft.frontImage)
    const useBack = Boolean(backUrl && !draft.backImage)
    patch({
      identity,
      ...(useFront ? { frontImage: previewUrl } : {}),
      ...(useBack ? { backImage: backUrl } : {}),
    })
    if (useFront && previewUrl) void runAutoDetect('front', previewUrl)
    if (useBack && backUrl) void runAutoDetect('back', backUrl)
    setScanOpen(false)
  }

  /**
   * Carte envoyée par le Scanner : nouveau pré-grade. Les photos, le centrage et les
   * zones de la carte précédente sont remplacés (avant, une zone déjà notée bloquait la
   * nouvelle analyse, et le rapport reprenait les défauts de l'ancienne carte).
   */
  function startFromScanner(target: ScanTarget, previewUrl: string | null, backUrl: string | null) {
    const zones = mergeZoneScores()
    zonesRef.current = zones
    const m = WARP_MARGIN
    // Photos redressées par le Scanner : la carte occupe tout sauf la marge.
    const known: FrameCorners = {
      tl: { x: m, y: m },
      tr: { x: 1 - m, y: m },
      br: { x: 1 - m, y: 1 - m },
      bl: { x: m, y: 1 - m },
    }
    patch({
      identity: identityFromScan(target, draft.identity),
      frontImage: previewUrl,
      backImage: backUrl,
      frontInsets: { ...DEFAULT_INSETS },
      backInsets: { ...DEFAULT_INSETS },
      frontFrame: known,
      backFrame: known,
      zones,
      ...criteriaFromZones(zones),
      centeringMeasured: {},
    })
    draftRef.current = { ...draftRef.current, centeringMeasured: {} }
    setAutoGradeNote({})
    if (previewUrl) void runAutoDetect('front', previewUrl, known)
    if (backUrl) void runAutoDetect('back', backUrl, known)
    setScanOpen(false)
  }

  // Carte arrivée du Scanner : on remplit une seule fois, puis on prévient l'appelant.
  const incomingDone = useRef<unknown>(null)
  useEffect(() => {
    if (!incoming || incomingDone.current === incoming) return
    incomingDone.current = incoming
    startFromScanner(incoming.target, incoming.previewUrl, incoming.backUrl)
    // Surface (rayures, pocs) mesurée au Scanner avec/sans flash.
    const surf = incoming.surface
    if (surf && (surf.front || surf.back || surf.corners)) {
      const merged = { ...zonesRef.current }
      const put = (id: 'front-surface' | 'back-surface', r?: SurfaceAuto['front']) => {
        if (!r || merged[id]?.inspected) return
        merged[id] = {
          grade: r.grade,
          inspected: true,
          note:
            r.grade >= 10
              ? 'Auto (flash) : aucune rayure, marque ni pli visible'
              : [
                  r.creases?.length ? `pli probable (${r.creases.length})` : '',
                  r.scratches?.length
                    ? `${r.scratches.length} rayure${r.scratches.length > 1 ? 's' : ''} vue${r.scratches.length > 1 ? 's' : ''} à plat et confirmée${r.scratches.length > 1 ? 's' : ''} sous la lumière`
                    : '',
                  r.spots?.length
                    ? `${r.spots.length} marque${r.spots.length > 1 ? 's' : ''} qui ressort${r.spots.length > 1 ? 'ent' : ''} sous le flash`
                    : '',
                ]
                  .filter(Boolean)
                  .join(', ')
                  .replace(/^/, 'Auto (flash) : ') + ', à confirmer à la loupe',
          marks: [
            ...(r.scratches ?? []).map((p) => ({
              x: p.x,
              y: p.y,
              r: 0.05,
              type: 'Rayure',
              severity: 'medium' as const,
            })),
            ...(r.creases ?? []).map((p) => ({
              x: p.x,
              y: p.y,
              r: 0.08,
              type: 'Pli',
              severity: 'strong' as const,
            })),
            ...(r.spots ?? []).map((p) => ({
              x: p.x,
              y: p.y,
              r: 0.035,
              type: 'Rayure / marque',
              severity: r.grade >= 9 ? ('light' as const) : ('medium' as const),
            })),
          ],
        }
      }
      put('front-surface', surf.front)
      put('back-surface', surf.back)
      // Coins vus en gros plan au Scanner : plus fiables que la photo entière, ils
      // passent avant l'analyse automatique de la photo.
      for (const [id, r] of Object.entries(surf.corners ?? {})) {
        const key = id as keyof typeof merged
        if (!(key in merged)) continue
        merged[key] = {
          grade: r.grade,
          inspected: true,
          note:
            r.grade >= 10
              ? 'Auto (gros plan) : aucun blanchiment visible'
              : `Auto (gros plan) : blanchiment probable (~${(r.share * 100).toFixed(1)} % du bord), à confirmer à la loupe`,
          marks: [],
        }
      }
      zonesRef.current = merged
      applyZones(merged)
    }
    onIncomingUsed?.()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incoming])

  async function handleExport(kind: 'png' | 'pdf') {
    const node = offscreenRef.current ?? reportRef.current
    if (!node) {
      setExportError('Aperçu du rapport introuvable.')
      return
    }
    setExporting(kind)
    setExportError(null)
    try {
      const payload = {
        node,
        name: draft.identity.name,
        number: draft.identity.number,
      }
      if (kind === 'png') await downloadPreGradePng(payload)
      else await downloadPreGradePdf(payload)
    } catch {
      setExportError('Impossible d’exporter le rapport. Réessaie.')
    } finally {
      setExporting(null)
    }
  }

  const reportProps = {
    draft,
    frontMeasure,
    backMeasure,
    estimatedGrade: estimatedGrade ?? 9,
    potentialGrade: potential,
    centeringGrade: centeringGrade ?? 9,
  }

  const autoDone = Boolean(autoGradeNote.front || autoGradeNote.back)
  const summaryBlock = (
    <div className="pregrade-summary-card">
      <p className="stat-label">Note estimée</p>
      {estimatedGrade != null ? (
        <>
          <strong className="pregrade-summary-grade">
            PSA {formatGrade(estimatedGrade)}
            {potential != null ? <small> · peut viser {formatGrade(potential)}</small> : null}
          </strong>
          <ul className="pregrade-summary-subs">
            {(
              [
                ['Centrage', centeringGrade ?? 9],
                ['Coins', draft.corners.grade],
                ['Bords', draft.edges.grade],
                ['Surface', draft.surface.grade],
              ] as Array<[string, number]>
            ).map(([label, g]) => (
              <li key={label}>
                <span>{label}</span>
                <em className={g < 10 ? 'is-warn' : undefined}>{formatGrade(g)}</em>
              </li>
            ))}
          </ul>
          {uninspected > 0 ? (
            <p className="pregrade-summary-todo">{uninspected} zone{uninspected > 1 ? 's' : ''} encore à valider</p>
          ) : null}
          {autoDone ? (
            <p className="muted pregrade-auto-note" title={[autoGradeNote.front, autoGradeNote.back].filter(Boolean).join(' ')}>
              Coins et tranches analysés automatiquement. La surface se vérifie à l’œil.
            </p>
          ) : null}
        </>
      ) : (
        <p className="pregrade-summary-empty">Ajoute le recto et le verso pour obtenir une note.</p>
      )}
    </div>
  )

  return (
    <div className="pregrade pregrade-wizard">
      <header className="pregrade-top">
        <div>
          <h1>Pré-grade</h1>
          <p>Estime la note PSA de ta carte à partir de deux photos. Indicatif, pas une note officielle.</p>
        </div>
        <button type="button" className="btn ghost pregrade-reset-btn" onClick={reset}>
          Nouvelle carte
        </button>
      </header>

      <nav className="pregrade-steps" aria-label="Étapes du parcours">
        {STAGES.map((st, i) => {
          const current = flowIdx >= st.from && flowIdx <= st.to
          const done = flowMax > st.to && !current
          // On peut revenir sur une étape déjà validée, jamais sauter en avant.
          const reachable = st.from <= flowMax
          return (
            <button
              key={st.label}
              type="button"
              className={
                current ? 'pregrade-step is-current' : done ? 'pregrade-step is-done' : 'pregrade-step'
              }
              disabled={!reachable || current}
              onClick={() => goFlow(st.from)}
            >
              <span className="pregrade-step-num" aria-hidden="true">
                {done ? '✓' : i + 1}
              </span>
              <span className="pregrade-step-label">
                {st.label}
                {current && st.to > st.from ? (
                  <small>
                    {flowIdx - st.from + 1}/{st.to - st.from + 1}
                  </small>
                ) : null}
              </span>
            </button>
          )
        })}
      </nav>

      {exportError && <p className="state-msg error">{exportError}</p>}

      <div className="pregrade-wizard-layout">
        <div className="pregrade-wizard-main">
          <section className="pregrade-panel pregrade-step-panel">
            {step === 0 ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>Quelle carte ?</h2>
                    <p>Scanne-la ou tape son nom, puis ajoute une photo du recto et du verso.</p>
                  </div>
                </header>
                <CardIdentityForm
                  value={draft.identity}
                  hunt={hunt}
                  onChange={setIdentity}
                  embedded
                  onOpenScan={scanReady ? () => setScanOpen(true) : undefined}
                />
              </>
            ) : null}

            {step === 0 ? (
              <>
                <h3 className="pregrade-sub-title">Photos</h3>
                <PhotoImport
                  frontImage={draft.frontImage}
                  backImage={draft.backImage}
                  onFront={(frontImage) => {
                    patch({ frontImage })
                    void runAutoDetect('front', frontImage)
                  }}
                  onBack={(backImage) => {
                    patch({ backImage })
                    void runAutoDetect('back', backImage)
                  }}
                  embedded
                />
              </>
            ) : null}

            {cur.kind === 'centering' ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>{cur.label}</h2>
                    <p>
                      Les bordures sont détectées toutes seules. Vérifie que le cadre colle à la carte,
                      puis valide.
                    </p>
                  </div>
                </header>
                <div className="pregrade-autodetect">
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() =>
                      void runAutoDetect(cur.side, cur.side === 'front' ? draft.frontImage : draft.backImage)
                    }
                    disabled={!(cur.side === 'front' ? draft.frontImage : draft.backImage)}
                  >
                    Détecter les bords
                  </button>
                  {autoStatus[cur.side] ? (
                    <p className="pregrade-autodetect-status">{autoStatus[cur.side]}</p>
                  ) : null}
                </div>
                {cur.side === 'front' ? (
                  <CenteringWorkbench
                    key="front"
                    side="front"
                    title="Recto"
                    image={draft.frontImage}
                    insets={draft.frontInsets}
                    frame={draft.frontFrame}
                    grade={draft.centeringFront}
                    embedded
                    showMeasures={hasPhotos}
                    onInsetsChange={(frontInsets) => {
                      const m = measureCentering(frontInsets, 'front')
                      patch({ frontInsets, centeringFront: m.suggestedGrade })
                    }}
                    onFrameChange={(frontFrame) => patch({ frontFrame })}
                    onGradeChange={(centeringFront) => patch({ centeringFront })}
                  />
                ) : (
                  <CenteringWorkbench
                    key="back"
                    side="back"
                    title="Verso"
                    image={draft.backImage}
                    insets={draft.backInsets}
                    frame={draft.backFrame}
                    grade={draft.centeringBack}
                    embedded
                    showMeasures={hasPhotos}
                    onInsetsChange={(backInsets) => {
                      const m = measureCentering(backInsets, 'back')
                      patch({ backInsets, centeringBack: m.suggestedGrade })
                    }}
                    onFrameChange={(backFrame) => patch({ backFrame })}
                    onGradeChange={(centeringBack) => patch({ centeringBack })}
                  />
                )}
              </>
            ) : null}

            {cur.kind === 'zones' ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>{cur.label}</h2>
                    <p>{GROUP_HELP[cur.group]} Note chaque zone, puis valide.</p>
                  </div>
                </header>
                <InspectionStudio
                  frontImage={draft.frontImage}
                  backImage={draft.backImage}
                  frontFrame={draft.frontFrame}
                  backFrame={draft.backFrame}
                  zones={draft.zones}
                  onZonesChange={applyZones}
                  embedded
                  lockGroup={cur.group}
                  lockFace={cur.face}
                />
              </>
            ) : null}

            {step === 4 ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>Rapport</h2>
                    <p>Ta note et le détail, prêts à partager.</p>
                  </div>
                  <div className="pregrade-export-actions">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => void handleExport('png')}
                      disabled={exporting != null}
                    >
                      {exporting === 'png' ? 'Image…' : 'Télécharger l’image'}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      onClick={() => void handleExport('pdf')}
                      disabled={exporting != null}
                    >
                      {exporting === 'pdf' ? 'PDF…' : 'PDF'}
                    </button>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={!draft.frontImage && !draft.backImage}
                      onClick={() => {
                        const save = (url: string | null, name: string) => {
                          if (!url) return
                          const a = document.createElement('a')
                          a.href = url
                          a.download = name
                          document.body.appendChild(a)
                          a.click()
                          a.remove()
                        }
                        const base = (draft.identity.name || 'carte').replace(/[^a-zA-Z0-9]+/g, '-')
                        save(draft.frontImage, `${base}-recto.jpg`)
                        window.setTimeout(() => save(draft.backImage, `${base}-verso.jpg`), 400)
                      }}
                    >
                      Photos brutes
                    </button>
                  </div>
                </header>
                <ScaledPreview>
                  <PreGradeReport ref={reportRef} {...reportProps} />
                </ScaledPreview>
              </>
            ) : null}

            <div className="pregrade-step-nav">
              <button
                type="button"
                className="btn ghost"
                disabled={flowIdx === 0}
                onClick={() => goFlow(flowIdx - 1)}
              >
                Précédent
              </button>
              {cur.kind !== 'report' ? (
                <button
                  type="button"
                  className="btn primary"
                  disabled={!canNext}
                  title={!canNext && cur.kind === 'card' ? 'Il faut le nom de la carte et les deux photos' : undefined}
                  onClick={validateStep}
                >
                  {cur.kind === 'card'
                    ? 'Commencer'
                    : `Valider · ${FLOW[flowIdx + 1]?.label ?? ''} →`}
                </button>
              ) : (
                <span className="pregrade-step-nav-hint">
                  {hasBothPhotos ? 'Rapport prêt' : 'Ajoute le recto et le verso'}
                </span>
              )}
            </div>
          </section>
        </div>

        <aside className="pregrade-summary-rail" aria-label="Résumé">
          {summaryBlock}
          <div className="pregrade-guide-card">
            <p className="stat-label">Guide des notes</p>
            <GradeGuidePanel idx={guideIdx} setIdx={setGuideIdx} compact />
          </div>
        </aside>
      </div>

      <div className="pregrade-summary-mobile" aria-label="Résumé">
        {estimatedGrade != null ? (
          <>
            <strong>PSA {formatGrade(estimatedGrade)}</strong>
            <span>
              C {formatGrade(centeringGrade ?? 9)} · Coins {formatGrade(draft.corners.grade)} ·
              Bords {formatGrade(draft.edges.grade)} · Surf. {formatGrade(draft.surface.grade)}
            </span>
            <em>{uninspected > 0 ? `${uninspected} zones` : 'Zones OK'}</em>
          </>
        ) : (
          <span>Pas encore de note — importe les photos</span>
        )}
      </div>

      <div className="pregrade-report-offscreen" aria-hidden="true">
        <PreGradeReport ref={offscreenRef} {...reportProps} />
      </div>

      {scanOpen ? (
        <CardScan
          targets={scanTargets}
          // Ici on cherche seulement quelle carte c'est : les photos recto / verso se mettent juste
          // en dessous, inutile de les redemander dans le scanner.
          defaultPurpose="recognize"
          hideCondition
          confirmLabel="Remplir l’identité"
          confirmOnPick
          onClose={() => setScanOpen(false)}
          onConfirm={(target, _condition, meta) => {
            applyScanResult(target, meta?.previewUrl ?? null, meta?.backUrl ?? null)
          }}
        />
      ) : null}
    </div>
  )
}

/** Aperçu du rapport réduit à la largeur disponible (le rapport garde sa taille réelle pour l'export). */
function ScaledPreview({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [h, setH] = useState<number | undefined>(undefined)
  useEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const fit = () => {
      const w = i.scrollWidth || 1
      const sc = Math.min(1, o.clientWidth / w)
      setScale(sc)
      setH(i.scrollHeight * sc)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(o)
    ro.observe(i)
    return () => ro.disconnect()
  }, [])
  return (
    <div className="pregrade-report-preview" ref={outer} style={{ height: h }}>
      <div ref={inner} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 'max-content' }}>
        {children}
      </div>
    </div>
  )
}
