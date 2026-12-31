import type React from 'react'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  clampInset,
  cloneFrame,
  formatRatio,
  frameToSvgPath,
  frameToSvgPoints,
  innerFrameCorners,
  measureCentering,
  normalizeFrame,
  setFrameCorner,
  type FrameCornerKey,
} from '../../utils/pregrade/centering'
import type {
  BorderInsets,
  FrameCorners,
  FramePoint,
  PreGradeSide,
} from '../../utils/pregrade/types'
import { DEFAULT_FRAME } from '../../utils/pregrade/types'
import { createPortal } from 'react-dom'
import { layoutZoom } from '../../utils/layoutWidth'

interface Props {
  side: PreGradeSide
  title: string
  image: string | null
  insets: BorderInsets
  frame: FrameCorners
  grade: number
  onInsetsChange: (next: BorderInsets) => void
  onFrameChange: (next: FrameCorners) => void
  onGradeChange: (grade: number) => void
  /** Sans cadre de panneau ni long texte d’aide. */
  embedded?: boolean
  /** Masque les ratios / sous-note tant qu’il n’y a pas de photo. */
  showMeasures?: boolean
}

const ZOOM_MIN = 0.25
const ZOOM_MAX = 8
const CORNER_HIT_PX = 44
/** Grossissements proposés pour la loupe (2× par défaut : on voit tout l'angle). */
const LOUPE_ZOOMS = [1.5, 2, 3, 4] as const
const LOUPE_SIZE = 190
/** Tailles de la loupe (px), réglables. */
const LOUPE_SIZES = [190, 260, 330, 400] as const
const LOUPE_SIZE_KEY = 'pokedoc-pregrade-loupe-size'

/** Couleurs des traits : bord de la carte / bord de l'illustration. */
const LINE_THEMES = [
  { id: 'classic', label: 'Jaune et cyan', outer: '#f0c24b', inner: '#3dd6c6' },
  { id: 'magenta', label: 'Magenta et vert', outer: '#ff3df2', inner: '#39ff6a' },
  { id: 'red', label: 'Rouge et jaune', outer: '#ff3030', inner: '#ffe14d' },
  { id: 'mono', label: 'Blanc et noir', outer: '#ffffff', inner: '#111111' },
] as const
type LineThemeId = (typeof LINE_THEMES)[number]['id']
const LINE_THEME_KEY = 'pokedoc-pregrade-line-theme'
const LOUPE_ZOOM_KEY = 'pokedoc-pregrade-loupe-zoom'
const LINE_WIDTH_KEY = 'pokedoc-pregrade-line-width'
/** Épaisseur des traits du cadre : fin pour viser au pixel près. */
const LINE_WIDTHS = [
  { id: 'xfine', label: 'Très fin', stroke: 0.6, halo: 2.4 },
  { id: 'fine', label: 'Fin', stroke: 0.9, halo: 3 },
  { id: 'normal', label: 'Normal', stroke: 1.3, halo: 3.8 },
  { id: 'bold', label: 'Épais', stroke: 1.9, halo: 4.8 },
  { id: 'xbold', label: 'Très épais', stroke: 2.6, halo: 6 },
] as const
type LineWidthId = (typeof LINE_WIDTHS)[number]['id']

function readPref<T>(key: string, allowed: readonly T[], fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    const found = allowed.find((v) => String(v) === raw)
    return found ?? fallback
  } catch {
    return fallback
  }
}

function writePref(key: string, value: unknown) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    /* préférence non mémorisée */
  }
}
const LOUPE_GAP_PX = 8
const CORNER_DRAG_SCALE = 1 / 3
const STAGE_PAD = 16

const CORNERS: FrameCornerKey[] = ['tl', 'tr', 'br', 'bl']

const CORNER_LABEL: Record<FrameCornerKey, string> = {
  tl: 'haut gauche',
  tr: 'haut droit',
  br: 'bas droit',
  bl: 'bas gauche',
}

/** Les deux coins voisins reliés par les bords du cadre jaune. */
const CORNER_NEIGHBORS: Record<FrameCornerKey, [FrameCornerKey, FrameCornerKey]> = {
  tl: ['tr', 'bl'],
  tr: ['tl', 'br'],
  br: ['tr', 'bl'],
  bl: ['tl', 'br'],
}

const HANDLE_ORIGIN: Record<FrameCornerKey, string> = {
  tl: 'top left',
  tr: 'top right',
  br: 'bottom right',
  bl: 'bottom left',
}

