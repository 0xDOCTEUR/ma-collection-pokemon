import { createWorker, PSM, type Worker } from 'tesseract.js'
import { LOOSE_CONDITIONS } from './advicePrice'
import { FRENCH_NAMES, foldName } from './frenchNames'
import { ALL_ENGLISH_SPECIES, mainSpecies } from './generations'
import type { ScanTarget } from './scanTargets'
import { detectCardRect } from './cardRect'

export type LooseConditionId = (typeof LOOSE_CONDITIONS)[number]['id']

export interface ScanMatch {
  target: ScanTarget
  number: string
  score: number
  why: string
  /** Score de ressemblance visuelle (0..100) si comparé aux vignettes. */
  visualPct?: number
}

export interface ConditionGuess {
  id: LooseConditionId
  label: string
  reason: string
  confidence: 'faible' | 'moyenne'
}

export interface ScanResult {
  numbers: string[]
  /** Noms d’espèces lus (pour préremplir la recherche manuelle). */
  names: string[]
  matches: ScanMatch[]
  condition: ConditionGuess
  previewUrl: string
  ocrText: string
  /** Empreinte visuelle de la carte recadrée, pour trier la recherche manuelle. */
  visualSignature: VisualSignature | null
  /**
   * Lecture fiable : nom lu dans la bande du haut, ou numéro lu avec son total.
   * (Un nom trouvé seulement en relisant toute la carte peut venir du texte d'une attaque.)
   */
  reliable: boolean
  /** Textes lus, gardés pour réunir plusieurs images de la même carte. */
  readings: Readings
}

export interface VisualSignature {
  full: Float32Array
  art: Float32Array
  /** Variantes légèrement décalées (uniquement sur la photo scannée) pour tolérer un cadrage imparfait. */
  fullShifts?: Float32Array[]
  artShifts?: Float32Array[]
}

let workerPromise: Promise<Worker> | null = null
const imageSignatureCache = new Map<string, VisualSignature | null>()

/** Illustrateurs (public/data/artists.json) : « xy12-100 » → « 5ban Graphics ». */
let artistsPromise: Promise<Map<string, string>> | null = null
function loadArtists(): Promise<Map<string, string>> {
  if (!artistsPromise) {
    artistsPromise = fetch(`${import.meta.env.BASE_URL}data/artists.json`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { artists: string[]; cards: Record<string, number> } | null) => {
        const map = new Map<string, string>()
        if (!data) return map
        for (const [id, i] of Object.entries(data.cards)) {
          const name = data.artists[i]
          if (name) map.set(id, name)
        }
        return map
      })
      .catch(() => new Map<string, string>())
  }
  return artistsPromise
}

function targetArtist(target: ScanTarget, artists: Map<string, string>): string {
  return (target.collectionCard?.artist || (target.hunt ? artists.get(target.hunt.cardId) : '') || '').trim()
}

const compactName = (text: string) => foldName(text).replace(/[^a-z0-9]+/g, '')

/**
 * Illustrateurs lus sur la carte (« Illus. 5ban Graphics »), parmi ceux des cartes candidates.
 * Comparaison sans espaces ni accents : l'OCR colle ou coupe souvent les mots.
 */
export function artistsInText(text: string, candidates: string[]): string[] {
  const compact = compactName(text)
  return [...new Set(candidates)].filter((name) => {
    const key = compactName(name)
    return key.length >= 5 && compact.includes(key)
  })
}

async function getWorker(): Promise<Worker> {
  if (!workerPromise) {
    // Un seul modèle léger (eng) : 2× plus rapide, lit aussi les noms français sans accent.
    workerPromise = createWorker('eng').catch((error) => {
      workerPromise = null
      throw error
    })
  }
  return workerPromise
}

export async function terminateScanWorker(): Promise<void> {
  if (!workerPromise) return
  const worker = await workerPromise
  await worker.terminate()
  workerPromise = null
}

type ImageSource = HTMLImageElement | HTMLCanvasElement

function sourceSize(image: ImageSource) {
  if (image instanceof HTMLCanvasElement) {
    return { width: image.width, height: image.height }
  }
  return { width: image.naturalWidth || image.width, height: image.naturalHeight || image.height }
}

/**
 * Charge une photo en canvas : orientation EXIF corrigée, taille limitée.
 * Pas de recompression JPEG intermédiaire pour préserver les petits caractères.
 */
async function loadScanCanvas(source: Blob | string): Promise<HTMLCanvasElement> {
  const maxSide = 1800
  const canvas = document.createElement('canvas')
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas indisponible.')

  if (typeof source !== 'string' && typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source, {
        imageOrientation: 'from-image',
      } as ImageBitmapOptions)
      const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height))
      canvas.width = Math.max(1, Math.round(bitmap.width * scale))
      canvas.height = Math.max(1, Math.round(bitmap.height * scale))
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
      bitmap.close()
      return canvas
    } catch {
      // Navigateur sans support ou format atypique : repli Image.
    }
  }

  const url = typeof source === 'string' ? source : URL.createObjectURL(source)
  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Impossible de lire la photo.'))
    img.src = url
  })
  const scale = Math.min(
    1,
    maxSide / Math.max(image.naturalWidth || image.width, image.naturalHeight || image.height),
  )
  canvas.width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale))
  canvas.height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale))
  context.drawImage(image, 0, 0, canvas.width, canvas.height)
  if (typeof source !== 'string') URL.revokeObjectURL(url)
  return canvas
}

/**
 * Repère le rectangle de la carte sur n’importe quel fond (table blanche/grise,
 * tapis sombre, papier quadrillé) grâce au plan bilinéaire des 4 coins.
 */
export function detectCardBounds(image: ImageSource): {
  sx: number
  sy: number
  sw: number
  sh: number
} {
  const { width: sourceW, height: sourceH } = sourceSize(image)
  // D'abord le rectangle aux proportions d'une carte (fiable sur fond encombré, capture
  // d'annonce, carte en sleeve) ; sinon, l'ancienne méthode par la couleur du fond.
  const rect = detectCardRect(image)
  if (rect && rect.confidence >= 0.45 && rect.sw >= sourceW * 0.2) {
    return { sx: rect.sx, sy: rect.sy, sw: rect.sw, sh: rect.sh }
  }
  const pw = 180
  const ph = Math.max(120, Math.round((pw * sourceH) / sourceW))
  const probe = document.createElement('canvas')
  probe.width = pw
  probe.height = ph
  const context = probe.getContext('2d', { willReadFrequently: true })
  if (!context) return { sx: 0, sy: 0, sw: sourceW, sh: sourceH }
  context.drawImage(image, 0, 0, pw, ph)
  const { data } = context.getImageData(0, 0, pw, ph)

  function cornerMedian(cx: number, cy: number): [number, number, number] {
    const rs: number[] = []
    const gs: number[] = []
    const bs: number[] = []
    for (let dy = 0; dy < 6; dy += 1) {
      for (let dx = 0; dx < 6; dx += 1) {
        const i = ((cy + dy) * pw + (cx + dx)) * 4
        rs.push(data[i])
        gs.push(data[i + 1])
        bs.push(data[i + 2])
      }
    }
    const med = (arr: number[]) => {
      arr.sort((a, b) => a - b)
      return arr[Math.floor(arr.length / 2)]
    }
    return [med(rs), med(gs), med(bs)]
  }

  const tl = cornerMedian(2, 2)
  const tr = cornerMedian(pw - 8, 2)
  const bl = cornerMedian(2, ph - 8)
  const br = cornerMedian(pw - 8, ph - 8)

  const rowCounts = new Int32Array(ph)
  const colCounts = new Int32Array(pw)
  let fgPixels = 0

  for (let y = 0; y < ph; y += 1) {
    const ty = y / Math.max(1, ph - 1)
    for (let x = 0; x < pw; x += 1) {
      const tx = x / Math.max(1, pw - 1)
      const bgR = (1 - ty) * ((1 - tx) * tl[0] + tx * tr[0]) + ty * ((1 - tx) * bl[0] + tx * br[0])
      const bgG = (1 - ty) * ((1 - tx) * tl[1] + tx * tr[1]) + ty * ((1 - tx) * bl[1] + tx * br[1])
      const bgB = (1 - ty) * ((1 - tx) * tl[2] + tx * tr[2]) + ty * ((1 - tx) * bl[2] + tx * br[2])
      const i = (y * pw + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const dist = Math.abs(r - bgR) + Math.abs(g - bgG) + Math.abs(b - bgB)
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      if (dist > 68 || sat > 36) {
        rowCounts[y] += 1
        colCounts[x] += 1
        fgPixels += 1
      }
    }
  }

  const fgRatio = fgPixels / (pw * ph)
  if (fgRatio < 0.08 || fgRatio > 0.9) {
    return { sx: 0, sy: 0, sw: sourceW, sh: sourceH }
  }

  const rowThresh = pw * 0.28
  const colThresh = ph * 0.3
  let y0 = 0
  let y1 = ph - 1
  let x0 = 0
  let x1 = pw - 1
  while (y0 < ph && rowCounts[y0] < rowThresh) y0 += 1
  while (y1 > y0 && rowCounts[y1] < rowThresh) y1 -= 1
  while (x0 < pw && colCounts[x0] < colThresh) x0 += 1
  while (x1 > x0 && colCounts[x1] < colThresh) x1 -= 1

  // Petite marge (2 %) pour garder les bords de la carte sans reprendre la table.
  const padX = Math.max(1, Math.round((x1 - x0) * 0.02))
  const padY = Math.max(1, Math.round((y1 - y0) * 0.02))
  x0 = Math.max(0, x0 - padX)
  y0 = Math.max(0, y0 - padY)
  x1 = Math.min(pw - 1, x1 + padX)
  y1 = Math.min(ph - 1, y1 + padY)

  const bw = (x1 - x0 + 1) / pw
  const bh = (y1 - y0 + 1) / ph
  if (bw < 0.22 || bh < 0.22 || (bw > 0.94 && bh > 0.94)) {
    return { sx: 0, sy: 0, sw: sourceW, sh: sourceH }
  }

  const sx = Math.round((x0 / pw) * sourceW)
  const sy = Math.round((y0 / ph) * sourceH)
  const sw = Math.max(32, Math.min(sourceW - sx, Math.round(bw * sourceW)))
  const sh = Math.max(32, Math.min(sourceH - sy, Math.round(bh * sourceH)))
  return { sx, sy, sw, sh }
}

function extractCardCanvas(image: ImageSource): HTMLCanvasElement {
  const bounds = detectCardBounds(image)
  const canvas = document.createElement('canvas')
  const targetW = Math.min(1000, Math.max(600, bounds.sw))
  const scale = targetW / Math.max(1, bounds.sw)
  canvas.width = Math.max(240, Math.round(bounds.sw * scale))
  canvas.height = Math.max(320, Math.round(bounds.sh * scale))
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Canvas indisponible.')
  context.imageSmoothingEnabled = true
  context.drawImage(
    image,
    bounds.sx,
    bounds.sy,
    bounds.sw,
    bounds.sh,
    0,
    0,
    canvas.width,
    canvas.height,
  )
  return canvas
}

function makeCrop(
  image: ImageSource,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  mode: 'raw' | 'inv' | 'contrast' | 'invcontrast' | 'maxrgb' | 'soft' | 'softinv' = 'raw',
  scaleFactor = 2.5,
): HTMLCanvasElement {
  const { width: sourceW, height: sourceH } = sourceSize(image)
  const sx = Math.round(sourceW * rx)
  const sy = Math.round(sourceH * ry)
  const sw = Math.max(16, Math.round(sourceW * rw))
  const sh = Math.max(16, Math.round(sourceH * rh))

  let outW = Math.max(360, Math.min(1200, Math.round(sw * scaleFactor)))
  let outH = Math.max(64, Math.round((outW * sh) / sw))
  const maxPixels = 420_000
  if (outW * outH > maxPixels) {
    const shrink = Math.sqrt(maxPixels / (outW * outH))
    outW = Math.max(120, Math.round(outW * shrink))
    outH = Math.max(64, Math.round(outH * shrink))
  }
  const pad = mode === 'soft' || mode === 'softinv' ? 18 : 0
  const canvas = document.createElement('canvas')
  canvas.width = outW + pad * 2
  canvas.height = outH + pad * 2
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('Canvas indisponible.')
  if (pad > 0) {
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  context.imageSmoothingEnabled = true
  context.imageSmoothingQuality = 'high'
  context.drawImage(image, sx, sy, sw, sh, pad, pad, outW, outH)

  if (mode === 'raw') return canvas

  const pixels = context.getImageData(pad, pad, outW, outH)
  const data = pixels.data
  let mn = 255
  let mx = 0
  const gray = new Uint8Array(outW * outH)
  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    // max(R,G,B) rend le texte noir très net sur fond rouge/violet/bleu (cartes Feu/Psy/Eau).
    const g =
      mode === 'maxrgb' || mode === 'soft'
        ? Math.max(data[i], data[i + 1], data[i + 2])
        : Math.round(0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2])
    gray[p] = g
    if (g < mn) mn = g
    if (g > mx) mx = g
  }

  if (mode === 'soft' || mode === 'softinv') {
    // Normalisation locale par image intégrale : supprime les reflets brillants, pochettes et fonds
    // colorés en ramenant le fond à blanc pur (255) et les lettres à noir net (0).
    const stride = outW + 1
    const ii = new Float64Array(stride * (outH + 1))
    for (let y = 1; y <= outH; y += 1) {
      let rowSum = 0
      const rowOff = y * stride
      const prevOff = (y - 1) * stride
      const gOff = (y - 1) * outW
      for (let x = 1; x <= outW; x += 1) {
        rowSum += gray[gOff + x - 1]
        ii[rowOff + x] = ii[prevOff + x] + rowSum
      }
    }
    const rad = Math.max(10, Math.min(48, Math.round(outH * 0.35)))
    for (let y = 0; y < outH; y += 1) {
      const y0 = Math.max(0, y - rad)
      const y1 = Math.min(outH - 1, y + rad)
      const r0 = y0 * stride
      const r1 = (y1 + 1) * stride
      for (let x = 0; x < outW; x += 1) {
        const x0 = Math.max(0, x - rad)
        const x1 = Math.min(outW - 1, x + rad)
        const cnt = (x1 - x0 + 1) * (y1 - y0 + 1)
        const mean = (ii[r1 + x1 + 1] - ii[r0 + x1 + 1] - ii[r1 + x0] + ii[r0 + x0]) / cnt
        const p = y * outW + x
        let ratio: number
        if (mode === 'soft') {
          ratio = gray[p] / Math.max(20, mean)
        } else {
          // Texte clair sur fond sombre : inverse la luminance avant le rapport local.
          ratio = (255 - gray[p]) / Math.max(20, 255 - mean)
        }
        const v = Math.max(0, Math.min(255, Math.round(((ratio - 0.55) / 0.4) * 255)))
        const i = p * 4
        data[i] = v
        data[i + 1] = v
        data[i + 2] = v
      }
    }
    context.putImageData(pixels, pad, pad)
    return canvas
  }

  const span = Math.max(1, mx - mn)

  for (let i = 0, p = 0; i < data.length; i += 4, p += 1) {
    let v = gray[p]
    if (mode === 'inv') {
      v = 255 - v
    } else if (mode === 'contrast' || mode === 'maxrgb') {
      v = Math.round(((v - mn) / span) * 255)
    } else if (mode === 'invcontrast') {
      v = 255 - Math.round(((v - mn) / span) * 255)
    }
    data[i] = v
    data[i + 1] = v
    data[i + 2] = v
  }
  context.putImageData(pixels, pad, pad)
  return canvas
}

