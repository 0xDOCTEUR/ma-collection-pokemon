import type { FramePoint } from './types'

/** Charge une image (URL ou data URL) une seule fois. */
const imageCache = new Map<string, Promise<HTMLImageElement>>()

export function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  const cached = imageCache.get(src)
  if (cached) return cached
  const promise = new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.decoding = 'async'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image load failed'))
    img.src = src
  })
  imageCache.set(src, promise)
  return promise
}

/**
 * Recadre une portion de photo autour d’un point (0–1) dans un canvas.
 * `zoom` ≈ facteur de grossissement (plus grand = zone plus petite).
 */
export function drawPhotoCrop(
  canvas: HTMLCanvasElement,
  img: HTMLImageElement,
  focus: FramePoint,
  zoom: number,
): { sx: number; sy: number; scale: number; nw: number; nh: number } | null {
  const nw = img.naturalWidth || img.width
  const nh = img.naturalHeight || img.height
  if (!nw || !nh) return null

  const cssW = canvas.clientWidth || canvas.width || 80
  const cssH = canvas.clientHeight || canvas.height || 92
  const dpr = Math.min(2, window.devicePixelRatio || 1)
  const outW = Math.max(1, Math.round(cssW * dpr))
  const outH = Math.max(1, Math.round(cssH * dpr))
  if (canvas.width !== outW || canvas.height !== outH) {
    canvas.width = outW
    canvas.height = outH
  }

  const z = Math.max(1.2, zoom)
  // Fenêtre source : assez petite pour isoler le coin, même ratio que le canvas.
  const srcH = Math.min(nh, nh / z)
  const srcW = Math.min(nw, srcH * (outW / outH))
  // Fenêtre recalée dans la photo (au plus 12 % de débord) : plus de vignette
  // à moitié noire quand la photo est cadrée serré sur la carte.
  const spillX = srcW * 0.12
  const spillY = srcH * 0.12
  const sx = Math.min(Math.max(focus.x * nw - srcW / 2, -spillX), nw - srcW + spillX)
  const sy = Math.min(Math.max(focus.y * nh - srcH / 2, -spillY), nh - srcH + spillY)
  const scale = outW / srcW

  const ctx = canvas.getContext('2d')
  if (!ctx) return null
  ctx.fillStyle = '#0a0e14'
  ctx.fillRect(0, 0, outW, outH)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  const x0 = Math.max(0, sx)
  const y0 = Math.max(0, sy)
  const x1 = Math.min(nw, sx + srcW)
  const y1 = Math.min(nh, sy + srcH)
  if (x1 <= x0 || y1 <= y0) return null
  ctx.drawImage(
    img,
    x0,
    y0,
    x1 - x0,
    y1 - y0,
    (x0 - sx) * scale,
    (y0 - sy) * scale,
    (x1 - x0) * scale,
    (y1 - y0) * scale,
  )
  return { sx, sy, scale, nw, nh }
}