const HANDLE_TRANSLATE: Record<FrameCornerKey, string> = {
  tl: 'translate(0, 0)',
  tr: 'translate(-100%, 0)',
  br: 'translate(-100%, -100%)',
  bl: 'translate(0, -100%)',
}

function clampZoom(value: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(value * 100) / 100))
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value))
}

/** Taille d’affichage de la photo (letterbox) dans la scène. */
function fitPhotoSize(
  stageW: number,
  stageH: number,
  naturalW: number,
  naturalH: number,
): { w: number; h: number } {
  const maxW = Math.max(1, stageW - STAGE_PAD)
  const maxH = Math.max(1, stageH - STAGE_PAD)
  if (!naturalW || !naturalH) return { w: maxW, h: maxH }
  const scale = Math.min(maxW / naturalW, maxH / naturalH)
  return {
    w: Math.max(1, naturalW * scale),
    h: Math.max(1, naturalH * scale),
  }
}

function cornerScreenFromPhoto(
  point: FramePoint,
  photoRect: DOMRect,
): { x: number; y: number } {
  return {
    x: photoRect.left + point.x * photoRect.width,
    y: photoRect.top + point.y * photoRect.height,
  }
}

function nearestCorner(
  clientX: number,
  clientY: number,
  frame: FrameCorners,
  photoRect: DOMRect,
): FrameCornerKey | null {
  let best: FrameCornerKey | null = null
  let bestDist = CORNER_HIT_PX
  for (const key of CORNERS) {
    const p = cornerScreenFromPhoto(frame[key], photoRect)
    const d = Math.hypot(p.x - clientX, p.y - clientY)
    if (d <= bestDist) {
      bestDist = d
      best = key
    }
  }
  return best
}

type Drag =
  | { kind: 'pan'; id: number; x: number; y: number; panX: number; panY: number }
  | {
      kind: 'corner'
      id: number
      key: FrameCornerKey
      startClientX: number
      startClientY: number
      startPoint: FramePoint
    }

/** Direction unitaire en pixels photo (aspect réel). */
function edgeUnit(
  from: FramePoint,
  to: FramePoint,
  photoW: number,
  photoH: number,
): { x: number; y: number } {
  const dx = (to.x - from.x) * photoW
  const dy = (to.y - from.y) * photoH
  const len = Math.hypot(dx, dy) || 1
  return { x: dx / len, y: dy / len }
}

function loupeRay(
  ux: number,
  uy: number,
  outward: boolean,
  size: number = LOUPE_SIZE,
): { x1: number; y1: number; x2: number; y2: number } {
  const cx = size / 2
  const cy = size / 2
  const sign = outward ? 1 : -1
  const reach = size
  return {
    x1: cx + sign * ux * LOUPE_GAP_PX,
    y1: cy + sign * uy * LOUPE_GAP_PX,
    x2: cx + sign * ux * reach,
    y2: cy + sign * uy * reach,
  }
}

/** Pousse un trait d'un cran ; maintenu, il continue tout seul. */
export function NudgeButton({
  label,
  arrow,
  onNudge,
}: {
  label: string
  arrow: '←' | '→' | '↑' | '↓'
  onNudge: () => void
}) {
  const timer = useRef<number | null>(null)
  const nudgeRef = useRef(onNudge)
  nudgeRef.current = onNudge
  function stop() {
    if (timer.current != null) window.clearTimeout(timer.current)
    timer.current = null
  }
  function start(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault()
    nudgeRef.current()
    let delay = 380
    const loop = () => {
      nudgeRef.current()
      delay = Math.max(45, delay * 0.8)
      timer.current = window.setTimeout(loop, delay)
    }
    timer.current = window.setTimeout(loop, delay)
  }
  useEffect(() => stop, [])
  return (
    <button
      type="button"
      className="pregrade-pad-btn"
      aria-label={label}
      title={label}
      onPointerDown={start}
      onPointerUp={stop}
      onPointerLeave={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault()
          nudgeRef.current()
        }
      }}
    >
      {arrow}
    </button>
  )
}

const PAD_STEP = 0.001