/** Empreinte RGB centrée et normalisée d’une zone (insensible à l’éclairage global). */
function regionDescriptor(
  source: ImageSource,
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  w: number,
  h: number,
): Float32Array {
  const { width: iw, height: ih } = sourceSize(source)
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const context = canvas.getContext('2d', { willReadFrequently: true })
  const vec = new Float32Array(w * h * 3)
  if (!context) return vec
  context.drawImage(source, iw * rx, ih * ry, iw * rw, ih * rh, 0, 0, w, h)
  const { data } = context.getImageData(0, 0, w, h)
  const n = w * h
  let meanR = 0
  let meanG = 0
  let meanB = 0
  for (let i = 0; i < data.length; i += 4) {
    meanR += data[i]
    meanG += data[i + 1]
    meanB += data[i + 2]
  }
  meanR /= n
  meanG /= n
  meanB /= n
  let norm = 0
  for (let i = 0, j = 0; i < data.length; i += 4, j += 3) {
    const r = data[i] - meanR
    const g = data[i + 1] - meanG
    const b = data[i + 2] - meanB
    vec[j] = r
    vec[j + 1] = g
    vec[j + 2] = b
    norm += r * r + g * g + b * b
  }
  norm = Math.sqrt(norm) || 1
  for (let i = 0; i < vec.length; i += 1) vec[i] /= norm
  return vec
}

export function computeVisualSignature(
  source: ImageSource,
  withShifts = false,
): VisualSignature {
  const full = regionDescriptor(source, 0.04, 0.04, 0.92, 0.92, 12, 16)
  const art = regionDescriptor(source, 0.11, 0.12, 0.78, 0.35, 10, 8)
  if (!withShifts) return { full, art }

  const fullShifts = [
    full,
    regionDescriptor(source, 0.01, 0.04, 0.92, 0.92, 12, 16),
    regionDescriptor(source, 0.07, 0.04, 0.92, 0.92, 12, 16),
    regionDescriptor(source, 0.04, 0.01, 0.92, 0.92, 12, 16),
    regionDescriptor(source, 0.04, 0.07, 0.92, 0.92, 12, 16),
    regionDescriptor(source, 0.08, 0.08, 0.84, 0.84, 12, 16),
  ]
  const artShifts = [
    art,
    regionDescriptor(source, 0.07, 0.12, 0.78, 0.35, 10, 8),
    regionDescriptor(source, 0.15, 0.12, 0.78, 0.35, 10, 8),
    regionDescriptor(source, 0.11, 0.08, 0.78, 0.35, 10, 8),
    regionDescriptor(source, 0.11, 0.16, 0.78, 0.35, 10, 8),
    regionDescriptor(source, 0.14, 0.14, 0.72, 0.32, 10, 8),
  ]
  return { full, art, fullShifts, artShifts }
}

function dotSim(a: Float32Array, b: Float32Array): number {
  let sum = 0
  for (let i = 0; i < a.length; i += 1) sum += a[i] * b[i]
  return sum
}

function compareSignatures(query: VisualSignature, target: VisualSignature): number {
  const fullList = query.fullShifts ?? [query.full]
  const artList = query.artShifts ?? [query.art]
  let bestFull = -1
  for (const v of fullList) {
    const s = dotSim(v, target.full)
    if (s > bestFull) bestFull = s
  }
  let bestArt = -1
  for (const v of artList) {
    const s = dotSim(v, target.art)
    if (s > bestArt) bestArt = s
  }
  // Full Art / Illustration Rare : `bestFull` domine ; Reverse Holo classique : `bestArt` sauve la mise.
  return Math.max(bestFull, 0.45 * bestFull + 0.55 * bestArt, bestArt * 0.95)
}

async function fetchImageSignature(url: string): Promise<VisualSignature | null> {
  if (!url) return null
  if (imageSignatureCache.has(url)) return imageSignatureCache.get(url) ?? null

  const signature = await new Promise<VisualSignature | null>((resolve) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    const timer = window.setTimeout(() => resolve(null), 3500)
    img.onload = () => {
      window.clearTimeout(timer)
      try {
        resolve(computeVisualSignature(img))
      } catch {
        resolve(null)
      }
    }
    img.onerror = () => {
      window.clearTimeout(timer)
      resolve(null)
    }
    img.src = url
  })

  imageSignatureCache.set(url, signature)
  return signature
}

interface NumberHit {
  number: string
  total: string | null
  trusted: boolean
}

function cleanOcrNumber(raw: string): string {
  if (/[A-Za-z]/.test(raw)) {
    return raw.replace(/[^\dA-Za-z]/g, '')
  }
  return raw
    .replace(/[Oo]/g, '0')
    .replace(/[Il|]/g, '1')
    .replace(/[Ss]/g, '5')
    .replace(/[Bb]/g, '8')
    .replace(/[^\d]/g, '')
}

function normalizeCardNumber(raw: string): string {
  const cleaned = cleanOcrNumber(raw).toUpperCase()
  if (!cleaned) return ''
  if (/^\d+$/.test(cleaned)) return String(Number.parseInt(cleaned, 10))
  const gallery = cleaned.match(/^([A-Z]{1,4})0*(\d{1,3})$/)
  if (gallery) {
    const digits = gallery[2]
    return `${gallery[1]}${digits.padStart(Math.max(2, digits.length), '0')}`
  }
  return cleaned
}

export function numberLookupKeys(number: string): string[] {
  const base = normalizeCardNumber(number)
  if (!base) return []
  const keys = new Set<string>([base])
  const gallery = base.match(/^([A-Z]+)(\d+)$/)
  if (gallery) {
    const n = String(Number.parseInt(gallery[2], 10))
    keys.add(`${gallery[1]}${n}`)
    keys.add(`${gallery[1]}${n.padStart(2, '0')}`)
    keys.add(`${gallery[1]}${n.padStart(3, '0')}`)
  }
  return [...keys]
}

export function extractNumberHits(text: string, printedTotals: Set<string>): NumberHit[] {
  const hits: NumberHit[] = []
  const seen = new Set<string>()

  function push(numberRaw: string, totalRaw: string | null, trusted: boolean) {
    const normalized = normalizeCardNumber(numberRaw)
    if (!normalized) return
    if (
      !/^\d{1,3}$/.test(normalized) &&
      !/^[A-Z]{1,4}\d{1,3}$/.test(normalized) &&
      !/^[A-Z]$/.test(normalized)
    ) {
      return
    }
    const totalNorm = totalRaw ? normalizeCardNumber(totalRaw) : null
    // Un total à 0 ou à un chiffre (« 7/0 ») est une erreur de lecture, pas un vrai total.
    let totalDigits =
      totalNorm && /^\d+$/.test(totalNorm) && Number(totalNorm) >= 10 ? totalNorm : null
    // « 285/12 » : un numéro plus de deux fois au-dessus du total est un « 115/122 » mal lu.
    if (totalDigits && /^\d+$/.test(normalized) && Number(normalized) > Number(totalDigits) * 2 + 20) {
      totalDigits = null
      trusted = false
    }
    if (seen.has(normalized)) return
    if (!totalNorm && printedTotals.has(normalized)) return
    if (/^\d+$/.test(normalized)) {
      const value = Number(normalized)
      if (value < 1 || value > 500) return
    }
    seen.add(normalized)
    hits.push({
      number: normalized,
      total: totalDigits,
      trusted:
        trusted ||
        /^[A-Z]{2,}\d+$/.test(normalized) ||
        Boolean(totalDigits && (printedTotals.has(totalDigits) || Number(totalDigits) >= 60)),
    })
  }

  // Galerie : GG03/GG70, TG11/TG30
  for (const match of text.matchAll(
    /\b((?:TG|GG|SV|SM|XY|BW)[-\s]?\d{1,3})\s*[/|Il\\]\s*((?:TG|GG|SV|SM|XY|BW)[-\s]?\d{1,3}|\d{2,3})\b/gi,
  )) {
    push(match[1].replace(/[-\s]/g, ''), match[2].replace(/[-\s]/g, ''), true)
  }

  // Formats usuels : 199/165, 107/094, 29/110
  // Le total peut être coupé par un espace parasite (« 100/1 08 »).
  // « 3/230 PV » n'est pas un numéro : le nombre suivi de PV/HP, ce sont les points de vie.
  for (const match of text.matchAll(
    /\b(\d{1,3})\s*[/|Il\\]\s*(\d(?: ?\d){1,2})\b(?!\s*(?:pv|hp)\b)/gi,
  )) {
    const total = match[2].replace(/ /g, '')
    // Numéro de confiance seulement si le total est plausible (au moins 10).
    push(match[1], total, Number(total) >= 10)
  }

  // « No. 150 », « N°150 »
  for (const match of text.matchAll(/(?:n[o°.]|no\.?|n°)\s*(\d{1,3})\b/gi)) {
    push(match[1], null, false)
  }

  // Codes type TG01, GG12, SV001, SWSH162
  for (const match of text.matchAll(/\b((?:TG|GG|SV|SM|XY|BW|SWSH)[-\s]?\d{1,3})\b/gi)) {
    push(match[1].replace(/[-\s]/g, ''), null, true)
  }

  // Si on a 199/165, ignore 9/165 ou 99/165 (suffixes OCR trompeurs).
  const strong = hits.filter((hit) => hit.trusted && hit.total && /^\d+$/.test(hit.number))
  if (strong.length > 0) {
    return hits.filter((hit) => {
      if (!hit.total || !/^\d+$/.test(hit.number)) return true
      return !strong.some(
        (other) =>
          other.number !== hit.number &&
          other.total === hit.total &&
          other.number.endsWith(hit.number) &&
          other.number.length > hit.number.length,
      )
    })
  }

  return hits
}

function speciesKey(name: string): string {
  return foldName(name)
    .replace(/\bex\b/g, '')
    .replace(/\bgx\b/g, '')
    .replace(/\bvmax\b/g, '')
    .replace(/\bvstar\b/g, '')
    .replace(/\bv-?union\b/g, '')
    .replace(/\bv\b/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function hasWord(haystack: string, phrase: string): boolean {
  const word = foldName(phrase).trim()
  if (word.length < 3) return false
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '[^a-z0-9]+')
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(haystack)
}

function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  const m = a.length
  const n = b.length
  if (Math.abs(m - n) > 2) return 3
  const prev = new Int32Array(n + 1)
  const curr = new Int32Array(n + 1)
  for (let j = 0; j <= n; j += 1) prev[j] = j
  for (let i = 1; i <= m; i += 1) {
    curr[0] = i
    let rowMin = i
    for (let j = 1; j <= n; j += 1) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      const v = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost)
      curr[j] = v
      if (v < rowMin) rowMin = v
    }
    if (rowMin > 2) return 3
    prev.set(curr)
  }
  return prev[n]
}

interface NameHit {
  species: string
  label: string
  /** 2 = exact en haut, 1 = ailleurs ou flou. */
  priority: number
  fuzzy?: boolean
}

