import {
  useEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react'
import { createPortal } from 'react-dom'
import { useBackClose } from '../utils/overlayHistory'

interface Props {
  src: string
  /** Image de secours si `src` ne charge pas (ex. petite vignette). */
  fallbackSrc?: string
  title?: string
  onClose: () => void
}

const MIN = 1
const MAX = 8

function clamp(v: number, lo: number, hi: number) {
  return Math.min(hi, Math.max(lo, v))
}

/**
 * Visionneuse plein écran : molette / pincement pour zoomer, glisser pour se
 * déplacer, double-clic pour zoomer sur un point. Sert à lire le numéro d'une
 * carte sur une photo ou à comparer une proposition de scan.
 */
export function ZoomViewer({ src, fallbackSrc, title, onClose }: Props) {
  useBackClose(onClose)
  const [view, setView] = useState({ k: 1, x: 0, y: 0 })
  const [imgSrc, setImgSrc] = useState(src)
  const stageRef = useRef<HTMLDivElement>(null)
  const pointers = useRef(new Map<number, { x: number; y: number }>())
  const last = useRef<{ x: number; y: number; dist: number } | null>(null)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      if (e.key === '+' || e.key === '=') zoomBy(1.4)
      if (e.key === '-') zoomBy(1 / 1.4)
    }
    window.addEventListener('keydown', onKey)
    const prev = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = prev
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  /** Zoom autour d'un point (coordonnées relatives au centre de la zone). */
  function zoomAt(factor: number, px: number, py: number) {
    setView((v) => {
      const k = clamp(v.k * factor, MIN, MAX)
      const f = k / v.k
      return { k, x: px - (px - v.x) * f, y: py - (py - v.y) * f }
    })
  }

  function zoomBy(factor: number) {
    zoomAt(factor, 0, 0)
  }

  function local(clientX: number, clientY: number) {
    const r = stageRef.current!.getBoundingClientRect()
    return {
      x: clientX - r.left - r.width / 2,
      y: clientY - r.top - r.height / 2,
    }
  }

  function onWheel(e: WheelEvent) {
    const p = local(e.clientX, e.clientY)
    zoomAt(e.deltaY < 0 ? 1.15 : 1 / 1.15, p.x, p.y)
  }

  function snapshot() {
    const pts = [...pointers.current.values()]
    if (!pts.length) {
      last.current = null
      return
    }
    const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length
    const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length
    const dist = pts.length > 1 ? Math.hypot(pts[0]!.x - pts[1]!.x, pts[0]!.y - pts[1]!.y) : 0
    last.current = { x: cx, y: cy, dist }
  }

  function onPointerDown(e: PointerEvent) {
    e.currentTarget.setPointerCapture(e.pointerId)
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    snapshot()
  }

  function onPointerMove(e: PointerEvent) {
    if (!pointers.current.has(e.pointerId)) return
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    const prev = last.current
    snapshot()
    const cur = last.current
    if (!prev || !cur) return
    if (cur.dist && prev.dist) {
      const p = local(cur.x, cur.y)
      zoomAt(cur.dist / prev.dist, p.x, p.y)
    }
    setView((v) => ({ ...v, x: v.x + cur.x - prev.x, y: v.y + cur.y - prev.y }))
  }

  function onPointerUp(e: PointerEvent) {
    pointers.current.delete(e.pointerId)
    snapshot()
  }

  function onDoubleClick(e: MouseEvent) {
    if (view.k > 1) {
      setView({ k: 1, x: 0, y: 0 })
      return
    }
    const p = local(e.clientX, e.clientY)
    zoomAt(3, p.x, p.y)
  }

  return createPortal(
    <div className="zoomv" role="dialog" aria-modal="true" aria-label={title ?? 'Zoom'}>
      <div className="zoomv-bar">
        <span className="zoomv-title">{title}</span>
        <div className="zoomv-tools">
          <button
            type="button"
            className="btn ghost"
            onClick={() => zoomBy(1 / 1.5)}
            aria-label="Dézoomer"
          >
            −
          </button>
          <span className="zoomv-k">×{view.k.toFixed(1)}</span>
          <button
            type="button"
            className="btn ghost"
            onClick={() => zoomBy(1.5)}
            aria-label="Zoomer"
          >
            +
          </button>
          <button type="button" className="btn ghost" onClick={() => setView({ k: 1, x: 0, y: 0 })}>
            Ajuster
          </button>
          <button type="button" className="btn primary" onClick={onClose}>
            Fermer
          </button>
        </div>
      </div>
      <div
        ref={stageRef}
        className="zoomv-stage"
        onWheel={onWheel}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onDoubleClick={onDoubleClick}
      >
        <img
          src={imgSrc}
          alt={title ?? ''}
          draggable={false}
          onError={() => {
            if (fallbackSrc && imgSrc !== fallbackSrc) setImgSrc(fallbackSrc)
          }}
          style={{
            transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`,
          }}
        />
      </div>
      <p className="zoomv-hint">
        Molette ou pincement pour zoomer · glisser pour se déplacer · double-clic pour zoomer sur un
        point
      </p>
    </div>,
    document.body,
  )
}