/** Schéma du cadre : une paire de flèches par côté, dans le sens où le pointillé bouge. */
function BorderPad({
  insets,
  onNudge,
}: {
  insets: BorderInsets
  onNudge: (key: keyof BorderInsets, delta: number) => void
}) {
  const pct = (v: number) => `${(v * 100).toFixed(1)} %`
  // Schéma : le pointillé est placé selon les vraies bordures (exagérées pour rester visibles).
  const k = 2.2
  const l = 8 + insets.left * 100 * k
  const rr = 92 - insets.right * 100 * k
  const t = 8 + insets.top * 100 * k
  const b = 92 - insets.bottom * 100 * k
  return (
    <div className="pregrade-pad">
      <div className="pregrade-pad-top">
        <NudgeButton arrow="↑" label="Monter le trait du haut" onNudge={() => onNudge('top', -PAD_STEP)} />
        <span>Haut {pct(insets.top)}</span>
        <NudgeButton arrow="↓" label="Descendre le trait du haut" onNudge={() => onNudge('top', PAD_STEP)} />
      </div>
      <div className="pregrade-pad-left">
        <NudgeButton arrow="←" label="Déplacer le trait gauche vers la gauche" onNudge={() => onNudge('left', -PAD_STEP)} />
        <span>Gauche<br />{pct(insets.left)}</span>
        <NudgeButton arrow="→" label="Déplacer le trait gauche vers la droite" onNudge={() => onNudge('left', PAD_STEP)} />
      </div>
      <svg className="pregrade-pad-card" viewBox="0 0 100 140" aria-hidden="true">
        <rect x="2" y="2" width="96" height="136" rx="6" className="pad-outer" />
        <rect
          x={l}
          y={t * 1.4}
          width={Math.max(10, rr - l)}
          height={Math.max(10, (b - t) * 1.4)}
          rx="2"
          className="pad-inner"
        />
      </svg>
      <div className="pregrade-pad-right">
        <NudgeButton arrow="←" label="Déplacer le trait droit vers la gauche" onNudge={() => onNudge('right', PAD_STEP)} />
        <span>Droite<br />{pct(insets.right)}</span>
        <NudgeButton arrow="→" label="Déplacer le trait droit vers la droite" onNudge={() => onNudge('right', -PAD_STEP)} />
      </div>
      <div className="pregrade-pad-bottom">
        <NudgeButton arrow="↑" label="Monter le trait du bas" onNudge={() => onNudge('bottom', PAD_STEP)} />
        <span>Bas {pct(insets.bottom)}</span>
        <NudgeButton arrow="↓" label="Descendre le trait du bas" onNudge={() => onNudge('bottom', -PAD_STEP)} />
      </div>
    </div>
  )
}