// FRENCH_NAMES ne contient que les noms qui changent en français : Mewtwo, Pikachu, Mew,
// Lugia, Rayquaza… (même nom dans les deux langues) y manquaient, et le scan ne les lisait jamais.
const KNOWN_ENGLISH = new Set(Object.values(FRENCH_NAMES).map((name) => foldName(name)))
const SAME_NAME_SPECIES = ALL_ENGLISH_SPECIES.filter(
  (name) => !KNOWN_ENGLISH.has(foldName(name)) && !(foldName(name) in FRENCH_NAMES),
).map((name) => [name, name] as [string, string])

const SPECIES_CATALOG = [...Object.entries(FRENCH_NAMES), ...SAME_NAME_SPECIES]
  .map(([french, english]) => ({
    french: foldName(french),
    frenchCompact: foldName(french).replace(/[^a-z0-9]+/g, ''),
    english: foldName(english),
    englishCompact: foldName(english).replace(/[^a-z0-9]+/g, ''),
    label: french,
  }))
  .sort((a, b) => b.frenchCompact.length - a.frenchCompact.length)

const FRENCH_TO_ENGLISH = new Map<string, string>()
const ENGLISH_TO_FRENCH_KEYS = new Map<string, string[]>()
for (const entry of SPECIES_CATALOG) {
  if (entry.frenchCompact && !FRENCH_TO_ENGLISH.has(entry.frenchCompact)) {
    FRENCH_TO_ENGLISH.set(entry.frenchCompact, entry.englishCompact)
  }
  if (entry.englishCompact && entry.frenchCompact) {
    const list = ENGLISH_TO_FRENCH_KEYS.get(entry.englishCompact) ?? []
    if (!list.includes(entry.frenchCompact)) list.push(entry.frenchCompact)
    ENGLISH_TO_FRENCH_KEYS.set(entry.englishCompact, list)
  }
}

const englishSpeciesCache = new Map<string, string>()
const targetCompactCache = new Map<string, string>()

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, 0))
}

/**
 * Cherche les noms de Pokémon (FR et EN) avec tolérance aux erreurs OCR :
 * - lettre parasite collée (`JMaganon`, `Dracaufeu@y`)
 * - espace parasite (`M aganon`, `Dracauf eu`)
 * - 1 à 2 fautes de lecture (`Maganor`, `Dracaulcu`, `ewtwo`)
 */
export function findSpeciesInText(topText: string, extraText = ''): NameHit[] {
  const hits: NameHit[] = []
  // « Méga-Évolution », « Évolution de… » mal lus (« Evolitions ») ne doivent pas donner Évoli.
  const dropEvolution = (text: string) => text.replace(/\b[e]vol[a-z]{3,}/gi, ' ')
  const seen = new Set<string>()

  // Retire « Évolution de : X » du texte principal pour ne pas confondre Magmar et Maganon.
  const cleanedTop = dropEvolution(
    foldName(topText).replace(/(?:evolution|evolves)\s*(?:de|from)\s*[:.]?\s*[a-z0-9 -]{2,18}/gi, ' '),
  )
  const passList: { text: string; priority: number }[] = [
    { text: cleanedTop, priority: 2 },
    { text: dropEvolution(foldName(extraText)), priority: 1 },
  ]

  for (const pass of passList) {
    if (!pass.text.trim()) continue
    // Nom collé ou coupé par l'OCR (« MDracaufeu », « Dracauf eu ») : on cherche dans un mot,
    // ou dans deux mots voisins à condition que le nom commence au début du premier.
    // Avant, tout le texte était collé : « …e vo li… » au milieu d'une attaque donnait Évoli.
    const words = pass.text.split(/[^a-z0-9]+/).filter(Boolean)
    const inWords = (name: string) =>
      words.some(
        (word, i) =>
          word.includes(name) ||
          (i + 1 < words.length &&
            name.length > word.length &&
            (word + words[i + 1]).startsWith(name)),
      )
    const tokens = pass.text
      .split(/[^a-z0-9]+/)
      .filter((t) => t.length >= 4)

    // 1. Correspondance exacte (mot entier ou collé/espacé pour les noms >= 5 lettres)
    for (const candidate of SPECIES_CATALOG) {
      const key = candidate.englishCompact
      if (seen.has(key)) continue

      let matched = ''
      if (candidate.french.length >= 3 && hasWord(pass.text, candidate.french)) {
        matched = candidate.label
      } else if (candidate.english.length >= 3 && hasWord(pass.text, candidate.english)) {
        matched = candidate.label
      } else if (candidate.frenchCompact.length >= 5 && inWords(candidate.frenchCompact)) {
        matched = candidate.label
      } else if (candidate.englishCompact.length >= 5 && inWords(candidate.englishCompact)) {
        matched = candidate.label
      }

      if (!matched) continue
      const blocked = [...seen].some((id) => id.includes(key) || key.includes(id))
      if (blocked && key.length <= 4) continue
      seen.add(key)
      hits.push({ species: candidate.english, label: matched, priority: pass.priority })
    }

    // 2. Correspondance floue STRICTE uniquement sur les noms longs (>= 7 lettres, 1 seule faute,
    //    et 1re lettre identique) — évite les faux positifs absurdes (« ental » → Mentali, « allow » → Nirondelle).
    if (pass.priority === 2 && hits.length === 0) {
      const rawTokens = pass.text.split(/[^a-z0-9]+/).filter(Boolean)
      const fuzzyTokens = new Set<string>(tokens)
      for (let i = 0; i < rawTokens.length - 1; i += 1) {
        const joined = rawTokens[i] + rawTokens[i + 1]
        if (joined.length >= 7 && joined.length <= 16) fuzzyTokens.add(joined)
      }

      let bestFuzzy: { candidate: (typeof SPECIES_CATALOG)[number]; dist: number } | null = null
      for (const token of fuzzyTokens) {
        if (token.length < 7) continue
        if (
          /^(pokemon|niveau|basic|stage|evolution|evolves|faiblesse|resistance|retraite|talent|ability|trainer|dresseur|energie|energy|illus|placez|cartes|recompense)$/.test(
            token,
          )
        ) {
          continue
        }
        for (const candidate of SPECIES_CATALOG) {
          for (const targetWord of [candidate.frenchCompact, candidate.englishCompact]) {
            if (targetWord.length < 7) continue
            if (token[0] !== targetWord[0]) continue
            const dist = levenshtein(token, targetWord)
            if (dist === 1) {
              if (!bestFuzzy || targetWord.length > bestFuzzy.candidate.frenchCompact.length) {
                bestFuzzy = { candidate, dist }
              }
            }
          }
        }
      }
      // Nom à moitié lu sur une full art (« Fifloriza » → Florizarre) : un mot qui contient
      // les 7 premières lettres d'un nom long suffit pour le proposer (le visuel départagera).
      if (!bestFuzzy) {
        for (const token of fuzzyTokens) {
          for (const candidate of SPECIES_CATALOG) {
            for (const targetWord of [candidate.frenchCompact, candidate.englishCompact]) {
              if (targetWord.length < 8) continue
              if (!token.includes(targetWord.slice(0, 7))) continue
              if (!bestFuzzy || targetWord.length > bestFuzzy.candidate.frenchCompact.length) {
                bestFuzzy = { candidate, dist: 2 }
              }
            }
          }
        }
      }
      if (bestFuzzy && !seen.has(bestFuzzy.candidate.englishCompact)) {
        seen.add(bestFuzzy.candidate.englishCompact)
        hits.push({
          species: bestFuzzy.candidate.english,
          label: bestFuzzy.candidate.label,
          priority: 1,
          fuzzy: true,
        })
      }
    }
  }

  return hits.sort((a, b) => b.priority - a.priority)
}

function targetCompactKey(name: string): string {
  const cached = targetCompactCache.get(name)
  if (cached !== undefined) return cached
  const val = speciesKey(name).replace(/[^a-z0-9]+/g, '')
  targetCompactCache.set(name, val)
  return val
}

function englishSpeciesKey(name: string): string {
  const cached = englishSpeciesCache.get(name)
  if (cached !== undefined) return cached

  const fromMain = mainSpecies(name)
  if (fromMain) {
    const val = foldName(fromMain).replace(/[^a-z0-9]+/g, '')
    englishSpeciesCache.set(name, val)
    return val
  }

  const key = targetCompactKey(name)
  const direct = FRENCH_TO_ENGLISH.get(key)
  if (direct) {
    englishSpeciesCache.set(name, direct)
    return direct
  }

  // Préfixe français pour les variantes (ex. « dracaufeuex » → « charizard »)
  for (const entry of SPECIES_CATALOG) {
    if (entry.frenchCompact.length >= 4 && key.startsWith(entry.frenchCompact)) {
      englishSpeciesCache.set(name, entry.englishCompact)
      return entry.englishCompact
    }
  }
  englishSpeciesCache.set(name, key)
  return key
}

function speciesMatchesTarget(species: NameHit, target: ScanTarget): boolean {
  const hitEnglish = foldName(species.species).replace(/[^a-z0-9]+/g, '')
  const hitFrench = foldName(species.label).replace(/[^a-z0-9]+/g, '')
  if (englishSpeciesKey(target.name) === hitEnglish) return true

  const targetKey = targetCompactKey(target.name)
  if (!targetKey) return false
  if (targetKey === hitEnglish || targetKey === hitFrench) return true

  const frenchKeys = ENGLISH_TO_FRENCH_KEYS.get(hitEnglish)
  if (frenchKeys) {
    for (const frenchKey of frenchKeys) {
      if (targetKey === frenchKey) return true
      if (
        Math.min(targetKey.length, frenchKey.length) >= 4 &&
        (targetKey.includes(frenchKey) || frenchKey.includes(targetKey))
      ) {
        return true
      }
    }
  }
  return false
}

function setHintBoost(ocrText: string, target: ScanTarget): number {
  const folded = foldName(ocrText)
  const label = foldName(target.setLabel)
  let score = 0
  if (label && hasWord(folded, label.split('·')[0]?.trim() ?? '')) score += 12
  if (target.setId.includes('sv03.5') || target.setId.includes('sv3pt5')) {
    if (/\b151\b/.test(folded) || /pokemon 151|pok.?mon 151/.test(folded)) score += 14
  }
  if (/30e|30th|anniversaire|celebration/.test(folded)) {
    if (/30e|30th|anniversaire|celebration/.test(label)) score += 10
  }
  if (target.collectionCard) score += 4
  if (/^[A-Z]{2,}\d+$/i.test(target.number)) score += 4
  return score
}

const VARIANT_TAG_RE = /\b(vmax|vstar|v-union|vunion|gx|ex|v)\b/i

/** Méga-évolution lue : tampon « MÉGA » ou « M » collé au nom (« MDracaufeu », « M Florizarre »). */
function megaRead(ocrText: string): boolean {
  return /\bmega\b/.test(foldName(ocrText)) || /M ?[A-Z][a-zé]{5,}/.test(ocrText)
}

function variantHintBoost(ocrText: string, target: ScanTarget): number {
  const foldedOcr = foldName(ocrText)
  const foldedName = foldName(target.name)
  const isMega = /^m[ -]|\bmega\b/.test(foldedName)
  if (megaRead(ocrText)) return isMega ? 40 : 0
  const targetVar = foldedName.match(VARIANT_TAG_RE)?.[1]?.replace('-', '') ?? ''
  const ocrHasTag = VARIANT_TAG_RE.test(foldedOcr)
  if (targetVar) {
    if (new RegExp(`\\b${targetVar}\\b`, 'i').test(foldedOcr)) return 10
    return 0
  }
  // Carte classique (sans ex / V / GX) : léger avantage si aucun de ces suffixes n’a été lu.
  return ocrHasTag ? 0 : 10
}

function targetsForNumber(byNumber: Map<string, ScanTarget[]>, number: string): ScanTarget[] {
  const found: ScanTarget[] = []
  const seen = new Set<string>()
  for (const key of numberLookupKeys(number)) {
    for (const target of byNumber.get(key) ?? []) {
      if (seen.has(target.id)) continue
      seen.add(target.id)
      found.push(target)
    }
  }
  return found
}

function speciesDedupeKey(target: ScanTarget): string {
  return `${target.setId}:${target.number}:${englishSpeciesKey(target.name) || foldName(target.name).replace(/[^a-z0-9]+/g, '')}`
}

/**
 * Classe une liste de cartes candidates par ressemblance visuelle avec la photo scannée.
 * Utilisé automatiquement après l’OCR ET lors d’une recherche manuelle !
 */
