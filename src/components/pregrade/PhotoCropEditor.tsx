import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'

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

export function PhotoCropEditor({ source, title, onConfirm, onCancel }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const [natural, setNatural] = useState({ w: 0, h: 0 })
  const [stageSize, setStageSize] = useState({ w: 640, h: 480 })
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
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
      const step = e.shiftKey ? 0.12 : 0.06
      setZoom((z) => Math.min(5, Math.max(0.5, Math.round((z + (e.deltaY > 0 ? -step : step)) * 100) / 100)))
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
      x: Math.round(drag.panX + (e.clientX - drag.x)),
      y: Math.round(drag.panY + (e.clientY - drag.y)),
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
  }

  async function confirm() {
    if (natural.w <= 0 || natural.h <= 0) return
    setBusy(true)
    setError(null)
    try {
      const img = await loadImage(source)
      // Fenêtre de crop → coords image
      const sx = ((cropLeft - imgLeft) / dispW) * natural.w
      const sy = ((cropTop - imgTop) / dispH) * natural.h
      const sw = (cropW / dispW) * natural.w
      const sh = (cropH / dispH) * natural.h

      const x = Math.max(0, Math.min(natural.w - 1, sx))
      const y = Math.max(0, Math.min(natural.h - 1, sy))
      const w = Math.max(1, Math.min(natural.w - x, sw))
      const h = Math.max(1, Math.min(natural.h - y, sh))

      const outW = 1000
      const outH = Math.round(outW / CARD_RATIO)
      const canvas = document.createElement('canvas')
      canvas.width = outW
      canvas.height = outH
      const ctx = canvas.getContext('2d')
      if (!ctx) throw new Error('Canvas indisponible.')
      ctx.fillStyle = '#0a0e14'
      ctx.fillRect(0, 0, outW, outH)
      ctx.drawImage(img, x, y, w, h, 0, 0, outW, outH)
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
            <p>Place la carte dans le cadre jaune. Molette = zoom, glisser = déplacer.</p>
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
          />
        </div>

        <div className="pregrade-crop-controls">
          <label className="pregrade-slider">
            <span>
              Zoom
              <em>{zoom.toFixed(2)}×</em>
            </span>
            <input
              type="range"
              min={0.5}
              max={5}
              step={0.01}
              value={zoom}
              onChange={(e) => setZoom(Number(e.target.value))}
            />
          </label>
          <div className="pregrade-inline-actions">
            <button type="button" className="btn ghost" onClick={resetView} disabled={busy}>
              Recentrer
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
