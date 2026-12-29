/**
 * Repère une carte Pokémon sur une photo quelconque (capture d'écran Vinted, table encombrée,
 * carte en sleeve…) en cherchant le rectangle aux proportions d'une carte (63 × 88 mm) dont
 * les quatre bords sont les plus nets.
 *
 * Principe : sur une image réduite, on calcule la force des contours verticaux et horizontaux,
 * puis on teste tous les rectangles plausibles grâce à des sommes cumulées (rapide).
 * Un rectangle n'est retenu que si ses QUATRE côtés sont marqués : un seul bord net
 * (bandeau d'appli, pli de papier) ne suffit pas.
 */
export interface CardRect {
  sx: number
  sy: number
  sw: number
  sh: number
  /** Confiance 0–1 (contraste moyen des quatre côtés). */
  confidence: number
}

type Source = HTMLImageElement | HTMLCanvasElement | HTMLVideoElement | ImageBitmap

function sizeOf(image: Source): { w: number; h: number } {
  const anyImg = image as HTMLImageElement & HTMLVideoElement & HTMLCanvasElement
  const w = anyImg.naturalWidth || anyImg.videoWidth || anyImg.width || 0
  const h = anyImg.naturalHeight || anyImg.videoHeight || anyImg.height || 0
  return { w, h }
}

const CARD_RATIO = 63 / 88

