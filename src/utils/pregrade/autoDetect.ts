import { clampInset, clampFramePoint } from './centering'
import type { BorderInsets, FrameCorners, FramePoint } from './types'

/**
 * Détection automatique du contour de la carte (cadre jaune) et de la bordure
 * de l'illustration (cadre mint) à partir de la photo, dans le navigateur.
 *
 * Principe : on suit des lignes de pixels depuis les bords vers l'intérieur et
 * on repère le premier changement de couleur franc. Chaque côté est mesuré sur
 * une vingtaine de lignes, puis on garde une droite robuste (les mesures
 * aberrantes, reflets ou motifs, sont écartées). Une carte légèrement de
 * travers est donc bien suivie.
 */

export interface AutoDetectResult {
  /** Contour de la carte, en proportion de la photo (null = non trouvé). */
  frame: FrameCorners | null
  /** Bordures de l'illustration (null = non trouvées, à régler à la main). */
  insets: BorderInsets | null
}

type RGB = [number, number, number]

const CARD_RATIO = 63 / 88
const MAX_SIDE = 900

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('image'))
    img.src = src
  })
}

class Pixels {
  readonly w: number
  readonly h: number
  private readonly data: Uint8ClampedArray

  constructor(img: HTMLImageElement | HTMLCanvasElement) {
    const iw = (img as HTMLImageElement).naturalWidth || img.width
    const ih = (img as HTMLImageElement).naturalHeight || img.height
    const scale = Math.min(1, MAX_SIDE / Math.max(iw, ih))
    this.w = Math.max(1, Math.round(iw * scale))
    this.h = Math.max(1, Math.round(ih * scale))
    const canvas = document.createElement('canvas')
    canvas.width = this.w
    canvas.height = this.h
    const ctx = canvas.getContext('2d', { willReadFrequently: true })
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(img, 0, 0, this.w, this.h)
    this.data = ctx.getImageData(0, 0, this.w, this.h).data
  }

  /** Couleur moyenne 3×3 autour d'un point (x, y en pixels). */
  at(x: number, y: number): RGB {
    const cx = Math.round(x)
    const cy = Math.round(y)
    let r = 0
    let g = 0
    let b = 0
    let n = 0
    for (let dy = -1; dy <= 1; dy += 1) {
      for (let dx = -1; dx <= 1; dx += 1) {
        const px = Math.min(this.w - 1, Math.max(0, cx + dx))
        const py = Math.min(this.h - 1, Math.max(0, cy + dy))
        const i = (py * this.w + px) * 4
        r += this.data[i]
        g += this.data[i + 1]
        b += this.data[i + 2]
        n += 1
      }
    }
    return [r / n, g / n, b / n]
  }
}

function dist(a: RGB, b: RGB): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2])
}

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

function medianColor(colors: RGB[]): RGB {
  return [
    median(colors.map((c) => c[0])),
    median(colors.map((c) => c[1])),
    median(colors.map((c) => c[2])),
  ]
}

/**
 * Suit un profil de couleurs le long d'une ligne et renvoie l'indice du
 * premier changement franc par rapport à la couleur de départ.
 */
/**
 * `relative` : part du contraste maximal de la ligne exigée pour compter un
 * changement. Pour le bord de la carte on reste bas (0,22) : une bordure jaune
 * sur fond blanc contraste moins que l'illustration sombre juste derrière, et un
 * seuil trop haut faisait sauter la bordure pour s'arrêter sur l'illustration.
 */
function firstTransition(
  profile: RGB[],
  refCount: number,
  minThreshold: number,
  relative = 0.5,
): number | null {
  if (profile.length <= refCount + 4) return null
  const ref = medianColor(profile.slice(0, refCount))
  const d = profile.map((c) => dist(c, ref))
  const peak = Math.max(...d.slice(refCount))
  const threshold = Math.max(minThreshold, peak * relative)
  for (let i = refCount; i < d.length - 2; i += 1) {
    if (d[i] > threshold && d[i + 1] > threshold && d[i + 2] > threshold) return i
  }
  return null
}

/**
 * Couleur de remplissage du recadrage (PhotoCropEditor) : quand le cadre jaune
 * dépasse de la photo, la zone hors photo est peinte dans cette couleur unie.
 */
const CROP_FILL: RGB = [10, 14, 20]

/**
 * Bord de la carte le long d'une ligne partant du bord de l'image : on saute
 * d'abord le remplissage du recadrage, sinon la limite « remplissage / photo »
 * serait prise pour le bord de la carte (carte collée au bord de la photo).
 */
