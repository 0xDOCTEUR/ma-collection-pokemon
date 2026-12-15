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
): void {
  const nw = img.naturalWidth || img.width
  const nh = img.naturalHeight || img.height
  if (!nw || !nh) return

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
  let sx = focus.x * nw - srcW / 2
  let sy = focus.y * nh - srcH / 2
  sx = Math.min(Math.max(0, sx), Math.max(0, nw - srcW))
  sy = Math.min(Math.max(0, sy), Math.max(0, nh - srcH))

  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, outW, outH)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, sx, sy, srcW, srcH, 0, 0, outW, outH)
}