export async function rankTargetsVisually(
  candidates: ScanTarget[],
  signature: VisualSignature | null,
  baseMatches?: Map<string, ScanMatch>,
  maxInspect = 160,
): Promise<ScanMatch[]> {
  if (!signature || candidates.length === 0) {
    return candidates.slice(0, 12).map((target) => {
      const existing = baseMatches?.get(target.id)
      return (
        existing ?? {
          target,
          number: target.number,
          score: 75,
          why: 'Correspondance texte',
        }
      )
    })
  }

  // Priorité : cartes de la collection, puis les plus cotées / avec image.
  const ordered = [...candidates]
    .filter((target) => Boolean(target.imageSmall))
    .sort((a, b) => {
      const aBase = baseMatches?.get(a.id)?.score ?? 0
      const bBase = baseMatches?.get(b.id)?.score ?? 0
      if (bBase !== aBase) return bBase - aBase
      if (Boolean(a.collectionCard) !== Boolean(b.collectionCard)) return a.collectionCard ? -1 : 1
      const aVal = a.hunt?.psa10Usd ?? a.hunt?.rawUsd ?? 0
      const bVal = b.hunt?.psa10Usd ?? b.hunt?.rawUsd ?? 0
      return bVal - aVal
    })
    .slice(0, maxInspect)

  const scored: ScanMatch[] = []
  const batchSize = 12
  for (let i = 0; i < ordered.length; i += batchSize) {
    const batch = ordered.slice(i, i + batchSize)
    await Promise.all(
      batch.map(async (target) => {
        const existing = baseMatches?.get(target.id)
        // Image de référence introuvable : on essaie l'image de secours avant d'abandonner.
        const targetSig =
          (await fetchImageSignature(target.imageSmall)) ??
          (target.imageFallback ? await fetchImageSignature(target.imageFallback) : null)
        const sim = targetSig ? compareSignatures(signature, targetSig) : -0.5
        // Pas d'image à comparer : ressemblance inconnue (et non « 0 % », qui la faisait écarter).
        const visualPct = targetSig ? Math.max(0, Math.min(99, Math.round(sim * 100))) : undefined
        // Le visuel pèse lourd : un numéro mal lu ne doit pas l'emporter sur une image presque identique.
        const visualBoost = sim > 0 ? sim * 150 : 0
        const baseScore = existing?.score ?? 68
        const whyParts = [
          existing?.why ?? '',
          sim >= 0.12 ? `Visuel ${visualPct} %` : '',
        ].filter(Boolean)
        scored.push({
          target,
          number: target.number,
          score: baseScore + visualBoost,
          why: whyParts.join(' · ') || 'Comparaison visuelle',
          visualPct,
        })
      }),
    )
    await yieldToBrowser()
    // Rapidité : une carte quasi identique est trouvée, inutile de comparer tout le reste.
    if (scored.some((m) => (m.visualPct ?? 0) >= 62)) break
  }

  return scored.sort(
    (a, b) =>
      b.score - a.score ||
      (b.visualPct ?? 0) - (a.visualPct ?? 0) ||
      (a.target.collectionCard ? 0 : 1) - (b.target.collectionCard ? 0 : 1),
  )
}

export function scoreMatches(
  targets: ScanTarget[],
  numberHits: NumberHit[],
  speciesHits: NameHit[],
  ocrText: string,
  minScore = 70,
): { matches: ScanMatch[]; visualPool: ScanTarget[] } {
  const byNumber = new Map<string, ScanTarget[]>()
  for (const target of targets) {
    for (const key of numberLookupKeys(target.number)) {
      const list = byNumber.get(key) ?? []
      list.push(target)
      byNumber.set(key, list)
    }
  }

  const best = new Map<string, ScanMatch>()
  const poolMap = new Map<string, ScanTarget>()

  function keep(match: ScanMatch) {
    const current = best.get(match.target.id)
    if (!current || match.score > current.score) best.set(match.target.id, match)
    poolMap.set(match.target.id, match.target)
  }

  for (const hit of numberHits) {
    let candidates = targetsForNumber(byNumber, hit.number)
    // Cartes japonaises : le nom japonais n'est pas lisible (lecture en alphabet latin).
    // On les propose si le nom lu concorde, OU si numéro et total imprimé concordent
    // (« 341/190 » est en chiffres latins) : la photo départage ensuite.
    candidates = candidates.filter(
      (target) =>
        target.language !== 'ja' ||
        speciesHits.some((species) => speciesMatchesTarget(species, target)) ||
        Boolean(
          hit.trusted &&
            hit.total &&
            target.printedTotal > 0 &&
            String(target.printedTotal) === hit.total,
        ),
    )
    if (candidates.length === 0) continue

    const namedAll = speciesHits.length
      ? candidates.filter((target) =>
          speciesHits.some((species) => speciesMatchesTarget(species, target)),
        )
      : []

    if (namedAll.length > 0) {
      const namedWithTotal = hit.total
        ? namedAll.filter((target) => target.printedTotal > 0 && String(target.printedTotal) === hit.total)
        : []
      candidates = namedWithTotal.length > 0 ? namedWithTotal : namedAll
    } else {
      if (hit.total) {
        const withTotal = candidates.filter(
          (target) => target.printedTotal > 0 && String(target.printedTotal) === hit.total,
        )
        if (withTotal.length > 0) candidates = withTotal
      }
      if (/^[A-Z]{2,}\d+$/.test(hit.number) && candidates.length <= 10) {
        // Codes GG/TG assez uniques.
      } else if (hit.total && candidates.length <= 12) {
        // Numéro + total connus : le visuel départagera.
      } else if (hit.total && candidates.length > 12) {
        candidates = [...candidates]
          .sort(
            (a, b) =>
              (b.hunt?.psa10Usd ?? b.hunt?.rawUsd ?? 0) - (a.hunt?.psa10Usd ?? a.hunt?.rawUsd ?? 0),
          )
          .slice(0, 10)
      } else if (candidates.length > 6) {
        const collectionOnly = candidates.filter((target) => target.collectionCard)
        if (collectionOnly.length > 0 && collectionOnly.length <= 6) candidates = collectionOnly
        else continue
      }
    }

    for (const target of candidates) {
      const nameHit = speciesHits.find((species) => speciesMatchesTarget(species, target))
      const base = hit.trusted ? 82 : 60
      // Nom ET numéro qui concordent sur la même carte : même sans total lu, c'est presque sûr.
      // (Sinon « Dracaufeu » + « 101 » donnait un autre M-Dracaufeu EX, le n° 12, devant le 101.)
      const nameBoost = nameHit ? (hit.trusted ? 40 : 70) : 0
      const totalBoost =
        hit.total && target.printedTotal > 0 && String(target.printedTotal) === hit.total ? 18 : 0
      const galleryBoost = /^[A-Z]{2,}\d+$/.test(hit.number) ? 10 : 0
      const score =
        base +
        nameBoost +
        totalBoost +
        galleryBoost +
        setHintBoost(ocrText, target) +
        (nameHit ? variantHintBoost(ocrText, target) : 0)
      keep({
        target,
        number: hit.number,
        score,
        why: [
          hit.total ? `Numéro lu : ${hit.number}/${hit.total}` : `Numéro lu : ${hit.number}`,
          nameHit ? `Nom lu : ${nameHit.label}` : '',
        ]
          .filter(Boolean)
          .join(' · '),
      })
    }
  }

  // Nom lu : on garde TOUTES les cartes de cette espèce (ex. les 17 Maganon ou 103 Mewtwo)
  // pour que la comparaison visuelle retrouve la bonne carte exacte !
  if (speciesHits.length > 0) {
    for (const species of speciesHits.slice(0, 2)) {
      const named = targets.filter(
        (target) => target.language !== 'ja' && speciesMatchesTarget(species, target),
      )
      for (const target of named) {
        poolMap.set(target.id, target)
        if (!best.has(target.id)) {
          keep({
            target,
            number: target.number,
            score:
              70 +
              species.priority * 4 +
              setHintBoost(ocrText, target) +
              variantHintBoost(ocrText, target),
            why: `Nom lu : ${species.label}`,
          })
        }
      }
    }
  }

  return {
    matches: [...best.values()].filter((match) => match.score >= minScore),
    visualPool: [...poolMap.values()],
  }
}

interface TitleEntry {
  name: string
  words: string[]
}
const titleIndexCache = new WeakMap<ScanTarget[], { byWord: Map<string, TitleEntry[]> }>()

function titleWords(text: string): string[] {
  return foldName(text)
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4)
}

/** Index des noms qui ne sont pas des Pokémon (dresseurs, stades, objets, énergies…). */
function titleIndex(targets: ScanTarget[]) {
  const cached = titleIndexCache.get(targets)
  if (cached) return cached
  const byWord = new Map<string, TitleEntry[]>()
  const seen = new Set<string>()
  for (const target of targets) {
    const name = target.name
    if (!name || seen.has(name)) continue
    seen.add(name)
    if (mainSpecies(name)) continue
    const words = titleWords(name)
    // Un seul mot court (« Énergie Feu ») : trop courant dans le texte des attaques.
    if (words.length === 0 || (words.length === 1 && words[0]!.length < 6)) continue
    const entry = { name, words }
    for (const w of new Set(words)) {
      const list = byWord.get(w) ?? []
      list.push(entry)
      byWord.set(w, list)
    }
  }
  const index = { byWord }
  titleIndexCache.set(targets, index)
  return index
}

function nearWord(a: string, b: string): boolean {
  if (a === b) return true
  if (a.length < 6 || Math.abs(a.length - b.length) > 1) return false
  // Distance d'édition ≤ 1 (lettre mal lue, en trop ou manquante).
  let i = 0
  let j = 0
  let edits = 0
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i += 1
      j += 1
      continue
    }
    edits += 1
    if (edits > 1) return false
    if (a.length > b.length) i += 1
    else if (b.length > a.length) j += 1
    else {
      i += 1
      j += 1
    }
  }
  return edits + (a.length - i) + (b.length - j) <= 1
}

/**
 * Nom d'une carte Dresseur / Stade / Objet / Énergie spéciale lu dans le haut de la carte :
 * tous ses mots (4 lettres et plus) doivent y être, à une lettre près pour les longs.
 */
export function findTitlesInText(text: string, targets: ScanTarget[]): NameHit[] {
  const { byWord } = titleIndex(targets)
  const toks = titleWords(text)
  const tokSet = new Set(toks)
  const found = new Map<string, NameHit & { n: number }>()
  for (const tok of tokSet) {
    for (const entry of byWord.get(tok) ?? []) {
      if (found.has(entry.name)) continue
      let exact = 0
      const ok = entry.words.every((w) => {
        if (tokSet.has(w)) {
          exact += 1
          return true
        }
        return toks.some((t) => nearWord(w, t))
      })
      if (!ok) continue
      found.set(entry.name, {
        species: entry.name,
        label: entry.name,
        priority: exact === entry.words.length ? 2 : 1,
        fuzzy: exact !== entry.words.length,
        n: entry.words.length,
      })
    }
  }
  return [...found.values()]
    .sort((a, b) => b.n - a.n || b.priority - a.priority)
    .slice(0, 3)
    .map(({ n: _n, ...hit }) => hit)
}

/**
 * Retire les propositions sous 30 % de ressemblance visuelle.
 * Si aucune n'atteint 30 % (full art à reflets, où la bonne carte peut faire 27 %),
 * on garde la liste : sinon le scan n'afficherait plus rien.
 */
export function trimWeakMatches(matches: ScanMatch[]): ScanMatch[] {
  const strong = matches.filter((m) => m.visualPct == null || m.visualPct >= 30)
  if (strong.every((m) => m.visualPct == null)) return matches
  // Nom ET numéro avec total lus sur une carte : c'est elle (ou ses rééditions au même numéro).
  // Les autres versions du même Pokémon, trouvées par le nom seul, ne sont plus proposées.
  const exact = strong.filter((m) => /Numéro lu : \S+\/\d+/.test(m.why) && /Nom lu/.test(m.why))
  if (exact.length > 0) return exact
  // Une carte nettement devant (nom et numéro lus, très ressemblante) : on n'affiche que
  // celles qui la talonnent, pas toutes les versions du même Pokémon.
  const top = strong[0]
  if (top && (top.visualPct ?? 0) >= 50 && /Numéro lu/.test(top.why)) {
    return strong.filter(
      (m) => m === top || m.visualPct == null || (m.visualPct ?? 0) >= (top.visualPct ?? 0) - 12,
    )
  }
  return strong.length > 0 ? strong : matches
}

function finalizeMatches(matches: ScanMatch[]): ScanMatch[] {
  const sorted = [...matches].sort(
    (a, b) =>
      b.score - a.score ||
      (b.visualPct ?? 0) - (a.visualPct ?? 0) ||
      (a.target.collectionCard ? 0 : 1) - (b.target.collectionCard ? 0 : 1) ||
      Number(a.number) - Number(b.number),
  )

  // Une image nettement plus ressemblante passe devant un numéro peut-être mal lu.
  const top = sorted[0]
  const bestVisual = sorted.reduce<ScanMatch | null>(
    (best, m) => ((m.visualPct ?? 0) > (best?.visualPct ?? 0) ? m : best),
    null,
  )
  if (
    top &&
    bestVisual &&
    bestVisual !== top &&
    (bestVisual.visualPct ?? 0) >= 30 &&
    (bestVisual.visualPct ?? 0) >= 2 * (top.visualPct ?? 0)
  ) {
    sorted.splice(sorted.indexOf(bestVisual), 1)
    sorted.unshift(bestVisual)
  }

  const unique: ScanMatch[] = []
  const seen = new Set<string>()
  const seenCollectionCard = new Set<string>()
  for (const match of sorted) {
    const key = speciesDedupeKey(match.target)
    if (seen.has(key)) continue
    const cardKey = `${match.target.number}:${englishSpeciesKey(match.target.name)}`
    if (match.target.collectionCard) {
      seenCollectionCard.add(cardKey)
    } else if (seenCollectionCard.has(cardKey)) {
      continue
    }
    seen.add(key)
    unique.push(match)
  }

  return unique
}

