import { useEffect, useMemo, useRef, useState } from 'react'
import { usePreGradeDraft } from '../hooks/usePreGradeDraft'
import { autoGradeFace } from '../utils/pregrade/autoGrade'
import type { SurfaceAuto } from './CardScan'
import { frenchCardName } from '../utils/generations'
import { formatRatio, measureCentering } from '../utils/pregrade/centering'
import { DEFECT_CATEGORIES, defectCategory, suggestGlobalGrade } from '../utils/pregrade/defects'
import { detectCentering, findEdgeNicks } from '../utils/pregrade/autoDetect'
import { scanCardPhoto } from '../utils/cardScan'
import { downloadPreGradePdf, downloadPreGradePng } from '../utils/pregrade/reportPdf'
import { criteriaFromZones, formatGrade } from '../utils/pregrade/scoring'
import type {
  CardIdentity,
  PreGradeLanguage,
  PreGradeSide,
  PreGradeWizardStep,
} from '../utils/pregrade/types'
import type { PsaHuntData } from '../utils/psaHunt'
import type { ScanTarget } from '../utils/scanTargets'
import { mergeZoneScores, type ZoneScoreMap } from '../utils/pregrade/zones'
import { DEFAULT_INSETS, type FrameCorners } from '../utils/pregrade/types'
import { WARP_MARGIN } from '../utils/cardScan'
import { CardScan } from './CardScan'
import { CardIdentityForm } from './pregrade/CardIdentityForm'
import { CenteringWorkbench } from './pregrade/CenteringWorkbench'
import { DefectStudio } from './pregrade/DefectStudio'
import { PhotoStudio } from './PhotoStudio'
import { CardBand, FaceThumb, looksLikeBack } from './pregrade/FaceThumb'
import { PhotoImport } from './pregrade/PhotoImport'
import { MINT_YOUR_CARD_URL, MintYourCardLink } from './PreGradePartner'
import { PreGradeReport } from './pregrade/PreGradeReport'
import { GRADES, GradeGuidePanel, gradeFromId, gradeIndex } from './GradeGuide'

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

/**
 * Parcours strictement dans l'ordre : on ne passe à l'étape suivante qu'en validant
 * la précédente. Centrages, puis défauts sur la carte entière, puis une seule note globale.
 */
type FlowStep =
  | { kind: 'card'; label: string }
  | { kind: 'centering'; side: PreGradeSide; label: string }
  | { kind: 'defects'; side: PreGradeSide; label: string }
  | { kind: 'grade'; label: string }
  | { kind: 'report'; label: string }