export function detectCardRect(image: Source, workWidth = 200): CardRect | null {
  const { w: W, h: H } = sizeOf(image)
  if (!W || !H) return null
  const pw = workWidth
  const ph = Math.max(40, Math.round((pw * H) / W))
  const canvas = document.createElement('canvas')
  canvas.width = pw
  canvas.height = ph
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null
  ctx.drawImage(image, 0, 0, pw, ph)
  const { data } = ctx.getImageData(0, 0, pw, ph)

  // Luminance + couleur (les bords de carte se voient aussi par la teinte).
  const lum = new Float32Array(pw * ph)
  const r = new Float32Array(pw * ph)
  const b = new Float32Array(pw * ph)
  for (let i = 0; i < pw * ph; i++) {
    const R = data[i * 4]
    const G = data[i * 4 + 1]
    const B = data[i * 4 + 2]
    lum[i] = 0.299 * R + 0.587 * G + 0.114 * B
    r[i] = R - G
    b[i] = B - G
  }
  const at = (a: Float32Array, x: number, y: number) => a[y * pw + x]

  // gx : contour vertical (bord gauche/droit) ; gy : contour horizontal (haut/bas).
  const gx = new Float32Array(pw * ph)
  const gy = new Float32Array(pw * ph)
  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      const dx =
        Math.abs(at(lum, x + 1, y) - at(lum, x - 1, y)) +
        0.5 * Math.abs(at(r, x + 1, y) - at(r, x - 1, y)) +
        0.5 * Math.abs(at(b, x + 1, y) - at(b, x - 1, y))
      const dy =
        Math.abs(at(lum, x, y + 1) - at(lum, x, y - 1)) +
        0.5 * Math.abs(at(r, x, y + 1) - at(r, x, y - 1)) +
        0.5 * Math.abs(at(b, x, y + 1) - at(b, x, y - 1))
      gx[y * pw + x] = dx
      gy[y * pw + x] = dy
    }
  }
  // Contour « de bord » : on garde le maximum sur ±1 pixel perpendiculaire (tolère un
  // léger penché de la carte).
  const vEdge = new Float32Array(pw * ph)
  const hEdge = new Float32Array(pw * ph)
  for (let y = 1; y < ph - 1; y++) {
    for (let x = 1; x < pw - 1; x++) {
      const i = y * pw + x
      vEdge[i] = Math.min(60, Math.max(gx[i - 1], gx[i], gx[i + 1]))
      hEdge[i] = Math.min(60, Math.max(gy[i - pw], gy[i], gy[i + pw]))
    }
  }
  // Sommes cumulées : colonne x de y0 à y1 (bords verticaux), ligne y de x0 à x1.
  const colSum = new Float32Array(pw * (ph + 1))
  for (let x = 0; x < pw; x++) {
    let acc = 0
    for (let y = 0; y < ph; y++) {
      acc += vEdge[y * pw + x]
      colSum[(y + 1) * pw + x] = acc
    }
  }
  const rowSum = new Float32Array((pw + 1) * ph)
  for (let y = 0; y < ph; y++) {
    let acc = 0
    for (let x = 0; x < pw; x++) {
      acc += hEdge[y * pw + x]
      rowSum[y * (pw + 1) + x + 1] = acc
    }
  }
  const colMean = (x: number, y0: number, y1: number) =>
    (colSum[(y1 + 1) * pw + x] - colSum[y0 * pw + x]) / (y1 - y0 + 1)
  const rowMean = (y: number, x0: number, x1: number) =>
    (rowSum[y * (pw + 1) + x1 + 1] - rowSum[y * (pw + 1) + x0]) / (x1 - x0 + 1)

  type Cand = { x0: number; x1: number; y0: number; y1: number; score: number; mean: number; min: number }
  let best: Cand | null = null
  const minW = Math.max(16, Math.round(pw * 0.18))
  const step = pw > 160 ? 2 : 1
  for (let x0 = 1; x0 < pw - minW; x0 += step) {
    for (let x1 = x0 + minW; x1 < pw - 1; x1 += step) {
      const cw = x1 - x0
      // Hauteur attendue d'après les proportions (marge pour la perspective / la photo).
      for (const k of [0.84, 0.88, 0.92, 0.96, 1, 1.04, 1.08, 1.12]) {
        const hh = Math.round((cw / CARD_RATIO) * k)
        if (hh >= ph - 2) continue
        for (let y0 = 1; y0 + hh < ph - 1; y0 += step) {
          const y1 = y0 + hh
          const left = colMean(x0, y0, y1)
          const right = colMean(x1, y0, y1)
          const top = rowMean(y0, x0, x1)
          const bottom = rowMean(y1, x0, x1)
          const min = Math.min(left, right, top, bottom)
          if (min < 6) continue
          const mean = (left + right + top + bottom) / 4
          // Les quatre côtés comptent ; un peu de bonus à la taille (la carte plutôt qu'un
          // détail de son illustration).
          const score = (min * 0.65 + mean * 0.35) * (1 + 0.6 * (cw / pw))
          if (!best || score > best.score) best = { x0, x1, y0, y1, score, mean, min }
        }
      }
    }
  }
  if (!best || best.mean < 10) return null

  // Le cadre de l'illustration a souvent des bords plus nets que la carte elle-même (bordure
  // argentée sur fond clair) : on cherche un rectangle un peu plus grand qui l'englobe, aux
  // mêmes proportions, avec des bords encore visibles. Le plus grand l'emporte.
  {
    const b0 = best
    const cw0 = b0.x1 - b0.x0
    const reach = Math.max(2, Math.round(cw0 * 0.14))
    let outer: Cand | null = null
    for (let x0 = Math.max(1, b0.x0 - reach); x0 <= b0.x0 - 2; x0++) {
      for (let x1 = b0.x1 + 2; x1 <= Math.min(pw - 2, b0.x1 + reach); x1++) {
        const cw = x1 - x0
        for (const k of [0.92, 0.96, 1, 1.04, 1.08]) {
          const hh = Math.round((cw / CARD_RATIO) * k)
          for (let y0 = Math.max(1, b0.y0 - reach * 2); y0 <= b0.y0 - 1; y0++) {
            const y1 = y0 + hh
            if (y1 < b0.y1 + 1 || y1 >= ph - 1) continue
            const left = colMean(x0, y0, y1)
            const right = colMean(x1, y0, y1)
            const top = rowMean(y0, x0, x1)
            const bottom = rowMean(y1, x0, x1)
            const min = Math.min(left, right, top, bottom)
            if (min < Math.max(5, b0.min * 0.3)) continue
            const mean = (left + right + top + bottom) / 4
            const area = cw * hh
            const score = area * (0.5 + min / 60)
            if (!outer || score > outer.score) outer = { x0, x1, y0, y1, score, mean, min }
          }
        }
      }
    }
    if (outer) best = outer
  }
  const sx = Math.max(0, Math.round((best.x0 / pw) * W))
  const sy = Math.max(0, Math.round((best.y0 / ph) * H))
  const ex = Math.min(W, Math.round(((best.x1 + 1) / pw) * W))
  const ey = Math.min(H, Math.round(((best.y1 + 1) / ph) * H))
  return { sx, sy, sw: ex - sx, sh: ey - sy, confidence: Math.min(1, best.mean / 40) }
}
