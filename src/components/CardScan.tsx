import { useEffect, useId, useMemo, useRef, useState } from 'react'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import {
  cardPresent,
  cardSide,
  sameCard,
  softGlareCoverage,
  WARP_MARGIN,
  frameCanvas,
  warpCard,
  conditionLabel,
  deglare,
  extractNumberHits,
  glareMap,
  guessCondition,
  surfaceFromFlash,
  scratchCandidates,
  normalizedCard,
  sameScene,
  sharpness,
  findSpeciesInText,
  fuseScans,
  readZone,
  scanFromZones,
  rankTargetsVisually,
  scanCardPhoto,
  type LooseConditionId,
  type ScanMatch,
  type VisualSignature,
} from '../utils/cardScan'
import { matchesSearchText } from '../utils/frenchNames'
import { frenchCardName } from '../utils/generations'
import type { ScanTarget } from '../utils/scanTargets'
import { deleteScanPhotos, loadScanPhoto, saveScanPhoto, shrinkPhoto } from '../utils/scanPhotos'
import { ZoomViewer } from './ZoomViewer'
import { ScanReport, type ScanWant } from './ScanReport'
import { PhotoStudio } from './PhotoStudio'
import {
  analyzeCornerCloseup,
  detectCardFrame,
  detectCentering,
  framesClose,
  type CornerKey,
} from '../utils/pregrade/autoDetect'
import { measureCentering } from '../utils/pregrade/centering'
import type { CenteringMeasure } from '../utils/pregrade/types'
import { PhotoCropEditor } from './pregrade/PhotoCropEditor'

/** Version grande de la vignette TCGdex (low → high) pour le zoom. */
function largeImage(url: string): string {
  return url.replace(/\/low\.(webp|png|jpg)$/, '/high.$1')
}

interface Props {
  targets: ScanTarget[]
  /** Usage au départ : reconnaître la carte, ou la photographier pour le pré-grade. */
  defaultPurpose?: 'recognize' | 'pregrade'
  /** Mode page (onglet) : pas de bouton Fermer obligatoire. */
  embedded?: boolean
  onClose?: () => void
  /** Masque le choix d’état (ex. remplissage d’identité Pré-grade). */
  hideCondition?: boolean
  /** Libellé du bouton de confirmation. */
  confirmLabel?: string
  /** Choisir une carte dans la liste la valide aussitôt (ex. remplissage Pré-grade). */
  confirmOnPick?: boolean
  /** Second bouton d'action (ex. « Pré-grader cette carte » depuis le Scanner). */
  secondaryAction?: {
    label: string
    onClick: (
      target: ScanTarget,
      meta: { previewUrl: string | null; backUrl?: string | null; surface?: SurfaceAuto | null },
    ) => void
  }
  /** Ajoute une carte scannée à la collection (depuis la liste « Cartes scannées »). */
  onAddToCollection?: (target: ScanTarget) => void
  /** Listes perso, pour y ranger d'un coup les cartes scannées sélectionnées. */
  lists?: { id: string; name: string }[]
  onAddToList?: (listId: string, targets: ScanTarget[]) => void
  onCreateList?: (name: string) => string
  onConfirm: (
    target: ScanTarget,
    conditionId: LooseConditionId,
    meta?: { previewUrl: string | null; backUrl?: string | null },
  ) => void
}

type Step = 'capture' | 'reading' | 'result' | 'error'

type ScanMode = 'direct' | 'precise' | 'photo'

type CapturePhase = 'search' | 'front' | 'front-corners' | 'front-flash' | 'back' | 'back-corners' | 'back-flash'

export interface SurfaceAuto {
  /** spots : marques repérées (position dans la photo redressée, 0..1). */
  front?: { grade: number; share: number; spots?: { x: number; y: number }[]; creases?: { x: number; y: number }[]; scratches?: { x: number; y: number }[] }
  back?: { grade: number; share: number; spots?: { x: number; y: number }[]; creases?: { x: number; y: number }[]; scratches?: { x: number; y: number }[] }
  /** Coins vus en gros plan (zone du pré-grade → blanchiment mesuré). */
  corners?: Record<string, { grade: number; share: number }>
}

/** Angles des photos au flash (la carte est inclinée, le téléphone ne bouge pas). */
const FLASH_ANGLES: { id: 'left' | 'right' | 'up' | 'down'; label: string }[] = [
  { id: 'left', label: '💡 Lampe basse à GAUCHE' },
  { id: 'right', label: '💡 Lampe basse à DROITE' },
  { id: 'up', label: '💡 Lampe basse en HAUT' },
  { id: 'down', label: '💡 Lampe basse en BAS' },
]

const CORNER_ORDER: { key: CornerKey; label: string }[] = [
  { key: 'tl', label: 'HAUT GAUCHE' },
  { key: 'tr', label: 'HAUT DROIT' },
  { key: 'br', label: 'BAS DROIT' },
  { key: 'bl', label: 'BAS GAUCHE' },
]

const SCAN_MODES: { id: ScanMode; label: string; hint: string }[] = [
  {
    id: 'direct',
    label: 'Auto',
    hint: 'Le plus rapide (2 à 3 s). Pour une carte sans sleeve, sous une lumière normale.',
  },
  // Turbo retiré : lecture allégée = moins de noms et de numéros lus, donc plus d'images
  // nécessaires avant d'être sûr. Au final c'était le mode le plus lent.
  {
    id: 'precise',
    label: 'Précis',
    hint: 'Carte en sleeve ou toploader, holo qui brille, ou quand Auto hésite : tu vises le nom, puis le numéro.',
  },
  { id: 'photo', label: 'Photo', hint: 'Pas de caméra en direct, ou une photo / capture d’écran déjà prise.' },
]

interface TrayItem {
  key: string
  targetId: string
  conditionId: LooseConditionId
  added?: boolean
  /** Une photo de la carte est rangée sur l'appareil (pour le Pré-grade). */
  hasPhoto?: boolean
}

const TRAY_KEY = 'bubbledex-scan-tray'

function loadTray(): TrayItem[] {
  try {
    const raw = localStorage.getItem(TRAY_KEY)
    const parsed = raw ? (JSON.parse(raw) as TrayItem[]) : []
    return Array.isArray(parsed) ? parsed.filter((i) => i && typeof i.targetId === 'string') : []
  } catch {
    return []
  }
}