export function CenteringWorkbench({
  side,
  title,
  image,
  insets,
  frame,
  onInsetsChange,
  onFrameChange,
  embedded = false,
  showMeasures = true,
}: Props) {
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  const [liveFrame, setLiveFrame] = useState(() => normalizeFrame(frame))
  const [activeCorner, setActiveCorner] = useState<FrameCornerKey | null>(null)
  const [stageSize, setStageSize] = useState({ w: 1, h: 1 })
  const [naturalSize, setNaturalSize] = useState({ w: 0, h: 0 })
  const [helpOpen, setHelpOpen] = useState(false)
  const [loupeZoom, setLoupeZoom] = useState<number>(() =>
    readPref(LOUPE_ZOOM_KEY, LOUPE_ZOOMS as readonly number[], 2),
  )
  const [loupeSize, setLoupeSize] = useState<number>(() =>
    readPref(LOUPE_SIZE_KEY, LOUPE_SIZES as readonly number[], 260),
  )
  const [loupeSlot, setLoupeSlot] = useState<HTMLDivElement | null>(null)
  const [lineThemeId, setLineThemeId] = useState<LineThemeId>(() =>
    readPref(
      LINE_THEME_KEY,
      LINE_THEMES.map((t) => t.id),
      'classic' as LineThemeId,
    ),
  )
  const lineTheme = LINE_THEMES.find((t) => t.id === lineThemeId) ?? LINE_THEMES[0]
  const [lineWidthId, setLineWidthId] = useState<LineWidthId>(() =>
    readPref(
      LINE_WIDTH_KEY,
      LINE_WIDTHS.map((w) => w.id),
      'fine' as LineWidthId,
    ),
  )
  const lineWidth = LINE_WIDTHS.find((w) => w.id === lineWidthId) ?? LINE_WIDTHS[0]

  const stageRef = useRef<HTMLDivElement>(null)
  const photoBoxRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<Drag | null>(null)
  const frameRef = useRef(liveFrame)
  const onFrameChangeRef = useRef(onFrameChange)

  frameRef.current = liveFrame
  onFrameChangeRef.current = onFrameChange

  useEffect(() => {
    if (!dragRef.current) setLiveFrame(normalizeFrame(frame))
  }, [frame])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const sync = () => {
      const rect = el.getBoundingClientRect()
      setStageSize({ w: Math.max(1, rect.width), h: Math.max(1, rect.height) })
    }
    sync()
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [image])

  useEffect(() => {
    if (!image) {
      setNaturalSize({ w: 0, h: 0 })
      return
    }
    const img = new Image()
    img.onload = () => {
      setNaturalSize({
        w: img.naturalWidth || img.width,
        h: img.naturalHeight || img.height,
      })
    }
    img.src = image
  }, [image])

  const photoSize = useMemo(
    () => fitPhotoSize(stageSize.w, stageSize.h, naturalSize.w, naturalSize.h),
    [naturalSize.h, naturalSize.w, stageSize.h, stageSize.w],
  )

  const measure = useMemo(() => measureCentering(insets, side), [insets, side])
  const inner = useMemo(() => innerFrameCorners(liveFrame, insets), [liveFrame, insets])
  const outerPoints = useMemo(() => frameToSvgPoints(liveFrame), [liveFrame])
  const outerPath = useMemo(() => frameToSvgPath(liveFrame), [liveFrame])
  const innerPoints = useMemo(() => frameToSvgPoints(inner), [inner])

  const loupeAngleLines = useMemo(() => {
    if (!activeCorner) return []
    const corner = liveFrame[activeCorner]
    const [n1, n2] = CORNER_NEIGHBORS[activeCorner]
    return [n1, n2].flatMap((neighborKey) => {
      const unit = edgeUnit(corner, liveFrame[neighborKey], photoSize.w, photoSize.h)
      const solid = loupeRay(unit.x, unit.y, true, loupeSize)
      const dashed = loupeRay(unit.x, unit.y, false, loupeSize)
      return [
        { key: `${neighborKey}-solid`, kind: 'solid' as const, ...solid },
        { key: `${neighborKey}-dash`, kind: 'dash' as const, ...dashed },
      ]
    })
  }, [activeCorner, liveFrame, photoSize.h, photoSize.w, loupeSize])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const step = e.shiftKey ? 0.08 : 0.04
      setZoom((z) => clampZoom(z + (e.deltaY > 0 ? -step : step)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [image])

  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.id !== e.pointerId) return

      if (drag.kind === 'pan') {
        setPan({
          x: Math.round(drag.panX + (e.clientX - drag.x) / layoutZoom()),
          y: Math.round(drag.panY + (e.clientY - drag.y) / layoutZoom()),
        })
        return
      }

      const photoRect = photoBoxRef.current?.getBoundingClientRect()
      if (!photoRect || photoRect.width <= 0 || photoRect.height <= 0) return

      // Delta écran × 1/3, converti en coords photo (photoRect inclut déjà le zoom).
      const dx = (e.clientX - drag.startClientX) * CORNER_DRAG_SCALE
      const dy = (e.clientY - drag.startClientY) * CORNER_DRAG_SCALE
      const point = {
        x: clamp01(drag.startPoint.x + dx / photoRect.width),
        y: clamp01(drag.startPoint.y + dy / photoRect.height),
      }
      const next = setFrameCorner(frameRef.current, drag.key, point)
      frameRef.current = next
      setLiveFrame(next)
    }

    const onUp = (e: PointerEvent) => {
      const drag = dragRef.current
      if (!drag || drag.id !== e.pointerId) return
      if (drag.kind === 'corner') {
        onFrameChangeRef.current(cloneFrame(frameRef.current))
      }
      dragRef.current = null
      setActiveCorner(null)
    }

    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    const photoRect = photoBoxRef.current?.getBoundingClientRect()
    if (!photoRect) return

    const corner = nearestCorner(e.clientX, e.clientY, frameRef.current, photoRect)
    if (corner) {
      e.preventDefault()
      const startPoint = { ...frameRef.current[corner] }
      dragRef.current = {
        kind: 'corner',
        id: e.pointerId,
        key: corner,
        startClientX: e.clientX,
        startClientY: e.clientY,
        startPoint,
      }
      setActiveCorner(corner)
      return
    }

    e.preventDefault()
    dragRef.current = {
      kind: 'pan',
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    }
  }

  function setInset(key: keyof BorderInsets, value: number) {
    onInsetsChange({ ...insets, [key]: clampInset(value) })
  }

  const [confirmReset, setConfirmReset] = useState(false)
  // La demande de confirmation s'efface toute seule si on ne répond pas.
  useEffect(() => {
    if (!confirmReset) return
    const t = window.setTimeout(() => setConfirmReset(false), 6000)
    return () => window.clearTimeout(t)
  }, [confirmReset])

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
  }

  function resetFrame() {
    const next = normalizeFrame(DEFAULT_FRAME)
    frameRef.current = next
    setLiveFrame(next)
    onFrameChange(cloneFrame(next))
  }

  const invZoom = 1 / Math.max(0.01, zoom)

  const helpText =
    'Molette = zoom · glisser = déplacer la photo · tenir un coin jaune = loupe pour l’aligner · curseurs = bordures.'

  const head = embedded ? (
    <div className="pregrade-center-embedded-head">
      <h3>{title}</h3>
      <div className="pregrade-help-pop">
        <button
          type="button"
          className="pregrade-help-btn"
          aria-expanded={helpOpen}
          aria-label="Aide centrage"
          onClick={() => setHelpOpen((v) => !v)}
        >
          ?
        </button>
        {helpOpen ? (
          <div className="pregrade-help-bubble" role="dialog">
            <p>{helpText}</p>
            <p>
              {activeCorner
                ? `Coin ${CORNER_LABEL[activeCorner]} : aligne les traits jaunes sur les bords (trou central = pixel du coin).`
                : 'Maintiens un coin du cadre jaune : une loupe apparaît pour le placer précisément.'}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  ) : (
    <header className="pregrade-panel-head">
      <div>
        <h2>{title}</h2>
        <p>{helpText}</p>
      </div>
    </header>
  )

  const body = !image ? (
    <p className="pregrade-empty">
      Importe d’abord la photo {side === 'front' ? 'recto' : 'verso'}.
    </p>
  ) : (
        <div className="pregrade-center-layout">
          <div className="pregrade-stage-wrap">
            <div
              ref={stageRef}
              className={activeCorner ? 'pregrade-stage is-corner-drag' : 'pregrade-stage'}
              onPointerDown={onPointerDown}
              style={{
                ['--stage-zoom' as string]: String(zoom),
                ['--line-outer' as string]: lineTheme.outer,
                ['--line-inner' as string]: lineTheme.inner,
                ['--line-w' as string]: String(lineWidth.stroke),
                ['--line-halo' as string]: String(lineWidth.halo),
              }}
            >
              <div
                className="pregrade-stage-art"
                style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              >
                <div
                  ref={photoBoxRef}
                  className="pregrade-photo-box"
                  style={{ width: photoSize.w, height: photoSize.h }}
                >
                  <img src={image} alt="" draggable={false} />

                  <svg
                    className="pregrade-frame-svg"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    aria-hidden="true"
                  >
                    <path
                      className="pregrade-frame-dim"
                      fillRule="evenodd"
                      d={`M0 0 H100 V100 H0 Z ${outerPath}`}
                    />
                    {/* Liseré sombre sous chaque trait : visible sur toutes les couleurs de carte. */}
                    <polygon className="pregrade-frame-halo" points={outerPoints} />
                    <polygon className="pregrade-frame-outer" points={outerPoints} />
                    <polygon className="pregrade-frame-halo" points={innerPoints} />
                    <polygon className="pregrade-frame-inner" points={innerPoints} />
                  </svg>

                  {CORNERS.map((key) => (
                    <span
                      key={key}
                      className={
                        activeCorner === key
                          ? `pregrade-frame-handle pregrade-frame-handle-${key} is-active`
                          : `pregrade-frame-handle pregrade-frame-handle-${key}`
                      }
                      aria-hidden="true"
                      style={{
                        left: `${liveFrame[key].x * 100}%`,
                        top: `${liveFrame[key].y * 100}%`,
                        transform: `${HANDLE_TRANSLATE[key]} scale(${invZoom})`,
                        transformOrigin: HANDLE_ORIGIN[key],
                      }}
                    />
                  ))}
                </div>
              </div>

              {activeCorner
                ? (() => {
                    const loupe = (
                <div
                  className={`pregrade-corner-loupe pregrade-corner-loupe-${activeCorner}${loupeSlot ? ' is-docked' : ''}`}
                  aria-hidden="true"
                  style={{ width: loupeSize, height: loupeSize }}
                >
                  <div
                    className="pregrade-corner-loupe-world"
                    style={{
                      width: photoSize.w,
                      height: photoSize.h,
                      transform: `translate(${loupeSize / 2 - liveFrame[activeCorner].x * photoSize.w * loupeZoom}px, ${loupeSize / 2 - liveFrame[activeCorner].y * photoSize.h * loupeZoom}px) scale(${loupeZoom})`,
                    }}
                  >
                    <div className="pregrade-photo-box is-loupe" style={{ width: '100%', height: '100%' }}>
                      <img src={image} alt="" draggable={false} />
                    </div>
                  </div>
                  <svg
                    className="pregrade-corner-loupe-angle"
                    viewBox={`0 0 ${loupeSize} ${loupeSize}`}
                    width={loupeSize}
                    height={loupeSize}
                    aria-hidden="true"
                  >
                    {loupeAngleLines.map((line) => (
                      <g key={line.key}>
                        <line
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          className="pregrade-corner-loupe-edge-outline is-dash"
                        />
                        <line
                          x1={line.x1}
                          y1={line.y1}
                          x2={line.x2}
                          y2={line.y2}
                          className="pregrade-corner-loupe-edge is-dash"
                        />
                      </g>
                    ))}
                  </svg>
                  <span className="pregrade-corner-loupe-label">
                    {CORNER_LABEL[activeCorner]} · {loupeZoom.toLocaleString('fr-FR')}×
                  </span>
                </div>
                    )
                    return loupeSlot ? createPortal(loupe, loupeSlot) : loupe
                  })()
                : null}
            </div>

            <div className="pregrade-stage-toolbar">
              <label className="pregrade-toolbar-zoom">
                <span>
                  Zoom <em>{zoom.toFixed(1)}×</em>
                  <button
                    type="button"
                    className="pregrade-recenter"
                    onClick={(e) => {
                      e.preventDefault()
                      resetView()
                    }}
                    disabled={zoom === 1 && pan.x === 0 && pan.y === 0}
                    title="Revenir à la carte entière"
                  >
                    ⤢ Recentrer
                  </button>
                </span>
                <input
                  type="range"
                  min={ZOOM_MIN}
                  max={ZOOM_MAX}
                  step={0.01}
                  value={zoom}
                  onChange={(e) => setZoom(clampZoom(Number(e.target.value)))}
                  aria-label="Zoom de la photo"
                />
              </label>
              {/* Réglages d'affichage directement sous la main : icône + flèches gauche / droite. */}
              <div className="pregrade-display-steppers">
                {(() => {
                  const cycle = <T,>(list: readonly T[], cur: T, dir: number) => list[(list.indexOf(cur) + dir + list.length) % list.length]!
                  const zooms = LOUPE_ZOOMS as readonly number[]
                  const widths = LINE_WIDTHS.map((w) => w.id) as readonly LineWidthId[]
                  const themes = LINE_THEMES.map((t) => t.id) as readonly LineThemeId[]
                  const setLoupe = (dir: number) => {
                    const z = cycle(zooms, loupeZoom, dir)
                    setLoupeZoom(z)
                    writePref(LOUPE_ZOOM_KEY, z)
                  }
                  const setWidth = (dir: number) => {
                    const w = cycle(widths, lineWidthId, dir)
                    setLineWidthId(w)
                    writePref(LINE_WIDTH_KEY, w)
                  }
                  const setTheme = (dir: number) => {
                    const t = cycle(themes, lineThemeId, dir)
                    setLineThemeId(t)
                    writePref(LINE_THEME_KEY, t)
                  }
                  const ico = (d: string) => (
                    <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d={d} />
                    </svg>
                  )
                  const stepper = (label: string, icon: string, value: React.ReactNode, onStep: (d: number) => void) => (
                    <div className="pregrade-stepper" role="group" aria-label={label} title={label}>
                      <span className="pregrade-stepper-ico">{ico(icon)}</span>
                      <button type="button" onClick={() => onStep(-1)} aria-label={`${label} : précédent`}>
                        {ico('M15 6l-6 6 6 6')}
                      </button>
                      <span className="pregrade-stepper-val">{value}</span>
                      <button type="button" onClick={() => onStep(1)} aria-label={`${label} : suivant`}>
                        {ico('M9 6l6 6-6 6')}
                      </button>
                    </div>
                  )
                  return (
                    <>
                      {stepper('Loupe', 'M10.5 17a6.5 6.5 0 1 0 0-13 6.5 6.5 0 0 0 0 13zM15.5 15.5 20 20', `${loupeZoom.toLocaleString('fr-FR')}×`, setLoupe)}
                      {stepper(
                        'Taille de la loupe',
                        'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5',
                        `${['S', 'M', 'L', 'XL'][LOUPE_SIZES.indexOf(loupeSize as (typeof LOUPE_SIZES)[number])] ?? 'M'}`,
                        (d) => {
                          const v = cycle(LOUPE_SIZES as readonly number[], loupeSize, d)
                          setLoupeSize(v)
                          writePref(LOUPE_SIZE_KEY, v)
                        },
                      )}
                      {stepper(
                        'Épaisseur des traits',
                        'M4 6h16M4 12h16M4 18h16',
                        <i className="pregrade-width-preview" style={{ height: `${Math.max(1, lineWidth.stroke * 1.6)}px` }} title={lineWidth.label} />,
                        setWidth,
                      )}
                      {stepper(
                        'Couleur des traits',
                        'M12 3a9 9 0 1 0 0 18c1.1 0 1.5-.8 1.5-1.6 0-.9-.6-1.4-.6-2.2 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.7-4-8.7-9-8.7zM7.5 11h0M10 7h0M14.5 7h0',
                        <span className="pregrade-swatch is-on" title={lineTheme.label}>
                          <i style={{ background: lineTheme.outer }} />
                          <i style={{ background: lineTheme.inner }} />
                        </span>,
                        setTheme,
                      )}
                    </>
                  )
                })()}
              </div>
            </div>
          </div>

          <div className="pregrade-center-controls">
            {/* Loupe à place fixe, à côté des réglages des bordures. */}
            <div className="pregrade-loupe-slot" style={{ height: loupeSize }}>
              <div ref={setLoupeSlot} className="pregrade-loupe-host" />
              {!activeCorner ? <p className="pregrade-loupe-hint">Touche un coin du cadre : la loupe s’affiche ici.</p> : null}
            </div>
            {showMeasures ? (
              <div className="pregrade-ratio-card">
                <span className="stat-label">Centrage {side === 'front' ? 'recto' : 'verso'}</span>
                <div className="pregrade-ratio-grid">
                  <div>
                    <small>Gauche / droite</small>
                    <strong>{formatRatio(measure.lr)}</strong>
                  </div>
                  <div>
                    <small>Haut / bas</small>
                    <strong>{formatRatio(measure.tb)}</strong>
                  </div>
                </div>
                <p className="pregrade-ratio-grade">
                  Note de centrage : <b>{measure.suggestedGrade}/10</b>
                  <span>selon les seuils PSA</span>
                </p>
              </div>
            ) : null}

            <details className="pregrade-more pregrade-borders-box" open>
              <summary>Ajuster les bordures à la main</summary>
              <p className="pregrade-pad-help">
                Le trait plein suit le bord de la carte, le trait en pointillé le bord de l’illustration.
                Touche une flèche pour pousser le pointillé dans ce sens (maintiens pour aller vite).
              </p>
              <BorderPad insets={insets} onNudge={(key, delta) => setInset(key, insets[key] + delta)} />
            <div className="pregrade-reset-frame">
              {confirmReset ? (
                <>
                  <span>Remettre le cadre de départ ? Tes réglages de bordures seront perdus.</span>
                  <div>
                    <button type="button" className="btn ghost" onClick={() => setConfirmReset(false)}>
                      Annuler
                    </button>
                    <button
                      type="button"
                      className="btn pregrade-danger"
                      style={{ background: '#e5394b', borderColor: '#e5394b', color: '#fff' }}
                      onClick={() => {
                        resetFrame()
                        setConfirmReset(false)
                      }}
                    >
                      Oui, réinitialiser
                    </button>
                  </div>
                </>
              ) : (
                <button type="button" className="pregrade-link-btn" onClick={() => setConfirmReset(true)}>
                  ↺ Réinitialiser le cadre…
                </button>
              )}
            </div>
            </details>
          </div>
        </div>
  )

  if (embedded) {
    return (
      <div className="pregrade-center-embedded">
        {head}
        {body}
      </div>
    )
  }

  return (
    <section className="pregrade-panel">
      {head}
      {body}
    </section>
  )
}