/**
 * Estimation grossière de l’état : blancs sur les bords, contraste au centre.
 * À confirmer toujours par l’utilisateur.
 */
export function guessCondition(image: ImageSource): ConditionGuess {
  const canvas = document.createElement('canvas')
  const size = 220
  canvas.width = size
  canvas.height = size
  const context = canvas.getContext('2d')
  if (!context) {
    return {
      id: 'nm',
      label: 'Near Mint',
      reason: 'Impossible d’analyser la photo. Choisis l’état à la main.',
      confidence: 'faible',
    }
  }
  context.drawImage(image, 0, 0, size, size)
  const { data } = context.getImageData(0, 0, size, size)

  let edgeWhite = 0
  let edgeCount = 0
  let centerBright = 0
  let centerCount = 0
  let contrast = 0

  const border = Math.round(size * 0.08)
  for (let y = 0; y < size; y += 2) {
    for (let x = 0; x < size; x += 2) {
      const i = (y * size + x) * 4
      const r = data[i]
      const g = data[i + 1]
      const b = data[i + 2]
      const bright = (r + g + b) / 3
      const sat = Math.max(r, g, b) - Math.min(r, g, b)
      const onEdge = x < border || y < border || x >= size - border || y >= size - border
      if (onEdge) {
        edgeCount += 1
        if (bright > 185 && sat < 35) edgeWhite += 1
      } else if (x > size * 0.25 && x < size * 0.75 && y > size * 0.25 && y < size * 0.75) {
        centerCount += 1
        centerBright += bright
        contrast += sat
      }
    }
  }

  const whiteRate = edgeCount ? edgeWhite / edgeCount : 0
  const avgBright = centerCount ? centerBright / centerCount : 128
  const avgSat = centerCount ? contrast / centerCount : 40

  let id: LooseConditionId = 'nm'
  let reason = 'La photo semble propre. Confirme l’état : le scan peut se tromper.'

  if (whiteRate > 0.28 || avgSat < 18) {
    id = 'po'
    reason = 'Beaucoup de blancs sur les bords ou peu de contraste. La carte semble abîmée. Confirme.'
  } else if (whiteRate > 0.18 || avgBright < 70) {
    id = 'pl'
    reason = 'Bords usés ou photo sombre. La carte semble jouée. Confirme.'
  } else if (whiteRate > 0.12) {
    id = 'lp'
    reason = 'Un peu de blanc sur les bords. La carte semble Light Played. Confirme.'
  } else if (whiteRate > 0.07) {
    id = 'gd'
    reason = 'Quelques traces sur les bords. La carte semble en bon état. Confirme.'
  } else if (whiteRate > 0.035) {
    id = 'ex'
    reason = 'Petites traces possibles. La carte semble excellente. Confirme.'
  } else if (avgSat > 55 && whiteRate < 0.02) {
    id = 'mint'
    reason = 'Bords propres et couleurs vives. La carte semble neuve. Confirme.'
  }

  const label = LOOSE_CONDITIONS.find((row) => row.id === id)?.label ?? 'Near Mint'
  return {
    id,
    label,
    reason,
    confidence: whiteRate > 0.12 || whiteRate < 0.02 ? 'moyenne' : 'faible',
  }
}

export interface ScanOptions {
  /**
   * Lecture rapide (mode direct turbo) : moins de passes de lecture et moins d'images comparées.
   * Plusieurs images à la suite se complètent ensuite (fuseScans).
   */
  fast?: boolean
}

export async function scanCardPhoto(
  source: Blob | string,
  targets: ScanTarget[],
  onProgress?: (status: string) => void,
  options: ScanOptions = {},
): Promise<ScanResult> {
  const fast = Boolean(options.fast)
  onProgress?.('Recadrage de la carte…')
  await yieldToBrowser()
  const image = await loadScanCanvas(source)
  const previewUrl = image.toDataURL('image/jpeg', 0.85)
  await yieldToBrowser()
  const card = extractCardCanvas(image)
  // Carte toute petite sur la photo : le fond fausse l'estimation de l'état.
  const bounds = detectCardBounds(image)
  const cardShare = (bounds.sw * bounds.sh) / Math.max(1, image.width * image.height)
  const condition: ConditionGuess =
    cardShare < 0.22
      ? {
          id: 'nm',
          label: conditionLabel('nm'),
          reason: 'Carte trop loin pour estimer l’état : rapproche-toi (ou zoome), puis confirme.',
          confidence: 'faible',
        }
      : guessCondition(card)
  const visualSignature = computeVisualSignature(card, true)
  const printedTotals = new Set(
    targets.map((target) => String(target.printedTotal)).filter((value) => value && value !== '0'),
  )

  onProgress?.('Lecture du nom et du numéro…')
  await yieldToBrowser()
  const worker = await getWorker()

  async function ocr(canvas: HTMLCanvasElement, psm: PSM): Promise<string> {
    await worker.setParameters({ tessedit_pageseg_mode: psm })
    const { data } = await worker.recognize(canvas, undefined, { text: true })
    return data.text?.trim() ?? ''
  }

  // 1. Bande du nom en haut : soft (supprime reflets/fonds colorés) + softinv (textes blancs Full Art) + raw
  const topSteps: { build: () => HTMLCanvasElement; psm: PSM }[] = [
    { build: () => makeCrop(card, 0.14, 0.025, 0.68, 0.12, 'soft', 3.0), psm: PSM.SINGLE_BLOCK },
    { build: () => makeCrop(card, 0.22, 0.05, 0.62, 0.11, 'soft', 3.5), psm: PSM.SINGLE_BLOCK },
    { build: () => makeCrop(card, 0.04, 0.015, 0.92, 0.16, 'softinv', 2.4), psm: PSM.SPARSE_TEXT },
    { build: () => makeCrop(card, 0.04, 0.015, 0.92, 0.16, 'raw', 2.0), psm: PSM.SPARSE_TEXT },
  ]
  const topTexts: string[] = []
  for (const step of fast ? [topSteps[0], topSteps[2]] : topSteps) {
    await yieldToBrowser()
    const t = await ocr(step.build(), step.psm)
    if (t) {
      topTexts.push(t)
      // Si un nom exact (non-flou) est déjà lu, inutile de lancer les passes suivantes du haut !
      const quick = findSpeciesInText(topTexts.join('\n'))
      if (quick.some((h) => !h.fuzzy)) break
    }
  }

  // 2. Numéro en bas à GAUCHE (cartes récentes) ET en bas à DROITE (anciennes cartes / XY)
  const bottomSteps: { build: () => HTMLCanvasElement; psm: PSM }[] = [
    { build: () => makeCrop(card, 0.02, 0.87, 0.40, 0.12, 'soft', 3.4), psm: PSM.SPARSE_TEXT },
    { build: () => makeCrop(card, 0.68, 0.89, 0.30, 0.10, 'soft', 4.0), psm: PSM.SPARSE_TEXT },
    { build: () => makeCrop(card, 0.02, 0.87, 0.40, 0.12, 'softinv', 3.4), psm: PSM.SPARSE_TEXT },
    { build: () => makeCrop(card, 0.68, 0.89, 0.30, 0.10, 'softinv', 4.0), psm: PSM.SPARSE_TEXT },
  ]
  const bottomTexts: string[] = []
  for (const step of fast ? bottomSteps.slice(0, 2) : bottomSteps) {
    await yieldToBrowser()
    const t = await ocr(step.build(), step.psm)
    if (t) {
      bottomTexts.push(t)
      const quickNums = extractNumberHits(bottomTexts.join('\n'), printedTotals)
      if (quickNums.some((h) => h.trusted && h.total)) break
    }
  }

  const topText = topTexts.join('\n')
  const extraText = bottomTexts.join('\n')
  let fallbackText = ''

  // 3. Relance large si aucun nom lu (photo mal cadrée ou très brillante), même si un
  //    numéro a été lu : il peut être faux, et le nom est ce qui retrouve la carte.
  if (!fast && findSpeciesInText(topText, extraText).length === 0) {
    onProgress?.('Nouvel essai sur toute la photo…')
    const fallbackSteps = [
      () => makeCrop(card, 0, 0, 1, 0.25, 'soft', 2.4),
      () => makeCrop(card, 0, 0, 1, 0.25, 'softinv', 2.4),
      () => makeCrop(image, 0, 0, 1, 1, 'soft', 1.2),
    ]
    const parts: string[] = []
    for (const build of fallbackSteps) {
      await yieldToBrowser()
      const t = await ocr(build(), PSM.SPARSE_TEXT)
      if (t) parts.push(t)
    }
    fallbackText = parts.join('\n')
  }

  await yieldToBrowser()
  const read = await matchReadings(
    targets,
    { topText, bottomText: extraText, fallbackText },
    visualSignature,
    onProgress,
    fast ? 60 : 160,
  )
  return { ...read, condition, previewUrl, visualSignature }
}

interface Readings {
  /** Texte lu dans la bande du nom (haut de la carte). */
  topText: string
  /** Texte lu en bas (numéro, série). */
  bottomText: string
  /** Relecture de toute la carte quand aucun nom n'a été lu en haut. */
  fallbackText: string
}

/** Du texte lu (une ou plusieurs images) aux cartes proposées. */
/** Texte de carte en français (PV, Faiblesse, Résistance, dégâts…) ? */
export function looksFrench(ocrText: string): boolean {
  const t = ocrText.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const words = [/\bpv\b/, /faiblesse/, /resistance/, /retraite/, /degats/, /\bregle\b/, /evolution de/, /dresseur/, /pokemon de base/, /talent/]
  return words.filter((w) => w.test(t)).length >= 2
}

/**
 * La carte est en français mais le catalogue n'a que la version anglaise de la série :
 * on garde la carte trouvée, marquée française, avec le total lu sur la carte.
 */
export function frenchPrint(matches: ScanMatch[], ocrText: string, numberHits: NumberHit[]): ScanMatch[] {
  const fr = looksFrench(ocrText)
  return matches
    .map((m) => {
      const hit =
        numberHits.find((h) => h.trusted && h.total && h.number === m.target.number) ??
        numberHits.find((h) => h.total && h.number === m.target.number && Number(h.total) >= 10)
      let target = m.target
      if (hit?.total && String(target.printedTotal) !== hit.total) target = { ...target, printedTotal: Number(hit.total) }
      if (fr && target.language !== 'fr' && target.language !== 'ja') {
        target = { ...target, language: 'fr', setLabel: target.setLabel.replace(/· EN$/, '· FR') }
      }
      const bonus = fr ? (m.target.language === 'fr' ? 15 : m.target.language === 'ja' ? -25 : 0) : 0
      return target === m.target && !bonus ? m : { ...m, target, score: m.score + bonus }
    })
    .sort((a, b) => b.score - a.score)
}

async function matchReadings(
  targets: ScanTarget[],
  readings: Readings,
  visualSignature: VisualSignature | null,
  onProgress?: (status: string) => void,
  maxInspect = 160,
): Promise<Omit<ScanResult, 'condition' | 'previewUrl' | 'visualSignature'>> {
  const printedTotals = new Set(
    targets.map((target) => String(target.printedTotal)).filter((value) => value && value !== '0'),
  )
  const { topText: bandText, bottomText: extraText, fallbackText } = readings
  const topText = fallbackText ? `${bandText}\n${fallbackText}` : bandText
  const ocrText = `${topText}\n${extraText}`
  // Le numéro est imprimé en bas : s'il y est lu avec son total, on ignore les chiffres
  // lus ailleurs (PV, dégâts…) qui donnaient des numéros fantômes comme « 3/230 ».
  const bottomHits = extractNumberHits(extraText, printedTotals)
  const numberHits = bottomHits.some((hit) => hit.trusted && hit.total)
    ? bottomHits
    : extractNumberHits(ocrText, printedTotals)
  let speciesHits = findSpeciesInText(topText, extraText)
  // Dresseurs, stades, objets, énergies spéciales : leur nom n'est pas un Pokémon, on le
  // cherche dans le haut de la carte parmi les noms du catalogue.
  const titleHits = findTitlesInText(topText, targets)
  speciesHits = [...speciesHits, ...titleHits]
  const nameFromTop =
    findSpeciesInText(bandText).some((h) => h.priority === 2 && !h.fuzzy) ||
    titleHits.some((h) => h.priority === 2)

  const scored = scoreMatches(targets, numberHits, speciesHits, ocrText)
  const { visualPool } = scored
  let rawMatches = scored.matches

  // Illustrateur lu (« Illus. 5ban Graphics ») : départage les cartes d'un même Pokémon.
  const artists = await loadArtists()
  const readArtists = artistsInText(
    ocrText,
    visualPool.map((t) => targetArtist(t, artists)).filter(Boolean),
  )
  if (readArtists.length > 0) {
    const read = new Set(readArtists)
    rawMatches = rawMatches.map((m) =>
      read.has(targetArtist(m.target, artists))
        ? {
            ...m,
            score: m.score + 22,
            why: `${m.why} · Illus. lu : ${targetArtist(m.target, artists)}`,
          }
        : m,
    )
  }

  let finalMatches: ScanMatch[]
  // 4. Comparaison visuelle dès qu’on a plusieurs candidats (retrouve LA bonne carte même sans numéro !)
  if (visualPool.length > 1) {
    onProgress?.(`Comparaison visuelle (${Math.min(visualPool.length, maxInspect)} cartes)…`)
    const baseMap = new Map(rawMatches.map((m) => [m.target.id, m]))
    const ranked = await rankTargetsVisually(visualPool, visualSignature, baseMap, maxInspect)
    finalMatches = finalizeMatches(ranked)

    // Garde-fou anti-faux-positif : sans numéro ni nom sûr et sans ressemblance, c'était du bruit.
    // Un nom lu en entier n'est jamais effacé : sur une full art dorée, même la bonne carte
    // ressemble peu à la photo (reflets), et c'est le nom qui permet de la retrouver.
    const bestVis = finalMatches[0]?.visualPct ?? 0
    const exactName = speciesHits.some((h) => !h.fuzzy)
    const onlyFuzzyName = numberHits.length === 0 && speciesHits.length > 0 && !exactName
    if (
      (onlyFuzzyName && bestVis < 12) ||
      (numberHits.length === 0 && speciesHits.length === 0 && bestVis < 15)
    ) {
      finalMatches = []
      speciesHits = []
    }
  } else {
    finalMatches = finalizeMatches(rawMatches)
  }

  finalMatches = frenchPrint(finalMatches, ocrText, numberHits)

  return {
    numbers: numberHits.map((hit) => hit.number),
    names: speciesHits.map((hit) => hit.label),
    matches: trimWeakMatches(finalMatches).slice(0, 8),
    reliable: nameFromTop || numberHits.some((h) => h.trusted && Boolean(h.total)),
    ocrText,
    readings,
  }
}