const FLOW: FlowStep[] = [
  { kind: 'card', label: 'Carte' },
  { kind: 'centering', side: 'front', label: 'Centrage recto' },
  { kind: 'centering', side: 'back', label: 'Centrage verso' },
  { kind: 'defects', side: 'front', label: 'Défauts recto' },
  { kind: 'defects', side: 'back', label: 'Défauts verso' },
  { kind: 'grade', label: 'Note' },
  { kind: 'report', label: 'Rapport' },
]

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
    cur.kind === 'card' ? 0 : cur.kind === 'centering' ? 2 : cur.kind === 'report' ? 4 : 3
  const [fullscreen, setFullscreen] = useState(false)
  const [confirmNew, setConfirmNew] = useState(false)
  const [studioOpen, setStudioOpen] = useState(false)
  // Écran d'accueil : importer ses photos ou passer par le Studio photo.
  const [importChosen, setImportChosen] = useState(false)
  const [pickedFiles, setPickedFiles] = useState<File[] | null>(null)
  /** Pré-grade lancé : la page passe en plein écran (retour automatique au clic suivant si besoin). */
  function startFullscreen() {
    setFullscreen(true)
    fullscreenRef.current = true
    void rootRef.current?.requestFullscreen?.().catch(() => {})
  }
  const fullscreenRef = useRef(false)
  fullscreenRef.current = fullscreen
  const rootRef = useRef<HTMLElement>(null)
  // Dernières zones connues : les analyses auto du recto et du verso arrivent en même temps.
  const zonesRef = useRef(draft.zones)
  zonesRef.current = draft.zones
  const draftRef = useRef(draft)
  draftRef.current = draft
  const [, setAutoGradeNote] = useState<{ front?: string; back?: string }>({})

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

  const allMarks = [...(draft.faceMarks?.front ?? []), ...(draft.faceMarks?.back ?? [])]
  /** Note conseillée : centrage + défauts marqués (origine et gravité). */
  const suggestedGrade = hasPhotos ? suggestGlobalGrade(centeringGrade ?? 9, allMarks) : null
  const chosenGrade = draft.globalGradeId ? gradeFromId(draft.globalGradeId) : null
  const estimatedGrade = chosenGrade ?? suggestedGrade
  const guideIdx = draft.globalGradeId
    ? Math.max(0, GRADES.findIndex((g) => g.id === draft.globalGradeId))
    : gradeIndex(suggestedGrade ?? 9)
  const setGuideIdx = (i: number) => patch({ globalGradeId: GRADES[i]?.id ?? null })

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
    // Valider l'étape Note confirme la note affichée (même sans l'avoir changée).
    if (cur.kind === 'grade' && !draft.globalGradeId) patch({ globalGradeId: GRADES[guideIdx]?.id ?? null })
    const nextStep = FLOW[flowIdx + 1]
    // Première visite d'une étape Défauts : liste vide. L'analyse auto confond reflets et
    // défauts, donc rien n'est pré-coché : c'est l'utilisateur qui marque ce qu'il voit.
    if (nextStep?.kind === 'defects' && !draft.faceMarks?.[nextStep.side]) {
      patch({ faceMarks: { ...draft.faceMarks, [nextStep.side]: [] } })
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

  /** Reconnaissance automatique de la carte dès que la photo recto est importée. */
  const frontWasBack = useRef(false)
  const [autoId, setAutoId] = useState<
    | { state: 'busy' }
    | { state: 'done'; target: ScanTarget; others: ScanTarget[]; sure: boolean }
    | { state: 'none' }
    | { state: 'moved' }
    | null
  >(null)
  const autoRun = useRef(0)
  async function recognizeFront(image: string | null) {
    if (!image || !scanTargets.length) return
    const run = ++autoRun.current
    setAutoId({ state: 'busy' })
    try {
      const result = await scanCardPhoto(image, scanTargets)
      if (run !== autoRun.current) return
      const top = result.matches[0]
      if (!top) {
        // Le verso a été mis dans la case Recto ? On le range à sa place.
        const d = draftRef.current
        if (await looksLikeBack(image, d.frontFrame).catch(() => false)) {
          if (run !== autoRun.current) return
          const other = draftRef.current.backImage
          if (other) {
            // Recto et verso inversés : on échange les deux photos et on relit le vrai recto.
            patch({ frontImage: other, backImage: image })
            void runAutoDetect('front', other)
            void runAutoDetect('back', image)
            void recognizeFront(other)
            return
          }
          patch({ backImage: image, backFrame: d.frontFrame, backInsets: d.frontInsets, frontImage: null })
          // La photo suivante (recadrage du « verso » en attente) est en fait le recto.
          frontWasBack.current = true
          setAutoId({ state: 'moved' })
          void runAutoDetect('back', image)
          return
        }
        setAutoId({ state: 'none' })
        return
      }
      const sure = result.reliable || (top.visualPct ?? 0) >= 55
      setAutoId({ state: 'done', target: top.target, others: result.matches.slice(1, 6).map((m) => m.target), sure })
      // Remplit la fiche si elle est vide ou si elle venait d'une reconnaissance précédente.
      const cur = draftRef.current.identity
      if (!cur.name.trim() || cur.catalogId) patch({ identity: identityFromScan(top.target, cur) })
    } catch {
      if (run === autoRun.current) setAutoId({ state: 'none' })
    }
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
    potentialGrade: null,
    centeringGrade: centeringGrade ?? 9,
  }

  // Plein écran : vraie API quand elle existe, sinon la page passe par-dessus tout (iPhone).
  useEffect(() => {
    // Le navigateur quitte son plein écran quand on ouvre le choix de fichiers : on garde
    // alors le mode plein écran de la page (fond qui couvre tout), seul le bouton le quitte.
    const onChange = () => {}
    // Le navigateur sort de son plein écran quand il ouvre le choix de fichiers (sécurité,
    // impossible à empêcher) : on y revient dès que possible, au retour du choix de fichiers
    // ou au clic suivant n'importe où (fenêtre de recadrage comprise).
    const reenter = (e: Event) => {
      if (!fullscreenRef.current || document.fullscreenElement) return
      const t = e.target as HTMLElement | null
      if (e.type === 'pointerdown' && t?.closest?.('input[type=file], label:has(input[type=file]), .pregrade-top-actions')) return
      void rootRef.current?.requestFullscreen?.().catch(() => {})
    }
    window.addEventListener('pointerdown', reenter, true)
    window.addEventListener('change', reenter, true)
    window.addEventListener('focus', reenter)
    document.addEventListener('fullscreenchange', onChange)
    return () => {
      document.removeEventListener('fullscreenchange', onChange)
      window.removeEventListener('pointerdown', reenter, true)
      window.removeEventListener('change', reenter, true)
      window.removeEventListener('focus', reenter)
    }
  }, [])
  useEffect(() => {
    document.body.classList.toggle('pregrade-fs-lock', fullscreen)
    return () => document.body.classList.remove('pregrade-fs-lock')
  }, [fullscreen])
  async function toggleFullscreen() {
    if (fullscreen) {
      setFullscreen(false)
      if (document.fullscreenElement) await document.exitFullscreen().catch(() => {})
      return
    }
    setFullscreen(true)
    try {
      await rootRef.current?.requestFullscreen?.()
    } catch {
      /* pas d'API plein écran : la classe suffit */
    }
  }

  const sideMarks = (side: PreGradeSide) => draft.faceMarks?.[side] ?? []
  /** Carte coupée ou collée au bord de la photo : bords, coins et centrage impossibles à juger. */
  const photoIssue = (side: PreGradeSide): string | null => {
    const img = side === 'front' ? draft.frontImage : draft.backImage
    if (!img) return null
    const f = side === 'front' ? draft.frontFrame : draft.backFrame
    const xs = [f.tl.x, f.tr.x, f.br.x, f.bl.x]
    const ys = [f.tl.y, f.tr.y, f.br.y, f.bl.y]
    const cut = [
      Math.min(...xs) < 0.012 ? 'gauche' : '',
      Math.max(...xs) > 0.988 ? 'droite' : '',
      Math.min(...ys) < 0.01 ? 'haut' : '',
      Math.max(...ys) > 0.99 ? 'bas' : '',
    ].filter(Boolean)
    const label = side === 'front' ? 'recto' : 'verso'
    if (cut.length)
      return `Photo du ${label} : la carte touche le bord de la photo (${cut.join(', ')}). Sans fond visible autour, bords, coins et centrage ne peuvent pas être jugés : refais la photo en reculant un peu (Studio photo conseillé).`
    if (draft.centeringMeasured?.[side] === false)
      return `Photo du ${label} : bordures de la carte introuvables. Refais-la sur un fond sombre et uni, avec de la marge autour de la carte.`
    return null
  }
  const issues = [photoIssue('front'), photoIssue('back')].filter(Boolean) as string[]
  const factoryN = allMarks.filter((m) => defectCategory(m.type) === 'factory').length
  const handlingN = allMarks.filter((m) => defectCategory(m.type) === 'handling').length
  const damageN = allMarks.filter((m) => defectCategory(m.type) === 'damage').length

  return (
    <section
      ref={rootRef}
      className={fullscreen ? 'pregrade pregrade-wizard is-fullscreen' : 'pregrade pregrade-wizard'}

    >
      <header className="pregrade-top">
        <div className="pregrade-top-title">
          <h1>Pré-grade</h1>
          {draft.identity.name || draft.frontImage ? (
            confirmNew ? (
              <span className="pregrade-new-confirm">
                Effacer ce pré-grade et repartir de zéro ?
                <button type="button" className="btn ghost" onClick={() => setConfirmNew(false)}>
                  Non
                </button>
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    setConfirmNew(false)
                    setAutoId(null)
                    setImportChosen(false)
                    setPickedFiles(null)
                    reset()
                  }}
                >
                  Oui, nouvelle carte
                </button>
              </span>
            ) : (
              <button type="button" className="pregrade-new-btn" onClick={() => setConfirmNew(true)}>
                ＋ Nouvelle carte
              </button>
            )
          ) : null}
          <p>Estime la note de ta carte à partir de deux photos. Indicatif, pas une note officielle.</p>
        </div>
        <div className="pregrade-top-actions">
          {fullscreen ? (
            <button type="button" className="btn ghost" onClick={() => void toggleFullscreen()} title="Quitter le plein écran">
              ✕ Plein écran
            </button>
          ) : draft.frontImage || draft.backImage ? (
            <button type="button" className="btn ghost" onClick={() => void toggleFullscreen()} title="Revenir en plein écran">
              ⛶ Plein écran
            </button>
          ) : null}
        </div>
      </header>

      <nav className="pregrade-steps" aria-label="Étapes du parcours">
        {FLOW.map((st, i) => {
          const current = i === flowIdx
          const done = flowMax > i && !current
          // On peut revenir sur une étape déjà validée, jamais sauter en avant.
          const reachable = i <= flowMax
          return (
            <button
              key={st.label}
              type="button"
              className={
                current ? 'pregrade-step is-current' : done ? 'pregrade-step is-done' : 'pregrade-step'
              }
              disabled={!reachable || current}
              onClick={() => goFlow(i)}
            >
              <span className="pregrade-step-num" aria-hidden="true">
                {done ? '✓' : i + 1}
              </span>
              <span className="pregrade-step-label">{st.label}</span>
            </button>
          )
        })}
      </nav>

      {exportError && <p className="state-msg error">{exportError}</p>}

      <div className="pregrade-wizard-layout">
        <div className="pregrade-wizard-main">
          <section className="pregrade-panel pregrade-step-panel">
            {step === 0 && !draft.frontImage && !draft.backImage && !importChosen ? (
              <div className="scan-choose pregrade-choose">
                <header className="scan-choose-head">
                  <h2>Tes photos</h2>
                  <p>Tu as déjà les photos recto et verso de ta carte ?</p>
                </header>
                <div className="scan-choose-grid">
                  <label className="scan-choose-btn is-recognize">
                    <input
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => {
                        const files = Array.from(e.target.files ?? [])
                        e.target.value = ''
                        if (!files.length) return
                        setPickedFiles(files)
                        setImportChosen(true)
                        startFullscreen()
                      }}
                    />
                    <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                      <rect x="26" y="28" width="38" height="54" rx="5" className="art-card" />
                      <rect x="56" y="36" width="38" height="54" rx="5" className="art-card" />
                      <path d="M75 20 V44 M66 35 L75 44 L84 35" className="art-frame" />
                    </svg>
                    <strong>Importer mes photos</strong>
                    <small>J’ai déjà le recto et le verso : je les sélectionne tous les deux d’un coup, le pré-grade se lance en plein écran.</small>
                    <span className="scan-choose-cta">Choisir mes photos →</span>
                  </label>
                  <button type="button" className="scan-choose-btn is-pregrade" onClick={() => setStudioOpen(true)}>
                    <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                      <rect x="30" y="34" width="60" height="44" rx="8" className="art-card" />
                      <circle cx="60" cy="56" r="13" className="art-badge" />
                      <circle cx="60" cy="56" r="6" className="art-pic" />
                      <rect x="40" y="28" width="16" height="8" rx="2" className="art-line" />
                    </svg>
                    <strong>Studio photo guidé</strong>
                    <small>Je n’ai pas les photos : le studio m’aide à prendre le recto et le verso parfaits.</small>
                    <span className="scan-choose-cta">Ouvrir le studio →</span>
                  </button>
                  <a className="scan-choose-btn is-mint" href={MINT_YOUR_CARD_URL} target="_blank" rel="noopener noreferrer">
                    <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                      <rect x="34" y="20" width="52" height="76" rx="6" className="art-frame" />
                      <rect x="40" y="28" width="40" height="56" rx="4" className="art-card" />
                      <rect x="46" y="34" width="28" height="20" rx="2" className="art-pic" />
                      <circle cx="84" cy="88" r="14" className="art-badge" />
                      <path d="M78 88l4 4 8-8" className="art-frame" />
                    </svg>
                    <em className="mint-badge">Recommandé par BubbleDex · service externe</em>
                    <strong>Mint Your Card</strong>
                    <small>
                      Une appli d’entraide entre collectionneurs : tu filmes ta carte, au moins 20 membres la notent, gratuitement. En option, tu la scelles dans
                      un étui numéroté, avec un QR code qui prouve son état à un acheteur.
                    </small>
                    <span className="scan-choose-cta">Découvrir Mint Your Card ↗</span>
                    <small className="mint-note">Lien de parrainage</small>
                  </a>
                </div>
              </div>
            ) : step === 0 ? (
              <>
                {autoId?.state === 'busy' ? (
                  <p className="pregrade-autoid is-busy">Reconnaissance de la carte…</p>
                ) : autoId?.state === 'done' ? (
                  <div className={autoId.sure ? 'pregrade-autoid' : 'pregrade-autoid is-check'}>
                    {autoId.target.imageSmall ? <img src={autoId.target.imageSmall} alt="" /> : null}
                    <div>
                      <strong>
                        {autoId.sure ? '✓ Reconnue : ' : 'Probablement : '}
                        {frenchCardName(autoId.target.name)}
                      </strong>
                      <span>
                        {autoId.target.setLabel} · n° {autoId.target.number}
                      </span>
                    </div>
                    {autoId.others.length ? (
                      <div className="pregrade-autoid-alts">
                        <small>Pas la bonne ? Autres possibilités :</small>
                        <div className="pregrade-autoid-alt-list">
                          {autoId.others.slice(0, 5).map((t) => (
                            <button
                              key={t.id}
                              type="button"
                              title={`Choisir ${frenchCardName(t.name)} · ${t.setLabel} ${t.number}`}
                              onClick={() => {
                                patch({ identity: identityFromScan(t, draftRef.current.identity) })
                                setAutoId({
                                  state: 'done',
                                  target: t,
                                  others: [autoId.target, ...autoId.others.filter((o) => o.id !== t.id)],
                                  sure: true,
                                })
                              }}
                            >
                              {t.imageSmall ? <img src={t.imageSmall} alt="" loading="lazy" /> : <span className="pregrade-autoid-noimg" />}
                              <b>{frenchCardName(t.name)}</b>
                              <small>
                                {t.setLabel} · {t.number}
                              </small>
                            </button>
                          ))}
                        </div>
                      </div>
                    ) : null}
                  </div>
                ) : autoId?.state === 'moved' ? (
                  <p className="pregrade-autoid is-check">
                    C’était le dos de la carte : je l’ai mis dans la case Verso. Importe maintenant le recto.
                  </p>
                ) : autoId?.state === 'none' ? (
                  <p className="pregrade-autoid is-check">
                    Carte pas reconnue sur la photo : tape son nom ci-dessous, ou utilise « Scanner pour remplir ».
                  </p>
                ) : null}
                <div className="pregrade-card-cols">
                <div className="pregrade-card-photos">
                <header className="pregrade-panel-head">
                  <div>
                    <h2>Tes photos</h2>
                    <p>Importe le recto et le verso : la carte est reconnue toute seule.</p>
                  </div>
                </header>
                <PhotoImport
                  frontImage={draft.frontImage}
                  backImage={draft.backImage}
                  onFront={(frontImage) => {
                    patch({ frontImage })
                    void runAutoDetect('front', frontImage)
                    void recognizeFront(frontImage)
                  }}
                  onBack={(backImage) => {
                    if (frontWasBack.current && backImage && !draftRef.current.frontImage) {
                      frontWasBack.current = false
                      patch({ frontImage: backImage })
                      void runAutoDetect('front', backImage)
                      void recognizeFront(backImage)
                      return
                    }
                    patch({ backImage })
                    void runAutoDetect('back', backImage)
                  }}
                  embedded
                  initialFiles={pickedFiles}
                />
                </div>
                <div className="pregrade-card-info">
                {issues.map((m) => (
                  <p key={m} className="pregrade-photo-issue">⚠ {m}</p>
                ))}
                <h3 className="pregrade-sub-title">La carte</h3>
                {draft.frontImage ? (
                  <div className="pregrade-bands" aria-label="Nom et numéro lus sur ta photo">
                    <div>
                      <small>Haut de ta carte (nom)</small>
                      <CardBand image={draft.frontImage} frame={draft.frontFrame} part="top" />
                    </div>
                    <div>
                      <small>Bas de ta carte (numéro)</small>
                      <CardBand image={draft.frontImage} frame={draft.frontFrame} part="bottom" />
                    </div>
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={autoId?.state === 'busy' || !scanTargets.length}
                      onClick={() => void recognizeFront(draft.frontImage)}
                      title="Relit le nom et le numéro sur ta photo pour retrouver la carte"
                    >
                      <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                        <path d="M20 11a8 8 0 1 0-2.3 5.7M20 4v7h-7" />
                      </svg>
                      Relancer la reconnaissance
                    </button>
                  </div>
                ) : null}
                <CardIdentityForm
                  value={draft.identity}
                  hunt={hunt}
                  onChange={setIdentity}
                  embedded
                  onOpenScan={scanReady ? () => setScanOpen(true) : undefined}
                />
                </div>
                </div>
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
                {photoIssue(cur.side) ? <p className="pregrade-photo-issue">⚠ {photoIssue(cur.side)}</p> : null}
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

            {cur.kind === 'defects' ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>{cur.label}</h2>
                    <p>
                      Regarde toute la face, essaie les filtres, et marque chaque défaut : coins, bords et
                      surface. Rien à signaler ? Valide simplement.
                    </p>
                  </div>
                </header>
                <DefectStudio
                  key={cur.side}
                  image={cur.side === 'front' ? draft.frontImage : draft.backImage}
                  frame={cur.side === 'front' ? draft.frontFrame : draft.backFrame}
                  marks={sideMarks(cur.side)}
                  faceLabel={cur.side === 'front' ? 'Recto' : 'Verso'}
                  onChange={(marks) =>
                    patch({ faceMarks: { ...draftRef.current.faceMarks, [cur.side]: marks } })
                  }
                />
              </>
            ) : null}

            {cur.kind === 'grade' ? (
              <>
                <header className="pregrade-panel-head">
                  <div>
                    <h2>Note globale</h2>
                    <p>
                      Choisis la note qui décrit le mieux l’état général de la carte, recto et verso. Le
                      guide décrit chaque note.
                    </p>
                  </div>
                </header>
                <div className="pregrade-grade-step">
                  <div className="pregrade-grade-recap">
                    <div className="pregrade-grade-faces">
                      <FaceThumb
                        image={draft.frontImage}
                        frame={draft.frontFrame}
                        marks={sideMarks('front')}
                        label="Recto"
                        onOpen={() => goFlow(FLOW.findIndex((f) => f.kind === 'defects' && f.side === 'front'))}
                      />
                      <FaceThumb
                        image={draft.backImage}
                        frame={draft.backFrame}
                        marks={sideMarks('back')}
                        label="Verso"
                        startAt={sideMarks('front').length + 1}
                        onOpen={() => goFlow(FLOW.findIndex((f) => f.kind === 'defects' && f.side === 'back'))}
                      />
                    </div>
                    <div className="pregrade-grade-suggest">
                      <span>Conseillé d’après tes repères</span>
                      <strong>PSA {suggestedGrade != null ? formatGrade(suggestedGrade) : '—'}</strong>
                      {draft.globalGradeId && suggestedGrade != null && chosenGrade !== suggestedGrade ? (
                        <button
                          type="button"
                          className="pregrade-link-btn"
                          onClick={() => patch({ globalGradeId: null })}
                        >
                          Reprendre la note conseillée
                        </button>
                      ) : null}
                    </div>
                    <ul className="pregrade-grade-facts">
                      <li>
                        <span>Centrage</span>
                        <b>
                          {formatRatio(frontMeasure.lr)} · {formatRatio(frontMeasure.tb)} recto —{' '}
                          {formatRatio(backMeasure.lr)} · {formatRatio(backMeasure.tb)} verso
                        </b>
                        <em>max PSA {formatGrade(centeringGrade ?? 9)}</em>
                      </li>
                      <li>
                        <span>Défauts recto</span>
                        <b>{sideMarks('front').length || 'aucun'}</b>
                      </li>
                      <li>
                        <span>Défauts verso</span>
                        <b>{sideMarks('back').length || 'aucun'}</b>
                      </li>
                      <li className="pregrade-grade-cats">
                        <span>Par origine</span>
                        <b>
                          <i style={{ color: DEFECT_CATEGORIES.factory.color }}>● {factoryN} usine</i>
                          <i style={{ color: DEFECT_CATEGORIES.handling.color }}>● {handlingN} manipulation</i>
                          <i style={{ color: DEFECT_CATEGORIES.damage.color }}>● {damageN} dommage</i>
                        </b>
                      </li>
                    </ul>
                  </div>
                  <div className="pregrade-grade-guide">
                    <p className="stat-label">Ta note</p>
                    <GradeGuidePanel idx={guideIdx} setIdx={setGuideIdx} />
                  </div>
                </div>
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
                <MintYourCardLink />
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
      </div>

      <div className="pregrade-report-offscreen" aria-hidden="true">
        <PreGradeReport ref={offscreenRef} {...reportProps} />
      </div>

      {studioOpen ? (
        <PhotoStudio
          targets={scanTargets}
          onClose={() => setStudioOpen(false)}
          useLabel="Utiliser ces photos"
          onUse={(card) => {
            setStudioOpen(false)
            const identity = card.target
              ? identityFromScan(card.target, draftRef.current.identity)
              : { ...draftRef.current.identity, name: card.name || draftRef.current.identity.name, number: card.number || draftRef.current.identity.number }
            patch({ identity, frontImage: card.front, backImage: card.back })
            void runAutoDetect('front', card.front)
            void runAutoDetect('back', card.back)
            if (card.target) setAutoId({ state: 'done', target: card.target, others: [], sure: true })
            window.setTimeout(startFullscreen, 60)
          }}
        />
      ) : null}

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
    </section>
  )
}