function cardEdge(profile: RGB[], refCount: number): number | null {
  let offset = 0
  while (offset < profile.length && dist(profile[offset]!, CROP_FILL) < 14) offset += 1
  // Quelques pixels de transition (lissage, compression) après le remplissage.
  if (offset > 0) offset = Math.min(profile.length, offset + 3)
  const found = firstTransition(profile.slice(offset), refCount, 70, 0.22)
  if (found == null) return null
  return growBorderOutward(profile, refCount, found + offset)
}

/**
 * Bordure sombre (verso bleu marine sur fond sombre) : le premier changement
 * franc est alors l'illustration, pas le bord de la carte. On regarde la
 * couleur juste avant ce changement : si elle se distingue du fond, c'est la
 * bordure, et on recule vers l'extérieur tant que les pixels lui ressemblent
 * plus qu'au fond.
 */
function growBorderOutward(profile: RGB[], refCount: number, found: number): number {
  const band = 4
  if (found - band < refCount) return found
  const bg = medianColor(profile.slice(0, refCount))
  const border = medianColor(profile.slice(found - band, found))
  if (dist(border, bg) < 24) return found
  let i = found - band
  while (i > 0) {
    const p = profile[i - 1]!
    if (dist(p, border) >= dist(p, bg)) break
    i -= 1
  }
  // Une bordure de carte ne fait jamais plus de ~8 % de la photo : au-delà,
  // ce n'est pas une bordure (ombre, objet posé à côté).
  if (found - i > profile.length * 0.25) return found
  return i
}

interface Line {
  /** coordonnée = a × t + b */
  a: number
  b: number
}

/** Droite robuste par moindres carrés, mesures aberrantes écartées. */
function robustLine(points: Array<[number, number]>): Line | null {
  if (points.length < 6) return null
  const fit = (pts: Array<[number, number]>): Line => {
    const n = pts.length
    const mt = pts.reduce((s, p) => s + p[0], 0) / n
    const mv = pts.reduce((s, p) => s + p[1], 0) / n
    let num = 0
    let den = 0
    for (const [t, v] of pts) {
      num += (t - mt) * (v - mv)
      den += (t - mt) ** 2
    }
    const a = den > 0 ? num / den : 0
    return { a, b: mv - a * mt }
  }
  // Départ par consensus : la droite qui passe par le plus de mesures. Un
  // simple ajustement global se laisse tirer par un tiers de mesures prises
  // sur l'illustration et penche à tort.
  const tol = Math.max(2, median(points.map((p) => Math.abs(p[1]))) * 0.012)
  let best: Array<[number, number]> = points
  let bestCount = 0
  for (let i = 0; i < points.length; i += 1) {
    for (let j = i + 1; j < points.length; j += 1) {
      const [t1, v1] = points[i]!
      const [t2, v2] = points[j]!
      if (t2 === t1) continue
      const a = (v2 - v1) / (t2 - t1)
      if (Math.abs(a) > 0.22) continue
      const b = v1 - a * t1
      const inl = points.filter(([t, v]) => Math.abs(v - (a * t + b)) <= tol)
      if (inl.length > bestCount) {
        bestCount = inl.length
        best = inl
      }
    }
  }
  if (bestCount < 6) return null
  let line = fit(best)
  for (let pass = 0; pass < 2; pass += 1) {
    const res = points.map(([t, v]) => Math.abs(v - (line.a * t + line.b)))
    const mad = median(res) || 1
    const kept = points.filter((_, i) => res[i] <= Math.max(2, 2.5 * mad))
    if (kept.length < 6) return null
    line = fit(kept)
  }
  // Une carte photographiée n'est jamais penchée de plus de ~12°.
  return Math.abs(line.a) <= 0.22 ? line : null
}

function intersect(vertical: Line, horizontal: Line): FramePoint | null {
  // vertical : x = a1·y + b1 ; horizontal : y = a2·x + b2
  const den = 1 - vertical.a * horizontal.a
  if (Math.abs(den) < 1e-6) return null
  const y = (horizontal.a * vertical.b + horizontal.b) / den
  const x = vertical.a * y + vertical.b
  return { x, y }
}

function linspace(from: number, to: number, n: number): number[] {
  return Array.from({ length: n }, (_, i) => from + ((to - from) * i) / (n - 1))
}