/**
 * Plusieurs images de la même carte, inclinée différemment : le reflet ne cache pas
 * les mêmes endroits. On réunit tout ce qui a été lu (le nom sur l'une, le numéro sur
 * l'autre) et on compare avec l'image la plus nette.
 */
export async function fuseScans(
  targets: ScanTarget[],
  scans: ScanResult[],
  maxInspect = 160,
): Promise<ScanResult> {
  const last = scans[scans.length - 1]
  if (scans.length < 2) return last
  const join = (pick: (r: Readings) => string) =>
    scans.map((s) => pick(s.readings)).filter(Boolean).join('\n')
  const sharpest = scans.reduce((best, s) =>
    (s.matches[0]?.visualPct ?? 0) > (best.matches[0]?.visualPct ?? 0) ? s : best,
  )
  const read = await matchReadings(
    targets,
    {
      topText: join((r) => r.topText),
      bottomText: join((r) => r.bottomText),
      fallbackText: join((r) => r.fallbackText),
    },
    sharpest.visualSignature,
    undefined,
    maxInspect,
  )
  return {
    ...read,
    condition: sharpest.condition,
    previewUrl: sharpest.previewUrl,
    visualSignature: sharpest.visualSignature,
  }
}

export function conditionLabel(id: LooseConditionId): string {
  return LOOSE_CONDITIONS.find((row) => row.id === id)?.label ?? id
}

/**
 * Mode précis : une zone de la carte visée de près (le nom, puis le numéro).
 * Toute l'image est lue, en deux traitements (texte noir / texte blanc des full arts).
 */
export async function readZone(source: Blob): Promise<string> {
  const image = await loadScanCanvas(source)
  const worker = await getWorker()
  await worker.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT })
  const texts: string[] = []
  // Le numéro est écrit tout petit : on agrandit davantage et on essaie aussi l'image brute.
  for (const mode of ['soft', 'softinv', 'raw'] as const) {
    await yieldToBrowser()
    const { data } = await worker.recognize(makeCrop(image, 0, 0, 1, 1, mode, 2.6), undefined, {
      text: true,
    })
    if (data.text?.trim()) texts.push(data.text.trim())
  }
  return texts.join('\n')
}

/** Mode précis : le nom lu, le numéro lu, et si besoin une image de toute la carte. */
export async function scanFromZones(
  targets: ScanTarget[],
  zones: { nameText: string; numberText: string; number?: string; card?: Blob | null },
): Promise<ScanResult> {
  let visualSignature: VisualSignature | null = null
  let previewUrl = ''
  let condition: ConditionGuess = {
    id: 'nm',
    label: conditionLabel('nm'),
    reason: 'État non estimé : montre toute la carte pour une estimation.',
    confidence: 'faible',
  }
  if (zones.card) {
    const image = await loadScanCanvas(zones.card)
    previewUrl = image.toDataURL('image/jpeg', 0.85)
    const card = extractCardCanvas(image)
    condition = guessCondition(card)
    visualSignature = computeVisualSignature(card, true)
  }
  const read = await matchReadings(
    targets,
    { topText: zones.nameText, bottomText: zones.numberText, fallbackText: '' },
    visualSignature,
  )
  // Numéro visé exprès : il fait foi. On ne garde que les cartes qui portent ce numéro
  // (s'il y en a), au lieu de laisser la ressemblance d'image proposer d'autres numéros.
  if (zones.number) {
    const keys = new Set(numberLookupKeys(zones.number))
    const withNumber = read.matches.filter((m) =>
      numberLookupKeys(m.target.number).some((k) => keys.has(k)),
    )
    if (withNumber.length > 0) read.matches = withNumber
    read.reliable = true
  }
  return { ...read, condition, previewUrl, visualSignature }
}


/** Taille commune des cartes réunies pour la photo sans reflet. */
const DEGLARE_W = 630
const DEGLARE_H = 880

/** La carte repérée dans une image de la caméra, ramenée à une taille fixe (pour les superposer). */
export async function normalizedCard(source: Blob): Promise<HTMLCanvasElement> {
  const image = await loadScanCanvas(source)
  const card = extractCardCanvas(image)
  const canvas = document.createElement('canvas')
  canvas.width = DEGLARE_W
  canvas.height = DEGLARE_H
  canvas.getContext('2d')?.drawImage(card, 0, 0, DEGLARE_W, DEGLARE_H)
  return canvas
}

const ALIGN_SCALE = 4

function smallGray(c: HTMLCanvasElement): { g: Float32Array; w: number; h: number } {
  const w = Math.round(DEGLARE_W / ALIGN_SCALE)
  const h = Math.round(DEGLARE_H / ALIGN_SCALE)
  const t = document.createElement('canvas')
  t.width = w
  t.height = h
  const ctx = t.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(c, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data
  const g = new Float32Array(w * h)
  for (let i = 0; i < w * h; i += 1) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11
  return { g, w, h }
}

/** Décalage (en pixels pleine taille) qui superpose le mieux `moving` sur `ref`. */
function bestShift(
  ref: HTMLCanvasElement,
  moving: HTMLCanvasElement,
): { dx: number; dy: number; mismatch: number } {
  const a = smallGray(ref)
  const b = smallGray(moving)
  const R = 5
  let best = { dx: 0, dy: 0 }
  let bestErr = Infinity
  for (let dy = -R; dy <= R; dy += 1) {
    for (let dx = -R; dx <= R; dx += 1) {
      let err = 0
      let n = 0
      for (let y = R; y < a.h - R; y += 2) {
        for (let x = R; x < a.w - R; x += 2) {
          const diff = a.g[y * a.w + x] - b.g[(y + dy) * b.w + (x + dx)]
          err += diff * diff
          n += 1
        }
      }
      err /= Math.max(1, n)
      if (err < bestErr) {
        bestErr = err
        best = { dx, dy }
      }
    }
  }
  // Part des points encore très différents après recalage : une autre carte, la main,
  // le fond… Au-delà d'un tiers, cette image n'est pas la même scène.
  let far = 0
  let n = 0
  for (let y = R; y < a.h - R; y += 2) {
    for (let x = R; x < a.w - R; x += 2) {
      const diff = Math.abs(a.g[y * a.w + x] - b.g[(y + best.dy) * b.w + (x + best.dx)])
      if (diff > 45) far += 1
      n += 1
    }
  }
  return { dx: best.dx * ALIGN_SCALE, dy: best.dy * ALIGN_SCALE, mismatch: far / Math.max(1, n) }
}

/** Deux images montrent-elles la même carte, à peu près au même endroit ? */
/**
 * Reflet diffus (lampe au plafond) : une zone de la carte plus claire ET plus terne que le
 * reste, sans forcément être blanche. Le détecteur de reflet classique ne voyait que les
 * zones brûlées ; ici, la carte est découpée en cases comparées à la carte entière.
 * Renvoie la part de la carte sans reflet diffus (0 à 100).
 */
export function softGlareCoverage(card: HTMLCanvasElement): number {
  const W = 63
  const H = 88
  const t = document.createElement('canvas')
  t.width = W
  t.height = H
  const ctx = t.getContext('2d', { willReadFrequently: true })!
  // Seulement la carte (sans la marge de fond autour).
  const m = WARP_MARGIN
  ctx.drawImage(card, card.width * m, card.height * m, card.width * (1 - 2 * m), card.height * (1 - 2 * m), 0, 0, W, H)
  const d = ctx.getImageData(0, 0, W, H).data
  const cols = 7
  const rows = 10
  const tiles: { l: number; s: number }[] = []
  for (let ty = 0; ty < rows; ty += 1) {
    for (let tx = 0; tx < cols; tx += 1) {
      let l = 0
      let sat = 0
      let n = 0
      for (let y = Math.floor((ty * H) / rows); y < Math.floor(((ty + 1) * H) / rows); y += 1) {
        for (let x = Math.floor((tx * W) / cols); x < Math.floor(((tx + 1) * W) / cols); x += 1) {
          const i = (y * W + x) * 4
          const r = d[i]!
          const g = d[i + 1]!
          const b = d[i + 2]!
          l += r * 0.3 + g * 0.59 + b * 0.11
          sat += Math.max(r, g, b) - Math.min(r, g, b)
          n += 1
        }
      }
      tiles.push({ l: l / n, s: sat / n })
    }
  }
  const med = (v: number[]) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)] ?? 0
  const ml = med(tiles.map((x) => x.l))
  const ms = med(tiles.map((x) => x.s))
  const washed = tiles.filter((x) => x.l > ml + 30 && x.s < ms * 0.65).length
  return Math.round(100 * (1 - washed / tiles.length))
}

/**
 * Même carte sur deux images redressées, même si l'une est prise au flash (plus claire) :
 * corrélation des niveaux de gris normalisés (moyenne et contraste ramenés à l'identique).
 */
export function sameCard(a: HTMLCanvasElement, b: HTMLCanvasElement, min = 0.45): boolean {
  const ga = smallGray(a)
  const gb = smallGray(b)
  const n = Math.min(ga.g.length, gb.g.length)
  const stats = (g: ArrayLike<number>) => {
    let m = 0
    for (let i = 0; i < n; i += 1) m += g[i]!
    m /= n
    let v = 0
    for (let i = 0; i < n; i += 1) v += (g[i]! - m) ** 2
    return { m, sd: Math.sqrt(v / n) || 1 }
  }
  const sa = stats(ga.g)
  const sb = stats(gb.g)
  let c = 0
  for (let i = 0; i < n; i += 1) c += ((ga.g[i]! - sa.m) / sa.sd) * ((gb.g[i]! - sb.m) / sb.sd)
  return c / n > min
}

export function sameScene(a: HTMLCanvasElement, b: HTMLCanvasElement): boolean {
  return bestShift(a, b).mismatch <= 0.5
}

function shiftCanvas(c: HTMLCanvasElement, shift: { dx: number; dy: number }): HTMLCanvasElement {
  if (!shift.dx && !shift.dy) return c
  const out = document.createElement('canvas')
  out.width = DEGLARE_W
  out.height = DEGLARE_H
  const ctx = out.getContext('2d')!
  // Les bords découverts reprennent l'image d'origine (pas de bande noire).
  ctx.drawImage(c, 0, 0)
  ctx.drawImage(c, -shift.dx, -shift.dy)
  return out
}

/**
 * Photo sans reflet : plusieurs images de la même carte, prises sous des angles un peu
 * différents. Pour chaque point, on garde l'image où il est le moins « reflet »
 * (un reflet est très clair et sans couleur) : le reflet bouge, la carte non.
 */
