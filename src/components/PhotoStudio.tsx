import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { detectCardRect } from '../utils/cardRect'
import { scanCardPhoto, sharpness } from '../utils/cardScan'
import { PhotoAnalysis, StudioReport } from './ScanReport'
import { FilterTuner, ReliefSvg, filterCssFor, resolveTune, useFilterTunes } from '../utils/cardFilters'
import { frenchCardName } from '../utils/generations'
import type { ScanTarget } from '../utils/scanTargets'
import { looksLikeBack } from './pregrade/FaceThumb'

/**
 * Studio photo pour le pré-grade : photos recto / verso les plus propres possible, carte
 * après carte. Chaque verso reste attaché à sa carte (nom et numéro affichés à la prise).
 */

export interface StudioCard {
  id: string
  target: ScanTarget | null
  name: string
  number: string
  front: string | null
  back: string | null
  /** Autres cartes possibles, si la lecture s'est trompée. */
  alts?: ScanTarget[]
  /** Vidéos de la carte (reflets, surface, bords en mouvement). */
  videos?: Array<{ face: Face; url: string; ext: string }>
}

type Face = 'front' | 'back'

const CARD_RATIO = 63 / 88
/** Marge autour de la carte dans la photo (même repère que le recadrage du Pré-grade). */
const MARGIN = 0.07
const INNER_FRAME = {
  tl: { x: MARGIN, y: MARGIN },
  tr: { x: 1 - MARGIN, y: MARGIN },
  br: { x: 1 - MARGIN, y: 1 - MARGIN },
  bl: { x: MARGIN, y: 1 - MARGIN },
}

const FILTERS = [
  { id: 'none', label: 'Normal', css: 'none' },
  { id: 'relief', label: 'Relief', css: 'url(#ps-relief)' },
  { id: 'contrast', label: 'Contraste', css: 'contrast(1.6) saturate(1.1)' },
  { id: 'edges', label: 'Blanchiment', css: 'brightness(0.72) contrast(1.9)' },
  { id: 'gray', label: 'N&B', css: 'grayscale(1) contrast(1.5)' },
] as const

/** Icônes au trait, même style que le menu du site. */
const ICONS = {
  photo: 'M4 8h3l1.5-2h7L17 8h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  video: 'M3 7h12v10H3zM15 10.5 21 7v10l-6-3.5',
  stab: 'M12 3v3M12 18v3M3 12h3M18 12h3M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  flash: 'M13 2 5 13h6l-1 9 8-11h-6z',
  zoom: 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20M8 10.5h5M10.5 8v5',
  sun: 'M12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  settings: 'M4 7h10M18 7h2M4 17h4M12 17h8M16 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM10 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z',
  filters: 'M9 15a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM15 19a5 5 0 1 0 0-10 5 5 0 0 0 0 10z',
  play: 'M8 5v14l11-7z',
  gallery: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  auto: 'M5 19 10 5h4l5 14M7.5 13h9',
  redo: 'M4 11a8 8 0 1 1 2.3 5.7M4 4v7h7',
  download: 'M12 4v11M7 11l5 5 5-5M5 20h14',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  report: 'M6 3h9l4 4v14H6zM15 3v4h4M9 12h7M9 16h7',
} as const
function Ico({ name, size = 20 }: { name: keyof typeof ICONS; size?: number }) {
  return (
    <svg className="ps-ico" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  )
}

interface Checks {
  card: 'none' | 'small' | 'big' | 'off' | 'ok'
  offHint: string
  level: 'ok' | 'bad' | 'na'
  tilt: { b: number; g: number } | null
  light: 'dark' | 'bright' | 'ok'
  glare: boolean
  still: boolean
  sharp: number
}

function newId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
}