/** Contour de la carte (photo avec un peu de fond autour). */
function detectOuterFrame(px: Pixels): FrameCorners | null {
  const { w, h } = px
  const ref = Math.max(2, Math.round(Math.min(w, h) * 0.012))
  const rows = linspace(h * 0.22, h * 0.78, 21)
  const cols = linspace(w * 0.22, w * 0.78, 21)
  const leftPts: Array<[number, number]> = []
  const rightPts: Array<[number, number]> = []
  const topPts: Array<[number, number]> = []
  const bottomPts: Array<[number, number]> = []

  for (const y of rows) {
    const left: RGB[] = []
    for (let x = 0; x < w * 0.4; x += 1) left.push(px.at(x, y))
    const l = cardEdge(left, ref)
    if (l != null) leftPts.push([y, l])
    const right: RGB[] = []
    for (let x = w - 1; x > w * 0.6; x -= 1) right.push(px.at(x, y))
    const r = cardEdge(right, ref)
    if (r != null) rightPts.push([y, w - 1 - r])
  }
  for (const x of cols) {
    const top: RGB[] = []
    for (let y = 0; y < h * 0.4; y += 1) top.push(px.at(x, y))
    const t = cardEdge(top, ref)
    if (t != null) topPts.push([x, t])
    const bottom: RGB[] = []
    for (let y = h - 1; y > h * 0.6; y -= 1) bottom.push(px.at(x, y))
    const b = cardEdge(bottom, ref)
    if (b != null) bottomPts.push([x, h - 1 - b])
  }

  const L = robustLine(leftPts)
  const R = robustLine(rightPts)
  const T = robustLine(topPts)
  const B = robustLine(bottomPts)
  if (!L || !R || !T || !B) return null

  const tl = intersect(L, T)
  const tr = intersect(R, T)
  const br = intersect(R, B)
  const bl = intersect(L, B)
  if (!tl || !tr || !br || !bl) return null

  // Contrôle : proportions d'une vraie carte (63 × 88 mm) et taille plausible.
  const width = (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(br.x - bl.x, br.y - bl.y)) / 2
  const height = (Math.hypot(bl.x - tl.x, bl.y - tl.y) + Math.hypot(br.x - tr.x, br.y - tr.y)) / 2
  if (width < w * 0.35 || height < h * 0.35) return null
  if (Math.abs(width / height - CARD_RATIO) > CARD_RATIO * 0.1) return null

  const norm = (p: FramePoint): FramePoint => clampFramePoint({ x: p.x / w, y: p.y / h })
  return { tl: norm(tl), tr: norm(tr), br: norm(br), bl: norm(bl) }
}

/** Photo déjà recadrée bord à bord sur la carte : le contour est la photo. */
function fullPhotoFrame(px: Pixels): FrameCorners | null {
  if (Math.abs(px.w / px.h - CARD_RATIO) > CARD_RATIO * 0.08) return null
  return {
    tl: clampFramePoint({ x: 0, y: 0 }),
    tr: clampFramePoint({ x: 1, y: 0 }),
    br: clampFramePoint({ x: 1, y: 1 }),
    bl: clampFramePoint({ x: 0, y: 1 }),
  }
}

function bilinear(frame: FrameCorners, u: number, v: number): FramePoint {
  const top = {
    x: frame.tl.x + (frame.tr.x - frame.tl.x) * u,
    y: frame.tl.y + (frame.tr.y - frame.tl.y) * u,
  }
  const bottom = {
    x: frame.bl.x + (frame.br.x - frame.bl.x) * u,
    y: frame.bl.y + (frame.br.y - frame.bl.y) * u,
  }
  return { x: top.x + (bottom.x - top.x) * v, y: top.y + (bottom.y - top.y) * v }
}

/** Largeur d'une bordure, en proportion de la carte, mesurée sur une face. */
function detectInset(
  px: Pixels,
  frame: FrameCorners,
  side: keyof BorderInsets,
): number | null {
  // Une bordure de carte fait 2 à 8 % : chercher plus loin ferait prendre un
  // détail de l'illustration (texte, cadre du nom) pour la bordure.
  const steps = 160
  const maxDepth = 0.14
  const start = 0.015
  const refSteps = 8
  const found: number[] = []
  const lanes = linspace(0.3, 0.7, 15)

  for (const lane of lanes) {
    const profile: RGB[] = []
    for (let i = 0; i <= steps; i += 1) {
      const depth = start + ((maxDepth - start) * i) / steps
      let u = 0
      let v = 0
      if (side === 'left') [u, v] = [depth, lane]
      else if (side === 'right') [u, v] = [1 - depth, lane]
      else if (side === 'top') [u, v] = [lane, depth]
      else [u, v] = [lane, 1 - depth]
      const p = bilinear(frame, u, v)
      profile.push(px.at(p.x * px.w, p.y * px.h))
    }
    const idx = firstTransition(profile, refSteps, 40, 0.35)
    if (idx != null) found.push(start + ((maxDepth - start) * idx) / steps)
  }

  if (found.length < Math.ceil(lanes.length * 0.6)) return null
  const sorted = [...found].sort((a, b) => a - b)
  const q1 = sorted[Math.floor(sorted.length * 0.25)]
  const q3 = sorted[Math.floor(sorted.length * 0.75)]
  // Mesures trop dispersées = bordure introuvable (full art, holo, reflet).
  if (q3 - q1 > 0.02) return null
  const value = median(found)
  // Trop près du bord = c'est le bord de la carte, pas celui de l'illustration.
  if (value < 0.02 || value > 0.12) return null
  return clampInset(value)
}