export function deglare(cards: HTMLCanvasElement[]): HTMLCanvasElement {
  const out = document.createElement('canvas')
  out.width = DEGLARE_W
  out.height = DEGLARE_H
  const ctx = out.getContext('2d')
  if (!ctx || cards.length === 0) return out
  // Base : l'image la plus nette, gardée telle quelle partout où elle n'a pas de reflet.
  // (Mélanger toutes les images point par point créait des taches et du flou.)
  // On ne garde que les images de la scène actuelle (la dernière image fait foi),
  // puis la plus nette d'entre elles sert de base.
  const latest = cards[cards.length - 1]
  const current = cards.filter((c) => c === latest || sameScene(latest, c))
  const reference = current.reduce((a, b) => (sharpness(b) > sharpness(a) ? b : a))
  // Alignement : la main bouge, la carte n'est jamais au même pixel d'une image à l'autre.
  // On recale chaque image sur la base, sinon le texte se dédouble.
  // Une image qui ne colle pas à la base (autre carte, main devant, carte mal repérée)
  // est écartée : la mélanger donnait un patchwork illisible.
  const aligned = current.flatMap((c) => {
    if (c === reference) return [c]
    const shift = bestShift(reference, c)
    return shift.mismatch > 0.5 ? [] : [shiftCanvas(c, shift)]
  })
  const base = reference
    .getContext('2d', { willReadFrequently: true })!
    .getImageData(0, 0, DEGLARE_W, DEGLARE_H)
  const others = aligned
    .filter((c) => c !== reference)
    .map((c) => c.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, DEGLARE_W, DEGLARE_H).data)
  // Il faut au moins 3 images de la même scène pour qu'une médiane ait un sens.
  if (others.length < 2) {
    ctx.putImageData(base, 0, 0)
    return out
  }
  // Masque des reflets de la base, calculé en petit puis adouci : on ne remplace que
  // les zones de reflet (un peu élargies), avec un fondu sur les bords.
  const S = 4
  const mw = Math.ceil(DEGLARE_W / S)
  const mh = Math.ceil(DEGLARE_H / S)
  const mask = new Float32Array(mw * mh)
  const bd = base.data
  for (let y = 0; y < DEGLARE_H; y += 1) {
    for (let x = 0; x < DEGLARE_W; x += 1) {
      const i = (y * DEGLARE_W + x) * 4
      const max = Math.max(bd[i], bd[i + 1], bd[i + 2])
      const min = Math.min(bd[i], bd[i + 1], bd[i + 2])
      if (max > 222 && max - min < 45) mask[Math.floor(y / S) * mw + Math.floor(x / S)] += 1 / (S * S)
    }
  }
  const soft = new Float32Array(mw * mh)
  const R = 2
  for (let y = 0; y < mh; y += 1) {
    for (let x = 0; x < mw; x += 1) {
      let m = 0
      for (let dy = -R; dy <= R; dy += 1) {
        for (let dx = -R; dx <= R; dx += 1) {
          const yy = Math.min(mh - 1, Math.max(0, y + dy))
          const xx = Math.min(mw - 1, Math.max(0, x + dx))
          m = Math.max(m, mask[yy * mw + xx])
        }
      }
      soft[y * mw + x] = Math.min(1, m * 3)
    }
  }
  // Recalage fin, morceau par morceau : en inclinant la carte, la perspective change et un
  // simple décalage global ne suffit pas (texte dédoublé dans les zones remplacées).
  // Pour chaque morceau concerné par un reflet, on cherche le petit décalage local
  // qui superpose le mieux chaque autre image, en ignorant les points éblouis.
  const T = 70
  const tw = Math.ceil(DEGLARE_W / T)
  const th = Math.ceil(DEGLARE_H / T)
  const grayOf = (d: Uint8ClampedArray) => {
    const g = new Float32Array(DEGLARE_W * DEGLARE_H)
    for (let k = 0; k < g.length; k += 1) g[k] = d[k * 4] * 0.3 + d[k * 4 + 1] * 0.59 + d[k * 4 + 2] * 0.11
    return g
  }
  const gBase = grayOf(bd)
  const gOthers = others.map(grayOf)
  const tileShift = others.map(() => new Int8Array(tw * th * 2))
  for (let ty = 0; ty < th; ty += 1) {
    for (let tx = 0; tx < tw; tx += 1) {
      let touched = false
      for (let y = ty * T; y < Math.min(DEGLARE_H, (ty + 1) * T) && !touched; y += S) {
        for (let x = tx * T; x < Math.min(DEGLARE_W, (tx + 1) * T); x += S) {
          if (soft[Math.floor(y / S) * mw + Math.floor(x / S)] > 0.01) {
            touched = true
            break
          }
        }
      }
      if (!touched) continue
      const x0 = tx * T + 8
      const x1 = Math.min(DEGLARE_W - 8, (tx + 1) * T - 8)
      const y0 = ty * T + 8
      const y1 = Math.min(DEGLARE_H - 8, (ty + 1) * T - 8)
      gOthers.forEach((go, k) => {
        let best = { dx: 0, dy: 0 }
        let bestErr = Infinity
        for (let dy = -6; dy <= 6; dy += 1) {
          for (let dx = -6; dx <= 6; dx += 1) {
            let err = 0
            let n = 0
            for (let y = y0; y < y1; y += 3) {
              for (let x = x0; x < x1; x += 3) {
                const a = gBase[y * DEGLARE_W + x]
                const b = go[(y + dy) * DEGLARE_W + (x + dx)]
                if (a > 225 || b > 225) continue
                err += Math.abs(a - b)
                n += 1
              }
            }
            if (n > 20 && err / n < bestErr) {
              bestErr = err / n
              best = { dx, dy }
            }
          }
        }
        const at = (ty * tw + tx) * 2
        tileShift[k][at] = best.dx
        tileShift[k][at + 1] = best.dy
      })
    }
  }
  const sampleIndex = (k: number, x: number, y: number) => {
    const at = (Math.floor(y / T) * tw + Math.floor(x / T)) * 2
    const sx = Math.min(DEGLARE_W - 1, Math.max(0, x + tileShift[k][at]))
    const sy = Math.min(DEGLARE_H - 1, Math.max(0, y + tileShift[k][at + 1]))
    return (sy * DEGLARE_W + sx) * 4
  }

  const result = ctx.createImageData(DEGLARE_W, DEGLARE_H)
  const px = result.data
  for (let y = 0; y < DEGLARE_H; y += 1) {
    for (let x = 0; x < DEGLARE_W; x += 1) {
      const i = (y * DEGLARE_W + x) * 4
      const a = soft[Math.floor(y / S) * mw + Math.floor(x / S)]
      if (a <= 0.01) {
        px[i] = bd[i]
        px[i + 1] = bd[i + 1]
        px[i + 2] = bd[i + 2]
      } else {
        // Dans le reflet : l'image dont la luminosité est la médiane du point. Le reflet
        // (trop clair) comme une ombre ou un bout de main (trop sombre) sont écartés ;
        // choisir le plus sombre faisait apparaître des taches noires.
        const all: { d: Uint8ClampedArray; j: number }[] = [
          { d: bd, j: i },
          ...others.map((d, k) => ({ d, j: sampleIndex(k, x, y) })),
        ]
        const lum = (p: { d: Uint8ClampedArray; j: number }) =>
          p.d[p.j] * 0.3 + p.d[p.j + 1] * 0.59 + p.d[p.j + 2] * 0.11
        all.sort((p, q) => lum(p) - lum(q))
        const best = all[Math.floor((all.length - 1) / 2)]
        px[i] = bd[i] * (1 - a) + best.d[best.j] * a
        px[i + 1] = bd[i + 1] * (1 - a) + best.d[best.j + 1] * a
        px[i + 2] = bd[i + 2] * (1 - a) + best.d[best.j + 2] * a
      }
      px[i + 3] = 255
    }
  }
  ctx.putImageData(result, 0, 0)
  return out
}


/**
 * Ce que l'utilisateur voit pendant le scan : la photo sans reflet en petit, avec en rouge
 * les endroits encore cachés par un reflet, et la part de carte déjà propre.
 */
export function glareMap(clean: HTMLCanvasElement, width = 150): { preview: string; coverage: number } {
  const ctx = clean.getContext('2d', { willReadFrequently: true })
  if (!ctx) return { preview: '', coverage: 0 }
  const { width: w, height: h } = clean
  const data = ctx.getImageData(0, 0, w, h)
  const px = data.data
  let glare = 0
  for (let i = 0; i < px.length; i += 4) {
    const max = Math.max(px[i], px[i + 1], px[i + 2])
    const min = Math.min(px[i], px[i + 1], px[i + 2])
    // Même seuil que le masque de reflets de deglare (avant, plus strict : la jauge restait pleine).
    if (max > 222 && max - min < 45) {
      glare += 1
      px[i] = 255
      px[i + 1] = 60
      px[i + 2] = 80
    }
  }
  const tinted = document.createElement('canvas')
  tinted.width = w
  tinted.height = h
  tinted.getContext('2d')?.putImageData(data, 0, 0)
  const small = document.createElement('canvas')
  small.width = width
  small.height = Math.round((width * h) / w)
  small.getContext('2d')?.drawImage(tinted, 0, 0, small.width, small.height)
  return {
    preview: small.toDataURL('image/jpeg', 0.7),
    coverage: Math.round(100 - (glare * 100) / (w * h)),
  }
}


/**
 * Netteté d'une image (variance du laplacien, sur une version réduite en gris).
 * Plus c'est haut, plus c'est net : sert à écarter les images floues (carte qui bouge).
 */
export function sharpness(source: HTMLCanvasElement): number {
  const w = 240
  const h = Math.max(1, Math.round((w * source.height) / Math.max(1, source.width)))
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const ctx = c.getContext('2d', { willReadFrequently: true })
  if (!ctx) return 0
  ctx.drawImage(source, 0, 0, w, h)
  const d = ctx.getImageData(0, 0, w, h).data
  const gray = new Float32Array(w * h)
  for (let i = 0; i < w * h; i += 1) gray[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11
  let sum = 0
  let sumSq = 0
  let n = 0
  for (let y = 1; y < h - 1; y += 1) {
    for (let x = 1; x < w - 1; x += 1) {
      const i = y * w + x
      const lap = 4 * gray[i] - gray[i - 1] - gray[i + 1] - gray[i - w] - gray[i + w]
      sum += lap
      sumSq += lap * lap
      n += 1
    }
  }
  if (!n) return 0
  const mean = sum / n
  return sumSq / n - mean * mean
}


/**
 * Une carte est-elle dans l'image ? Vérification rapide (contours d'un rectangle de carte),
 * pour ne pas lancer une lecture complète, longue, sur une image vide.
 */
export async function cardPresent(source: Blob): Promise<boolean> {
  const image = await loadScanCanvas(source)
  return detectCardRect(image) !== null
}


/**
 * Photo de la carte entière pour le résultat et le pré-grade : le cadre repéré est
 * élargi de 5 % de chaque côté, pour ne jamais couper un bord (indispensable pour
 * juger les coins, les tranches et le centrage).
 */
export async function cardPhoto(source: Blob): Promise<HTMLCanvasElement> {
  const image = await loadScanCanvas(source)
  const b = detectCardBounds(image)
  const mx = b.sw * 0.05
  const my = b.sh * 0.05
  const sx = Math.max(0, b.sx - mx)
  const sy = Math.max(0, b.sy - my)
  const sw = Math.min(image.width - sx, b.sw + 2 * mx)
  const sh = Math.min(image.height - sy, b.sh + 2 * my)
  const scale = Math.min(1, 1400 / Math.max(sw, sh))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(sw * scale))
  canvas.height = Math.max(1, Math.round(sh * scale))
  canvas.getContext('2d')?.drawImage(image, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
  return canvas
}

/**
 * Surface (rayures, pocs) : on compare la même face sans flash et avec flash.
 * Une rayure ou un creux renvoie la lumière du flash en un trait ou un point fin ;
 * on garde ce qui ressort localement (pas l'éclairage général) et qui n'est pas déjà
 * clair sans flash. Les cartes holo scintillent aussi au flash : estimation prudente.
 */
export function surfaceFromFlash(
  noFlash: HTMLCanvasElement,
  flash: HTMLCanvasElement,
): {
  share: number
  grade: number
  spots: { x: number; y: number }[]
  creases: { x: number; y: number }[]
  /** false : photos avec / sans flash mal superposées, résultat à ignorer. */
  reliable: boolean
} {
  const W = 315
  const H = 440
  const small = (c: HTMLCanvasElement) => {
    const t = document.createElement('canvas')
    t.width = W
    t.height = H
    const ctx = t.getContext('2d', { willReadFrequently: true })!
    ctx.drawImage(c, 0, 0, W, H)
    const d = ctx.getImageData(0, 0, W, H).data
    const g = new Float32Array(W * H)
    for (let i = 0; i < W * H; i += 1) g[i] = d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11
    return g
  }
  const shift = bestShift(noFlash, flash)
  const a = small(noFlash)
  const b = small(shiftCanvas(flash, shift))
  // Détail fin de chaque image : valeur moins la moyenne locale (boîte 9×9).
  const highPass = (g: Float32Array) => {
    const out = new Float32Array(W * H)
    const R = 4
    for (let y = R; y < H - R; y += 1) {
      for (let x = R; x < W - R; x += 1) {
        let s = 0
        let n = 0
        for (let dy = -R; dy <= R; dy += 2) {
          for (let dx = -R; dx <= R; dx += 2) {
            s += g[(y + dy) * W + (x + dx)]
            n += 1
          }
        }
        out[y * W + x] = g[y * W + x] - s / n
      }
    }
    return out
  }
  const med = (g: Float32Array) => {
    const s = Array.from(g).sort((x, y) => x - y)
    return s[Math.floor(s.length / 2)] || 1
  }
  const k = med(a) / med(b)
  const ha = highPass(a)
  const hb = highPass(b)
  // Les deux photos doivent se superposer : sinon les contours du texte et du dessin
  // ressortent comme des traits (faux plis, fausses rayures). Corrélation du détail fin.
  let sab = 0
  let saa = 0
  let sbb = 0
  for (let i = 0; i < W * H; i += 1) {
    sab += ha[i]! * hb[i]!
    saa += ha[i]! * ha[i]!
    sbb += hb[i]! * hb[i]!
  }
  const aligned = sab / Math.sqrt(saa * sbb || 1)
  // Une rayure ou un pli accroche la lumière du flash : un trait clair qui n'existe
  // pas sans flash. Le texte, les contours et le motif imprimé, eux, sont déjà
  // visibles sans flash : on les ignore (avec une tolérance d'un pixel de décalage).
  // Le point chaud du flash (zone brûlée) est ignoré aussi.
  const hit = new Uint8Array(W * H)
  const x0 = Math.round(W * 0.07)
  const y0 = Math.round(H * 0.06)
  let total = 0
  for (let y = y0; y < H - y0; y += 1) {
    for (let x = x0; x < W - x0; x += 1) {
      const i = y * W + x
      total += 1
      if (b[i] * k > 235 || a[i] > 225) continue
      let detailA = 0
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) detailA = Math.max(detailA, Math.abs(ha[i + dy * W + dx]))
      }
      if (hb[i] * k > 35 && hb[i] * k - detailA > 28) hit[i] = 1
    }
  }
  // Pli : un long trait fin et continu qui accroche le flash (une rayure est courte).
  const seen = new Uint8Array(W * H)
  const inCrease = new Uint8Array(W * H)
  const creases: { x: number; y: number }[] = []
  for (let y = y0; y < H - y0; y += 1) {
    for (let x = x0; x < W - x0; x += 1) {
      const start = y * W + x
      if (!hit[start] || seen[start]) continue
      const stack = [start]
      const members: number[] = []
      seen[start] = 1
      let n = 0
      let minX = x
      let maxX = x
      let minY = y
      let maxY = y
      let sx = 0
      let sy = 0
      while (stack.length) {
        const i = stack.pop()!
        members.push(i)
        const cx = i % W
        const cy = (i - cx) / W
        n += 1
        sx += cx
        sy += cy
        minX = Math.min(minX, cx)
        maxX = Math.max(maxX, cx)
        minY = Math.min(minY, cy)
        maxY = Math.max(maxY, cy)
        // Voisins à 2 pixels près : un trait un peu haché reste d'un seul tenant.
        for (let dy = -2; dy <= 2; dy += 1) {
          for (let dx = -2; dx <= 2; dx += 1) {
            const nx = cx + dx
            const ny = cy + dy
            if (nx < x0 || ny < y0 || nx >= W - x0 || ny >= H - y0) continue
            const j = ny * W + nx
            if (hit[j] && !seen[j]) {
              seen[j] = 1
              stack.push(j)
            }
          }
        }
      }
      const length = Math.hypot(maxX - minX, maxY - minY)
      if (length > W * 0.25 && n / length < 4) {
        creases.push({ x: sx / n / W, y: sy / n / H })
        for (const i of members) inCrease[i] = 1
      }
    }
  }
  // Un vrai défaut forme un petit amas (trait, point) : les pixels isolés (bruit,
  // compression) ne comptent pas.
  let count = 0
  const cellW = Math.ceil(W / 9)
  const cellH = Math.ceil(H / 12)
  const cells = new Map<number, { n: number; sx: number; sy: number }>()
  for (let y = y0; y < H - y0; y += 1) {
    for (let x = x0; x < W - x0; x += 1) {
      const i = y * W + x
      if (!hit[i] || inCrease[i]) continue
      let near = 0
      for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) near += hit[i + dy * W + dx]
      if (near < 3) continue
      count += 1
      const c = Math.floor(y / cellH) * 100 + Math.floor(x / cellW)
      const cell = cells.get(c) ?? { n: 0, sx: 0, sy: 0 }
      cell.n += 1
      cell.sx += x
      cell.sy += y
      cells.set(c, cell)
    }
  }

  const share = count / Math.max(1, total)
  const spots = [...cells.values()]
    .filter((c) => c.n >= 12)
    .sort((p, q) => q.n - p.n)
    .slice(0, 6)
    .map((c) => ({ x: c.sx / c.n / W, y: c.sy / c.n / H }))
  let grade = spots.length === 0 || share < 0.0015 ? 10 : share < 0.005 ? 9 : share < 0.012 ? 8.5 : 8
  // Pli vu sur photo : 8 au plus, à confirmer à la loupe (un vrai pli vaut souvent moins).
  if (creases.length) grade = Math.min(grade, 8)
  // Mesure peu fiable : photos mal superposées, ou « défauts » partout (signe d'un décalage).
  const reliable = aligned >= 0.55 && creases.length <= 1 && spots.length <= 4
  return { share, grade, spots: grade >= 10 ? [] : spots, creases: creases.slice(0, 3), reliable }
}

