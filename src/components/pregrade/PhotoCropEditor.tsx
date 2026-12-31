import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import { detectCardOutline } from '../../utils/pregrade/autoDetect'
import { detectCardRect } from '../../utils/cardRect'
import { layoutZoom } from '../../utils/layoutWidth'

interface Props {
  source: string
  title: string
  onConfirm: (croppedDataUrl: string) => void
  onCancel: () => void
}

const CARD_RATIO = 5 / 7 // largeur / hauteur

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Impossible de charger la photo.'))
    img.src = src
  })
}

const clampZoom = (z: number) => Math.min(5, Math.max(0.5, Math.round(z * 1000) / 1000))

export function PhotoCropEditor({ source, title, onConfirm, onCancel }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [stageSize, setStageSize] = useState({ w: 640, h: 480 })
  const [zoom, setZoom] = useState(1)
  // Boutons − / + : petit pas (1 %), répété tant qu'on garde le doigt appuyé.
  const holdRef = useRef<number | null>(null)
  const stopHold = () => {
    if (holdRef.current != null) window.clearInterval(holdRef.current)
    holdRef.current = null
  }
  const startHold = (dir: 1 | -1) => {
    stopHold()
    setZoom((z) => clampZoom(z * (1 + dir * 0.01)))
    let n = 0
    holdRef.current = window.setInterval(() => {
      n += 1
      if (n < 4) return
      setZoom((z) => clampZoom(z * (1 + dir * 0.01)))
    }, 70)
  }
  useEffect(() => stopHold, [])
  const [pan, setPan] = useState({ x: 0, y: 0 })
  /** Rotation de la photo en degrés (positif = sens horaire). */
  const [rotation, setRotation] = useState(0)
  const [autoMsg, setAutoMsg] = useState<string | null>(null)
  const autoTriedRef = useRef(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const dragRef = useRef<{
    id: number
    x: number
    y: number
    panX: number
    panY: number
  } | null>(null)

  useEffect(() => {
    let cancelled = false
    void loadImage(source)
      .then((img) => {
        if (!cancelled) setNatural({ w: img.naturalWidth, h: img.naturalHeight })
      })
      .catch(() => {
        if (!cancelled) setError('Photo illisible.')
      })
    return () => {
      cancelled = true
    }
  }, [source])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => {
      const r = el.getBoundingClientRect()
      setStageSize({ w: r.width, h: r.height })
    }
    update()
    const observer = new ResizeObserver(update)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Zoom fin et proportionnel : ~1,5 % par cran de molette (Maj = encore plus fin).
      const k = Math.exp(-Math.max(-120, Math.min(120, e.deltaY)) * (e.shiftKey ? 0.0004 : 0.00012))
      setZoom((z) => clampZoom(z * k))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  const fit =
    natural.w > 0 && natural.h > 0
      ? Math.min(stageSize.w / natural.w, stageSize.h / natural.h) * 0.92
      : 1
  const dispW = natural.w * fit * zoom
  const dispH = natural.h * fit * zoom
  const imgLeft = stageSize.w / 2 + pan.x - dispW / 2
  const imgTop = stageSize.h / 2 + pan.y - dispH / 2

  const cropH = Math.min(stageSize.h * 0.88, stageSize.w / CARD_RATIO * 0.95)
  const cropW = cropH * CARD_RATIO
  const cropLeft = (stageSize.w - cropW) / 2
  const cropTop = (stageSize.h - cropH) / 2

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0) return
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      panX: pan.x,
      panY: pan.y,
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.id !== e.pointerId) return
    setPan({
      x: Math.round(drag.panX + (e.clientX - drag.x) / layoutZoom()),
      y: Math.round(drag.panY + (e.clientY - drag.y) / layoutZoom()),
    })
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.id === e.pointerId) dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  function resetView() {
    setZoom(1)
    setPan({ x: 0, y: 0 })
    setRotation(0)
    setAutoMsg(null)
  }

  function clampRotation(value: number): number {
    return Math.round(Math.min(20, Math.max(-20, value)) * 10) / 10
  }

  /**
   * Redressement automatique : on repère la carte sur la photo, on annule son
   * inclinaison, puis on la centre dans le cadre avec une petite marge de fond
   * tout autour (utile ensuite pour détecter les bords au centrage).
   */
  async function autoStraighten() {
    if (natural.w <= 0 || stageSize.w <= 0) return
    setAutoMsg('Recherche de la carte…')
    let outline = await detectCardOutline(source)
    if (!outline) {
      // Repli : recherche du rectangle aux proportions d'une carte (capture d'écran d'annonce,
      // carte en sleeve, fond encombré).
      try {
        const img = await loadImage(source)
        const rect = detectCardRect(img)
        if (rect)
          outline = {
            tiltDeg: 0,
            center: { x: rect.sx + rect.sw / 2, y: rect.sy + rect.sh / 2 },
            height: rect.sh,
          }
      } catch {
        /* image illisible : réglage à la main */
      }
    }
    if (!outline) {
      setAutoMsg(
        'Carte introuvable automatiquement. Fais-la pivoter et place-la à la main (un fond uni et sombre aide beaucoup).',
      )
      return
    }
    const rot = clampRotation(-outline.tiltDeg)
    const targetZoom = Math.min(5, Math.max(0.5, (cropH * 0.86) / (outline.height * fit)))
    const scale = fit * targetZoom
    const rad = (rot * Math.PI) / 180
    const ox = (outline.center.x - natural.w / 2) * scale
    const oy = (outline.center.y - natural.h / 2) * scale
    setRotation(rot)
    setZoom(Math.round(targetZoom * 100) / 100)
    setPan({
      x: Math.round(-(ox * Math.cos(rad) - oy * Math.sin(rad))),
      y: Math.round(-(ox * Math.sin(rad) + oy * Math.cos(rad))),
    })
    setAutoMsg(
      Math.abs(rot) >= 0.1
        ? `Carte redressée de ${Math.abs(rot).toLocaleString('fr-FR')}° et centrée. Ajuste si besoin.`
        : 'Carte déjà droite, centrée dans le cadre. Ajuste si besoin.',
    )
  }

  // Redressement automatique une fois, à l'ouverture.
  useEffect(() => {
    if (autoTriedRef.current || natural.w <= 0 || stageSize.w <= 0) return
    autoTriedRef.current = true
    void autoStraighten()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [natural.w, stageSize.w])

  async function confirm() {
    if (natural.w <= 0 || natural.h <= 0) return
    setBusy(true)
    setError(null)
    try {
      const img = await loadImage(source)
      const outW = 1000
      const outH = Math.round(outW / CARD_RATIO)
      const canvas = document.createElement('canvas')
      canvas.width = outW
      canvas.height = outH
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas indisponible.')
      ctx.fillStyle = '#0a0e14'
      ctx.fillRect(0, 0, outW, outH)
      // On rejoue exactement l'affichage : photo tournée autour de son centre,
      // vue à travers le cadre jaune.
      const k = outW / cropW
      const dx = imgLeft + dispW / 2 - (cropLeft + cropW / 2)
      const dy = imgTop + dispH / 2 - (cropTop + cropH / 2)
      ctx.imageSmoothingQuality = 'high'
      ctx.translate(outW / 2, outH / 2)
      ctx.scale(k, k)
      ctx.translate(dx, dy)
      ctx.rotate((rotation * Math.PI) / 180)
      ctx.drawImage(img, -dispW / 2, -dispH / 2, dispW, dispH)
      onConfirm(canvas.toDataURL('image/jpeg', 0.92))
    } catch {
      setError('Recadrage impossible. Réessaie.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="pregrade-crop-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="pregrade-crop-sheet">
        <header className="pregrade-crop-head">
          <div>
            <p className="stat-label">Recadrage</p>
            <h3>{title}</h3>
            <p>
              La carte est redressée et centrée automatiquement. Vérifie juste ceci :{' '}
              <b>les 4 bords de la carte doivent tomber sur le pointillé</b>, avec une fine bande de
              fond visible entre le pointillé et le cadre jaune, tout autour. Cette marge permet de
              mesurer le centrage et de voir les coins et les tranches en entier.
            </p>
            <ul className="pregrade-crop-tips">
              <li><b>Bord coupé</b> ou carte qui dépasse le cadre jaune : dézoome.</li>
              <li><b>Grosse bande de fond</b> : zoome jusqu’à ce que la carte touche le pointillé.</li>
              <li><b>Carte de travers</b> : utilise Rotation. Molette = zoom, glisser = déplacer.</li>
            </ul>
          </div>
          <button type="button" className="btn ghost" onClick={onCancel} disabled={busy}>
            Annuler
          </button>
        </header>

        <div
          ref={stageRef}
          className="pregrade-crop-stage"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp}
        >
          {natural.w > 0 ? (
            <img
              className="pregrade-crop-img"
              src={source}
              alt=""
              draggable={false}
              style={{
                width: dispW,
                height: dispH,
                left: imgLeft,
                top: imgTop,
                transform: rotation ? `rotate(${rotation}deg)` : undefined,
              }}
            />
          ) : (
            <p className="state-msg">Chargement…</p>
          )}

          <div
            className="pregrade-crop-frame"
            style={{
              width: cropW,
              height: cropH,
              left: cropLeft,
              top: cropTop,
            }}
            aria-hidden="true"
          >
            {/* Repère : les bords de la carte doivent tomber ici (marge de 7 % tout autour). */}
            <span className="pregrade-crop-guide" />
            <span className="pregrade-crop-legend">Bords de la carte sur le pointillé</span>
          </div>
        </div>

        <div className="pregrade-crop-controls">
          <div className="pregrade-slider pregrade-zoom">
            <span>
              Zoom
              <em>{zoom.toFixed(3)}×</em>
            </span>
            <div className="pregrade-rotate-row">
              <button type="button" className="btn ghost pregrade-rotate-step" onPointerDown={() => startHold(-1)} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold} aria-label="Dézoomer">
                −
              </button>
              <input
                type="range"
                aria-label="Zoom"
                min={Math.log(0.5)}
                max={Math.log(5)}
                step={0.001}
                value={Math.log(zoom)}
                onChange={(e) => setZoom(clampZoom(Math.exp(Number(e.target.value))))}
              />
              <button type="button" className="btn ghost pregrade-rotate-step" onPointerDown={() => startHold(1)} onPointerUp={stopHold} onPointerLeave={stopHold} onPointerCancel={stopHold} aria-label="Zoomer">
                +
              </button>
            </div>
          </div>
          <div className="pregrade-slider pregrade-rotate">
            <span>
              Rotation
              <em>{rotation.toLocaleString('fr-FR', { minimumFractionDigits: 1 })}°</em>
            </span>
            <div className="pregrade-rotate-row">
              <button
                type="button"
                className="btn ghost pregrade-rotate-step"
                aria-label="Tourner de 0,1 degré vers la gauche"
                onClick={() => setRotation((r) => clampRotation(r - 0.1))}
              >
                ↺
              </button>
              <input
                type="range"
                min={-20}
                max={20}
                step={0.1}
                value={rotation}
                onChange={(e) => setRotation(clampRotation(Number(e.target.value)))}
                aria-label="Rotation de la photo"
              />
              <button
                type="button"
                className="btn ghost pregrade-rotate-step"
                aria-label="Tourner de 0,1 degré vers la droite"
                onClick={() => setRotation((r) => clampRotation(r + 0.1))}
              >
                ↻
              </button>
            </div>
          </div>
          {autoMsg ? <p className="pregrade-crop-auto">{autoMsg}</p> : null}
          <div className="pregrade-inline-actions">
            <button
              type="button"
              className="btn ghost"
              onClick={() => void autoStraighten()}
              disabled={busy || natural.w <= 0}
            >
              Redresser automatiquement
            </button>
            <button type="button" className="btn ghost" onClick={resetView} disabled={busy}>
              Réinitialiser
            </button>
            <button
              type="button"
              className="btn primary"
              onClick={() => void confirm()}
              disabled={busy || natural.w <= 0}
            >
              {busy ? 'Recadrage…' : 'Valider le cadrage'}
            </button>
          </div>
        </div>
        {error ? <p className="state-msg error">{error}</p> : null}
      </div>
    </div>
  )
}