export function PhotoStudio({
  targets,
  onClose,
  onUse,
  useLabel = 'Pré-grader',
  needTarget = false,
  free = false,
}: {
  /** Studio libre : regarder, photographier ou filmer ses cartes, sans contrainte recto/verso. */
  free?: boolean
  /** Le bouton d'envoi demande une carte reconnue dans le catalogue. */
  needTarget?: boolean
  targets: ScanTarget[]
  onClose: () => void
  onUse?: (card: StudioCard) => void
  useLabel?: string
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const trackRef = useRef<MediaStreamTrack | null>(null)
  const [ready, setReady] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [vsize, setVsize] = useState({ w: 1080, h: 1920 })
  const [cards, setCards] = useState<StudioCard[]>([])
  const [currentId, setCurrentId] = useState<string>(() => newId())
  const [face, setFace] = useState<Face>('front')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]['id']>('none')
  const [checks, setChecks] = useState<Checks | null>(null)
  const [auto, setAuto] = useState(true)
  const [busy, setBusy] = useState<string | null>(null)
  const [warn, setWarn] = useState<string | null>(null)
  const [zoomCap, setZoomCap] = useState<{ min: number; max: number; step: number } | null>(null)
  const zoomStops = zoomCap
    ? [zoomCap.min, 1, 1.5, 2, 3, 5, 10].filter((z, i, a) => z >= zoomCap.min && z <= zoomCap.max && a.indexOf(z) === i).slice(0, 5)
    : []
  const [zoom, setZoom] = useState(1)
  const [expCap, setExpCap] = useState<{ min: number; max: number; step: number } | null>(null)
  const [exp, setExp] = useState(0)
  const [torchOk, setTorchOk] = useState(false)
  const [torch, setTorch] = useState(false)
  const [okSince, setOkSince] = useState<number | null>(null)
  const [, setTick] = useState(0)
  /** Côté des boutons : à droite (droitier), à gauche (gaucher) ou en bas au centre. */
  const [hand, setHand] = useState<'right' | 'left' | 'center'>(() => {
    try {
      const v = localStorage.getItem('bubbledex-studio-hand')
      return v === 'left' || v === 'center' ? v : 'right'
    } catch {
      return 'right'
    }
  })
  function chooseHand(h: 'right' | 'left' | 'center') {
    setHand(h)
    try {
      localStorage.setItem('bubbledex-studio-hand', h)
    } catch {
      /* stockage indisponible */
    }
  }
  /** Carte qui vient d'être terminée (recto + verso) : écran de fin. */
  const [done, setDone] = useState<string | null>(null)
  /** Carte dont le compte-rendu (centrage + défauts) est ouvert. */
  const [report, setReport] = useState<string | null>(null)
  /** Consigne après une photo, affichée en grand quelques secondes. */
  const [notice, setNotice] = useState<string | null>(null)
  // Ce que le stabilisateur a fait sur chaque photo (affiché dans la visionneuse).
  const [shotInfo, setShotInfo] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(t)
  }, [notice])
  const [landscape, setLandscape] = useState(() => window.innerWidth > window.innerHeight)
  useEffect(() => {
    const up = () => setLandscape(window.innerWidth > window.innerHeight)
    window.addEventListener('resize', up)
    screen.orientation?.addEventListener?.('change', up)
    return () => {
      window.removeEventListener('resize', up)
      screen.orientation?.removeEventListener?.('change', up)
    }
  }, [])
  const [showExp, setShowExp] = useState(false)
  const [panel, setPanel] = useState<'settings' | 'filters' | 'cards' | null>(null)
  /** Photo affichée en grand pour la vérifier. */
  const [view, setView] = useState<{ cardId: string; face: Face } | null>(null)
  const [viewZoom, setViewZoom] = useState(false)
  const [viewAna, setViewAna] = useState(false)
  const [viewFilter, setViewFilter] = useState<(typeof FILTERS)[number]['id']>('none')
  const tunes = useFilterTunes()
  const [last, setLast] = useState<{ cardId: string; face: Face } | null>(null)
  const orient = useRef<{ b: number; g: number; at: number } | null>(null)
  const motion = useRef<number[]>([])
  const prevSmall = useRef<Float32Array | null>(null)
  const sharpBest = useRef(0)
  const capturing = useRef(false)
  /** Dernier état de stabilité mesuré (image + gyroscope), lu pendant la stabilisation. */
  const stillRef = useRef(false)
  const stabilizing = useRef(false)
  const lastSharp = useRef(0)
  const [stab, setStab] = useState(() => {
    try {
      return localStorage.getItem('bubbledex-studio-stab') !== 'off'
    } catch {
      return true
    }
  })
  const [mode, setMode] = useState<'photo' | 'video'>('photo')
  const [recording, setRecording] = useState<number | null>(null)
  const [lastVideo, setLastVideo] = useState<{ cardId: string; url: string } | null>(null)
  const [playing, setPlaying] = useState<string | null>(null)
  // Chronomètre affiché pendant l'enregistrement.
  useEffect(() => {
    if (recording == null) return
    const t = window.setInterval(() => setTick((x) => x + 1), 250)
    return () => window.clearInterval(t)
  }, [recording])
  const recorderRef = useRef<MediaRecorder | null>(null)
  const rootRef = useRef<HTMLDivElement>(null)
  const viewRef = useRef<HTMLDivElement>(null)
  /** Taille d'affichage de la vidéo : la plus grande possible, sans déformation. */
  const [viewBox, setViewBox] = useState({ w: 0, h: 0 })
  useEffect(() => {
    const el = viewRef.current
    if (!el) return
    const up = () => setViewBox({ w: el.clientWidth, h: el.clientHeight })
    up()
    const ro = new ResizeObserver(up)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  // Conteneur posé directement sous <html>, hors du <body> rétréci (vue ordinateur réduite).
  const [hostEl] = useState(() => {
    const el = document.createElement('div')
    el.className = 'ps-host'
    return el
  })
  useEffect(() => {
    document.documentElement.appendChild(hostEl)
    return () => hostEl.remove()
  }, [hostEl])
  // Le site s'affiche en « vue ordinateur » (800 px réduits) sur téléphone : tout y paraît
  // minuscule. Le temps du studio, on repasse à la vraie taille de l'écran du téléphone.
  useEffect(() => {
    const vp = document.querySelector<HTMLMetaElement>('meta[name="viewport"]')
    const saved = vp?.getAttribute('content') ?? null
    vp?.setAttribute('content', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
    window.dispatchEvent(new Event('resize'))
    return () => {
      if (vp && saved != null) vp.setAttribute('content', saved)
      window.dispatchEvent(new Event('resize'))
    }
  }, [])
  // Plein écran du téléphone pour le studio (ouvert juste après un appui : c'est permis).
  useEffect(() => {
    const el = rootRef.current
    void el?.requestFullscreen?.({ navigationUI: 'hide' }).catch(() => {})
    return () => {
      if (document.fullscreenElement === el) void document.exitFullscreen().catch(() => {})
    }
  }, [])
  /** Après une photo, l'auto attend que la carte change (retournée, remplacée). */
  const armed = useRef(true)

  const current = cards.find((c) => c.id === currentId) ?? null

  // Caméra arrière, la plus haute définition possible.
  useEffect(() => {
    let stopped = false
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 3840 }, height: { ideal: 2160 } },
          audio: false,
        })
        if (stopped) {
          stream.getTracks().forEach((t) => t.stop())
          return
        }
        streamRef.current = stream
        const track = stream.getVideoTracks()[0] ?? null
        trackRef.current = track
        const caps = (track?.getCapabilities?.() ?? {}) as Record<string, unknown>
        const z = caps.zoom as { min: number; max: number; step: number } | undefined
        if (z && z.max > z.min) setZoomCap({ min: z.min, max: Math.min(z.max, 6), step: z.step || 0.1 })
        const e = caps.exposureCompensation as { min: number; max: number; step: number } | undefined
        if (e && e.max > e.min) setExpCap(e)
        if (caps.torch) setTorchOk(true)
        // Mise au point continue si possible (indispensable pour des photos nettes de près).
        if (Array.isArray(caps.focusMode) && (caps.focusMode as string[]).includes('continuous')) {
          await track?.applyConstraints({ advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet] }).catch(() => {})
        }
        const v = videoRef.current
        if (v) {
          v.srcObject = stream
          await v.play().catch(() => {})
          const onMeta = () => {
            setVsize({ w: v.videoWidth || 1080, h: v.videoHeight || 1920 })
            setReady(true)
          }
          if (v.videoWidth) onMeta()
          else v.onloadedmetadata = onMeta
          // Rotation du téléphone : le flux change de sens, on recalcule la taille de l'image.
          v.onresize = () => {
            if (v.videoWidth) setVsize({ w: v.videoWidth, h: v.videoHeight })
          }
        }
      } catch {
        setError('Caméra indisponible : autorise la caméra dans ton navigateur, puis rouvre le studio.')
      }
    })()
    return () => {
      stopped = true
      streamRef.current?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  // Niveau (téléphone à plat) et mouvements, si le téléphone les fournit.
  useEffect(() => {
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.beta == null || e.gamma == null) return
      orient.current = { b: e.beta, g: e.gamma, at: Date.now() }
    }
    const onMotion = (e: DeviceMotionEvent) => {
      const r = e.rotationRate
      if (!r) return
      const m = Math.hypot(r.alpha ?? 0, r.beta ?? 0, r.gamma ?? 0)
      motion.current = [...motion.current, m].slice(-8)
    }
    window.addEventListener('deviceorientation', onOrient)
    window.addEventListener('devicemotion', onMotion)
    return () => {
      window.removeEventListener('deviceorientation', onOrient)
      window.removeEventListener('devicemotion', onMotion)
    }
  }, [])

  async function askSensors() {
    // iPhone : l'accès au niveau se demande sur un appui.
    const DOE = window.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> }
    const DME = window.DeviceMotionEvent as unknown as { requestPermission?: () => Promise<string> }
    await DOE?.requestPermission?.().catch(() => {})
    await DME?.requestPermission?.().catch(() => {})
  }

  /** Zone du cadre (carte + 5 % de marge) dans l'image de la caméra. */
  function guideRect() {
    const W = vsize.w
    const H = vsize.h
    let gh = H * 0.86
    let gw = gh * CARD_RATIO
    if (gw > W * 0.86) {
      gw = W * 0.86
      gh = gw / CARD_RATIO
    }
    return { x: (W - gw) / 2, y: (H - gh) / 2, w: gw, h: gh }
  }

  function grab(width: number): HTMLCanvasElement | null {
    const v = videoRef.current
    if (!v || !v.videoWidth) return null
    const g = guideRect()
    const c = document.createElement('canvas')
    c.width = width
    c.height = Math.round(width / CARD_RATIO)
    const ctx = c.getContext('2d', { willReadFrequently: true })
    if (!ctx) return null
    ctx.drawImage(v, g.x, g.y, g.w, g.h, 0, 0, c.width, c.height)
    return c
  }

  // Contrôles en continu (4 fois par seconde) : cadrage, niveau, lumière, reflet, stabilité.
  useEffect(() => {
    if (!ready) return
    const timer = window.setInterval(() => {
      if (capturing.current) return
      const c = grab(240)
      if (!c) return
      const ctx = c.getContext('2d', { willReadFrequently: true })!
      const d = ctx.getImageData(0, 0, c.width, c.height).data
      // Lumière et reflet, au centre de la carte.
      let sum = 0
      let burnt = 0
      let n = 0
      const small = new Float32Array(24 * 34)
      for (let y = 0; y < c.height; y += 2) {
        for (let x = 0; x < c.width; x += 2) {
          const i = (y * c.width + x) * 4
          const l = d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11
          const u = x / c.width
          const v = y / c.height
          if (u > 0.15 && u < 0.85 && v > 0.15 && v < 0.85) {
            sum += l
            n += 1
            if (d[i]! >= 250 && d[i + 1]! >= 250 && d[i + 2]! >= 250) burnt += 1
          }
          const si = Math.min(33, Math.floor(v * 34)) * 24 + Math.min(23, Math.floor(u * 24))
          small[si] = (small[si] ?? 0) + l
        }
      }
      const mean = sum / Math.max(1, n)
      // Stabilité : écart avec l'image précédente (marche aussi sans capteur de mouvement).
      let diff = 0
      if (prevSmall.current) {
        for (let i = 0; i < small.length; i += 1) diff += Math.abs(small[i]! - prevSmall.current[i]!)
        diff /= small.length * 30
      }
      prevSmall.current = small
      const gyro = motion.current.length ? Math.max(...motion.current) : 0
      const still = diff < 6 && gyro < 12
      stillRef.current = still
      const sharp = sharpness(c)
      lastSharp.current = sharp
      sharpBest.current = Math.max(sharpBest.current * 0.98, sharp)
      // Carte dans le cadre : ses bords doivent tomber sur le pointillé (5 % de marge).
      const rect = detectCardRect(c, 160)
      let card: Checks['card'] = 'none'
      let offHint = ''
      if (rect) {
        const hFill = rect.sh / c.height
        const cx = (rect.sx + rect.sw / 2) / c.width - 0.5
        const cy = (rect.sy + rect.sh / 2) / c.height - 0.5
        const mL = rect.sx / c.width
        const mR = 1 - (rect.sx + rect.sw) / c.width
        const mT = rect.sy / c.height
        const mB = 1 - (rect.sy + rect.sh) / c.height
        if (hFill < 0.78) card = 'small'
        else if (hFill > 0.93 || Math.min(mL, mR, mT, mB) < 0.025) card = 'big'
        else if (Math.abs(cx) > 0.04 || Math.abs(cy) > 0.04) {
          card = 'off'
          offHint =
            Math.abs(cx) >= Math.abs(cy)
              ? cx > 0
                ? 'Décale le téléphone vers la droite →'
                : '← Décale le téléphone vers la gauche'
              : cy > 0
                ? 'Décale le téléphone vers le bas ↓'
                : '↑ Décale le téléphone vers le haut'
        } else card = 'ok'
      }
      const o = orient.current && Date.now() - orient.current.at < 1500 ? orient.current : null
      const tiltAmt = o ? Math.hypot(o.b, o.g) : 0
      // Réarmement : la carte a disparu du cadre ou a bougé franchement.
      if (!armed.current && (card === 'none' || diff > 14)) armed.current = true
      setChecks({
        card,
        offHint,
        level: o ? (tiltAmt < 3 ? 'ok' : 'bad') : 'na',
        tilt: o ? { b: o.b, g: o.g } : null,
        light: mean < 70 ? 'dark' : mean > 200 ? 'bright' : 'ok',
        glare: burnt / Math.max(1, n) > 0.025,
        still,
        sharp,
      })
      // Luminosité réglée toute seule quand le téléphone le permet.
      if (expCap && trackRef.current && (mean < 70 || mean > 200)) {
        setExp((e) => {
          const next = Math.min(expCap.max, Math.max(expCap.min, e + (mean < 70 ? expCap.step * 2 : -expCap.step * 2)))
          void trackRef.current?.applyConstraints({ advanced: [{ exposureCompensation: next } as MediaTrackConstraintSet] }).catch(() => {})
          return next
        })
      }
    }, 250)
    return () => window.clearInterval(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, vsize, expCap])

  const allOk =
    checks != null &&
    checks.card === 'ok' &&
    checks.level !== 'bad' &&
    checks.light === 'ok' &&
    !checks.glare &&
    checks.still &&
    checks.sharp >= sharpBest.current * 0.7

  // Déclenchement auto : tout est bon pendant 1 seconde.
  useEffect(() => {
    if (!allOk) {
      setOkSince(null)
      return
    }
    setOkSince((s) => s ?? Date.now())
  }, [allOk])
  useEffect(() => {
    if (!auto || mode !== 'photo' || okSince == null || busy || !armed.current || view || done) return
    const t = window.setInterval(() => {
      setTick((x) => x + 1)
      if (Date.now() - okSince >= 1000) {
        window.clearInterval(t)
        void shoot()
      }
    }, 100)
    return () => window.clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [auto, okSince, busy, view, done, mode])

  const tip = mode === 'video' && ready
    ? recording != null
      ? 'Incline doucement la carte d’un côté puis de l’autre sous la lumière : reflets, rayures et bords apparaissent.'
      : 'Vidéo libre : appuie sur ⏺ pour filmer. Elle part dans tes téléchargements.'
    : !ready
    ? 'Ouverture de la caméra…'
    : !checks
      ? 'Analyse…'
      : checks.card === 'none'
        ? 'Pose la carte à plat sur un fond sombre et uni, et place-la dans le cadre'
        : checks.level === 'bad'
          ? 'Mets le téléphone bien à plat, parallèle à la carte (bulle au centre)'
          : checks.card === 'small'
            ? 'Rapproche le téléphone (ou zoome) : les bords de la carte doivent tomber sur le pointillé'
            : checks.card === 'big'
              ? 'Éloigne un peu le téléphone : il faut une bande de fond visible tout autour de la carte'
              : checks.card === 'off'
                ? checks.offHint
                : checks.light === 'dark'
                  ? 'Trop sombre : rapproche-toi d’une fenêtre ou allume une lampe douce'
                  : checks.light === 'bright'
                    ? 'Trop de lumière : évite le soleil direct ou la lampe juste au-dessus'
                    : checks.glare
                      ? 'Reflet sur la carte : déplace la lampe sur le côté ou incline-toi un peu'
                      : !checks.still
                        ? 'Ne bouge plus…'
                        : checks.sharp < sharpBest.current * 0.7
                          ? 'Mise au point en cours… (essuie l’objectif si ça reste flou)'
                          : auto && !armed.current
                            ? face === 'back'
                              ? 'Retourne la carte pour le verso'
                              : 'Pose la carte suivante'
                            : auto
                            ? 'Parfait ✓ Ne bouge plus, photo automatique'
                            : 'Parfait ✓ Appuie sur le déclencheur'

  async function shoot() {
    if (capturing.current || stabilizing.current || !ready) return
    setWarn(null)
    // Stabilisateur : on attend que le téléphone ne bouge plus (jusqu'à 3 s), puis rafale.
    if (stab) {
      stabilizing.current = true
      setBusy('Stabilisation… ne bouge plus')
      const t0 = Date.now()
      let stillSince: number | null = null
      while (Date.now() - t0 < 3000) {
        if (stillRef.current && lastSharp.current >= sharpBest.current * 0.85) {
          stillSince = stillSince ?? Date.now()
          if (Date.now() - stillSince >= 500) break
        } else stillSince = null
        await new Promise((res) => window.setTimeout(res, 60))
      }
      stabilizing.current = false
    }
    capturing.current = true
    setBusy('Photo…')
    try {
      // Rafale (8 images avec le stabilisateur, 3 sans) : on garde la plus nette.
      let best: HTMLCanvasElement | null = null
      let bestSharp = -1
      let worstSharp = Infinity
      const waited = stab ? Date.now() : 0
      for (let i = 0; i < (stab ? 8 : 3); i += 1) {
        const c = grab(Math.min(1400, Math.round(guideRect().w)))
        if (c) {
          const s = sharpness(c)
          worstSharp = Math.min(worstSharp, s)
          if (s > bestSharp) {
            best = c
            bestSharp = s
          }
        }
        await new Promise((r) => window.setTimeout(r, stab ? 90 : 110))
      }
      if (!best) return
      const url = best.toDataURL('image/jpeg', 0.94)
      // Bord de carte coupé (photo prise à la main alors que le cadre n'était pas bon) ?
      const cut = (() => {
        const rr = detectCardRect(best, 200)
        if (!rr) return null
        const W = best.width
        const H = best.height
        const sides = [
          rr.sx / W < 0.01 ? 'gauche' : '',
          1 - (rr.sx + rr.sw) / W < 0.01 ? 'droite' : '',
          rr.sy / H < 0.008 ? 'haut' : '',
          1 - (rr.sy + rr.sh) / H < 0.008 ? 'bas' : '',
        ].filter(Boolean)
        return sides.length ? sides.join(', ') : null
      })()
      // Recto ou verso : on regarde la bordure de la carte trouvée sur la photo (la carte n'est
      // pas forcément pile sur le pointillé).
      const found = detectCardRect(best, 200)
      const cardFrame = found
        ? {
            tl: { x: found.sx / best.width, y: found.sy / best.height },
            tr: { x: (found.sx + found.sw) / best.width, y: found.sy / best.height },
            br: { x: (found.sx + found.sw) / best.width, y: (found.sy + found.sh) / best.height },
            bl: { x: found.sx / best.width, y: (found.sy + found.sh) / best.height },
          }
        : INNER_FRAME
      const isBack = await looksLikeBack(url, cardFrame).catch(() => false)
      if (!free && face === 'front' && isBack) {
        setWarn('C’est le verso : montre d’abord le RECTO de la carte.')
        return
      }
      if (!free && face === 'back' && !isBack) {
        setWarn('Ce n’est pas un verso (pas de bordure bleue) : retourne la carte.')
        return
      }
      if (navigator.vibrate) navigator.vibrate(50)
      const shotFace = face
      const shotId = currentId
      {
        const gain = worstSharp > 0 && Number.isFinite(worstSharp) ? Math.round((bestSharp / worstSharp - 1) * 100) : 0
        const n = stab ? 8 : 3
        const info = stab
          ? `Stabilisateur : ${n} images, la plus nette gardée (${gain > 0 ? `+${gain} % de netteté par rapport à la moins nette` : 'toutes aussi nettes'}).`
          : `Sans stabilisateur : ${n} images, la plus nette gardée (${gain > 0 ? `+${gain} %` : 'écart nul'}).`
        void waited
        setShotInfo((m) => ({ ...m, [`${shotId}-${shotFace}`]: info }))
      }
      if (cut) {
        setWarn(`Bord coupé (${cut}) : la carte touche le bord de la photo. Recule un peu et refais-la.`)
        window.setTimeout(() => setView({ cardId: shotId, face: shotFace }), 400)
      }
      if (face === 'front') {
        const id = currentId
        setNotice('✓ Recto pris. Retourne la carte et place le VERSO dans le cadre.')
        setCards((list) => {
          const exists = list.some((c) => c.id === id)
          const card: StudioCard = { id, target: null, name: '', number: '', front: url, back: null }
          return exists ? list.map((c) => (c.id === id ? { ...c, front: url } : c)) : [...list, card]
        })
        setLast({ cardId: id, face: 'front' })
        setFace('back')
        // Reconnaissance du recto : nom et numéro affichés pendant la prise du verso.
        setBusy('Reconnaissance de la carte…')
        try {
          const res = await scanCardPhoto(url, targets)
          const top = res.matches[0]?.target ?? null
          const alts = res.matches.slice(1, 6).map((m) => m.target)
          setCards((list) =>
            list.map((c) =>
              c.id === id
                ? {
                    ...c,
                    target: top,
                    alts,
                    name: top ? frenchCardName(top.name) : res.names[0] ?? '',
                    number: top ? top.number : res.numbers[0] ?? '',
                  }
                : c,
            ),
          )
        } catch {
          /* pas de lecture : l'utilisateur tape le nom */
        }
      } else {
        setCards((list) => list.map((c) => (c.id === currentId ? { ...c, back: url } : c)))
        setLast({ cardId: currentId, face: 'back' })
        // Carte terminée : on montre le résultat et ce qu'on peut faire ensuite.
        setDone(currentId)
        if (!free) setReport(currentId)
        setCurrentId(newId())
        setFace('front')
      }
    } finally {
      capturing.current = false
      armed.current = false
      setBusy(null)
      setOkSince(null)
    }
  }

  function chooseStab(v: boolean) {
    setStab(v)
    try {
      localStorage.setItem('bubbledex-studio-stab', v ? 'on' : 'off')
    } catch {
      /* stockage indisponible */
    }
  }

  /** Vidéo : on filme la carte qu'on incline sous la lumière (reflets, rayures, bords). */
  function startRecording() {
    const stream = streamRef.current
    if (!stream || typeof MediaRecorder === 'undefined') {
      setWarn('Vidéo non disponible sur ce navigateur.')
      return
    }
    const types = ['video/mp4;codecs=avc1', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm']
    const mime = types.find((t) => MediaRecorder.isTypeSupported?.(t)) ?? ''
    let rec: MediaRecorder
    try {
      rec = new MediaRecorder(stream, mime ? { mimeType: mime, videoBitsPerSecond: 6_000_000 } : undefined)
    } catch {
      setWarn('Vidéo non disponible sur ce navigateur.')
      return
    }
    const chunks: BlobPart[] = []
    const id = currentId
    const f = face
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data)
    }
    rec.onstop = () => {
      const type = rec.mimeType || mime || 'video/webm'
      const blob = new Blob(chunks, { type })
      const url = URL.createObjectURL(blob)
      const ext = type.includes('mp4') ? 'mp4' : 'webm'
      setCards((list) => {
        const exists = list.some((c) => c.id === id)
        const base: StudioCard = exists
          ? list.find((c) => c.id === id)!
          : { id, target: null, name: '', number: '', front: null, back: null }
        const next = { ...base, videos: [...(base.videos ?? []), { face: f, url, ext }] }
        return exists ? list.map((c) => (c.id === id ? next : c)) : [...list, next]
      })
      setRecording(null)
      // Enregistrée tout de suite dans le téléphone (dossier Téléchargements).
      try {
        const a = document.createElement('a')
        a.href = url
        a.download = `bubbledex-video-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext}`
        document.body.appendChild(a)
        a.click()
        a.remove()
      } catch {
        /* téléchargement refusé : la vidéo reste disponible dans « Voir vidéo » */
      }
      setNotice('✓ Vidéo enregistrée dans tes téléchargements. « Voir vidéo » pour la regarder.')
      setLastVideo({ cardId: id, url })
    }
    recorderRef.current = rec
    rec.start(500)
    setRecording(Date.now())
    // Arrêt automatique après 3 min.
    window.setTimeout(() => {
      if (recorderRef.current === rec && rec.state === 'recording') rec.stop()
    }, 180000)
  }
  function stopRecording() {
    const rec = recorderRef.current
    if (rec && rec.state === 'recording') rec.stop()
    recorderRef.current = null
  }

  function setZoomTo(v: number) {
    setZoom(v)
    void trackRef.current?.applyConstraints({ advanced: [{ zoom: v } as MediaTrackConstraintSet] }).catch(() => {})
  }
  function setExpTo(v: number) {
    setExp(v)
    void trackRef.current?.applyConstraints({ advanced: [{ exposureCompensation: v } as MediaTrackConstraintSet] }).catch(() => {})
  }
  function toggleTorch() {
    const next = !torch
    setTorch(next)
    void trackRef.current?.applyConstraints({ advanced: [{ torch: next } as MediaTrackConstraintSet] }).catch(() => {})
  }

  function download(card: StudioCard) {
    const base = `${card.name || 'carte'}-${card.number || ''}`.replace(/[^a-zA-Z0-9]+/g, '-')
    const save = (url: string | null, suffix: string) => {
      if (!url) return
      const a = document.createElement('a')
      a.href = url
      a.download = `${base}-${suffix}.jpg`
      document.body.appendChild(a)
      a.click()
      a.remove()
    }
    save(card.front, 'recto')
    window.setTimeout(() => save(card.back, 'verso'), 400)
  }

  const filterCss = filterCssFor(filter, resolveTune(tunes.get(filter), 0.6), 'ps-relief')
  const countdown = auto && okSince != null ? Math.max(0, 1 - (Date.now() - okSince) / 1000) : null
  const label = current?.name
    ? `${current.name}${current.number ? ` · ${current.number}` : ''}`
    : face === 'back'
      ? 'Carte en cours de lecture…'
      : `Carte ${cards.filter((c) => c.front).length + 1}`
  // Paysage : les axes du capteur tournent avec l'écran, la bulle suit l'orientation.
  const angle = ((screen.orientation?.angle ?? 0) * Math.PI) / 180
  const bubble = checks?.tilt
    ? (() => {
        const gx = checks.tilt.g / 12
        const gy = checks.tilt.b / 12
        const x = gx * Math.cos(angle) + gy * Math.sin(angle)
        const y = -gx * Math.sin(angle) + gy * Math.cos(angle)
        return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }
      })()
    : null
  const gr = guideRect()

  // Au-dessus de toute la page (une animation de la page casserait le plein écran fixe) ;
  // dans l'élément en plein écran s'il y en a un, sinon il serait invisible.
  const host = hostEl
  const cardsDone = cards.filter((c) => c.front).length
  const checkChips = (
    <div className="ps-chips">
      <span className={checks?.card === 'ok' ? 'is-ok' : ''}>Cadrage</span>
      <span className={checks?.level === 'ok' ? 'is-ok' : checks?.level === 'na' ? 'is-na' : ''}>À plat</span>
      <span className={checks?.light === 'ok' && !checks?.glare ? 'is-ok' : ''}>Lumière</span>
      <span className={checks?.still ? 'is-ok' : ''}>Stable</span>
      <span className={checks && checks.sharp >= sharpBest.current * 0.7 ? 'is-ok' : ''}>Net</span>
    </div>
  )
  return createPortal(
    <div
      className={`ps hand-${hand}${panel ? ' has-panel' : ''}${landscape ? ' is-landscape' : ''}${mode === 'video' ? ' is-video' : ''}`}
      // Mode « ordinateur réduit » : la page est rétrécie ; le studio garde la taille réelle
      // de l'écran du téléphone (boutons et textes lisibles).
      ref={rootRef}
      role="dialog" aria-modal="true" aria-label="Studio photo">
      <ReliefSvg id="ps-relief" tune={resolveTune(tunes.get('relief'), 0.6)} />

      <div className="ps-view" onPointerDown={() => void askSensors()}>
        <div className="ps-hud-top">
          <button type="button" className="ps-round" onClick={onClose} aria-label="Fermer le studio">
            ✕
          </button>
          <button
            type="button"
            className={mode === 'video' ? 'ps-face is-video' : face === 'front' ? 'ps-face is-front' : 'ps-face is-back'}
            onClick={() => face === 'back' && setPanel('settings')}
            title={face === 'back' ? 'Corriger le nom ou le numéro' : undefined}
          >
            <b>{mode === 'video' ? 'VIDÉO' : face === 'front' ? 'RECTO' : 'VERSO'}</b>
            {mode === 'video' ? null : <span>{label}</span>}
            {face === 'back' && current ? <em>✎</em> : null}
          </button>
          {bubble ? (
            <div className={checks?.level === 'ok' ? 'ps-level is-ok' : 'ps-level'} aria-label="Niveau">
              <i style={{ transform: `translate(${bubble.x * 14}px, ${bubble.y * 14}px)` }} />
            </div>
          ) : (
            <span className="ps-round is-ghost" aria-hidden="true" />
          )}
        </div>

        <div className="ps-topstack">
          <p className={notice && !warn && !error ? 'ps-tip is-notice' : allOk ? 'ps-tip is-ok' : warn || error ? 'ps-tip is-warn' : 'ps-tip'} aria-live="polite">
          {error ?? warn ?? notice ?? tip}
        </p>
          <div className="ps-topchips">{checkChips}</div>
        </div>

        <div className="ps-cam" ref={viewRef}>
        <div
          className="ps-stage"
          style={(() => {
            if (!viewBox.w || !viewBox.h) return undefined
            const k = Math.min(viewBox.w / vsize.w, viewBox.h / vsize.h)
            return { width: Math.round(vsize.w * k), height: Math.round(vsize.h * k) }
          })()}
        >
          <video ref={videoRef} playsInline muted autoPlay style={{ filter: filterCss }} />
          <div
            className={`ps-guide${allOk ? ' is-ok' : ''}`}
            style={{
              left: `${(gr.x / vsize.w) * 100}%`,
              top: `${(gr.y / vsize.h) * 100}%`,
              width: `${(gr.w / vsize.w) * 100}%`,
              height: `${(gr.h / vsize.h) * 100}%`,
            }}
          >
            <span className="ps-guide-inner" />
          </div>
          {countdown != null && !busy ? <div className="ps-count">{Math.ceil(countdown * 3) || 1}</div> : null}
          {busy ? <div className="ps-busy">{busy}</div> : null}
        </div>

        </div>

        {/* Pastilles de zoom sur l'image, façon appareil photo du téléphone. */}
        {zoomCap ? (
          <div className="ps-zoompills" onPointerDown={(e) => e.stopPropagation()}>
            {zoomStops.map((z) => (
              <button key={z} type="button" className={Math.abs(zoom - z) < 0.05 ? 'is-on' : undefined} onClick={() => setZoomTo(z)}>
                {Math.abs(zoom - z) < 0.05 ? `${z}×` : z}
              </button>
            ))}
          </div>
        ) : null}

        <div className="ps-panel">
          {/* Barre d'options rapides : icônes seules. */}
          <div className="ps-quickbar" onPointerDown={(e) => e.stopPropagation()}>
            {mode === 'photo' ? (
              <>
                <button type="button" className={stab ? 'ps-qb is-on' : 'ps-qb'} onClick={() => chooseStab(!stab)} aria-pressed={stab} aria-label="Stabilisateur" title="Stabilisateur">
                  <Ico name="stab" />
                </button>
                <button type="button" className={auto ? 'ps-qb is-on' : 'ps-qb'} onClick={() => setAuto((v) => !v)} aria-pressed={auto} aria-label="Photo automatique" title="Photo automatique">
                  <Ico name="auto" />
                </button>
              </>
            ) : (
              <span className="ps-qb-rec">
                {recording != null
                  ? `● ${Math.floor((Date.now() - recording) / 60000)}:${String(Math.floor((Date.now() - recording) / 1000) % 60).padStart(2, '0')}`
                  : 'Max 3 min'}
              </span>
            )}
            {torchOk ? (
              <button type="button" className={torch ? 'ps-qb is-on' : 'ps-qb'} onClick={toggleTorch} aria-pressed={torch} aria-label="Lampe" title="Lampe">
                <Ico name="flash" />
              </button>
            ) : null}
            {expCap ? (
              <button type="button" className={showExp ? 'ps-qb is-on' : 'ps-qb'} onClick={() => setShowExp((v) => !v)} aria-pressed={showExp} aria-label="Luminosité" title="Luminosité">
                <Ico name="sun" />
              </button>
            ) : null}
            <button
              type="button"
              className={panel === 'filters' || filter !== 'none' ? 'ps-qb is-on' : 'ps-qb'}
              onClick={() => setPanel(panel === 'filters' ? null : 'filters')}
              aria-label="Filtres"
              title="Filtres"
            >
              <Ico name="filters" />
            </button>
            <button type="button" className={panel === 'settings' ? 'ps-qb is-on' : 'ps-qb'} onClick={() => setPanel(panel === 'settings' ? null : 'settings')} aria-label="Réglages" title="Réglages">
              <Ico name="settings" />
            </button>
          </div>
          {expCap && showExp ? (
            <label className="ps-slide ps-exp" onPointerDown={(e) => e.stopPropagation()}>
              <Ico name="sun" size={16} />
              <input type="range" aria-label="Luminosité" min={expCap.min} max={expCap.max} step={expCap.step} value={exp} onChange={(e) => setExpTo(Number(e.target.value))} />
              <b>{exp > 0 ? '+' : ''}{exp.toFixed(1)}</b>
            </label>
          ) : null}

          {/* Modes en texte, le mode choisi dans une pastille. */}
          <div className="ps-modetabs" role="radiogroup" aria-label="Mode">
            <button type="button" role="radio" aria-checked={mode === 'photo'} className={mode === 'photo' ? 'is-on' : undefined} onClick={() => { if (recording == null) setMode('photo') }}>
              PHOTO
            </button>
            <button type="button" role="radio" aria-checked={mode === 'video'} className={mode === 'video' ? 'is-on' : undefined} onClick={() => setMode('video')}>
              VIDÉO
            </button>
          </div>

          {/* Galerie à gauche, déclencheur au centre, cartes à droite. */}
          <div className="ps-shootrow">
            {(() => {
              const lc = last ? cards.find((c) => c.id === last.cardId) : null
              const lu = lc ? (last!.face === 'front' ? lc.front : lc.back) : null
              if (mode === 'video' && lastVideo)
                return (
                  <button type="button" className="ps-thumb" onClick={() => setPlaying(lastVideo.url)} aria-label="Voir la vidéo">
                    <Ico name="play" />
                  </button>
                )
              return (
                <button
                  type="button"
                  className="ps-thumb"
                  onClick={() => (lu ? (setView(last), setViewZoom(false)) : setPanel(panel === 'cards' ? null : 'cards'))}
                  aria-label="Galerie"
                >
                  {lu ? <img src={lu} alt="" /> : <Ico name="gallery" />}
                </button>
              )
            })()}
            <button
              type="button"
              className={mode === 'video' ? (recording != null ? 'ps-shutter is-video is-rec' : 'ps-shutter is-video') : 'ps-shutter'}
              disabled={!ready || (mode === 'photo' && Boolean(busy))}
              onClick={() => (mode === 'video' ? (recording != null ? stopRecording() : startRecording()) : void shoot())}
              aria-label={mode === 'video' ? (recording != null ? 'Arrêter la vidéo' : 'Filmer') : 'Prendre la photo'}
            >
              <span />
            </button>
            <button type="button" className={panel === 'cards' ? 'ps-thumb is-on' : 'ps-thumb'} onClick={() => setPanel(panel === 'cards' ? null : 'cards')} aria-label="Galerie">
              <Ico name="gallery" />
              {cardsDone ? <i>{cardsDone}</i> : null}
            </button>
          </div>
        </div>
      </div>

      {panel ? (
        <div className="ps-sheet">
          <div className="ps-sheet-head">
            <strong>{panel === 'settings' ? 'Réglages' : panel === 'filters' ? 'Filtre d’aperçu' : `Galerie (${cardsDone})`}</strong>
            <button type="button" className="ps-round" onClick={() => setPanel(null)} aria-label="Fermer">
              ✕
            </button>
          </div>

          {panel === 'filters' ? (
            <>
              <div className="ps-filters">
                {FILTERS.map((f) => (
                  <button key={f.id} type="button" className={filter === f.id ? 'is-on' : undefined} onClick={() => setFilter(f.id)}>
                    {f.label}
                  </button>
                ))}
              </div>
              <FilterTuner id={filter} tune={tunes.get(filter)} onChange={(t) => tunes.set(filter, t)} className="ps-tuner" />
              <small>Pour repérer reflets et défauts. La photo est toujours prise sans filtre.</small>
            </>
          ) : null}

          {panel === 'settings' ? (
            <>
              <div className="ps-hand">
                <p className="ps-k">Place des boutons</p>
                <div className="ps-filters">
                  {(
                    [
                      ['left', '◀ À gauche (gaucher)'],
                      ['center', 'En bas'],
                      ['right', 'À droite (droitier) ▶'],
                    ] as const
                  ).map(([id, lab]) => (
                    <button key={id} type="button" className={hand === id ? 'is-on' : undefined} onClick={() => chooseHand(id)}>
                      {lab}
                    </button>
                  ))}
                </div>
              </div>
              {face === 'back' && current ? (
                <div className="ps-id">
                  <p className="ps-k">Carte en cours</p>
                  <div className="ps-id-row">
                    <input value={current.name} placeholder="Nom" onChange={(e) => setCards((l) => l.map((c) => (c.id === current.id ? { ...c, name: e.target.value, target: null } : c)))} />
                    <input value={current.number} placeholder="N°" onChange={(e) => setCards((l) => l.map((c) => (c.id === current.id ? { ...c, number: e.target.value } : c)))} />
                  </div>
                  {current.alts?.length ? (
                    <div className="ps-alts">
                      <small>Pas elle ?</small>
                      {current.alts.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() =>
                            setCards((l) =>
                              l.map((c) =>
                                c.id === current.id
                                  ? {
                                      ...c,
                                      target: t,
                                      name: frenchCardName(t.name),
                                      number: t.number,
                                      alts: [...(c.target ? [c.target] : []), ...(c.alts ?? []).filter((a) => a.id !== t.id)],
                                    }
                                  : c,
                              ),
                            )
                          }
                        >
                          {frenchCardName(t.name)} · {t.number}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  <button type="button" className="btn ghost" onClick={() => setFace('front')}>
                    ↩ Refaire le recto
                  </button>
                </div>
              ) : null}
              <div className="ps-tips">
                <p className="ps-k">Pour une photo idéale</p>
                <ul>
                  <li>Carte <b>hors sleeve</b>, à plat sur un <b>fond noir mat</b>.</li>
                  <li>Lumière <b>douce et de côté</b> (fenêtre, lampe à 45°), jamais au-dessus. Évite la lampe du téléphone : elle fait un reflet au centre.</li>
                  <li>Téléphone <b>à plat</b> au-dessus de la carte (bulle au centre), à 15–25 cm.</li>
                  <li>Objectif <b>essuyé</b>, bords de la carte <b>sur le pointillé</b>.</li>
                </ul>
              </div>
            </>
          ) : null}

          {panel === 'cards' ? (
            cards.length ? (
              <div className="ps-tray">
                {cards.map((c, i) => (
                  <div key={c.id} className={c.id === currentId ? 'ps-card is-on' : 'ps-card'}>
                    <div className="ps-card-pics">
                      {(['front', 'back'] as const).map((f) => {
                        const u = f === 'front' ? c.front : c.back
                        return u ? (
                          <button key={f} type="button" onClick={() => { setView({ cardId: c.id, face: f }); setViewZoom(false) }}>
                            <img src={u} alt={f === 'front' ? 'Recto' : 'Verso'} />
                            <em>{f === 'front' ? 'Recto' : 'Verso'}</em>
                          </button>
                        ) : (
                          <span key={f}>{f === 'front' ? 'Recto' : 'Verso'}<br />à prendre</span>
                        )
                      })}
                    </div>
                    <div className="ps-card-info">
                      <strong>{c.name || `Carte ${i + 1}`}</strong>
                      <small>{[c.number ? `n° ${c.number}` : '', c.target?.setLabel ?? ''].filter(Boolean).join(' · ')}</small>
                      <div className="ps-card-actions">
                        <button type="button" onClick={() => { setCurrentId(c.id); setFace('front'); setPanel(null) }}><Ico name="redo" size={15} /> Recto</button>
                        <button type="button" onClick={() => { setCurrentId(c.id); setFace('back'); setPanel(null) }} disabled={!c.front}><Ico name="redo" size={15} /> Verso</button>
                        <button type="button" onClick={() => download(c)} disabled={!c.front} aria-label="Télécharger les photos" title="Télécharger"><Ico name="download" size={17} /></button>
                        <button type="button" onClick={() => setCards((l) => l.filter((x) => x.id !== c.id))} aria-label="Supprimer la carte" title="Supprimer"><Ico name="trash" size={17} /></button>
                      </div>
                      <button type="button" className="btn ghost ps-use" disabled={!c.front} onClick={() => setReport(c.id)}>
                        <Ico name="report" size={16} /> Compte-rendu
                      </button>
                      {c.videos?.length ? (
                        <div className="ps-card-videos">
                          {c.videos.map((v, vi) => (
                            <span key={v.url}>
                              <button type="button" onClick={() => setPlaying(v.url)}>
                                <Ico name="play" size={14} /> Vidéo {vi + 1} ({v.face === 'front' ? 'recto' : 'verso'})
                              </button>
                              <a href={v.url} download={`${(c.name || 'carte').replace(/[^a-zA-Z0-9]+/g, '-')}-video-${vi + 1}.${v.ext}`} aria-label="Télécharger la vidéo"><Ico name="download" size={15} /></a>
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {onUse ? (
                        <button
                          type="button"
                          className="btn primary ps-use"
                          disabled={!c.front || !c.back || (needTarget && !c.target)}
                          title={needTarget && !c.target ? 'Carte pas reconnue : refais le recto' : undefined}
                          onClick={() => onUse(c)}
                        >
                          {useLabel}
                        </button>
                      ) : null}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <small>Aucune carte encore : prends le recto de ta première carte.</small>
            )
          ) : null}
        </div>
      ) : null}
      {playing ? (
        <div className="ps-viewer" role="dialog" aria-label="Vidéo">
          <div className="ps-viewer-img">
            <video src={playing} controls autoPlay playsInline style={{ maxWidth: '100%', maxHeight: '100%' }} />
          </div>
          <div className="ps-viewer-bar">
            <a className="btn ghost" href={playing} download="carte-video">
              <Ico name="download" size={16} /> Télécharger
            </a>
            <button type="button" className="btn primary" onClick={() => setPlaying(null)}>
              OK
            </button>
          </div>
        </div>
      ) : null}
      {done
        ? (() => {
            const c = cards.find((x) => x.id === done)
            if (!c) return null
            return (
              <div className="ps-done" role="dialog" aria-label="Carte terminée">
                <p className="ps-done-t">✓ Carte terminée</p>
                <strong>{c.name || 'Carte'}{c.number ? ` · ${c.number}` : ''}</strong>
                <div className="ps-done-pics">
                  {c.front ? (
                    <button type="button" onClick={() => setView({ cardId: c.id, face: 'front' })}>
                      <img src={c.front} alt="Recto" />
                      <em>Recto</em>
                    </button>
                  ) : null}
                  {c.back ? (
                    <button type="button" onClick={() => setView({ cardId: c.id, face: 'back' })}>
                      <img src={c.back} alt="Verso" />
                      <em>Verso</em>
                    </button>
                  ) : null}
                </div>
                <p className="ps-done-help">Vérifie que les 4 bords sont visibles avec du fond autour. Touche une photo pour la voir en grand.</p>
                <div className="ps-done-actions">
                  <button type="button" className="btn ghost" onClick={() => setReport(c.id)}>
                    <Ico name="report" size={16} /> Compte-rendu
                  </button>
                  <button type="button" className="btn primary" onClick={() => setDone(null)}>
                    ＋ Carte suivante
                  </button>
                  {onUse ? (
                    <button
                      type="button"
                      className="btn ghost"
                      disabled={needTarget && !c.target}
                      onClick={() => {
                        setDone(null)
                        onUse(c)
                      }}
                    >
                      {useLabel} cette carte
                    </button>
                  ) : null}
                  <button type="button" className="btn ghost" onClick={() => { setCurrentId(c.id); setFace('front'); setDone(null) }}>
                    <Ico name="redo" size={16} /> Refaire le recto
                  </button>
                  <button type="button" className="btn ghost" onClick={() => { setCurrentId(c.id); setFace('back'); setDone(null) }}>
                    <Ico name="redo" size={16} /> Refaire le verso
                  </button>
                  <button type="button" className="btn ghost" onClick={() => { setDone(null); setPanel('cards') }}>
                    Galerie ({cardsDone})
                  </button>
                </div>
              </div>
            )
          })()
        : null}
      {report
        ? (() => {
            const c = cards.find((x) => x.id === report)
            if (!c) return null
            return (
              <StudioReport
                front={c.front}
                back={c.back}
                name={c.name || 'Carte'}
                onClose={() => setReport(null)}
                useLabel={useLabel}
                onUse={
                  onUse && c.back && !(needTarget && !c.target)
                    ? () => {
                        setReport(null)
                        setDone(null)
                        onUse(c)
                      }
                    : undefined
                }
              />
            )
          })()
        : null}
      {view
        ? (() => {
            const c = cards.find((x) => x.id === view.cardId)
            const url = c ? (view.face === 'front' ? c.front : c.back) : null
            if (!c || !url) return null
            return (
              <div className="ps-viewer" role="dialog" aria-label="Ta photo">
                <div className={viewZoom ? 'ps-viewer-img is-zoom' : 'ps-viewer-img'} onClick={() => setViewZoom((z) => !z)}>
                  <img src={url} alt="" style={{ filter: filterCssFor(viewFilter, resolveTune(tunes.get(viewFilter), 0.8), 'ps-relief') }} />
                </div>
                <div className="ps-viewer-tools">
                  {FILTERS.map((f) => (
                    <button key={f.id} type="button" className={viewFilter === f.id ? 'ps-chip is-on' : 'ps-chip'} onClick={() => setViewFilter(f.id)}>
                      {f.label}
                    </button>
                  ))}
                  <button type="button" className={viewAna ? 'ps-chip is-on' : 'ps-chip'} onClick={() => setViewAna((v) => !v)}>
                    <Ico name="report" size={15} /> Centrage + défauts
                  </button>
                </div>
                <FilterTuner id={viewFilter} tune={tunes.get(viewFilter)} onChange={(t) => tunes.set(viewFilter, t)} className="ps-tuner" />
                {viewAna ? (
                  <div className="ps-viewer-ana">
                    <PhotoAnalysis photo={url} face={view.face} />
                  </div>
                ) : null}
                <div className="ps-viewer-bar">
                  <span>
                    {view.face === 'front' ? 'Recto' : 'Verso'} · {c.name || 'Carte'}
                    {c.number ? ` · ${c.number}` : ''} — touche la photo pour zoomer
                    {shotInfo[`${c.id}-${view.face}`] ? <em className="ps-shot-info">{shotInfo[`${c.id}-${view.face}`]}</em> : null}
                  </span>
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      setCurrentId(c.id)
                      setFace(view.face)
                      setView(null)
                      setPanel(null)
                    }}
                  >
                    <Ico name="redo" size={16} /> Refaire cette photo
                  </button>
                  {view.face === 'front' && c.back ? (
                    <button type="button" className="btn ghost" onClick={() => setView({ cardId: c.id, face: 'back' })}>
                      Voir le verso
                    </button>
                  ) : view.face === 'back' && c.front ? (
                    <button type="button" className="btn ghost" onClick={() => setView({ cardId: c.id, face: 'front' })}>
                      Voir le recto
                    </button>
                  ) : null}
                  <button type="button" className="btn ghost" onClick={() => { setView(null); setPanel('cards') }}>
                    Galerie
                  </button>
                  <button type="button" className="btn primary" onClick={() => setView(null)}>
                    OK
                  </button>
                </div>
              </div>
            )
          })()
        : null}
    </div>,
    host,
  )
}