/** Marge gardée autour de la carte redressée (part de la largeur / hauteur). */
export const WARP_MARGIN = 0.08

/** Homographie qui envoie le carré unité (u, v) sur le quadrilatère donné (coins tl, tr, br, bl). */
function quadHomography(q: { x: number; y: number }[]) {
  const [p0, p1, p2, p3] = q
  const dx1 = p1.x - p2.x
  const dx2 = p3.x - p2.x
  const dx3 = p0.x - p1.x + p2.x - p3.x
  const dy1 = p1.y - p2.y
  const dy2 = p3.y - p2.y
  const dy3 = p0.y - p1.y + p2.y - p3.y
  const den = dx1 * dy2 - dx2 * dy1
  const g = den === 0 ? 0 : (dx3 * dy2 - dx2 * dy3) / den
  const h = den === 0 ? 0 : (dx1 * dy3 - dx3 * dy1) / den
  const a = p1.x - p0.x + g * p1.x
  const b = p3.x - p0.x + h * p3.x
  const d = p1.y - p0.y + g * p1.y
  const e = p3.y - p0.y + h * p3.y
  return (u: number, v: number) => {
    const w = g * u + h * v + 1
    return { x: (a * u + b * v + p0.x) / w, y: (d * u + e * v + p0.y) / w }
  }
}

/**
 * Carte redressée à partir de ses 4 coins détectés : la perspective est corrigée et la carte
 * remplit le cadre, avec une marge de 5 % tout autour (les bords restent visibles).
 * Toutes les images d'une même face tombent ainsi pile au même endroit : la photo
 * reconstruite sans reflet n'a plus de texte dédoublé ni de bord manquant.
 */
export function warpCard(
  source: HTMLCanvasElement,
  frame: { tl: { x: number; y: number }; tr: { x: number; y: number }; br: { x: number; y: number }; bl: { x: number; y: number } },
  scale = 1,
): HTMLCanvasElement {
  const W = Math.round(DEGLARE_W * scale)
  const H = Math.round(DEGLARE_H * scale)
  const sw = source.width
  const sh = source.height
  const map = quadHomography([frame.tl, frame.tr, frame.br, frame.bl].map((p) => ({ x: p.x * sw, y: p.y * sh })))
  const src = source.getContext('2d', { willReadFrequently: true })!.getImageData(0, 0, sw, sh).data
  const out = document.createElement('canvas')
  out.width = W
  out.height = H
  const ctx = out.getContext('2d')!
  const img = ctx.createImageData(W, H)
  const px = img.data
  const m = WARP_MARGIN
  for (let y = 0; y < H; y += 1) {
    const v = (y / (H - 1) - m) / (1 - 2 * m)
    for (let x = 0; x < W; x += 1) {
      const u = (x / (W - 1) - m) / (1 - 2 * m)
      const p = map(u, v)
      const sx = Math.min(sw - 1, Math.max(0, Math.round(p.x)))
      const sy = Math.min(sh - 1, Math.max(0, Math.round(p.y)))
      const si = (sy * sw + sx) * 4
      const di = (y * W + x) * 4
      px[di] = src[si]
      px[di + 1] = src[si + 1]
      px[di + 2] = src[si + 2]
      px[di + 3] = 255
    }
  }
  ctx.putImageData(img, 0, 0)
  return out
}

/** Charge une image de la caméra dans un canvas (taille raisonnable). */
export async function frameCanvas(source: Blob): Promise<HTMLCanvasElement> {
  return loadScanCanvas(source)
}

/**
 * Recto ou verso ? Le dos d'une carte Pokémon est surtout bleu (tourbillon et bordure),
 * avec la Poké Ball rouge et blanche au centre. On regarde la part de bleu sur la carte.
 */
export function cardSide(card: HTMLCanvasElement): 'front' | 'back' {
  // La bordure du verso est d'un bleu uni ; au recto elle est jaune, argentée, dorée…
  // On regarde une couronne juste à l'intérieur du bord de la carte (après la marge).
  const W = 126
  const H = 176
  const t = document.createElement('canvas')
  t.width = W
  t.height = H
  const ctx = t.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(card, 0, 0, W, H)
  const d = ctx.getImageData(0, 0, W, H).data
  const m = WARP_MARGIN
  const inner = (f: number) => m + f * (1 - 2 * m)
  let blue = 0
  let n = 0
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      const u = x / (W - 1)
      const v = y / (H - 1)
      const inCard = u > inner(0.012) && u < inner(0.988) && v > inner(0.01) && v < inner(0.99)
      const inRing = u < inner(0.04) || u > inner(0.96) || v < inner(0.03) || v > inner(0.97)
      if (!inCard || !inRing) continue
      const i = (y * W + x) * 4
      n += 1
      if (d[i + 2] > d[i] + 30 && d[i + 2] > d[i + 1]) blue += 1
    }
  }
  return blue / Math.max(1, n) > 0.5 ? 'back' : 'front'
}

/**
 * Rayures repérées sur la photo à plat : traits fins et clairs, nettement plus clairs que
 * leur voisinage, allongés. Sur un dessin, des traits du motif peuvent passer pour des
 * rayures : on les confirme ensuite avec les photos sous la lumière.
 */
export function scratchCandidates(card: HTMLCanvasElement): { x: number; y: number; x0: number; y0: number; x1: number; y1: number }[] {
  const W = 315
  const H = 440
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(card, 0, 0, W, H)
  const px = ctx.getImageData(0, 0, W, H).data
  const g = new Float32Array(W * H)
  for (let i = 0; i < W * H; i += 1) g[i] = 0.3 * px[i * 4]! + 0.59 * px[i * 4 + 1]! + 0.11 * px[i * 4 + 2]!
  return scratchesInGray(g, W, H)
}

export function scratchesInGray(g: Float32Array, W: number, H: number) {
  // Moyenne locale (boîte 11×11) par image intégrale.
  const I = new Float64Array((W + 1) * (H + 1))
  for (let y = 0; y < H; y += 1) {
    let row = 0
    for (let x = 0; x < W; x += 1) {
      row += g[y * W + x]!
      I[(y + 1) * (W + 1) + x + 1] = I[y * (W + 1) + x + 1]! + row
    }
  }
  const r = 5
  const hot = new Uint8Array(W * H)
  // Photo redressée avec 8 % de marge : on reste dans la carte (hors bord de la carte).
  const m = Math.round(W * 0.11)
  for (let y = m; y < H - m; y += 1) {
    for (let x = m; x < W - m; x += 1) {
      const x0 = x - r
      const y0 = y - r
      const x1 = x + r + 1
      const y1 = y + r + 1
      const s = I[y1 * (W + 1) + x1]! - I[y0 * (W + 1) + x1]! - I[y1 * (W + 1) + x0]! + I[y0 * (W + 1) + x0]!
      const mean = s / ((2 * r + 1) * (2 * r + 1))
      if (g[y * W + x]! - mean > 22) hot[y * W + x] = 1
    }
  }
  const seen = new Uint8Array(W * H)
  const out: { x: number; y: number; x0: number; y0: number; x1: number; y1: number }[] = []
  const stack: number[] = []
  for (let i = 0; i < W * H; i += 1) {
    if (!hot[i] || seen[i]) continue
    let n = 0
    let bx0 = W
    let by0 = H
    let bx1 = 0
    let by1 = 0
    stack.push(i)
    seen[i] = 1
    while (stack.length) {
      const j = stack.pop()!
      n += 1
      const x = j % W
      const y = (j - x) / W
      if (x < bx0) bx0 = x
      if (x > bx1) bx1 = x
      if (y < by0) by0 = y
      if (y > by1) by1 = y
      for (let dy = -1; dy <= 1; dy += 1)
        for (let dx = -1; dx <= 1; dx += 1) {
          const k = j + dy * W + dx
          if (k >= 0 && k < W * H && hot[k] && !seen[k]) {
            seen[k] = 1
            stack.push(k)
          }
        }
    }
    const long = Math.max(bx1 - bx0, by1 - by0, Math.hypot(bx1 - bx0, by1 - by0) * 0.9)
    // Trait : assez long (≥ 4,5 % de la largeur) et fin (≤ 2,5 px d'épaisseur en moyenne).
    if (long >= W * 0.045 && n / Math.max(1, long) <= 2.5 && n < W * 0.4) {
      out.push({
        x: (bx0 + bx1) / 2 / W,
        y: (by0 + by1) / 2 / H,
        x0: bx0 / W,
        y0: by0 / H,
        x1: bx1 / W,
        y1: by1 / H,
      })
    }
  }
  return out.slice(0, 40)
}

/** Une rayure vue à plat est confirmée si une photo sous la lumière montre un trait au même endroit. */
export function confirmScratches(
  flat: ReturnType<typeof scratchCandidates>,
  lit: ReturnType<typeof scratchCandidates>[],
): { x: number; y: number; confirmed: boolean }[] {
  return flat.map((s) => ({
    x: s.x,
    y: s.y,
    confirmed: lit.some((list) =>
      list.some((t) => t.x1 >= s.x0 - 0.03 && t.x0 <= s.x1 + 0.03 && t.y1 >= s.y0 - 0.03 && t.y0 <= s.y1 + 0.03),
    ),
  }))
}