/** Aperçu du rapport réduit à la largeur disponible (le rapport garde sa taille réelle pour l'export). */
function ScaledPreview({ children }: { children: React.ReactNode }) {
  const outer = useRef<HTMLDivElement>(null)
  const inner = useRef<HTMLDivElement>(null)
  const [scale, setScale] = useState(1)
  const [h, setH] = useState<number | undefined>(undefined)
  const [big, setBig] = useState(false)
  useEffect(() => {
    const o = outer.current
    const i = inner.current
    if (!o || !i) return
    const fit = () => {
      const w = i.scrollWidth || 1
      // Les deux pages côte à côte, réduites pour tenir en largeur et dans la hauteur visible.
      const navH = o.closest('.pregrade-step-panel')?.querySelector<HTMLElement>('.pregrade-step-nav')?.offsetHeight ?? 70
      const availH = Math.max(240, window.innerHeight - o.getBoundingClientRect().top - navH - 76)
      // En plein écran sur ordinateur, les pages entières tiennent à l'écran : aucun défilement.
      const whole = !big && !!o.closest('.pregrade.is-fullscreen') && window.innerWidth >= 1100
      const sc = Math.min(1, o.clientWidth / w, whole ? availH / (i.scrollHeight || 1) : 1)
      i.style.marginLeft = `${Math.max(0, (o.clientWidth - w * sc) / 2)}px`
      o.style.maxHeight = `${availH}px`
      setScale(sc)
      setH(i.scrollHeight * sc)
    }
    fit()
    const ro = new ResizeObserver(fit)
    ro.observe(o)
    ro.observe(i)
    return () => ro.disconnect()
  }, [big])
  return (
    <div
      className={big ? 'pregrade-report-preview is-big' : 'pregrade-report-preview'}
      ref={outer}
      style={{ height: h }}
      onClick={() => setBig((v) => !v)}
      title={big ? 'Cliquer pour revoir le rapport entier' : 'Cliquer pour agrandir'}
    >
      <div ref={inner} style={{ transform: `scale(${scale})`, transformOrigin: 'top left', width: 'max-content' }}>
        {children}
      </div>
    </div>
  )
}