export function CardScan({
  targets,
  embedded = false,
  onClose,
  hideCondition = false,
  confirmLabel,
  confirmOnPick = false,
  secondaryAction,
  onAddToCollection,
  lists = [],
  onAddToList,
  onCreateList,
  onConfirm,
  defaultPurpose,
}: Props) {
  const titleId = useId()
  /**
   * Deux usages bien séparés : « Reconnaître » (plusieurs images fusionnées pour lire la
   * carte malgré les reflets, puis carte suivante) et « Pré-grader » (UNE vraie photo par
   * face, la meilleure, plus gros plans des coins et flash).
   */
  const [purpose, setPurpose] = useState<'recognize' | 'pregrade'>(defaultPurpose ?? 'recognize')
  /** Caméra éteinte tant que l'usage n'est pas choisi (sinon il reconnaissait avant le choix). */
  const [chosen, setChosen] = useState(defaultPurpose != null)
  // Zoom et lumière : réglés tout seuls, les curseurs restent cachés tant qu'on n'en a pas besoin.
  const [showTools, setShowTools] = useState(false)
  const purposeRef = useRef(purpose)
  purposeRef.current = purpose
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const signatureRef = useRef<VisualSignature | null>(null)
  const [step, setStep] = useState<Step>('capture')
  const [zoom, setZoom] = useState<{
    src: string
    fallback?: string
    title: string
  } | null>(null)
  const [readingStatus, setReadingStatus] = useState('Lecture du nom et du numéro…')
  const [message, setMessage] = useState<string | null>(null)
  const [manualBusy, setManualBusy] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  /** Verso choisi en même temps que le recto (sert au pré-grade). */
  const [backUrl, setBackUrl] = useState<string | null>(null)
  /** Photos du pré-grade : une seule vraie image par face (pas de reconstruction). */
  const [pregradeUrls, setPregradeUrls] = useState<{ front: string | null; back: string | null } | null>(null)
  /** Toutes les photos prises (faces + angles sous la lumière), à télécharger. */
  const [allShots, setAllShots] = useState<{ name: string; url: string }[]>([])
  const [matches, setMatches] = useState<ScanMatch[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [conditionId, setConditionId] = useState<LooseConditionId>('nm')
  const [, setConditionReason] = useState('')
  const [cameraReady, setCameraReady] = useState(false)
  const [manualNumber, setManualNumber] = useState('')
  const [manualName, setManualName] = useState('')
  /** « Ce n'est pas ma carte » : autres propositions et recherche à la main. */
  const [wrongOpen, setWrongOpen] = useState(false)
  const [studioOpen, setStudioOpen] = useState(false)
  /** Ce que veut l'utilisateur après un scan : juste le prix, ou un mini rapport d'état. */
  const [scanWant, setScanWant] = useState<ScanWant>(() => {
    try {
      return localStorage.getItem('bubbledex-scan-want') === 'report' ? 'report' : 'price'
    } catch {
      return 'price'
    }
  })
  /** Photo importée en attente de recadrage (cadre placé automatiquement, ajustable). */
  const [cropSrc, setCropSrc] = useState<string | null>(null)
  /** Auto : la caméra est analysée en continu, sans appuyer sur « Prendre la photo ». */
  /** Un seul mode à la fois : direct, direct turbo, précis (3 visées) ou photo manuelle. */
  const [scanMode, setScanMode] = useState<ScanMode>('direct')
  const liveOn = scanMode !== 'photo'
  const [liveStatus, setLiveStatus] = useState('')
  /** Photo sans reflet : nombre d'images réunies (0 à 5). */
  const [deglareCount, setDeglareCount] = useState(0)
  /**
   * Après la reconnaissance : finir la photo sans reflet du recto, puis photographier le verso,
   * et seulement alors estimer l'état (sur une image complète des deux faces).
   */
  const [wantBack, setWantBack] = useState(true)
  const skipBackRef = useRef(false)
  const [capturePhase, setCapturePhase] = useState<CapturePhase>('search')
  const capturePhaseRef = useRef<CapturePhase>('search')
  capturePhaseRef.current = capturePhase
  /** Le verso ne se photographie qu'après « Verso prêt » (le temps de retourner la carte). */
  const readyBackRef = useRef(false)
  /** Passage lumière rasante : photo prise à la main (bouton), ou angle passé. */
  const angleShotRef = useRef<'shoot' | 'skip' | 'undo' | null>(null)
  /** Photo de face : déclenchée à la main (bouton 📸) plutôt qu'au décompte. */
  const [manualShot, setManualShot] = useState(true)
  const manualShotRef = useRef(true)
  manualShotRef.current = manualShot
  const faceShotRef = useRef(false)
  /** « ↩ Refaire » : revient à l'étape précédente (photo de face ou coin). */
  const undoStepRef = useRef(false)
  const [angleOk, setAngleOk] = useState(false)
  /** Angle estimé de la carte pendant le passage lumière (null = carte pas vue). */
  const [, setAngleDeg] = useState<number | null>(null)
  /** Flash : recto et verso photographiés aussi avec la lampe, pour faire ressortir rayures et pocs. */
  // Flash : seulement pour repérer rayures et plis (plusieurs angles) ; la photo du rapport,
  // elle, est toujours prise sans flash.
  // Passage à la lampe retiré à ta demande : recto, verso et gros plans des 4 coins seulement.
  const [wantFlash] = useState(false)
  /** Gros plan des 4 coins de chaque face (pris en compte par le pré-grade). */
  const [wantCorners, setWantCorners] = useState(true)
  const skipCornerRef = useRef<'one' | 'all' | null>(null)
  const [cornerStep, setCornerStep] = useState(0)
  /** Guide de cadrage des faces : contour vu, et conseil (téléphone à plat, reflet…). */
  const [faceGuide, setFaceGuide] = useState<{
    quad: { x: number; y: number }[]
    ok: boolean
    hint: string
  } | null>(null)
  /** Guide du gros plan : coin visé, et coin vu (position dans l'image) ou non. */
  const [cornerGuide, setCornerGuide] = useState<{
    key: CornerKey
    at: { x: number; y: number } | null
    edges: Array<{ x1: number; y1: number; x2: number; y2: number }>
    /** Conseil en gros au centre de l'image. */
    hint: string
    ok: boolean
  } | null>(null)
  const [torchOk, setTorchOk] = useState(false)
  /** Surface notée en comparant avec/sans flash (transmise au pré-grade). */
  const [surfaceAuto, setSurfaceAuto] = useState<SurfaceAuto | null>(null)
  /** Correction d'exposition proposée par la caméra (null = non réglable). */
  const exposureRef = useRef<{ min: number; max: number; step?: number } | null>(null)
  /** Luminosité / contraste de l'aperçu, réglés automatiquement (filtre CSS). */
  const [previewFilter, setPreviewFilter] = useState<string | undefined>(undefined)
  /** Lumière mesurée sur la carte (0..255) et réglage manuel de l'utilisateur (-2..+2). */
  const [lightLevel, setLightLevel] = useState<number | null>(null)
  const [lightAdjust, setLightAdjust] = useState(0)
  const lightAdjustRef = useRef(0)
  lightAdjustRef.current = lightAdjust
  async function setTorch(on: boolean) {
    const track = streamRef.current?.getVideoTracks()[0]
    if (!track || !torchOk) return
    try {
      // Avec le flash, l'image est un peu assombrie pour ne pas brûler la carte (bords
      // et coins restent lisibles) ; sans flash, retour au réglage normal.
      const ev = exposureRef.current
      const comp = ev ? (on ? ev.min : Math.min(ev.max, Math.max(ev.min, evRef.current))) : null
      await track.applyConstraints({
        advanced: [{ torch: on, ...(comp != null ? { exposureCompensation: comp } : {}) } as MediaTrackConstraintSet],
      })
      // Laisse le temps à l'exposition de s'adapter.
      await new Promise((r) => window.setTimeout(r, on ? 500 : 250))
    } catch {
      /* lampe indisponible */
    }
  }
  /** Centrage mesuré sur les photos complètes du recto et du verso (estimation). */
  const [, setCentering] = useState<{ front?: CenteringMeasure; back?: CenteringMeasure } | null>(null)
  /** Aperçu de la photo sans reflet (rouge = encore un reflet) et part de carte propre. */
  const [deglareView, setDeglareView] = useState<{ preview: string; coverage: number } | null>(null)
  /** Part de l'image brûlée par un reflet (pixels blancs saturés au centre). */
  const [glareShare, setGlareShare] = useState(0)
  /** Auto n'arrive pas à lire la carte depuis plusieurs images : on donne les vraies causes. */
  const [stuck, setStuck] = useState(false)
  const [tipsOpen, setTipsOpen] = useState(() => {
    try {
      return localStorage.getItem('bubbledex-scan-tips') !== 'closed'
    } catch {
      return true
    }
  })
  /** Passage avec flash : avancement des photos (null = pas en cours). */
  const [flashProgress, setFlashProgress] = useState<number | null>(null)
  /** Turbo : lecture allégée à chaque image, les images suivantes se complètent. */
  const turbo = false
  /**
   * Mode précis (3 visées) : on vise de près le nom, puis le numéro, puis si besoin toute la carte.
   * Le texte remplit l'écran : il est bien mieux lu, même sous sleeve ou sur une full art.
   */
  const precise = scanMode === 'precise'
  const [preciseStep, setPreciseStep] = useState<'name' | 'number' | 'card'>('name')
  const preciseRef = useRef<{ nameText: string; numberText: string; number: string; skip: boolean }>({
    nameText: '',
    numberText: '',
    number: '',
    skip: false,
  })
  const [preciseNote, setPreciseNote] = useState('')
  /**
   * Zoom : reculer le téléphone et zoomer évite que la lumière se reflète droit dans l'objectif.
   * Zoom de la caméra quand le téléphone le permet, sinon zoom numérique (recadrage).
   */
  const [zoomLevel, setZoomLevel] = useState(1)
  const zoomRef = useRef(1)
  zoomRef.current = zoomLevel
  // Luminosité automatique : la caméra est éclaircie (exposition, si le téléphone le
  // permet) et l'aperçu à l'écran rehaussé quand la scène est sombre ou terne, pour bien
  // voir les détails (bords, coins, blanchiment). Rien ne change quand c'est déjà bon.
  const evRef = useRef(0)
  useEffect(() => {
    if (!cameraReady || step !== 'capture') {
      setPreviewFilter(undefined)
      return
    }
    const probe = document.createElement('canvas')
    probe.width = 48
    probe.height = 64
    const ctx = probe.getContext('2d', { willReadFrequently: true })
    const timer = window.setInterval(() => {
      const video = videoRef.current
      if (!ctx || !video || !video.videoWidth) return
      // Zone centrale (là où est la carte).
      const vw = video.videoWidth
      const vh = video.videoHeight
      ctx.drawImage(video, vw * 0.2, vh * 0.15, vw * 0.6, vh * 0.7, 0, 0, 48, 64)
      const d = ctx.getImageData(0, 0, 48, 64).data
      const lums: number[] = []
      for (let i = 0; i < d.length; i += 4) lums.push(d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11)
      lums.sort((a, b) => a - b)
      const mean = lums.reduce((a, b) => a + b, 0) / lums.length
      const p5 = lums[Math.floor(lums.length * 0.05)]!
      const p95 = lums[Math.floor(lums.length * 0.95)]!
      const flash = capturePhaseRef.current === 'front-flash' || capturePhaseRef.current === 'back-flash'
      setLightLevel(Math.round(mean))
      setGlareShare(lums.filter((v) => v >= 248).length / lums.length)
      const manual = Math.pow(1.25, lightAdjustRef.current)
      const bright = flash ? manual : Math.min(2.2, Math.max(0.6, Math.max(1, 125 / Math.max(30, mean)) * manual))
      const contrast = Math.min(1.5, Math.max(1, 170 / Math.max(40, p95 - p5)))
      setPreviewFilter(
        Math.abs(bright - 1) > 0.05 || contrast > 1.05
          ? `brightness(${bright.toFixed(2)}) contrast(${contrast.toFixed(2)})`
          : undefined,
      )
      // Exposition de la caméra elle-même (meilleures photos, pas seulement l'aperçu).
      const ev = exposureRef.current
      const track = streamRef.current?.getVideoTracks()[0]
      if (ev && track && !flash) {
        const step = ev.step || 0.33
        // Réglage manuel : décale la cible de luminosité de la caméra.
        const target = 135 * Math.pow(1.2, lightAdjustRef.current)
        let next = evRef.current
        if (mean < target - 45) next = Math.min(ev.max, Math.min(2, next + step))
        else if (mean > target + 50) next = Math.max(ev.min, next - step)
        else if (Math.abs(mean - target) < 20 && next > 0 && lightAdjustRef.current <= 0) next = Math.max(0, next - step)
        if (next !== evRef.current) {
          evRef.current = next
          void track
            .applyConstraints({ advanced: [{ exposureCompensation: next } as MediaTrackConstraintSet] })
            .catch(() => undefined)
        }
      }
    }, 700)
    return () => window.clearInterval(timer)
  }, [cameraReady, step])
  const [zoomRange, setZoomRange] = useState<{ min: number; max: number; step: number; native: boolean }>({
    min: 1,
    max: 3,
    step: 0.1,
    native: false,
  })
  /** Chaque nouvelle analyse invalide les résultats du mode direct encore en cours. */
  const scanRunRef = useRef(0)
  /** Résultat trouvé en mode direct : une seule carte affichée (les autres sur demande). */
  const [, setLiveFound] = useState(false)
  /**
   * Le résultat du mode direct apparaît sans prévenir et décale l'écran : on bloque les boutons
   * un court instant, pour qu'un doigt posé au mauvais endroit n'ajoute pas une carte par erreur.
   */
  const [actionsLocked, setActionsLocked] = useState(false)
  const resultTopRef = useRef<HTMLDivElement>(null)
  const [, setShowAllMatches] = useState(true)
  /** Cartes gardées au fil des scans, à ajouter ensuite à la collection ou à une liste. */
  const [tray, setTray] = useState<TrayItem[]>(() => loadTray())
  useEffect(() => {
    try {
      localStorage.setItem(TRAY_KEY, JSON.stringify(tray))
    } catch {
      /* stockage plein ou indisponible : la liste reste pour cette session */
    }
  }, [tray])
  /** Sélection multiple dans « Cartes scannées » (clés des lignes). */
  const [traySel, setTraySel] = useState<Set<string>>(() => new Set())
  const [trayNote, setTrayNote] = useState<string | null>(null)
  const targetsById = useMemo(() => new Map(targets.map((t) => [t.id, t])), [targets])
  const trayRows = tray
    .map((item) => ({ item, target: targetsById.get(item.targetId) }))
    .filter((row): row is { item: TrayItem; target: ScanTarget } => Boolean(row.target))

  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!chosen) return
    let cancelled = false
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setMessage('Cet appareil n’a pas de caméra utilisable. Choisis une photo à la place.')
          return
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            // Plus de définition : le zoom numérique et la lecture du numéro en profitent.
            width: { ideal: 1920 },
            height: { ideal: 1080 },
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        // Zoom de la caméra (Android Chrome surtout) : on récupère ses limites si elle le propose.
        const track = stream.getVideoTracks()[0]
        const caps = (track?.getCapabilities?.() ?? {}) as {
          zoom?: { min: number; max: number; step?: number }
          torch?: boolean
          exposureMode?: string[]
          whiteBalanceMode?: string[]
          focusMode?: string[]
          exposureCompensation?: { min: number; max: number; step?: number }
        }
        setTorchOk(Boolean(caps.torch))
        // Luminosité, couleurs et mise au point réglées en continu par le téléphone quand il
        // le permet (la carte reste bien exposée même si la lumière change).
        const auto: Record<string, string> = {}
        if (caps.exposureMode?.includes('continuous')) auto.exposureMode = 'continuous'
        if (caps.whiteBalanceMode?.includes('continuous')) auto.whiteBalanceMode = 'continuous'
        if (caps.focusMode?.includes('continuous')) auto.focusMode = 'continuous'
        if (Object.keys(auto).length) {
          void track.applyConstraints({ advanced: [auto as MediaTrackConstraintSet] }).catch(() => undefined)
        }
        exposureRef.current = caps.exposureCompensation ?? null
        if (caps.zoom && caps.zoom.max > caps.zoom.min) {
          setZoomRange({
            min: caps.zoom.min,
            max: Math.min(caps.zoom.max, 8),
            step: caps.zoom.step || 0.1,
            native: true,
          })
          setZoomLevel(caps.zoom.min)
        }
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setCameraReady(true)
        }
      } catch {
        if (!cancelled) {
          setMessage('Caméra refusée ou indisponible. Choisis une photo à la place.')
        }
      }
    })()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
      setCameraReady(false)
    }
  }, [chosen])

  async function analyze(blob: Blob) {
    setStep('reading')
    setReadingStatus('Recadrage de la carte…')
    setMessage(null)
    setManualNumber('')
    setManualName('')
    signatureRef.current = null
    const run = ++scanRunRef.current
    try {
      const result = await scanCardPhoto(blob, targets, setReadingStatus)
      if (run !== scanRunRef.current) return
      applyResult(result)
    } catch (error) {
      if (run !== scanRunRef.current) return
      setStep('error')
      setMessage(error instanceof Error ? error.message : 'Le scan a échoué.')
    }
  }

  function applyResult(result: Awaited<ReturnType<typeof scanCardPhoto>>, fromLive = false) {
    setLiveFound(fromLive)
    if (fromLive) {
      setActionsLocked(true)
      window.setTimeout(() => setActionsLocked(false), 1200)
      if (navigator.vibrate) navigator.vibrate(60)
      window.setTimeout(
        () => resultTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
        50,
      )
    }
    setShowAllMatches(!fromLive)
    setMessage(null)
    setManualNumber('')
    setManualName('')
    {
      signatureRef.current = result.visualSignature
      setPreviewUrl(result.previewUrl)
      setMatches(result.matches)
      setSelectedId(result.matches[0]?.target.id ?? null)
      // Recherche à la main pré-remplie avec la carte trouvée (le texte lu peut être faux :
      // « Résistance » lu sur la carte donnait un nom inventé).
      const top = result.matches[0]?.target
      if (top) {
        setManualNumber(top.number)
        setManualName(frenchCardName(top.name))
      } else {
        if (result.numbers[0]) setManualNumber(result.numbers[0])
        if (result.names[0]) setManualName(result.names[0])
      }
      setWrongOpen(false)
      // Depuis une photo de téléphone, l'état et le centrage ne sont pas fiables : on part de
      // Near Mint et c'est l'utilisateur qui choisit (le vrai examen se fait dans Pré-grade).
      if (purposeRef.current === 'recognize') {
        setConditionId('nm')
        setConditionReason('')
      } else {
        setConditionId(result.condition.id)
        setConditionReason(result.condition.reason)
      }
      if (result.matches.length === 0) {
        const lu = [
          result.names[0] ? `nom « ${result.names[0]} »` : '',
          result.numbers[0] ? `n° ${result.numbers[0]}` : '',
        ]
          .filter(Boolean)
          .join(', ')
        setMessage(
          lu
            ? `Pas de carte assez sûre (lu : ${lu}). Tape juste le nom du Pokémon ci-dessous : la photo aidera à retrouver la bonne carte.`
            : 'Le texte de cette photo est trop flou ou trop brillant. Tape juste le nom du Pokémon ci-dessous (ex. Maganon ou Mewtwo) : on compare ensuite visuellement avec ta photo.',
        )
      }
      setStep('result')
    }
  }

  /** Image de la caméra, recadrée comme le cadre jaune affiché à l'écran. */
  async function grabFrame(): Promise<Blob | null> {
    const video = videoRef.current
    if (!video || !cameraReady || !video.videoWidth) return null
    const sourceW = video.videoWidth
    const sourceH = video.videoHeight
    // Zoom numérique : on ne garde que le centre, comme l'image agrandie affichée à l'écran.
    const digital = digitalZoomRef.current
    const sw = (sourceW * 0.76) / digital
    const sh = (sourceH * 0.84) / digital
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(sw)
    canvas.height = Math.round(sh)
    const context = canvas.getContext('2d')
    if (!context) return null
    context.drawImage(
      video,
      (sourceW - sw) / 2,
      (sourceH - sh) / 2,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    )
    return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92))
  }

  // Auto : on analyse l'image de la caméra en boucle, une analyse à la fois.
  // La carte est proposée dès qu'elle est sûre : très ressemblante, ou la même deux fois de suite.
  useEffect(() => {
    if (!liveOn || precise || step !== 'capture' || !cameraReady || cropSrc) return
    let stopped = false
    let previousTop: string | null = null
    /** Dernières images de la même carte : on réunit ce que chacune a pu lire. */
    let recent: Awaited<ReturnType<typeof scanCardPhoto>>[] = []
    /** Cartes des dernières images, superposées pour effacer les reflets. */
    let layers: HTMLCanvasElement[] = []
    let bestSharp = 0
    let misses = 0
    setStuck(false)
    let frames = 0
    let sameTop = 0
    let emptyFrames = 0
    /** Phases après reconnaissance : finir le recto, puis le verso. */
    let phase: CapturePhase | 'done' = 'search'
    let found: Awaited<ReturnType<typeof scanCardPhoto>> | null = null
    let phaseFrames = 0
    /**
     * photo : la VRAIE photo (une seule image), celle du pré-grade ; rebuilt : la photo
     * reconstruite sans reflet (plusieurs images), pour l'affichage du résultat seulement.
     * align : écart des 4 coins par rapport au cadre idéal (0 = parfait).
     */
    type Shot = {
      photo: HTMLCanvasElement
      card: HTMLCanvasElement
      coverage: number
      score: number
      align?: number
      rebuilt?: HTMLCanvasElement | null
      /** Image caméra d'origine et contours, pour refaire la photo en haute définition. */
      src?: {
        fc: HTMLCanvasElement
        fr: NonNullable<ReturnType<typeof detectCardFrame>>
        check: ReturnType<typeof detectCardFrame>
      }
    }
    const photos: {
      front?: Shot | null
      frontFlash?: Shot | null
      /** Photos au flash sous plusieurs angles (une rayure n'accroche la lumière que sous certains). */
      frontFlashes?: HTMLCanvasElement[]
      backFlashes?: HTMLCanvasElement[]
      back?: Shot | null
      backFlash?: Shot | null
      corners: Record<string, { grade: number; share: number }>
      notes: string[]
    } = { notes: [], corners: {} }
    /** Dernier contour trouvé sans flash, par face (repris si le flash gêne la détection). */
    const lastFrames: { front?: ReturnType<typeof detectCardFrame>; back?: ReturnType<typeof detectCardFrame> } = {}
    let missPhase: string = ''
    let phaseMisses = 0
    let badWarps = 0
    let notSame = 0
    let flashStep = 0
    let notReady = 0
    let flashSettled = ''
    const ORDER = ['front', 'front-flash', 'front-corners', 'back', 'back-flash', 'back-corners'] as const
    const nextPhase = (p: string): CapturePhase | 'done' => {
      for (let i = ORDER.indexOf(p as (typeof ORDER)[number]) + 1; i < ORDER.length; i += 1) {
        const q = ORDER[i]!
        if (q.endsWith('flash') && !wantFlash) continue
        if (q.endsWith('corners') && !wantCorners) continue
        if (q.startsWith('back') && !wantBack) continue
        return q
      }
      return 'done'
    }
    const enterPhase = async (): Promise<boolean> => {
      // true = scan fini
      await setTorch(false)
      setFlashProgress(null)
      if (phase === 'back') {
        readyBackRef.current = false
        setCapturePhase('back')
        if (navigator.vibrate) navigator.vibrate([40, 60, 40])
      } else if (phase === 'done') {
        finishAll()
        return true
      } else {
        setCapturePhase(phase)
        if (navigator.vibrate) navigator.vibrate(40)
      }
      return false
    }
    let lastFlashFrame = null as { frame: NonNullable<ReturnType<typeof detectCardFrame>>; at: number } | null
    let searchTick = 0
    let lastComposite: HTMLCanvasElement | null = null
    let lastView: ReturnType<typeof glareMap> | null = null
    let cornerIdx = 0
    let cornerFrames = 0
    skipCornerRef.current = null
    readyBackRef.current = false
    /**
     * Meilleure VRAIE image de la face en cours (la moins éblouie, puis la plus nette).
     * C'est elle qui est gardée pour le résultat et le pré-grade : la photo reconstruite
     * sert à lire la carte, mais un montage peut masquer ou inventer un défaut.
     */
    const shots: { best: Shot | null } = { best: null }
    /** Images redressées de la face en cours (pour la photo reconstruite). */
    let phaseWarps: HTMLCanvasElement[] = []
    const considerShot = (
      photo: HTMLCanvasElement,
      card: HTMLCanvasElement,
      align = 0,
      src?: Shot['src'],
    ) => {
      // Reflet brûlé (zones blanches) ET reflet diffus (zone délavée par une lampe).
      // (Le dessin lui-même a des zones claires et ternes : sous 88 seulement, c'est un reflet.)
      const soft = softGlareCoverage(card)
      const coverage = Math.min(glareMap(card, 80).coverage, soft < 88 ? soft : 100)
      // Sans reflet d'abord, puis coins bien alignés, puis netteté.
      const score = coverage * 4 - align * 3000 + Math.min(100, sharpness(card) / 4)
      if (!shots.best || score > shots.best.score) shots.best = { photo, card, coverage, score, align, src }
    }
    /** Photo du pré-grade en haute définition (2 fois plus de pixels de chaque côté). */
    const hiRes = (shot: Shot | null): Shot | null => {
      if (!shot?.src) return shot
      const { fc, fr, check } = shot.src
      let hi = warpCard(fc, fr, 2)
      if (check) hi = warpCard(hi, check, 2)
      return { ...shot, photo: hi }
    }
    // Décompte 3-2-1 avant chaque photo : on ne bouge plus, la photo part à la fin.
    let countdownAt = 0
    let lastPos: { x: number; y: number; s: number } | null = null
    const countdown = (pos: { x: number; y: number; s: number }): number => {
      const moved =
        lastPos != null &&
        (Math.abs(pos.x - lastPos.x) > 0.025 || Math.abs(pos.y - lastPos.y) > 0.025 || Math.abs(pos.s - lastPos.s) > 0.03)
      lastPos = pos
      if (moved || !countdownAt) countdownAt = Date.now()
      // 1,5 s immobile suffit : tout mouvement relance le décompte, la netteté est vérifiée après.
      return Math.max(0, 1500 - (Date.now() - countdownAt))
    }
    const resetCountdown = () => {
      countdownAt = 0
      lastPos = null
    }
    let uncertain = false
    skipBackRef.current = false
    setCapturePhase('search')
    setDeglareCount(0)
    setDeglareView(null)
    setFlashProgress(null)
    const TILTS = [
      'incline un peu la carte vers la gauche',
      'incline-la un peu vers la droite',
      'penche-la légèrement vers toi',
    ]
    const order = LOOSE_CONDITIONS.map((c) => c.id as string)
    const worse = (
      a: ReturnType<typeof guessCondition> | null,
      b: ReturnType<typeof guessCondition>,
    ) => (!a || order.indexOf(b.id) > order.indexOf(a.id) ? b : a)
    const finish = (
      result: Awaited<ReturnType<typeof scanCardPhoto>>,
      front: string,
      back: string | null,
      condition: ReturnType<typeof guessCondition> | null,
    ) => {
      scanRunRef.current += 1
      setCapturePhase('search')
      setFlashProgress(null)
      setCornerGuide(null)
      setFaceGuide(null)
      applyResult(
        { ...result, previewUrl: front || result.previewUrl, condition: condition ?? result.condition },
        !uncertain,
      )
      if (uncertain) {
        setLiveFound(true)
        setActionsLocked(true)
        window.setTimeout(() => setActionsLocked(false), 1200)
        setMessage('Pas sûr à 100 % : choisis la bonne carte dans la liste, ou rescanne.')
      }
      if (back) setBackUrl(back)
      // Centrage : mesuré sur les photos redressées et sans reflet (bordures de chaque côté).
      setCentering(null)
      void (async () => {
        const measure = async (url: string | null, side: 'front' | 'back') => {
          if (!url) return undefined
          const { insets } = await detectCentering(url)
          return insets ? measureCentering(insets, side) : undefined
        }
        const [f, b] = await Promise.all([measure(front, 'front'), measure(back, 'back')])
        if (f || b) setCentering({ front: f, back: b })
      })()
    }
    // Fin : photos recto/verso sans reflet, état estimé sur les deux, et surface comparée
    // avec/sans flash quand ces photos existent.
    const finishAll = () => {
      if (!found) return
      const frontShot = photos.front?.photo ?? null
      const backShot = photos.back?.photo ?? null
      let condition: ReturnType<typeof guessCondition> | null = frontShot ? guessCondition(frontShot) : null
      if (backShot) condition = worse(condition, guessCondition(backShot))
      // Affichage : photo reconstruite (plus jolie) ; pré-grade : la vraie photo unique.
      // Pré-grade : on montre aussi la vraie photo (le montage faisait des « patchworks »).
      const frontView = frontShot
      const backView = backShot
      setPregradeUrls({
        front: frontShot ? frontShot.toDataURL('image/jpeg', 0.95) : null,
        back: backShot ? backShot.toDataURL('image/jpeg', 0.95) : null,
      })
      {
        const list: { name: string; url: string }[] = []
        if (frontShot) list.push({ name: 'recto', url: frontShot.toDataURL('image/jpeg', 0.95) })
        if (backShot) list.push({ name: 'verso', url: backShot.toDataURL('image/jpeg', 0.95) })
        const ids = ['gauche', 'droite', 'haut', 'bas']
        ;(photos.frontFlashes ?? []).forEach((c, i) => list.push({ name: `recto-lumiere-${ids[i] ?? i + 1}`, url: c.toDataURL('image/jpeg', 0.92) }))
        ;(photos.backFlashes ?? []).forEach((c, i) => list.push({ name: `verso-lumiere-${ids[i] ?? i + 1}`, url: c.toDataURL('image/jpeg', 0.92) }))
        setAllShots(list)
      }
      finish(
        found,
        frontView ? frontView.toDataURL('image/jpeg', 0.92) : '',
        backView ? backView.toDataURL('image/jpeg', 0.92) : null,
        condition,
      )
      const surface: SurfaceAuto = {}
      // Surface : chaque photo au flash (sous son angle) comparée à la photo sans flash ; on
      // réunit ce qui ressort sous au moins un angle, en ne gardant que les comparaisons fiables.
      const surfaceOf = (base: Shot | null | undefined, flashes: HTMLCanvasElement[] | undefined, label: string) => {
        if (!base || !flashes?.length) return undefined
        const results = flashes.map((f) => surfaceFromFlash(base.card, f)).filter((r) => r.reliable)
        if (!results.length) {
          photos.notes.push(`Surface du ${label} : photos avec et sans flash mal superposées, à vérifier à la loupe.`)
          return undefined
        }
        const spots = results.flatMap((r) => r.spots).slice(0, 8)
        const creases = results.flatMap((r) => r.creases).slice(0, 3)
        // Rayures : repérées sur la photo à plat (traits fins), gardées seulement si une
        // photo sous la lumière fait ressortir quelque chose au même endroit (sinon c'est un
        // trait du dessin).
        const lit = [...spots, ...creases]
        const scratches = scratchCandidates(base.card)
          .filter((c) => lit.some((p) => p.x >= c.x0 - 0.03 && p.x <= c.x1 + 0.03 && p.y >= c.y0 - 0.03 && p.y <= c.y1 + 0.03))
          .slice(0, 6)
          .map((c) => ({ x: c.x, y: c.y }))
        let grade = Math.min(...results.map((r) => (r.creases.length ? r.grade : Math.max(8, r.grade))))
        if (scratches.length) grade = Math.min(grade, scratches.length >= 3 ? 7 : 8)
        const share = Math.max(...results.map((r) => r.share))
        return { grade, share, spots, creases, scratches }
      }
      surface.front = surfaceOf(photos.front, photos.frontFlashes, 'recto')
      surface.back = surfaceOf(photos.back, photos.backFlashes, 'verso')
      if (!surface.front) delete surface.front
      if (!surface.back) delete surface.back
      if (Object.keys(photos.corners).length) surface.corners = photos.corners
      setSurfaceAuto(surface.front || surface.back || surface.corners ? surface : null)
      if (photos.notes.length) setMessage(photos.notes.join(' '))
    }
    const run = ++scanRunRef.current
    setLiveStatus('Auto : cadre la carte dans le rectangle jaune…')
    ;(async () => {
      while (!stopped && run === scanRunRef.current) {
        const blob = await grabFrame()
        if (!blob) {
          await new Promise((r) => window.setTimeout(r, 500))
          continue
        }
        try {
          // Pas de carte devant la caméra : on n'analyse rien (une lecture complète prend du
          // temps et retardait la carte suivante), on oublie la précédente et on revérifie vite.
          if (phase === 'search' && !(await cardPresent(blob))) {
            emptyFrames += 1
            if (emptyFrames >= 2 && (layers.length > 0 || recent.length > 0)) {
              layers = []
              recent = []
              previousTop = null
              sameTop = 0
              frames = 0
              misses = 0
              setDeglareCount(0)
              setDeglareView(null)
            }
            setLiveStatus('Auto : montre une carte dans le rectangle jaune…')
            await new Promise((r) => window.setTimeout(r, 120))
            continue
          }
          emptyFrames = 0
          // Le verso montré pendant la recherche : inutile de lire, on le signale.
          // Verso montré pendant la recherche : vérifié une image sur trois (assez pour le
          // signaler vite, sans ralentir la lecture du recto).
          if (phase === 'search' && searchTick % 3 === 0) {
            const fc0 = await frameCanvas(blob)
            const fr0 = detectCardFrame(fc0, 'back')
            if (fr0 && cardSide(warpCard(fc0, fr0)) === 'back') {
              setLiveStatus('C’est le verso : montre d’abord le RECTO de la carte.')
              await new Promise((r) => window.setTimeout(r, 200))
              continue
            }
          }
          const cardImage = await normalizedCard(blob)
          const sharp = sharpness(cardImage)
          if (phase !== 'front-corners' && phase !== 'back-corners') bestSharp = Math.max(bestSharp * 0.97, sharp)
          // Image floue (la carte bouge) : ni gardée pour la photo sans reflet, ni lue.
          const cornerPhase = phase === 'front-corners' || phase === 'back-corners'
          if (!cornerPhase && sharp < bestSharp * 0.55) {
            setLiveStatus('Auto : image floue, tiens la carte immobile un instant…')
            await new Promise((r) => window.setTimeout(r, 120))
            continue
          }
          // Autre carte (ou carte perdue de vue) : on repart de zéro pour la photo sans reflet.
          if (!cornerPhase && layers.length > 0 && !sameScene(layers[layers.length - 1], cardImage)) {
            layers = []
            recent = []
            previousTop = null
            sameTop = 0
          }
          layers = [...layers, cardImage].slice(-5)
          if (phase === 'search') setDeglareCount(layers.length)
          // Dès 3 images : on lit la photo sans reflet plutôt que l'image brute.
          let source: Blob = blob
          // Photo sans reflet de la recherche : coûteuse (alignement image par image), donc
          // calculée une image sur deux seulement, et pas du tout pendant les photos des faces
          // (elles ont leur propre reconstruction). C'était une cause de lenteur au début.
          searchTick += 1
          if (phase === 'search' && (!lastComposite || searchTick % 2 === 0 || layers.length < 3)) {
            lastComposite = deglare(layers)
            lastView = glareMap(lastComposite)
            setDeglareView(lastView)
          }
          const composite = lastComposite ?? cardImage
          const view = lastView ?? { preview: '', coverage: 100 }

          // Carte reconnue : photos des deux faces, sans reflet, puis (option) avec flash.
          if (phase !== 'search' && found) {
            const flashPhase = phase === 'front-flash' || phase === 'back-flash'
            const backPhase = phase === 'back' || phase === 'back-flash' || phase === 'back-corners'
            if (undoStepRef.current) {
              undoStepRef.current = false
              faceShotRef.current = false
              const corners = phase === 'front-corners' || phase === 'back-corners'
              if (corners && cornerIdx > 0) {
                // Refait le coin précédent.
                cornerIdx -= 1
                resetCountdown()
              } else if (phase === 'front-corners' || phase === 'front-flash' || (phase === 'back' && !readyBackRef.current)) {
                phase = 'front'
                photos.front = undefined
                for (const k of Object.keys(photos.corners)) if (k.startsWith('front-')) delete photos.corners[k]
                photos.frontFlashes = []
              } else if (phase === 'back-corners' || phase === 'back-flash') {
                phase = 'back'
                readyBackRef.current = true
                photos.back = undefined
                for (const k of Object.keys(photos.corners)) if (k.startsWith('back-')) delete photos.corners[k]
                photos.backFlashes = []
              }
              if (!corners || cornerIdx === 0) {
                cornerIdx = 0
                shots.best = null
                phaseFrames = 0
                phaseWarps = []
                flashStep = 0
                await setTorch(false)
                setFlashProgress(null)
                resetCountdown()
              }
              setCapturePhase(phase as CapturePhase)
              continue
            }
            if (skipBackRef.current && backPhase) {
              await setTorch(false)
              finishAll()
              return
            }
            // Verso : on attend que tu aies retourné la carte et appuyé sur « Verso prêt ».
            if (phase === 'back' && !readyBackRef.current) {
              layers = []
              setLiveStatus('Retourne la carte, cadre-la, puis appuie sur « Verso prêt ».')
              setFaceGuide({ quad: [], ok: false, hint: 'Retourne la carte → « Verso prêt »' })
              await new Promise((r) => window.setTimeout(r, 250))
              continue
            }
            // Gros plan des coins : un coin à la fois, téléphone approché (ou zoom).
            if (phase === 'front-corners' || phase === 'back-corners') {
              const faceKey = phase === 'front-corners' ? 'front' : 'back'
              const faceLabel = faceKey === 'front' ? 'recto' : 'verso'
              const nextCorner = () => {
                cornerIdx += 1
                cornerFrames = 0
                setCornerStep(cornerIdx)
                if (navigator.vibrate) navigator.vibrate(30)
              }
              if (skipCornerRef.current === 'all') cornerIdx = CORNER_ORDER.length
              else if (skipCornerRef.current === 'one') nextCorner()
              skipCornerRef.current = null
              if (cornerIdx >= CORNER_ORDER.length) {
                cornerIdx = 0
                setCornerStep(0)
                setCornerGuide(null)
                phase = nextPhase(phase)
                if (await enterPhase()) return
                continue
              }
              const target = CORNER_ORDER[cornerIdx]!
              const fcc = await frameCanvas(blob)
              const r = analyzeCornerCloseup(fcc, target.key)
              cornerFrames += 1
              // Décompte 3-2-1 dès que le coin est près de la croix ; à la fin, la vue est
              // gardée si les bords sont nets (sinon on recommence le décompte).
              const near = r.at != null && Math.abs(r.at.x - 0.5) <= 0.15 && Math.abs(r.at.y - 0.5) <= 0.15
              const reliable = r.found && !r.unsure
              let hint = ''
              let ok = false
              if (near && r.at) {
                const waiting = countdown({ x: r.at.x, y: r.at.y, s: 0 })
                if (waiting > 0) {
                  hint = `Ne bouge plus… ${Math.ceil(waiting / 1000)}`
                  ok = reliable
                } else if (reliable && r.grade == null) {
                  // Bordure presque blanche : rien à mesurer sur ce coin.
                  hint = '✓'
                  ok = true
                  resetCountdown()
                  nextCorner()
                } else if (reliable && r.grade != null && r.share != null) {
                  photos.corners[`${faceKey}-corner-${target.key}`] = { grade: r.grade, share: r.share }
                  hint = '✓ Photo prise'
                  ok = true
                  resetCountdown()
                  nextCorner()
                } else {
                  hint = 'Bords pas nets : rapproche-toi'
                  resetCountdown()
                }
              } else {
                resetCountdown()
                if (r.at) {
                  const dx = r.at.x - 0.5
                  const dy = r.at.y - 0.5
                  // Une seule direction à la fois, la plus urgente.
                  hint =
                    Math.abs(dx) >= Math.abs(dy)
                      ? dx < 0
                        ? '← Décale à gauche'
                        : 'Décale à droite →'
                      : dy < 0
                        ? '↑ Décale vers le haut'
                        : '↓ Décale vers le bas'
                } else {
                  hint = `Coin ${target.label.toLowerCase()} sur la croix`
                }
                // Coin trop petit à l'écran : il faut zoomer (ou approcher le téléphone).
                if (!r.found && zoomRef.current < 1.6) hint = '🔍 Zoome sur le coin (×2)'
              }
              // Pointillés bleus seulement quand les bords sont vraiment repérés (sinon ils
              // partaient n'importe où et embrouillaient).
              setCornerGuide({ key: target.key, at: r.at ?? null, edges: reliable ? (r.edges ?? []) : [], hint, ok })
              setLiveStatus(`Coin ${cornerIdx + 1}/4 du ${faceLabel} : ${hint}`)
              if (cornerFrames >= 80 && !near) {
                photos.notes.push(`Coin ${target.label.toLowerCase()} du ${faceLabel} non vu en gros plan.`)
                resetCountdown()
                nextCorner()
              }
              await new Promise((r2) => window.setTimeout(r2, 150))
              continue
            }
            // Carte repérée par ses 4 coins, puis redressée (perspective corrigée, marge autour) :
            // toutes les images tombent au même endroit, bords compris.
            const fc = await frameCanvas(blob)
            if (missPhase !== phase) {
              missPhase = phase
              phaseMisses = 0
              badWarps = 0
              notReady = 0
              resetCountdown()
            }
            const faceKey = backPhase ? 'back' : 'front'
            let fr = flashPhase && lastFrames[faceKey] ? lastFrames[faceKey]! : detectCardFrame(fc, faceKey)
            if (fr && !flashPhase) lastFrames[faceKey] = fr
            if (!fr && flashPhase) {
              // Sous la lumière, le bord coloré (bleu du verso, doré…) est souvent délavé :
              // on essaie l'autre détecteur, puis le dernier contour vu il y a peu.
              fr = detectCardFrame(fc, faceKey === 'back' ? 'front' : 'back')
              if (!fr && lastFlashFrame && performance.now() - lastFlashFrame.at < 1500) fr = lastFlashFrame.frame
              // (Plus d'abandon automatique du passage : c'est toi qui décides avec « Passer ».)
              phaseMisses = 0
              void phaseMisses
            }
            if (fr && flashPhase && fr !== lastFlashFrame?.frame) lastFlashFrame = { frame: fr, at: performance.now() }
            if (!fr && flashPhase) {
              // Carte brûlée par le flash à plat : en la penchant, la tache part. On guide
              // quand même, et on passe à l'angle suivant si rien ne vient.
              setAngleOk(false)
              setAngleDeg(null)
              if (angleShotRef.current === 'skip') flashStep += 1
              else if (angleShotRef.current === 'shoot') setLiveStatus('Carte pas vue : recule un peu ou baisse la lumière')
              angleShotRef.current = null
              const next = FLASH_ANGLES[flashStep]
              if (next) {
                const hint = `${flashStep + 1}/${FLASH_ANGLES.length} ${next.label}`
                setFaceGuide({ quad: [], ok: false, hint })
                setLiveStatus(hint)
                await new Promise((r) => window.setTimeout(r, 150))
                continue
              }
              flashStep = 0
              phaseFrames = 0
              phaseWarps = []
              shots.best = null
              phase = nextPhase(phase)
              if (await enterPhase()) return
              continue
            }
            if (!fr) {
              setFaceGuide(null)
              setLiveStatus(
                flashPhase
                  ? zoomRef.current > 1.3 ? '🔍 Dézoome : carte entière' : 'Carte entière dans le cadre'
                  : zoomRef.current > 1.3 ? '🔍 Dézoome : carte entière' : 'Carte entière dans le cadre',
              )
              await new Promise((r) => window.setTimeout(r, 150))
              continue
            }
            let warped = warpCard(fc, fr)
            // Sous flash : on vérifie que c'est bien la même carte que la photo sans flash (sinon
            // un contour trouvé sur le fond passait pour la carte). Faute de mieux après un
            // moment, le passage flash de cette face est sauté (jamais de photo du fond).
            if (flashPhase) {
              const ref = faceKey === 'front' ? photos.front?.card : photos.back?.card
              // Plus de blocage ici : sous la lumière, la carte penchée ressemble peu à la photo à plat.
              // C'est toi qui déclenches ; une vue mal alignée est écartée plus tard (fiabilité).
              if (ref && !sameCard(warped, ref, -1)) {
                notSame += 1
                if (notSame < 40) {
                  setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: false, hint: 'Carte entière dans le cadre' })
                  setLiveStatus('Carte entière dans le cadre')
                  await new Promise((r) => window.setTimeout(r, 120))
                  continue
                }
                photos.notes.push(`Passage avec flash du ${faceKey === 'front' ? 'recto' : 'verso'} sauté (carte pas retrouvée).`)
                notSame = 0
                phase = nextPhase(phase)
                phaseFrames = 0
                phaseWarps = []
                shots.best = null
                if (await enterPhase()) return
                continue
              }
              notSame = 0
              // Flash sous plusieurs angles : à plat, puis carte inclinée à gauche, à droite et
              // vers le haut. On détecte l'angle à la forme de la carte (le côté éloigné
              // paraît plus court) ; une photo par angle.
              {
                if (flashSettled !== phase) {
                  flashSettled = phase
                  setLiveStatus('Ne bouge plus la carte ni le téléphone')
                  await new Promise((r) => window.setTimeout(r, 800))
                  continue
                }
                const step = FLASH_ANGLES[flashStep]!
                const Pf = (p: { x: number; y: number }) => ({ x: p.x * fc.width, y: p.y * fc.height })
                const [ftl, ftr, fbr, fbl] = [Pf(fr.tl), Pf(fr.tr), Pf(fr.br), Pf(fr.bl)]
                const flen = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
                const fTop = flen(ftl, ftr)
                const fBot = flen(fbl, fbr)
                const fLeft = flen(ftl, fbl)
                const fRight = flen(ftr, fbr)
                const kv = (fTop - fBot) / ((fTop + fBot) / 2)
                const kh = (fLeft - fRight) / ((fLeft + fRight) / 2)
                const keystone = Math.max(Math.abs(kv), Math.abs(kh))
                const series = (faceKey === 'front' ? (photos.frontFlashes ??= []) : (photos.backFlashes ??= []))
                // Angle de la carte, estimé à sa forme : le côté qui s'éloigne paraît plus
                // court. Écart relatif k ≈ 2·(w/D)·sin θ, w/D tiré de la taille de la carte.
                const signed =
                  step.id === 'left' ? kh : step.id === 'right' ? -kh : step.id === 'up' ? kv : -kv
                const along = step.id === 'left' || step.id === 'right' ? (fTop + fBot) / 2 / fc.width : (fLeft + fRight) / 2 / fc.height
                const wOverD = Math.max(0.08, along * 0.47)
                const deg = signed <= 0 ? 0 : Math.round((Math.asin(Math.min(1, signed / (2 * wOverD))) * 180) / Math.PI)
                const good = deg >= 33 && deg <= 58
                void keystone
                setAngleOk(good)
                setAngleDeg(deg)
                const press = angleShotRef.current
                angleShotRef.current = null
                if (press === 'shoot') {
                  series.push(warped)
                  flashStep += 1
                  if (navigator.vibrate) navigator.vibrate(30)
                } else if (press === 'skip') {
                  flashStep += 1
                } else if (press === 'undo' && flashStep > 0) {
                  // Angle raté : on retire la dernière photo et on la refait.
                  flashStep -= 1
                  if (series.length > flashStep) series.length = flashStep
                }
                setFlashProgress(Math.round((flashStep / FLASH_ANGLES.length) * 100))
                const next = FLASH_ANGLES[flashStep]
                const hint = next
                  ? press
                    ? `${flashStep + 1}/4 ${next.label}, carte immobile, puis 📸`
                    : `${flashStep + 1}/4 ${step.label}, carte immobile, puis 📸`
                  : 'Flash ✓'
                setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: true, hint })
                setLiveStatus(hint)
                if (flashStep >= FLASH_ANGLES.length) {
                  flashStep = 0
                  phaseFrames = 0
                  phaseWarps = []
                  shots.best = null
                  phase = nextPhase(phase)
                  if (await enterPhase()) return
                  continue
                }
                await new Promise((r) => window.setTimeout(r, 120))
                continue
              }
            }
            let alignErr = 0
            let lastCheck: ReturnType<typeof detectCardFrame> = null
            // Téléphone parallèle à la carte ? Vue de biais, la carte est un trapèze : le côté
            // le plus loin paraît plus court. On le mesure et on dit comment redresser.
            const P = (p: { x: number; y: number }) => ({ x: p.x * fc.width, y: p.y * fc.height })
            const [qtl, qtr, qbr, qbl] = [P(fr.tl), P(fr.tr), P(fr.br), P(fr.bl)]
            const len = (a: { x: number; y: number }, b: { x: number; y: number }) => Math.hypot(a.x - b.x, a.y - b.y)
            const topW = len(qtl, qtr)
            const botW = len(qbl, qbr)
            const leftH = len(qtl, qbl)
            const rightH = len(qtr, qbr)
            const kv = (topW - botW) / ((topW + botW) / 2)
            const kh = (leftH - rightH) / ((leftH + rightH) / 2)
            const keystone = Math.max(Math.abs(kv), Math.abs(kh))
            let levelHint = ''
            if (!flashPhase && keystone > 0.05) {
              levelHint =
                Math.abs(kv) >= Math.abs(kh)
                  ? kv < 0
                    ? 'Téléphone penché : le haut de la carte est plus loin, mets le téléphone bien à plat au-dessus (abaisse un peu le haut du téléphone).'
                    : 'Téléphone penché : le bas de la carte est plus loin, mets le téléphone bien à plat au-dessus (abaisse un peu le bas du téléphone).'
                  : kh < 0
                    ? 'Téléphone penché : le côté gauche est plus loin, mets le téléphone bien à plat (abaisse un peu son côté gauche).'
                    : 'Téléphone penché : le côté droit est plus loin, mets le téléphone bien à plat (abaisse un peu son côté droit).'
            }
            // Flash qui vient de s'allumer : l'exposition met un instant à se stabiliser.
            if (flashPhase && flashSettled !== phase) {
              flashSettled = phase
              setLiveStatus('Flash allumé : ne bouge pas, cadre la carte au centre…')
              await new Promise((r) => window.setTimeout(r, 800))
              continue
            }
            // Centrage dans le viseur : la photo n'est prise que carte au centre, à la bonne
            // distance et téléphone à plat (avec ou sans flash). Sinon, conseil et on attend.
            const qcx = (fr.tl.x + fr.tr.x + fr.br.x + fr.bl.x) / 4
            const qcy = (fr.tl.y + fr.tr.y + fr.br.y + fr.bl.y) / 4
            const qsize = (leftH + rightH) / 2 / fc.height
            // Un seul conseil court à la fois, le plus urgent.
            const offX = qcx - 0.5
            const offY = qcy - 0.5
            const framingHint =
              Math.max(Math.abs(offX), Math.abs(offY)) > 0.07
                ? Math.abs(offX) >= Math.abs(offY)
                  ? offX < 0
                    ? '← Décale à gauche'
                    : 'Décale à droite →'
                  : offY < 0
                    ? '↑ Décale vers le haut'
                    : '↓ Décale vers le bas'
                : qsize < 0.48
                  ? 'Rapproche-toi'
                  : qsize > 0.93
                    ? 'Recule un peu'
                    : keystone > 0.07
                      ? 'Mets le téléphone à plat'
                      : ''
            if (framingHint) {
              notReady += 1
              if (notReady < 80 || manualShotRef.current) {
                setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: false, hint: framingHint })
                setLiveStatus(framingHint)
                await new Promise((r) => window.setTimeout(r, 120))
                continue
              }
              if (notReady === 80) photos.notes.push('Cadrage pas parfait : la photo a été prise quand même.')
            } else {
              notReady = 0
            }
            if (framingHint) resetCountdown()
            else if (!flashPhase && manualShotRef.current && !faceShotRef.current) {
              setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: true, hint: 'Bien cadré ✓ Appuie sur 📸' })
              setLiveStatus('Bien cadré ✓ Appuie sur 📸')
              await new Promise((r) => window.setTimeout(r, 120))
              continue
            } else if (manualShotRef.current) {
              // Déclenché à la main : pas de décompte.
            } else if (phaseFrames === 0 || countdownAt === 0) {
              const left = countdown({ x: qcx, y: qcy, s: qsize })
              if (left > 0) {
                const n = Math.ceil(left / 1000)
                setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: true, hint: `Ne bouge plus… ${n}` })
                setLiveStatus(`Ne bouge plus… ${n}`)
                await new Promise((r) => window.setTimeout(r, 150))
                continue
              }
            }
            // Contrôle du redressement : sur la carte redressée, on doit retrouver la carte
            // pile entre les marges. Sinon le contour était faux (bord d'un tapis, de
            // l'illustration…) et la photo serait de travers : on en prend une autre.
            if (!flashPhase) {
              const m = WARP_MARGIN
              const expectedFrame = {
                tl: { x: m, y: m },
                tr: { x: 1 - m, y: m },
                br: { x: 1 - m, y: 1 - m },
                bl: { x: m, y: 1 - m },
              }
              const check = detectCardFrame(warped, faceKey)
              lastCheck = check && framesClose(check, expectedFrame, 0.035) ? check : null
              if (check && framesClose(check, expectedFrame, 0.035)) {
                // Second redressement sur la carte déjà redressée : les 4 coins tombent pile
                // sur le cadre (alignement au pixel près pour le pré-grade).
                alignErr = Math.max(
                  ...(['tl', 'tr', 'br', 'bl'] as const).map((k) =>
                    Math.max(Math.abs(check[k].x - expectedFrame[k].x), Math.abs(check[k].y - expectedFrame[k].y)),
                  ),
                )
                if (alignErr > 0.003) warped = warpCard(warped, check)
              } else {
                alignErr = 0.03
              }
              if (!check || !framesClose(check, expectedFrame, 0.035)) {
                // Contour faux (fond, tapis, carte à moitié hors champ) : jamais de photo dans ce
                // cas (avant, au bout de 15 essais, une photo du fond pouvait être gardée).
                badWarps += 1
                setFaceGuide({ quad: [fr.tl, fr.tr, fr.br, fr.bl], ok: false, hint: 'Carte entière dans le cadre' })
                setLiveStatus('Carte entière dans le cadre')
                await new Promise((r) => window.setTimeout(r, 120))
                continue
              } else {
                badWarps = 0
              }
            }
            const expected = backPhase ? 'back' : 'front'
            // Sous le flash, la couleur de la bordure peut être faussée : pas de contrôle de face.
            if (!flashPhase && cardSide(warped) !== expected) {
              setLiveStatus(
                expected === 'front'
                  ? 'C’est le verso : montre le RECTO de la carte.'
                  : 'C’est encore le recto : retourne la carte pour montrer le VERSO.',
              )
              await new Promise((r) => window.setTimeout(r, 200))
              continue
            }
            phaseFrames += 1
            phaseWarps = [...phaseWarps, warped].slice(-6)
            // Photo de biais : moins de détails sur le côté éloigné, comptée comme moins bien cadrée.
            considerShot(warped, warped, Math.max(alignErr, Math.max(0, keystone - 0.02) * 0.4), {
              fc,
              fr,
              check: lastCheck,
            })
            // Part sans reflet : la meilleure image seule, ou la photo reconstruite si mieux.
            let bestCoverage = shots.best?.coverage ?? 0
            if (flashPhase) {
              // Avec le flash, les reflets sont normaux (c'est lui qui fait ressortir rayures et
              // creux) : la jauge suit les images prises, pas la part sans reflet.
              setFlashProgress(Math.round(Math.min(1, phaseFrames / 5) * 100))
              setDeglareView({ preview: warped.toDataURL('image/jpeg', 0.7), coverage: 100 })
            } else {
              setFlashProgress(null)
              let view = shots.best ? glareMap(shots.best.card, 80) : glareMap(warped, 80)
              if (phaseWarps.length >= 3 && bestCoverage < 98) {
                const rebuilt = glareMap(deglare(phaseWarps), 80)
                if (rebuilt.coverage > view.coverage) view = rebuilt
                bestCoverage = Math.max(bestCoverage, rebuilt.coverage)
              }
              setDeglareView(view)
            }
            setDeglareCount(5)
            const label =
              (
                {
                  front: 'recto',
                  back: 'verso',
                  'front-flash': 'recto AVEC flash',
                  'back-flash': 'verso AVEC flash',
                } as Record<string, string>
              )[phase] ?? ''
            // Sans flash, la photo gardée doit être vraiment sans reflet (sinon un reflet
            // passe pour du blanchiment au pré-grade) : on insiste jusqu'à l'obtenir.
            // Le pré-grade prend UNE vraie photo : c'est elle qui doit être sans reflet et
            // bien cadrée (la reconstruction ne sert qu'à l'affichage et à la lecture).
            const single = shots.best?.coverage ?? 0
            const clean = flashPhase || (single >= 95 && (shots.best?.align ?? 1) <= 0.02)
            bestCoverage = single
            // Guide à l'écran : contour de la carte vu par le scanner, vert quand tout est bon.
            {
              const thisOk = !levelHint && glareMap(warped, 80).coverage >= 97 && alignErr <= 0.012
              setFaceGuide({
                quad: [fr.tl, fr.tr, fr.br, fr.bl],
                ok: clean || thisOk,
                hint: flashPhase
                  ? 'Ne bouge pas (flash)'
                  : clean
                    ? 'Parfait ✓'
                    : levelHint
                      ? 'Mets le téléphone à plat'
                      : alignErr > 0.012
                        ? 'Ne bouge pas'
                        : 'Reflet : incline un peu la carte',
              })
            }
            setLiveStatus(
              flashPhase
                ? `Photo du ${label}… ne bouge pas.`
                : levelHint && !clean
                  ? `Photo du ${label} : ${levelHint}`
                  : `Photo du ${label} : ${bestCoverage} % sans reflet${clean ? ' ✓' : ' — incline doucement la carte jusqu’à faire disparaître le reflet'}…`,
            )
            const enough = phaseFrames >= (flashPhase ? 6 : 4)
            // Après une douzaine de bonnes images, on garde la meilleure (le reflet restant est
            // signalé) : avant, il fallait jusqu'à 40 images, c'était long et pénible.
            if (enough && (clean || phaseFrames >= 12)) {
              // Pré-grade : la meilleure VRAIE image. Affichage : la photo reconstruite.
              const best: Shot | null = shots.best
                ? {
                    ...hiRes(shots.best)!,
                    rebuilt: !flashPhase && phaseWarps.length >= 3 ? deglare(phaseWarps) : null,
                  }
                : null
              const cleanFinal = flashPhase || (best?.coverage ?? 0) >= 97
              faceShotRef.current = false
              shots.best = null
              phaseWarps = []
              phaseFrames = 0
              layers = []
              if (phase === 'front') {
                photos.front = best
                if (!cleanFinal) photos.notes.push('Un reflet reste visible sur le recto.')
                phase = nextPhase('front')
              } else if (phase === 'front-flash') {
                photos.frontFlash = best
                phase = nextPhase('front-flash')
              } else if (phase === 'back') {
                photos.back = best
                if (!cleanFinal) photos.notes.push('Un reflet reste visible sur le verso.')
                phase = nextPhase('back')
              } else {
                photos.backFlash = best
                phase = nextPhase('back-flash')
              }
              if (await enterPhase()) return
            }
            await new Promise((r) => window.setTimeout(r, 180))
            continue
          }

          frames += 1
          // Une image sur deux : la photo sans reflet ; l'autre : l'image brute. Si la superposition
          // brouille le texte (main qui bouge), l'image brute garde ses chances, et les deux se complètent.
          if (layers.length >= 3 && frames % 2 === 0) {
            const clean = await new Promise<Blob | null>((resolve) =>
              composite.toBlob(resolve, 'image/jpeg', 0.92),
            )
            if (clean) source = clean
          }
          const frame = await scanCardPhoto(source, targets, undefined, { fast: turbo })
          if (stopped || run !== scanRunRef.current) return
          // Nouvelle carte devant la caméra (autre nom lu) : on repart de zéro.
          const frameNames = new Set(frame.names)
          if (
            frameNames.size > 0 &&
            recent.some((r) => r.names.length > 0) &&
            !recent.some((r) => r.names.some((n) => frameNames.has(n)))
          ) {
            recent = []
            previousTop = null
            layers = layers.slice(-1)
            setDeglareCount(layers.length)
          }
          recent = [...recent, frame].slice(-4)
          const result =
            recent.length > 1 ? await fuseScans(targets, recent, turbo ? 100 : 160) : frame
          if (stopped || run !== scanRunRef.current) return
          const top = result.matches[0]
          const visual = top?.visualPct ?? 0
          // Proposée seulement si la lecture est fiable ET la même carte sort deux fois de suite :
          // la ressemblance seule trompe (un Psykokwak sous sleeve « ressemblait » à 59 % à un Évoli).
          sameTop = top && top.target.id === previousTop ? sameTop + 1 : 0
          const sure =
            Boolean(top) &&
            visual >= 30 &&
            ((result.reliable && (sameTop >= 1 || visual >= 50)) ||
              // Sans nom ni numéro lus, mais la même carte trois fois de suite : on la propose.
              sameTop >= 2)
          // La photo gardée (aperçu du résultat, Cartes scannées, Pré-grade) est la photo
          // reconstruite sans reflet, pas la dernière image de la caméra.
          const withClean = (r: typeof result) =>
            layers.length >= 2
              ? { ...r, previewUrl: deglare(layers).toDataURL('image/jpeg', 0.92) }
              : r
          if (sure) setStuck(false)
          if (sure && purposeRef.current === 'recognize') {
            // Reconnaissance seule : la photo fusionnée sert d'aperçu, carte suivante ensuite.
            const r = withClean(result)
            finish(r, r.previewUrl ?? '', null, null)
            return
          }
          if (sure) {
            // Reconnue : on ne rend pas la main tout de suite, on finit d'abord les photos.
            found = withClean(result)
            phase = 'front'
            phaseFrames = 0
            setCapturePhase('front')
            if (navigator.vibrate) navigator.vibrate(60)
            await new Promise((r) => window.setTimeout(r, 150))
            continue
          }
          // Pas de certitude au bout d'une dizaine d'images : on montre les meilleures
          // propositions plutôt que de chercher sans fin.
          if (frames >= 10 && result.matches.length > 0) {
            // Même sans certitude, on finit d'abord les photos sans reflet (recto, verso).
            if (purposeRef.current === 'recognize') {
              uncertain = true
              const r = withClean(result)
              finish(r, r.previewUrl ?? '', null, null)
              return
            }
            found = withClean(result)
            uncertain = true
            phase = 'front'
            phaseFrames = 0
            setCapturePhase('front')
            await new Promise((r) => window.setTimeout(r, 150))
            continue
          }
          previousTop = top?.target.id ?? null
          if (!result.reliable) misses += 1
          setStuck(misses >= 4)
          // Reflet : on demande de changer d'angle, chaque image cache un endroit différent.
          // Conseil d'inclinaison seulement s'il reste vraiment du reflet sur la photo reconstruite.
          const glareLeft = view.coverage < 97
          const tilt =
            misses >= 2 && glareLeft
              ? ` Reflet : ${TILTS[misses % TILTS.length]} (zones en rouge sur l’aperçu).`
              : ''
          // Ce qui manque encore, pour savoir quoi viser.
          const missing = [
            result.names.length === 0 ? 'nom' : '',
            result.numbers.length === 0 ? 'numéro' : '',
          ].filter(Boolean)
          const need = missing.length ? ` Pas encore lu : ${missing.join(' et ')}.` : ''
          setLiveStatus(
            top
              ? `Auto : ça ressemble à ${frenchCardName(top.target.name)}…${need}${tilt || ' Garde la carte immobile.'}`
              : misses >= 4 && !glareLeft
                ? `Auto : je ne reconnais pas cette carte.${need} Si c'est une carte à jouer (JCC), rapproche-la ; les cartes Topps, autocollants ou cartes à collectionner hors jeu ne sont pas dans le catalogue.`
                : `Auto : rapproche la carte.${need}${tilt}`,
          )
        } catch {
          if (stopped) return
          // Lecteur de texte indisponible (réseau) : on réessaie plus lentement.
          await new Promise((r) => window.setTimeout(r, 2500))
        }
        // Image suivante presque aussitôt : l'analyse elle-même fait déjà office de pause.
        await new Promise((r) => window.setTimeout(r, 60))
      }
    })()
    return () => {
      stopped = true
      // Ne jamais laisser la lampe allumée en quittant le scan.
      void setTorch(false)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liveOn, precise, step, cameraReady, cropSrc, targets, turbo, wantBack, wantFlash, torchOk, wantCorners, purpose])

  // Mode précis : chaque étape avance seule dès que sa zone est lue.
  useEffect(() => {
    if (!precise || step !== 'capture' || !cameraReady || cropSrc) return
    let stopped = false
    const run = ++scanRunRef.current
    const totals = new Set(targets.map((t) => String(t.printedTotal)).filter((v) => v && v !== '0'))
    const wait = (ms: number) => new Promise((r) => window.setTimeout(r, ms))
    let numberMisses = 0
    let cardShots: { blob: Blob; sharp: number }[] = []
    ;(async () => {
      let stage = preciseStep
      while (!stopped && run === scanRunRef.current) {
        const blob = await grabFrame()
        if (!blob) {
          await wait(400)
          continue
        }
        try {
          const state = preciseRef.current
          if (stage === 'name') {
            const text = await readZone(blob)
            if (stopped || run !== scanRunRef.current) return
            const names = findSpeciesInText(text).filter((h) => !h.fuzzy)
            if (names.length > 0 || state.skip) {
              state.nameText = names.length > 0 ? text : ''
              state.skip = false
              setPreciseNote(names[0] ? `Nom lu : ${names[0].label}` : 'Nom passé')
              stage = 'number'
              setPreciseStep('number')
              await wait(700)
            }
          } else if (stage === 'number') {
            const text = await readZone(blob)
            if (stopped || run !== scanRunRef.current) return
            const hit = extractNumberHits(text, totals).find((h) => Boolean(h.total))
            numberMisses += 1
            // Numéro toujours illisible : on passe à l'illustration au lieu de bloquer.
            if (!hit && numberMisses >= 8) state.skip = true
            if (hit || state.skip) {
              // On garde le numéro lu tel quel (« 115/122 »), sans le reste du texte (PV, dégâts…).
              state.numberText = hit ? `${hit.number}/${hit.total}` : ''
              state.number = hit ? hit.number : ''
              state.skip = false
              // Nom + numéro suffisent souvent : on ne demande l'illustration que si ça hésite.
              const quick = await scanFromZones(targets, {
                nameText: state.nameText,
                numberText: state.numberText,
                number: state.number,
              })
              if (stopped || run !== scanRunRef.current) return
              if (quick.reliable && quick.matches.length === 1) {
                scanRunRef.current += 1
                applyResult(quick, true)
                return
              }
              setPreciseNote(
                hit ? `Numéro lu : ${hit.number}/${hit.total}` : 'Numéro passé',
              )
              stage = 'card'
              setPreciseStep('card')
              await wait(700)
            }
          } else {
            // Illustration : on prend 3 images et on garde la plus nette (pas la dernière,
            // souvent floue au moment où l'on baisse le téléphone).
            const cardImage = await normalizedCard(blob)
            cardShots = [...cardShots, { blob, sharp: sharpness(cardImage) }]
            setPreciseNote(`Photo ${Math.min(cardShots.length, 3)}/3, ne bouge pas`)
            if (cardShots.length < 3 && !state.skip) {
              await wait(200)
              continue
            }
            const best = cardShots.reduce((a, b) => (b.sharp > a.sharp ? b : a))
            cardShots = []
            const result = await scanFromZones(targets, {
              nameText: state.nameText,
              numberText: state.numberText,
              number: state.number,
              card: best.blob,
            })
            if (stopped || run !== scanRunRef.current) return
            if (result.matches.length > 0 || state.skip) {
              scanRunRef.current += 1
              applyResult(result, true)
              return
            }
          }
        } catch {
          if (stopped) return
          await wait(2500)
        }
        await wait(250)
      }
    })()
    return () => {
      stopped = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [precise, preciseStep, step, cameraReady, cropSrc, targets])

  function restartPrecise() {
    preciseRef.current = { nameText: '', numberText: '', number: '', skip: false }
    setPreciseStep('name')
    setPreciseNote('')
  }

  // Retour à la caméra (« Reprendre une photo ») : la vidéo est recréée, on lui rend le flux.
  useEffect(() => {
    if (step !== 'capture') return
    const video = videoRef.current
    const stream = streamRef.current
    if (video && stream && video.srcObject !== stream) {
      video.srcObject = stream
      void video.play().catch(() => undefined)
    }
  }, [step])

  // Le mode direct tourne en boucle : il lit le zoom actuel ici, pas celui de son démarrage.
  const digitalZoomRef = useRef(1)
  digitalZoomRef.current = zoomRange.native ? 1 : zoomLevel

  function changeZoom(value: number) {
    setZoomLevel(value)
    if (!zoomRange.native) return
    const track = streamRef.current?.getVideoTracks()[0]
    void track
      ?.applyConstraints({
        advanced: [
          {
            zoom: Math.min(
              zoomRange.max,
              Math.max(zoomRange.min, Math.round(value / (zoomRange.step || 0.1)) * (zoomRange.step || 0.1)),
            ),
          } as MediaTrackConstraintSet,
        ],
      })
      .catch(() => undefined)
  }

  function backToCamera() {
    setCentering(null)
    setSurfaceAuto(null)
    setStep('capture')
    setMatches([])
    setSelectedId(null)
    setPreviewUrl(null)
    setBackUrl(null)
    setMessage(null)
    setLiveFound(false)
    restartPrecise()
  }

  async function captureFrame() {
    scanRunRef.current += 1
    const blob = await grabFrame()
    if (blob) await analyze(blob)
  }


  function onFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
      .filter((f) => f.type.startsWith('image/'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (!files[0]) return
    setBackUrl(null)
    // Deux photos : la 1re (par nom) = recto, analysée ; la 2e = verso, gardée.
    if (files[1]) {
      const reader = new FileReader()
      reader.onload = () => setBackUrl(String(reader.result))
      reader.readAsDataURL(files[1])
    }
    // Recadrage d'abord : la carte est repérée et cadrée automatiquement, on ajuste si besoin,
    // puis le scan lit une carte bien droite et sans décor.
    const reader = new FileReader()
    reader.onload = () => setCropSrc(String(reader.result))
    reader.onerror = () => void analyze(files[0])
    reader.readAsDataURL(files[0])
  }

  async function analyzeCropped(dataUrl: string) {
    setCropSrc(null)
    const blob = await (await fetch(dataUrl)).blob()
    await analyze(blob)
  }

  async function applyManual() {
    // « 212/172 » ou « 212 » : on garde le numéro, le total sert à départager.
    const [rawNumber = '', rawTotal = ''] = manualNumber
      .trim()
      .split('/')
      .map((p) => p.trim())
    const number = /^\d+$/.test(rawNumber)
      ? String(Number.parseInt(rawNumber, 10))
      : rawNumber.toUpperCase()
    const total = /^\d+$/.test(rawTotal) ? String(Number.parseInt(rawTotal, 10)) : ''
    const nameNeedle = manualName.trim().toLowerCase()
    let list = targets
    if (number) list = list.filter((target) => target.number === number)
    if (nameNeedle) {
      list = list.filter((target) =>
        matchesSearchText(
          `${frenchCardName(target.name)} ${target.name} ${target.setLabel}`,
          manualName,
        ),
      )
    }
    if (total) {
      // Le total imprimé passe devant, sans exclure les autres (totaux parfois approximatifs).
      list = [...list].sort(
        (a, b) =>
          Number(String(b.printedTotal) === total) - Number(String(a.printedTotal) === total),
      )
    }
    if (list.length === 0) {
      setMessage('Aucune carte trouvée avec ce numéro / ce nom.')
      return
    }
    setMessage(null)
    if (signatureRef.current && list.length > 1) {
      setManualBusy(true)
      try {
        const ranked = await rankTargetsVisually(list, signatureRef.current)
        const next = ranked.slice(0, 12)
        setMatches(next)
        setSelectedId(next[0]?.target.id ?? null)
      } finally {
        setManualBusy(false)
      }
    } else {
      const next = list.slice(0, 12).map((target) => ({
        target,
        number: target.number,
        score: 100,
        why: 'Recherche à la main',
      }))
      setMatches(next)
      setSelectedId(next[0]?.target.id ?? null)
    }
    setStep('result')
  }

  const selected = matches.find((match) => match.target.id === selectedId)?.target ?? null

  const body = (
    <>
      <header className="card-sheet-head">
        <div>
          <p className="card-sheet-num">Scan</p>
          <h2 id={titleId}>Reconnaître une carte</h2>
          <p className="muted">
            Toutes les séries du catalogue. Cadre la carte (nom en haut, numéro en bas à gauche ou à
            droite) : l’appli lit le texte puis compare visuellement la carte. La photo reste sur
            ton appareil.
          </p>
        </div>
        {onClose && (
          <button type="button" className="btn ghost" onClick={onClose}>
            Fermer
          </button>
        )}
      </header>

      {zoom ? (
        <ZoomViewer
          src={zoom.src}
          fallbackSrc={zoom.fallback}
          title={zoom.title}
          onClose={() => setZoom(null)}
        />
      ) : null}
      {studioOpen ? (
        <PhotoStudio
          targets={targets}
          onClose={() => setStudioOpen(false)}
          needTarget
          useLabel={secondaryAction ? 'Pré-grader' : 'Utiliser'}
          onUse={(card) => {
            if (!card.target || !secondaryAction) return
            setStudioOpen(false)
            secondaryAction.onClick(card.target, { previewUrl: card.front, backUrl: card.back })
          }}
        />
      ) : null}
      <div className="scan-body">
        {step === 'capture' && !chosen ? (
          <div className="scan-choose">
            <header className="scan-choose-head">
              <h2>Scanner</h2>
              <p>Que veux-tu faire avec ta carte ?</p>
            </header>
            <div className="scan-choose-grid">
              <button
                type="button"
                className="scan-choose-btn is-recognize"
                onClick={() => {
                  setPurpose('recognize')
                  setChosen(true)
                }}
              >
                <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                  <rect x="38" y="22" width="44" height="62" rx="5" className="art-card" />
                  <rect x="44" y="28" width="32" height="24" rx="2" className="art-pic" />
                  <rect x="44" y="58" width="22" height="3" rx="1.5" className="art-line" />
                  <rect x="44" y="65" width="16" height="3" rx="1.5" className="art-line" />
                  <path d="M28 30 V18 H40 M92 30 V18 H80 M28 76 V88 H40 M92 76 V88 H80" className="art-frame" />
                  <line x1="30" y1="53" x2="90" y2="53" className="art-beam" />
                </svg>
                <strong>Reconnaître</strong>
                <small>Trouve la carte, sa cote, et ajoute-la à ta collection.</small>
                <span className="scan-choose-cta">Ouvrir la caméra →</span>
              </button>
              <button
                type="button"
                className="scan-choose-btn is-pregrade"
                onClick={() => {
                  setPurpose('pregrade')
                  setChosen(true)
                }}
              >
                <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                  <rect x="32" y="22" width="44" height="62" rx="5" className="art-card" />
                  <rect x="38" y="28" width="32" height="24" rx="2" className="art-pic" />
                  <rect x="38" y="58" width="22" height="3" rx="1.5" className="art-line" />
                  <rect x="38" y="65" width="16" height="3" rx="1.5" className="art-line" />
                  <circle cx="80" cy="76" r="17" className="art-badge" />
                  <text x="80" y="82" textAnchor="middle" className="art-badge-txt">10</text>
                </svg>
                <strong>Pré-grader</strong>
                <small>Photos recto et verso, puis une note PSA estimée.</small>
                <span className="scan-choose-cta">Commencer →</span>
              </button>
              <button
                type="button"
                className="scan-choose-btn is-studio"
                onClick={() => setStudioOpen(true)}
              >
                <svg className="scan-choose-art" viewBox="0 0 120 120" aria-hidden="true">
                  <rect x="30" y="34" width="60" height="44" rx="8" className="art-card" />
                  <circle cx="60" cy="56" r="13" className="art-badge" />
                  <circle cx="60" cy="56" r="6" className="art-pic" />
                  <rect x="40" y="28" width="16" height="8" rx="2" className="art-line" />
                  <path d="M24 92 H96" className="art-frame" />
                  <circle cx="60" cy="92" r="4" className="art-pic" />
                </svg>
                <strong>Studio photo</strong>
                <small>Photos parfaites pour le pré-grade, carte après carte, recto et verso.</small>
                <span className="scan-choose-cta">Ouvrir le studio →</span>
              </button>
            </div>
          </div>
        ) : null}
        {step === 'capture' && chosen && (
          <>
            <div className="scan-camera">
              <video
                ref={videoRef}
                playsInline
                muted
                autoPlay
                style={{
                  ...(!zoomRange.native && zoomLevel > 1 ? { transform: `scale(${zoomLevel})` } : {}),
                  ...(previewFilter ? { filter: previewFilter } : {}),
                }}
              />
              {(capturePhase === 'front' || (capturePhase === 'back' && readyBackRef.current)) && manualShot ? (
                <div className="scan-angle-btns">
                  <button
                    type="button"
                    className={faceGuide?.ok ? 'scan-angle-shoot is-ok' : 'scan-angle-shoot'}
                    onClick={() => {
                      faceShotRef.current = true
                    }}
                  >
                    📸
                  </button>
                </div>
              ) : null}
              {capturePhase === 'front-flash' || capturePhase === 'back-flash' ? (
                <div className="scan-angle-btns">
                  <button
                    type="button"
                    className={angleOk ? 'scan-angle-shoot is-ok' : 'scan-angle-shoot'}
                    onClick={() => {
                      angleShotRef.current = 'shoot'
                    }}
                  >
                    📸
                  </button>
                  <button
                    type="button"
                    className="scan-angle-skip"
                    onClick={() => {
                      angleShotRef.current = 'skip'
                    }}
                  >
                    Passer
                  </button>
                  <button
                    type="button"
                    className="scan-angle-skip"
                    onClick={() => {
                      angleShotRef.current = 'undo'
                    }}
                  >
                    ↩ Photo d'avant
                  </button>
                </div>
              ) : null}
              {(capturePhase === 'front' || capturePhase === 'back' || capturePhase === 'front-flash' || capturePhase === 'back-flash') &&
              faceGuide ? (
                <FaceGuide
                  quad={faceGuide.quad}
                  ok={faceGuide.ok}
                  hint={faceGuide.hint}
                  videoRatio={
                    videoRef.current?.videoWidth && videoRef.current.videoHeight
                      ? videoRef.current.videoWidth / videoRef.current.videoHeight
                      : 3 / 4
                  }
                />
              ) : (capturePhase === 'front-corners' || capturePhase === 'back-corners') && cornerGuide ? (
                <CornerGuide
                  corner={cornerGuide.key}
                  seen={cornerGuide.at}
                  edges={cornerGuide.edges}
                  hint={cornerGuide.hint}
                  ok={cornerGuide.ok}
                  done={cornerStep}
                  videoRatio={
                    videoRef.current?.videoWidth && videoRef.current.videoHeight
                      ? videoRef.current.videoWidth / videoRef.current.videoHeight
                      : 3 / 4
                  }
                />
              ) : precise && preciseStep !== 'card' ? (
                <div className="scan-frame is-band" aria-hidden="true">
                  <span className="scan-aim-big">
                    {preciseStep === 'name' ? 'Le NOM ici, en gros' : 'Le NUMÉRO ici (ex. 025/165)'}
                  </span>
                </div>
              ) : (
                <div className="scan-frame" aria-hidden="true">
                  <span className="scan-aim scan-aim-name">Nom</span>
                  <span className="scan-aim scan-aim-num">N°</span>
                </div>
              )}
              {cameraReady && !precise ? (
                (() => {
                  const tip =
                    lightLevel != null && lightLevel < 70
                      ? { bad: true, text: 'Trop sombre : allume la lumière ou rapproche-toi d’une fenêtre' }
                      : lightLevel != null && lightLevel > 205
                        ? { bad: true, text: 'Trop de lumière : évite le soleil direct, éloigne la lampe' }
                        : glareShare > 0.03
                          ? { bad: true, text: 'Reflet sur la carte : incline-la un peu ou bouge la lampe' }
                          : stuck && purpose === 'recognize'
                            ? { bad: true, text: 'Pas lue ? Retire la sleeve / toploader, essuie l’objectif, ou passe en Précis' }
                            : null
                  return tip ? <p className="scan-cond is-bad" aria-live="polite">{tip.text}</p> : null
                })()
              ) : null}
              {cameraReady ? (
                <button
                  type="button"
                  className={showTools ? 'scan-tools-btn is-on' : 'scan-tools-btn'}
                  onClick={() => setShowTools((v) => !v)}
                  aria-pressed={showTools}
                  title="Zoom et lumière"
                >
                  {showTools ? '✕' : '⚙'}
                </button>
              ) : null}
              {cameraReady && showTools ? (
                <label className="scan-zoom scan-zoom-v">
                  <button
                    type="button"
                    className="scan-step-btn"
                    aria-label="Zoomer"
                    onClick={(e) => {
                      e.preventDefault()
                      changeZoom(Math.min(Math.min(zoomRange.max, 5), Math.round((zoomLevel + 0.1) * 10) / 10))
                    }}
                  >
                    +
                  </button>
                  <span>×{zoomLevel.toFixed(1)}</span>
                  <input
                    type="range"
                    min={0}
                    max={1000}
                    step={1}
                    // Courbe douce : beaucoup de course pour les petits zooms, réglage fin.
                    value={Math.round(
                      Math.sqrt(
                        Math.max(0, zoomLevel - zoomRange.min) /
                          Math.max(0.01, Math.min(zoomRange.max, 5) - zoomRange.min),
                      ) * 1000,
                    )}
                    aria-label="Zoom de la caméra"
                    onChange={(e) => {
                      const t = Number(e.target.value) / 1000
                      const top = Math.min(zoomRange.max, 5)
                      changeZoom(zoomRange.min + (top - zoomRange.min) * t * t)
                    }}
                  />
                  <button
                    type="button"
                    className="scan-step-btn"
                    aria-label="Dézoomer"
                    onClick={(e) => {
                      e.preventDefault()
                      changeZoom(Math.max(zoomRange.min, Math.round((zoomLevel - 0.1) * 10) / 10))
                    }}
                  >
                    −
                  </button>
                </label>
              ) : null}
              {cameraReady && showTools ? (
                <label
                  className="scan-zoom scan-light"
                  title="Luminosité : réglée toute seule, ajustable ici"
                >
                  <button
                    type="button"
                    className="scan-step-btn"
                    aria-label="Plus clair"
                    onClick={(e) => {
                      e.preventDefault()
                      setLightAdjust((v) => Math.min(1, Math.round((v + 0.1) * 10) / 10))
                    }}
                  >
                    ☀+
                  </button>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.01}
                    value={lightAdjust}
                    aria-label="Luminosité"
                    onChange={(e) => setLightAdjust(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className="scan-step-btn"
                    aria-label="Plus sombre"
                    onClick={(e) => {
                      e.preventDefault()
                      setLightAdjust((v) => Math.max(-1, Math.round((v - 0.1) * 10) / 10))
                    }}
                  >
                    ☀−
                  </button>
                  <span
                    className={
                      lightLevel == null
                        ? ''
                        : lightLevel < 80
                          ? 'scan-light-bad'
                          : lightLevel > 200
                            ? 'scan-light-bad'
                            : 'scan-light-ok'
                    }
                  >
                    {lightLevel == null
                      ? '…'
                      : lightLevel < 80
                        ? 'Trop sombre'
                        : lightLevel > 200
                          ? 'Trop clair'
                          : 'Lumière OK'}
                  </span>
                </label>
              ) : null}
              {precise && cameraReady ? (
                <p className="scan-live-status" aria-live="polite">
                  <span className="scan-live-dot" aria-hidden="true" />
                  {preciseStep === 'name'
                    ? 'Étape 1/3 : vise le NOM du Pokémon, en gros dans le cadre.'
                    : preciseStep === 'number'
                      ? 'Étape 2/3 : vise le bas de la carte, NUMÉRO et illustrateur (ex. 100/108, Illus. 5ban Graphics).'
                      : 'Étape 3/3 : montre TOUTE la carte pour comparer l’illustration.'}
                  {preciseNote ? ` (${preciseNote})` : ''}
                </p>
              ) : liveOn &&
                cameraReady &&
                // Un seul message à la fois : pendant les photos du pré-grade, c'est le conseil en
                // gros sur l'image qui parle, la barre du bas se tait.
                !(
                  (faceGuide &&
                    (capturePhase === 'front' ||
                      capturePhase === 'back' ||
                      capturePhase === 'front-flash' ||
                      capturePhase === 'back-flash')) ||
                  (cornerGuide && (capturePhase === 'front-corners' || capturePhase === 'back-corners'))
                ) ? (
                <p className="scan-live-status" aria-live="polite">
                  <span
                    className="scan-deglare"
                    title="Photo sans reflet : images réunies"
                    aria-label={`Photo sans reflet : ${deglareCount} images sur 5`}
                  >
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span key={i} className={i < deglareCount ? 'on' : ''} />
                    ))}
                  </span>
                  <span className="scan-live-dot" aria-hidden="true" />
                  {liveStatus}
                </p>
              ) : null}
            </div>
            {/* Place réservée dès l'ouverture : l'aperçu qui apparaît ne décale plus les boutons. */}
            {liveOn && !precise && cameraReady && purpose === 'recognize' ? (
              <figure className="scan-deglare-view" aria-label="Photo sans reflet en cours">
                {deglareView?.preview ? (
                  <img src={deglareView.preview} alt="" />
                ) : (
                  <span className="scan-deglare-empty" aria-hidden="true" />
                )}
                {flashProgress != null ? (
                <figcaption>
                  <strong>Photo avec flash</strong>
                  <span className="scan-deglare-bar" aria-hidden="true">
                    <span style={{ width: `${flashProgress}%` }} />
                  </span>
                  {flashProgress >= 100
                    ? 'Photo avec flash prise ✓'
                    : `Ne bouge pas (${flashProgress} %) : ici les reflets sont normaux, le flash sert à faire ressortir rayures et creux.`}
                </figcaption>
                ) : (
                <figcaption>
                  <strong>Photo sans reflet</strong>
                  {/* La jauge avance avec les images réunies (3 au moins), puis avec la part sans reflet. */}
                  <span className="scan-deglare-bar" aria-hidden="true">
                    <span
                      style={{
                        width: `${Math.round(
                          (deglareView?.coverage ?? 0) * Math.min(1, deglareCount / 3),
                        )}%`,
                      }}
                    />
                  </span>
                  {!deglareView
                    ? 'Montre la carte : l’image sans reflet se construit ici.'
                    : deglareCount < 3
                      ? `Images réunies : ${deglareCount}/3 — tiens la carte, incline-la un peu`
                      : deglareView.coverage >= 97
                        ? `Propre ✓ (${deglareCount} images réunies)`
                        : `Propre à ${deglareView.coverage} % : incline la carte pour faire disparaître le rouge`}
                </figcaption>
                )}
              </figure>
            ) : null}
            <div className="scan-seg scan-purpose-seg" role="radiogroup" aria-label="Que faire ?">
              {(
                [
                  ['recognize', 'Reconnaître'],
                  ['pregrade', 'Pré-grader'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  role="radio"
                  aria-checked={purpose === id}
                  className={purpose === id ? 'is-on' : undefined}
                  onClick={() => {
                    if (purpose === id) return
                    // La caméra reste ouverte : seule la lecture en cours repart dans le nouveau mode.
                    scanRunRef.current += 1
                    setPurpose(id)
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
            {purpose === 'recognize' ? (
            <div className="scan-seg scan-modes" role="radiogroup" aria-label="Mode de scan">
              {SCAN_MODES.map((mode) => (
                <button
                  key={mode.id}
                  type="button"
                  role="radio"
                  aria-checked={scanMode === mode.id}
                  className={scanMode === mode.id ? 'is-on' : undefined}
                  disabled={!cameraReady && mode.id !== 'photo'}
                  onClick={() => {
                    scanRunRef.current += 1
                    restartPrecise()
                    setScanMode(mode.id)
                  }}
                >
                  {mode.label}
                </button>
              ))}
            </div>
            ) : null}
            {purpose === 'recognize' ? (
              <ul className="scan-mode-guide">
                {SCAN_MODES.map((m) => (
                  <li key={m.id} className={scanMode === m.id ? 'is-on' : undefined}>
                    <b>{m.label}</b>
                    <span>{m.hint}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            <details
              className="scan-tips"
              open={tipsOpen}
              onToggle={(e) => {
                const open = (e.currentTarget as HTMLDetailsElement).open
                setTipsOpen(open)
                try {
                  localStorage.setItem('bubbledex-scan-tips', open ? 'open' : 'closed')
                } catch {
                  /* stockage indisponible */
                }
              }}
            >
              <summary>Conseils pour un scan rapide et juste</summary>
              <ul>
                <li><b>Sors la carte</b> de sa sleeve ou de son toploader (sinon, mode Précis).</li>
                <li><b>Essuie l’objectif</b> de la caméra : une trace de doigt rend tout flou.</li>
                <li><b>Pose la carte à plat</b> sur un fond sombre et uni, téléphone bien parallèle.</li>
                <li><b>Lumière douce</b> : pas de lampe juste au-dessus, pas de soleil direct (reflets).</li>
                <li><b>Remplis le cadre jaune</b> : le nom en haut, le numéro en bas à gauche.</li>
              </ul>
            </details>
            {liveOn && !precise && purpose === 'pregrade' ? (
              <div className="scan-opts">
              <label className="scan-back-opt">
                <input
                  type="checkbox"
                  checked={wantBack}
                  onChange={(e) => {
                    scanRunRef.current += 1
                    setWantBack(e.target.checked)
                  }}
                />
                Verso
              </label>
              <label className="scan-back-opt">
                <input
                  type="checkbox"
                  checked={wantCorners}
                  onChange={(e) => {
                    scanRunRef.current += 1
                    setWantCorners(e.target.checked)
                  }}
                />
                4 coins en gros plan
              </label>
              <label className="scan-back-opt">
                <input type="checkbox" checked={manualShot} onChange={(e) => setManualShot(e.target.checked)} />
                Déclencher moi-même
              </label>
              </div>
            ) : null}
            <div className="scan-actions">
              {capturePhase === 'front-corners' ||
              capturePhase === 'back-corners' ||
              (capturePhase === 'back' && !readyBackRef.current) ? (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    undoStepRef.current = true
                  }}
                >
                  ↩ Refaire l'étape d'avant
                </button>
              ) : null}
              {capturePhase === 'back' ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    readyBackRef.current = true
                  }}
                >
                  Verso prêt, scanner
                </button>
              ) : null}
              {capturePhase === 'front-corners' || capturePhase === 'back-corners' ? (
                <>
                  <button
                    type="button"
                    className="btn"
                    onClick={() => {
                      skipCornerRef.current = 'one'
                    }}
                  >
                    Passer ce coin ({cornerStep + 1}/4)
                  </button>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      skipCornerRef.current = 'all'
                    }}
                  >
                    Passer les gros plans
                  </button>
                </>
              ) : null}
              {capturePhase === 'back' || capturePhase === 'back-flash' ? (
                <button
                  type="button"
                  className="btn"
                  onClick={() => {
                    skipBackRef.current = true
                  }}
                >
                  Passer le verso
                </button>
              ) : null}
              {precise ? (
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    preciseRef.current.skip = true
                  }}
                >
                  Passer cette étape
                </button>
              ) : null}
              <button
                type="button"
                className={scanMode === 'photo' ? 'btn primary' : 'btn ghost'}
                disabled={!cameraReady}
                onClick={() => void captureFrame()}
              >
                Prendre la photo
              </button>
              <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
                Choisir recto (+ verso)
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  const files = event.target.files
                  onFiles(files)
                  event.target.value = ''
                }}
              />
            </div>
            {allShots.length ? (
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  allShots.forEach((shot, i) =>
                    window.setTimeout(() => {
                      const a = document.createElement('a')
                      a.href = shot.url
                      a.download = `scan-${shot.name}.jpg`
                      document.body.appendChild(a)
                      a.click()
                      a.remove()
                    }, i * 400),
                  )
                }}
              >
                ⬇ Télécharger les photos ({allShots.length})
              </button>
            ) : null}
            {message && <p className="state-msg">{message}</p>}
          </>
        )}

        {step === 'reading' && <p className="state-msg">{readingStatus}</p>}

        {(step === 'result' || step === 'error') && (
          <div
            ref={resultTopRef}
            className={actionsLocked ? 'scan-result is-locked' : 'scan-result'}
          >
            {previewUrl && !selected && (
              <button
                type="button"
                className="scan-preview-btn"
                onClick={() => setZoom({ src: previewUrl, title: 'Ta photo' })}
                aria-label="Agrandir ta photo pour lire le numéro"
              >
                <img className="scan-preview" src={previewUrl} alt="Photo scannée" />
                <span className="scan-zoom-tag">🔍 Agrandir</span>
              </button>
            )}
            {backUrl && (
              <button
                type="button"
                className="scan-back-thumb"
                onClick={() => setZoom({ src: backUrl, title: 'Verso' })}
                aria-label="Agrandir le verso"
              >
                <img src={backUrl} alt="Verso" />
                <span>Verso joint</span>
              </button>
            )}
            {selected ? (
              <div className="scan-verdict">
                <div className="scan-verdict-pics">
                  {previewUrl ? (
                    <button
                      type="button"
                      className="scan-verdict-pic"
                      onClick={() => setZoom({ src: previewUrl, title: 'Ta photo' })}
                    >
                      <img src={previewUrl} alt="Ta photo" />
                      <span>Ta photo</span>
                    </button>
                  ) : null}
                  {selected.imageSmall ? (
                    <button
                      type="button"
                      className="scan-verdict-pic is-ref"
                      onClick={() =>
                        setZoom({
                          src: largeImage(selected.imageSmall),
                          fallback: selected.imageFallback || selected.imageSmall,
                          title: `${frenchCardName(selected.name)} · ${selected.setLabel}`,
                        })
                      }
                    >
                      <img
                        src={selected.imageSmall}
                        alt=""
                        onError={(e) => {
                          const img = e.currentTarget
                          if (selected.imageFallback && img.dataset.fallbackTried !== '1') {
                            img.dataset.fallbackTried = '1'
                            img.src = selected.imageFallback
                          }
                        }}
                      />
                      <span>Catalogue</span>
                    </button>
                  ) : null}
                </div>
                <div className="scan-verdict-info">
                  <span className={message ? 'scan-verdict-badge is-check' : 'scan-verdict-badge'}>
                    {message ? 'À vérifier' : '✓ Reconnue'}
                  </span>
                  <h3>{frenchCardName(selected.name)}</h3>
                  <p>
                    {selected.setLabel} · n° {selected.number}
                  </p>
                  <p className="scan-verdict-q">Compare les deux images : c’est bien ta carte ?</p>
                  <button
                    type="button"
                    className={wrongOpen ? 'scan-wrong-btn is-on' : 'scan-wrong-btn'}
                    onClick={() => setWrongOpen((v) => !v)}
                  >
                    {wrongOpen ? 'Fermer' : 'Non, ce n’est pas elle'}
                  </button>
                </div>
              </div>
            ) : (
              <p className="state-msg">
                {message ?? 'Aucune carte assez sûre.'} Cherche-la ci-dessous ou rescanne.
              </p>
            )}
            {selected && message ? <p className="muted scan-verdict-note">{message}</p> : null}

            {wrongOpen || !selected ? (
              <div className="scan-wrong">
                {matches.length > 1 ? (
                  <>
                    <p className="stat-label">Autres cartes possibles</p>
                    <div className="scan-alts">
                      {matches.slice(0, 8).map((match) => (
                        <button
                          key={match.target.id}
                          type="button"
                          className={selectedId === match.target.id ? 'scan-alt is-on' : 'scan-alt'}
                          onClick={() => {
                            setSelectedId(match.target.id)
                            setWrongOpen(false)
                            if (confirmOnPick) onConfirm(match.target, conditionId, { previewUrl, backUrl })
                          }}
                        >
                          {match.target.imageSmall ? (
                            <img src={match.target.imageSmall} alt="" loading="lazy" />
                          ) : (
                            <span className="scan-match-fallback" aria-hidden="true" />
                          )}
                          <strong>{frenchCardName(match.target.name)}</strong>
                          <small>
                            {match.target.setLabel} · {match.target.number}
                          </small>
                        </button>
                      ))}
                    </div>
                  </>
                ) : null}
                <p className="stat-label">Chercher à la main</p>
                <div className="scan-manual">
                  <label>
                    Numéro
                    <input
                      value={manualNumber}
                      onChange={(event) => setManualNumber(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void applyManual()
                      }}
                      placeholder="212/172"
                    />
                  </label>
                  <label>
                    Nom
                    <input
                      value={manualName}
                      onChange={(event) => setManualName(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === 'Enter') void applyManual()
                      }}
                      placeholder="Dracaufeu"
                    />
                  </label>
                  <button
                    type="button"
                    className="btn ghost"
                    disabled={manualBusy}
                    onClick={() => void applyManual()}
                  >
                    {manualBusy ? 'Comparaison…' : 'Chercher'}
                  </button>
                </div>
              </div>
            ) : null}

            {!hideCondition && selected ? (
              <ScanReport
                want={purpose === 'pregrade' ? 'report' : scanWant}
                onWant={(w) => {
                  setScanWant(w)
                  try {
                    localStorage.setItem('bubbledex-scan-want', w)
                  } catch {
                    /* stockage indisponible */
                  }
                }}
                target={selected}
                photo={pregradeUrls?.front ?? previewUrl}
                conditionId={conditionId}
                onCondition={setConditionId}
                onRetake={backToCamera}
              />
            ) : null}

            <div className="scan-actions">
              <button
                type="button"
                className="btn primary"
                disabled={!selected}
                onClick={() => {
                  if (!selected) return
                  const key = `${Date.now()}-${selected.id}`
                  const front = pregradeUrls?.front ?? previewUrl
                  const back = pregradeUrls?.back ?? backUrl
                  const surface = surfaceAuto
                  setTray((list) => [
                    ...list,
                    { key, targetId: selected.id, conditionId, hasPhoto: Boolean(front) },
                  ])
                  if (front) {
                    void (async () => {
                      await saveScanPhoto(key, {
                        front: await shrinkPhoto(front),
                        back: back ? await shrinkPhoto(back) : null,
                        surface,
                      })
                    })()
                  }
                  // Enchaînement : retour direct à la caméra pour la carte suivante.
                  backToCamera()
                }}
              >
                ＋ Ajouter et scanner la suivante
              </button>
              <button
                type="button"
                className="btn"
                disabled={!selected}
                onClick={() =>
                  selected && onConfirm(selected, conditionId, { previewUrl, backUrl })
                }
              >
                {confirmLabel ?? `Voir le prix pour ${conditionLabel(conditionId)}`}
              </button>
              {secondaryAction ? (
                <button
                  type="button"
                  className="btn"
                  disabled={!selected}
                  onClick={() =>
                    selected &&
                    secondaryAction.onClick(selected, {
                      previewUrl: pregradeUrls?.front ?? previewUrl,
                      backUrl: pregradeUrls?.back ?? backUrl,
                      surface: surfaceAuto,
                    })
                  }
                >
                  {secondaryAction.label}
                </button>
              ) : null}
              <button
                type="button"
                className="btn ghost"
                onClick={backToCamera}
              >
                ↺ Rescanner
              </button>
            </div>
          </div>
        )}
      </div>

      {trayRows.length > 0 ? (
        <section className="scan-tray" aria-label="Cartes scannées">
          <div className="scan-tray-head">
            <label className="scan-tray-all">
              <input
                type="checkbox"
                checked={traySel.size > 0 && traySel.size === trayRows.length}
                ref={(el) => {
                  if (el) el.indeterminate = traySel.size > 0 && traySel.size < trayRows.length
                }}
                onChange={(e) =>
                  setTraySel(
                    e.target.checked ? new Set(trayRows.map((r) => r.item.key)) : new Set(),
                  )
                }
              />
              <span className="stat-label">
                Cartes scannées ({trayRows.length})
                {traySel.size > 0 ? ` · ${traySel.size} sélectionnée${traySel.size > 1 ? 's' : ''}` : ''}
              </span>
            </label>
          </div>

          {traySel.size > 0 ? (
            <div className="scan-tray-bulk">
              {onAddToCollection ? (
                <button
                  type="button"
                  className="btn primary"
                  onClick={() => {
                    const picked = trayRows.filter((r) => traySel.has(r.item.key))
                    for (const row of picked) onAddToCollection(row.target)
                    setTray((list) =>
                      list.map((i) => (traySel.has(i.key) ? { ...i, added: true } : i)),
                    )
                    setTrayNote(
                      `${picked.length} carte${picked.length > 1 ? 's' : ''} ajoutée${picked.length > 1 ? 's' : ''} à ta collection.`,
                    )
                    setTraySel(new Set())
                  }}
                >
                  Ajouter à ma collection ({traySel.size})
                </button>
              ) : null}
              {onAddToList ? (
                <select
                  className="scan-tray-listpick"
                  value=""
                  aria-label="Ajouter la sélection à une liste"
                  onChange={(e) => {
                    let listId = e.target.value
                    if (!listId) return
                    if (listId === '__new') {
                      const name = window.prompt('Nom de la nouvelle liste')?.trim()
                      if (!name || !onCreateList) return
                      listId = onCreateList(name)
                    }
                    const picked = trayRows.filter((r) => traySel.has(r.item.key))
                    onAddToList(listId, picked.map((r) => r.target))
                    const listName = lists.find((l) => l.id === listId)?.name ?? 'ta nouvelle liste'
                    setTrayNote(
                      `${picked.length} carte${picked.length > 1 ? 's' : ''} ajoutée${picked.length > 1 ? 's' : ''} à « ${listName} ».`,
                    )
                    setTraySel(new Set())
                  }}
                >
                  <option value="">Ajouter à une liste…</option>
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                  {onCreateList ? <option value="__new">+ Nouvelle liste…</option> : null}
                </select>
              ) : null}
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  void deleteScanPhotos([...traySel])
                  setTray((list) => list.filter((i) => !traySel.has(i.key)))
                  setTrayNote(
                    `${traySel.size} carte${traySel.size > 1 ? 's' : ''} retirée${traySel.size > 1 ? 's' : ''}.`,
                  )
                  setTraySel(new Set())
                }}
              >
                Supprimer ({traySel.size})
              </button>
            </div>
          ) : (
            <p className="muted scan-tray-hint">
              Coche des cartes pour les ajouter en lot à ta collection ou à une liste, ou pour
              supprimer les erreurs.
            </p>
          )}
          {trayNote ? (
            <p className="muted scan-tray-note" aria-live="polite">
              {trayNote}
            </p>
          ) : null}

          <ul className="scan-tray-list">
            {trayRows.map(({ item, target }) => (
              <li key={item.key} className="scan-tray-item">
                <label className={traySel.has(item.key) ? 'scan-tray-row is-picked' : 'scan-tray-row'}>
                  <input
                    type="checkbox"
                    checked={traySel.has(item.key)}
                    onChange={(e) =>
                      setTraySel((sel) => {
                        const next = new Set(sel)
                        if (e.target.checked) next.add(item.key)
                        else next.delete(item.key)
                        return next
                      })
                    }
                  />
                  {target.imageSmall ? (
                    <img src={target.imageSmall} alt="" width={40} height={56} loading="lazy" />
                  ) : (
                    <span className="scan-match-fallback" aria-hidden="true" />
                  )}
                  <span className="scan-tray-name">
                    <strong>
                      #{target.number} · {frenchCardName(target.name)}
                    </strong>
                    <small>
                      {target.setLabel} · {conditionLabel(item.conditionId)}
                      {item.added ? ' · ✓ dans ta collection' : ''}
                    </small>
                  </span>
                </label>
                {secondaryAction && item.hasPhoto ? (
                  <button
                    type="button"
                    className="btn ghost scan-tray-pregrade"
                    onClick={async () => {
                      const photo = await loadScanPhoto(item.key)
                      secondaryAction.onClick(target, {
                        previewUrl: photo?.front ?? null,
                        backUrl: photo?.back ?? null,
                        surface: photo?.surface ?? null,
                      })
                    }}
                  >
                    {secondaryAction.label.replace(' cette carte', '')}
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </>
  )

  const cropper = cropSrc ? (
    // Les clics dans le recadrage ne doivent pas fermer la fenêtre du scan derrière.
    <div onClick={(e) => e.stopPropagation()} role="presentation">
    <PhotoCropEditor
      source={cropSrc}
      title="Cadre la carte pour le scan"
      onConfirm={(cropped) => void analyzeCropped(cropped)}
      onCancel={() => setCropSrc(null)}
    />
    </div>
  ) : null

  if (embedded) {
    return (
      <section className="scan-page" aria-labelledby={titleId}>
        <div className="panel scan-sheet is-embedded">{body}</div>
        {cropper}
      </section>
    )
  }

  return (
    <div className="card-sheet-backdrop" onClick={onClose} role="presentation">
      <aside
        className="card-sheet scan-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        {body}
      </aside>
      {cropper}
    </div>
  )
}

/**
 * Guide du gros plan d'un coin : une croix au centre (où placer la pointe du coin) et
 * la zone où doit se trouver la carte. Vert quand le coin est repéré au bon endroit.
 */
export function CornerGuide({
  corner,
  seen: seenRaw,
  edges,
  hint,
  ok,
  done,
  videoRatio,
}: {
  corner: CornerKey
  seen: { x: number; y: number } | null
  edges: Array<{ x1: number; y1: number; x2: number; y2: number }>
  hint: string
  ok: boolean
  /** Coins déjà faits sur cette face (dans l'ordre haut gauche, haut droit, bas droit, bas gauche). */
  done: number
  /** Largeur / hauteur de l'image caméra (l'aperçu 3:4 la rogne en « cover »). */
  videoRatio: number
}) {
  // Position vue dans l'image caméra → position dans l'aperçu rogné.
  const toView = (p: { x: number; y: number }) => cropToView(p, videoRatio)
  const lines = edges.map((e) => {
    const a = toView({ x: e.x1, y: e.y1 })
    const b = toView({ x: e.x2, y: e.y2 })
    return { x1: a.x * 100, y1: a.y * 100, x2: b.x * 100, y2: b.y * 100 }
  })
  // Le vrai coin = croisement des deux bords détectés, quand on les a.
  const cross = (() => {
    if (lines.length < 2) return null
    const [l1, l2] = lines as [(typeof lines)[0], (typeof lines)[0]]
    const d = (l1.x1 - l1.x2) * (l2.y1 - l2.y2) - (l1.y1 - l1.y2) * (l2.x1 - l2.x2)
    if (Math.abs(d) < 1e-6) return null
    const a = l1.x1 * l1.y2 - l1.y1 * l1.x2
    const b = l2.x1 * l2.y2 - l2.y1 * l2.x2
    const x = (a * (l2.x1 - l2.x2) - (l1.x1 - l1.x2) * b) / d / 100
    const y = (a * (l2.y1 - l2.y2) - (l1.y1 - l1.y2) * b) / d / 100
    return x > -0.1 && x < 1.1 && y > -0.1 && y < 1.1 ? { x, y } : null
  })()
  const seen = cross ?? (seenRaw ? toView(seenRaw) : null)
  const right = corner === 'tl' || corner === 'bl'
  const down = corner === 'tl' || corner === 'tr'
  const near = ok || (seen != null && Math.abs(seen.x - 0.5) <= 0.12 && Math.abs(seen.y - 0.5) <= 0.12)
  const color = near ? '#4ade80' : seen ? '#ffd56a' : '#ffffff'
  // La carte occupe le quart opposé au coin visé (ex. coin haut gauche → carte en bas à droite).
  const zx = right ? 50 : 0
  const zy = down ? 50 : 0
  const arm = 30
  const hx = right ? 50 + arm : 50 - arm
  const vy = down ? 50 + arm : 50 - arm
  return (
    <>
    <svg className="scan-corner-guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
      <path
        d={`M0 0H100V100H0Z M${zx} ${zy}h50v50h-50Z`}
        fill="rgba(0,0,0,0.45)"
        fillRule="evenodd"
      />
      <path
        d={`M${hx} 50H50V${vy}`}
        fill="none"
        stroke={color}
        strokeWidth={1.4}
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
        style={{ strokeWidth: 4 }}
      />
      <circle cx={50} cy={50} r={1.6} fill={color} />
      {seen ? (
        <circle
          cx={seen.x * 100}
          cy={seen.y * 100}
          r={2.2}
          fill="none"
          stroke={color}
          vectorEffect="non-scaling-stroke"
          style={{ strokeWidth: 3 }}
        />
      ) : null}
      {/* Bande de marge : le fond doit occuper cette bande, de l'autre côté des traits. */}
      <path
        d={
          right
            ? down
              ? 'M38 38H100V50H50V100H38Z'
              : 'M38 62H100V50H50V0H38Z'
            : down
              ? 'M62 38H0V50H50V100H62Z'
              : 'M62 62H0V50H50V0H62Z'
        }
        fill="rgba(78,168,222,0.22)"
      />
      <text
        x={right ? 75 : 25}
        y={down ? 78 : 24}
        textAnchor="middle"
        fontSize={5}
        fontWeight={700}
        fontFamily="system-ui, sans-serif"
        fill="rgba(255,255,255,0.85)"
      >
        CARTE ICI
      </text>
      <text
        x={right ? 70 : 30}
        y={down ? 45.5 : 57.5}
        textAnchor="middle"
        fontSize={3.4}
        fontWeight={700}
        fontFamily="system-ui, sans-serif"
        fill="rgba(160,215,245,0.95)"
      >
        FOND (marge)
      </text>
      {/* Mini-carte : coins faits (vert), coin visé (jaune), à faire (gris). */}
      {(() => {
        const order: CornerKey[] = ['tl', 'tr', 'br', 'bl']
        const box = { x: right ? 4 : 84, y: down ? 82 : 4, w: 12, h: 14 }
        const pos: Record<CornerKey, [number, number]> = {
          tl: [box.x, box.y],
          tr: [box.x + box.w, box.y],
          br: [box.x + box.w, box.y + box.h],
          bl: [box.x, box.y + box.h],
        }
        return (
          <g>
            <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={1.2} fill="rgba(5,8,12,0.6)" stroke="#fff" strokeWidth={0.4} />
            {order.map((k, i) => (
              <circle
                key={k}
                cx={pos[k][0]}
                cy={pos[k][1]}
                r={k === corner ? 2 : 1.4}
                fill={i < done ? '#4ade80' : k === corner ? '#ffd56a' : 'rgba(255,255,255,0.45)'}
              />
            ))}
          </g>
        )
      })()}
      {/* Bords de la carte vus par le scanner : ils doivent suivre les traits du guide. */}
      {lines.map((l, i) => (
        <line
          key={i}
          x1={l.x1}
          y1={l.y1}
          x2={l.x2}
          y2={l.y2}
          stroke="#4ea8de"
          strokeDasharray="2 1.5"
          vectorEffect="non-scaling-stroke"
          style={{ strokeWidth: 3 }}
        />
      ))}
    </svg>
    <div
      className={ok ? 'scan-corner-hint is-ok' : seen ? 'scan-corner-hint is-near' : 'scan-corner-hint'}
      // Du côté opposé à la carte, pour ne pas la masquer.
    >
      {hint}
    </div>
    </>
  )
}

/** Guide de cadrage d'une face : le contour de la carte vu par le scanner, et le conseil. */
function FaceGuide({
  quad,
  ok,
  hint,
  videoRatio,
}: {
  quad: { x: number; y: number }[]
  ok: boolean
  hint: string
  videoRatio: number
}) {
  const toView = (p: { x: number; y: number }) => cropToView(p, videoRatio)
  const pts = quad.length < 4 ? '' : quad.map(toView).map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`).join(' ')
  const color = ok ? '#4ade80' : '#ffd56a'
  // Emplacement idéal de la carte : au centre, 72 % de la hauteur de l'image.
  // Dans l'image analysée : 72 % de sa hauteur ; sa largeur dépend du format de cette image.
  const th = 0.72
  const cropRatio = (videoRatio * 0.76) / 0.84
  const tw = (th * (63 / 88)) / cropRatio
  const target = [
    { x: 0.5 - tw / 2, y: 0.5 - th / 2 },
    { x: 0.5 + tw / 2, y: 0.5 - th / 2 },
    { x: 0.5 + tw / 2, y: 0.5 + th / 2 },
    { x: 0.5 - tw / 2, y: 0.5 + th / 2 },
  ]
    .map(toView)
    .map((p) => `${(p.x * 100).toFixed(1)},${(p.y * 100).toFixed(1)}`)
    .join(' ')
  return (
    <>
      <svg className="scan-corner-guide" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {/* Cadre cible (pointillés blancs) : la carte doit venir s'y loger. */}
        <polygon
          points={target}
          fill="none"
          stroke="rgba(255,255,255,0.7)"
          strokeDasharray="3 2"
          vectorEffect="non-scaling-stroke"
          style={{ strokeWidth: 2 }}
        />
        <line x1={48} y1={50} x2={52} y2={50} stroke="rgba(255,255,255,0.8)" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
        <line x1={50} y1={48} x2={50} y2={52} stroke="rgba(255,255,255,0.8)" vectorEffect="non-scaling-stroke" style={{ strokeWidth: 2 }} />
        <polygon
          points={pts}
          fill="none"
          stroke={color}
          vectorEffect="non-scaling-stroke"
          style={{ strokeWidth: 3 }}
        />
        {quad.map(toView).map((p, i) => (
          <circle key={i} cx={p.x * 100} cy={p.y * 100} r={1.6} fill={color} />
        ))}
      </svg>
      <div className={ok ? 'scan-corner-hint is-ok' : 'scan-corner-hint is-near'}>
        {hint}
      </div>
    </>
  )
}

/**
 * Position dans l'image analysée → position dans l'aperçu. L'image analysée n'est que le
 * centre de la caméra (76 % × 84 %, divisé par le zoom numérique) ; l'aperçu, lui, montre
 * la caméra en entier, rognée au format 3:4 puis agrandie du zoom numérique. Sans ce
 * calcul, le contour tracé était bien plus grand que la carte.
 */
function cropToView(p: { x: number; y: number }, videoRatio: number) {
  const box = 3 / 4
  // Image analysée → image caméra (le zoom numérique s'annule avec l'agrandissement de l'aperçu).
  const vx = 0.5 + (p.x - 0.5) * 0.76
  const vy = 0.5 + (p.y - 0.5) * 0.84
  return videoRatio > box
    ? { x: 0.5 + (vx - 0.5) * (videoRatio / box), y: vy }
    : { x: vx, y: 0.5 + (vy - 0.5) * (box / videoRatio) }
}