export interface CardOutline {
  /** Inclinaison de la carte en degrés (positif = penchée dans le sens horaire). */
  tiltDeg: number
  /** Centre de la carte, en pixels de la photo d'origine. */
  center: { x: number; y: number }
  /** Hauteur de la carte, en pixels de la photo d'origine. */
  height: number
}

/**
 * Repère la carte sur une photo brute (avant recadrage) : inclinaison, centre
 * et taille. Sert au redressement automatique. null = carte introuvable.
 */
export async function detectCardOutline(imageSrc: string): Promise<CardOutline | null> {
  try {
    const img = await loadImage(imageSrc)
    const px = new Pixels(img)
    const frame = detectOuterFrame(px)
    if (!frame) return null
    const W = img.naturalWidth
    const H = img.naturalHeight
    const P = (p: FramePoint) => ({ x: p.x * W, y: p.y * H })
    const tl = P(frame.tl)
    const tr = P(frame.tr)
    const br = P(frame.br)
    const bl = P(frame.bl)
    const deg = (a: number) => (a * 180) / Math.PI
    const top = deg(Math.atan2(tr.y - tl.y, tr.x - tl.x))
    const bottom = deg(Math.atan2(br.y - bl.y, br.x - bl.x))
    const left = deg(Math.atan2(bl.y - tl.y, bl.x - tl.x)) - 90
    const right = deg(Math.atan2(br.y - tr.y, br.x - tr.x)) - 90
    const tiltDeg = (top + bottom + left + right) / 4
    return {
      tiltDeg,
      center: { x: (tl.x + tr.x + br.x + bl.x) / 4, y: (tl.y + tr.y + br.y + bl.y) / 4 },
      height: (Math.hypot(bl.x - tl.x, bl.y - tl.y) + Math.hypot(br.x - tr.x, br.y - tr.y)) / 2,
    }
  } catch {
    return null
  }
}

/**
 * `knownFrame` : contour déjà connu (photo redressée par le Scanner, carte entre
 * les marges). Il sert si la détection échoue, ou si elle trouve un contour
 * nettement plus petit (l'illustration prise pour le bord de la carte).
 */
export async function detectCentering(
  imageSrc: string,
  knownFrame?: FrameCorners | null,
): Promise<AutoDetectResult> {
  try {
    const img = await loadImage(imageSrc)
    const px = new Pixels(img)
    const detected = detectOuterFrame(px)
    const area = (f: FrameCorners) => (f.tr.x - f.tl.x + f.br.x - f.bl.x) * (f.bl.y - f.tl.y + f.br.y - f.tr.y)
    const frame =
      knownFrame && (!detected || area(detected) < area(knownFrame) * 0.9)
        ? knownFrame
        : (detected ?? fullPhotoFrame(px))
    if (!frame) return { frame: null, insets: null }

    const left = detectInset(px, frame, 'left')
    const right = detectInset(px, frame, 'right')
    const top = detectInset(px, frame, 'top')
    const bottom = detectInset(px, frame, 'bottom')
    // Au-delà de 80/20 sur un axe, c'est presque toujours une erreur de
    // détection (bord de carte ou détail d'illustration) : réglage à la main.
    const plausible = (a: number, b: number) => Math.max(a, b) / (a + b) <= 0.8
    const insets =
      left != null &&
      right != null &&
      top != null &&
      bottom != null &&
      plausible(left, right) &&
      plausible(top, bottom)
        ? { left, right, top, bottom }
        : null
    return { frame, insets }
  } catch {
    return { frame: null, insets: null }
  }
}


/** Contour de la carte (4 coins, en fraction de l'image) sur une image déjà chargée. */
export function detectCardFrame(image: HTMLCanvasElement | HTMLImageElement): FrameCorners | null {
  try {
    return detectOuterFrame(new Pixels(image))
  } catch {
    return null
  }
}
