import { gradeFromWhitening } from './autoGrade'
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
  /**
   * Contour sûr : trouvé sur la photo et, pour une photo du Scanner, d'accord avec la
   * carte redressée. Sinon, coins et tranches ne sont pas jugés (ils tomberaient à côté).
   */
  confident?: boolean
}

export function framesClose(a: FrameCorners, b: FrameCorners, tol = 0.02): boolean {
  return (['tl', 'tr', 'br', 'bl'] as const).every(
    (k) => Math.abs(a[k].x - b[k].x) <= tol && Math.abs(a[k].y - b[k].y) <= tol,
  )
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

  constructor(img: HTMLImageElement | HTMLCanvasElement, autoLevel = false) {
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
    if (autoLevel) this.stretch()
  }

  /**
   * Luminosité réglée automatiquement : image trop sombre ou terne (pièce peu éclairée)
   * étirée pour couvrir toute la gamme, ce qui fait ressortir les bords de la carte.
   */
  private stretch() {
    const d = this.data
    const hist = new Uint32Array(256)
    for (let i = 0; i < d.length; i += 4) hist[Math.round(d[i]! * 0.3 + d[i + 1]! * 0.59 + d[i + 2]! * 0.11)]! += 1
    const n = d.length / 4
    let lo = 0
    let hi = 255
    for (let acc = 0; lo < 255 && acc + hist[lo]! < n * 0.01; lo += 1) acc += hist[lo]!
    for (let acc = 0; hi > 0 && acc + hist[hi]! < n * 0.01; hi -= 1) acc += hist[hi]!
    if (hi - lo >= 170 || hi <= lo) return
    const k = 255 / (hi - lo)
    for (let i = 0; i < d.length; i += 4) {
      d[i] = (d[i]! - lo) * k
      d[i + 1] = (d[i + 1]! - lo) * k
      d[i + 2] = (d[i + 2]! - lo) * k
    }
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
  sustain = 0,
): number | null {
  if (profile.length <= refCount + 4) return null
  const ref = medianColor(profile.slice(0, refCount))
  const d = profile.map((c) => dist(c, ref))
  const peak = Math.max(...d.slice(refCount))
  const threshold = Math.max(minThreshold, peak * relative)
  for (let i = refCount; i < d.length - 2; i += 1) {
    if (d[i] > threshold && d[i + 1] > threshold && d[i + 2] > threshold) {
      // Changement qui dure (la carte) et pas un petit point isolé du fond (tapis étoilé,
      // poussière, motif) : la plupart des pixels suivants doivent rester différents du fond.
      if (sustain > 0) {
        const end = Math.min(d.length, i + sustain)
        let far = 0
        for (let j = i; j < end; j += 1) if (d[j]! > threshold * 0.6) far += 1
        if (end - i >= 3 && far < (end - i) * 0.75) continue
      }
      return i
    }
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
  const found = firstTransition(profile.slice(offset), refCount, 70, 0.22, Math.max(6, Math.round(profile.length * 0.03)))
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
  // Un vrai bord de bordure est net. Sur un fond en dégradé (lampe), on « grandissait »
  // à travers le dégradé jusque loin dans le fond : on exige un saut franc au bord trouvé.
  if (i !== found - band) {
    const a = profile[Math.max(0, i - 3)]!
    const b = profile[Math.min(profile.length - 1, i + 2)]!
    if (dist(a, b) < Math.max(24, dist(border, bg) * 0.5)) return found
  }
  return i
}

interface Line {
  /** coordonnée = a × t + b */
  a: number
  b: number
}

/** Droite robuste par moindres carrés, mesures aberrantes écartées. */
function robustLine(points: Array<[number, number]>, strict = false): Line | null {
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
  // Mode strict (gros plans) : affinage autour du consensus seulement, pour qu'une
  // moitié de mesures prises ailleurs (main, objet, motif) ne fasse pas pencher la droite.
  if (strict) {
    const ts = points.map((p) => p[0])
    const band = Math.max(3, (Math.max(...ts) - Math.min(...ts)) * 0.02)
    for (let pass = 0; pass < 2; pass += 1) {
      const kept = points.filter(([t, v]) => Math.abs(v - (line.a * t + line.b)) <= band)
      if (kept.length < 6) return null
      line = fit(kept)
    }
    return Math.abs(line.a) <= 0.22 ? line : null
  }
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

/** Bleu de la bordure du verso (même foncé, même sur fond noir). */
function isBackBlue(c: RGB): boolean {
  return c[2] > 40 && c[2] > c[0] + 22 && c[2] > c[1] + 4
}

/**
 * Bord d'un VERSO le long d'une ligne : premier pixel du bleu de la bordure. Bien plus
 * sûr que le contraste quand la bordure bleu marine se confond avec un fond sombre.
 * null si le fond lui-même est bleu (on retombe alors sur la détection générale).
 */
function backEdge(profile: RGB[], refCount: number): number | null {
  if (profile.slice(0, refCount).some(isBackBlue)) return null
  for (let i = refCount; i < profile.length - 3; i += 1) {
    if (isBackBlue(profile[i]!) && isBackBlue(profile[i + 1]!) && isBackBlue(profile[i + 2]!)) {
      // Le bleu doit tenir sur la largeur de la bordure (sinon : objet bleu isolé).
      let blue = 0
      const span = Math.min(profile.length, i + 8)
      for (let j = i; j < span; j += 1) if (isBackBlue(profile[j]!)) blue += 1
      if (blue >= (span - i) * 0.75) return i
    }
  }
  return null
}

/** Contour du verso, repéré par sa bordure bleue. */
function detectBackOuterFrame(px: Pixels): FrameCorners | null {
  return detectOuterFrame(px, backEdge)
}

/** Contour de la carte (photo avec un peu de fond autour). */
function detectOuterFrame(
  px: Pixels,
  edgeOf: (profile: RGB[], refCount: number) => number | null = cardEdge,
): FrameCorners | null {
  const { w, h } = px
  const ref = Math.max(2, Math.round(Math.min(w, h) * 0.012))
  const rows = linspace(h * 0.22, h * 0.78, 21)
  const cols = linspace(w * 0.22, w * 0.78, 21)
  // Pour chaque côté : le premier bord rencontré depuis l'extérieur, et le suivant.
  // Sur un fond à motifs ou un tapis posé sur la table, le premier bord peut être celui
  // du tapis ; le bon est alors le suivant (choisi plus bas grâce aux proportions).
  type Pts = Array<[number, number]>
  const sides = { L: [[], []] as Pts[], R: [[], []] as Pts[], T: [[], []] as Pts[], B: [[], []] as Pts[] }
  const gap = Math.max(4, ref)
  const both = (profile: RGB[]): [number | null, number | null] => {
    const e = edgeOf(profile, ref)
    if (e == null) return [null, null]
    const start = e + gap
    if (start >= profile.length - ref - 6) return [e, null]
    const e2 = edgeOf(profile.slice(start), ref)
    return [e, e2 == null ? null : Math.max(start, e2 + start)]
  }
  const push = (side: Pts[], t: number, vals: [number | null, number | null], map: (v: number) => number) => {
    if (vals[0] != null) side[0]!.push([t, map(vals[0])])
    if (vals[1] != null) side[1]!.push([t, map(vals[1])])
  }

  for (const y of rows) {
    const left: RGB[] = []
    for (let x = 0; x < w * 0.4; x += 1) left.push(px.at(x, y))
    push(sides.L, y, both(left), (v) => v)
    const right: RGB[] = []
    for (let x = w - 1; x > w * 0.6; x -= 1) right.push(px.at(x, y))
    push(sides.R, y, both(right), (v) => w - 1 - v)
  }
  for (const x of cols) {
    const top: RGB[] = []
    for (let y = 0; y < h * 0.4; y += 1) top.push(px.at(x, y))
    push(sides.T, x, both(top), (v) => v)
    const bottom: RGB[] = []
    for (let y = h - 1; y > h * 0.6; y -= 1) bottom.push(px.at(x, y))
    push(sides.B, x, both(bottom), (v) => h - 1 - v)
  }

  const lines = (pts: Pts[]) => [robustLine(pts[0]!), robustLine(pts[1]!)] as const
  const Ls = lines(sides.L)
  const Rs = lines(sides.R)
  const Ts = lines(sides.T)
  const Bs = lines(sides.B)

  let best: { score: number; frame: FrameCorners } | null = null
  for (let mask = 0; mask < 16; mask += 1) {
    const L = Ls[mask & 1]
    const R = Rs[(mask >> 1) & 1]
    const T = Ts[(mask >> 2) & 1]
    const B = Bs[(mask >> 3) & 1]
    if (!L || !R || !T || !B) continue
    const tl = intersect(L, T)
    const tr = intersect(R, T)
    const br = intersect(R, B)
    const bl = intersect(L, B)
    if (!tl || !tr || !br || !bl) continue
    // Contrôle : proportions d'une vraie carte (63 × 88 mm) et taille plausible.
    const width = (Math.hypot(tr.x - tl.x, tr.y - tl.y) + Math.hypot(br.x - bl.x, br.y - bl.y)) / 2
    const height = (Math.hypot(bl.x - tl.x, bl.y - tl.y) + Math.hypot(br.x - tr.x, br.y - tr.y)) / 2
    if (width < w * 0.35 || height < h * 0.35) continue
    const ratioErr = Math.abs(width / height - CARD_RATIO) / CARD_RATIO
    if (ratioErr > 0.1) continue
    // Côtés opposés à peu près parallèles (perspective modérée).
    const skew = Math.abs(L.a - R.a) + Math.abs(T.a - B.a)
    const secondaries = (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1)
    const score = ratioErr + skew * 0.5 + secondaries * 0.025
    if (!best || score < best.score) {
      const norm = (p: FramePoint): FramePoint => clampFramePoint({ x: p.x / w, y: p.y / h })
      best = { score, frame: { tl: norm(tl), tr: norm(tr), br: norm(br), bl: norm(bl) } }
    }
  }
  return best?.frame ?? null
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

/** Valeur la plus soutenue parmi des mesures (groupe le plus nombreux à ±0,6 %). */
function consensus(values: number[], lanes: number, innermost = false): number | null {
  if (innermost) {
    const need = Math.max(5, Math.ceil(lanes * 0.22))
    const sorted = [...values].sort((a, b) => a - b)
    for (const v of sorted) {
      const group = values.filter((x) => x >= v && x - v <= 0.008)
      if (group.length >= need) return median(group)
    }
    return null
  }
  let best: number[] = []
  for (const v of values) {
    const group = values.filter((x) => Math.abs(x - v) <= 0.006)
    if (group.length > best.length) best = group
  }
  if (best.length < Math.max(6, Math.ceil(lanes * 0.4))) return null
  return median(best)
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
  // Lignes sur presque toute la longueur du côté : sur les cartes récentes, le cadre
  // intérieur argenté n'est visible qu'en partie (l'illustration le cache ailleurs).
  const lanes = linspace(0.15, 0.85, 29)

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

  // Valeur retenue : le groupe de mesures le plus nombreux (à ±0,6 % près). Quelques
  // lignes qui tombent sur un détail de l'illustration ne font plus tout échouer (avant,
  // une dispersion suffisait pour laisser le centrage à 50/50 par défaut).
  // Bordure = le premier cadre en partant du bord : le groupe de mesures le plus PROCHE
  // du bord qui revient assez souvent (le cadre de l'illustration, plus loin, ne compte pas).
  const value = consensus(found, lanes.length, true)
  if (value == null) return null
  // Trop près du bord = c'est le bord de la carte, pas celui de l'illustration.
  if (value < 0.015 || value > 0.12) return null
  return clampInset(value)
}

/**
 * Largeur de la bordure bleue du verso, d'un côté : on part du bord de la carte et on
 * cherche où le bleu foncé uni laisse place à l'illustration (tourbillon plus clair).
 */
function detectBackInset(px: Pixels, frame: FrameCorners, side: keyof BorderInsets): number | null {
  const steps = 140
  const maxDepth = 0.13
  const start = 0.006
  const found: number[] = []
  for (const lane of linspace(0.25, 0.75, 21)) {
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
    // Couleur de la bordure : là où le bleu est franc, près du bord.
    const borderPart = profile.slice(2, 16).filter(isBackBlue)
    if (borderPart.length < 6) continue
    const border = medianColor(borderPart)
    const lum = (c: RGB) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
    const bl = lum(border)
    for (let i = 6; i < profile.length - 3; i += 1) {
      const out = (c: RGB) => dist(c, border) > 60 || lum(c) > bl + 30
      if (out(profile[i]!) && out(profile[i + 1]!) && out(profile[i + 2]!)) {
        found.push(start + ((maxDepth - start) * i) / steps)
        break
      }
    }
  }
  const value = consensus(found, 21)
  if (value == null || value < 0.015 || value > 0.12) return null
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
  side?: 'front' | 'back',
): Promise<AutoDetectResult> {
  try {
    const img = await loadImage(imageSrc)
    const px = new Pixels(img)
    const backFrame = side === 'back' ? detectBackOuterFrame(px) : null
    if (backFrame) {
      const insets = {
        left: detectBackInset(px, backFrame, 'left'),
        right: detectBackInset(px, backFrame, 'right'),
        top: detectBackInset(px, backFrame, 'top'),
        bottom: detectBackInset(px, backFrame, 'bottom'),
      }
      const ok = (a: number | null, b: number | null) => a != null && b != null && Math.max(a, b) / (a + b) <= 0.8
      return {
        frame: backFrame,
        confident: !knownFrame || framesClose(backFrame, knownFrame),
        insets:
          ok(insets.left, insets.right) && ok(insets.top, insets.bottom)
            ? (insets as BorderInsets)
            : null,
      }
    }
    const detected = detectOuterFrame(px)
    const area = (f: FrameCorners) => (f.tr.x - f.tl.x + f.br.x - f.bl.x) * (f.bl.y - f.tl.y + f.br.y - f.tr.y)
    const frame =
      knownFrame && (!detected || area(detected) < area(knownFrame) * 0.9)
        ? knownFrame
        : (detected ?? fullPhotoFrame(px))
    const confident = Boolean(detected) && (!knownFrame || framesClose(detected!, knownFrame))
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
    return { frame, insets, confident }
  } catch {
    return { frame: null, insets: null }
  }
}


/**
 * Contour de la carte (4 coins, en fraction de l'image) sur une image déjà chargée.
 * `side` = 'back' : on cherche d'abord la bordure bleue du verso.
 */
export function detectCardFrame(
  image: HTMLCanvasElement | HTMLImageElement,
  side?: 'front' | 'back',
): FrameCorners | null {
  try {
    const px = new Pixels(image)
    const found = (side === 'back' ? detectBackOuterFrame(px) : null) ?? detectOuterFrame(px)
    if (found) return found
    // Pas trouvé : nouvel essai avec la luminosité réglée automatiquement.
    const lit = new Pixels(image, true)
    return (side === 'back' ? detectBackOuterFrame(lit) : null) ?? detectOuterFrame(lit)
  } catch {
    return null
  }
}

export type CornerKey = 'tl' | 'tr' | 'br' | 'bl'

export interface CornerCloseup {
  /** Coin trouvé sur l'image (deux bords de la carte qui se croisent). */
  found: boolean
  /** Position du coin dans l'image (0..1), quand il est trouvé. */
  at?: { x: number; y: number }
  /** Bords mal suivis (mesures dispersées, angle pas droit) : vue à ne pas compter. */
  unsure?: boolean
  /** Les deux bords vus (segments, 0..1 dans l'image), pour les montrer à l'écran. */
  edges?: Array<{ x1: number; y1: number; x2: number; y2: number }>
  /** Part de points blanchis le long des deux bords, près du coin. */
  share?: number
  grade?: number
}

/**
 * Gros plan d'un coin : on retourne l'image pour que le coin visé soit toujours « en
 * haut à gauche », on retrouve les deux bords de la carte, puis on cherche le
 * blanchiment le long de ces bords près du coin. Un coin vu de près fait des
 * centaines de pixels, contre une dizaine sur une photo de la carte entière.
 */
/**
 * Bord de la carte sur un gros plan : la marche la plus nette (le bord est un saut franc),
 * et pas le premier changement de couleur. Une lampe éclaire le fond en dégradé, ce qui
 * faisait prendre un coin dans le fond ; les petits points du tapis sont écartés aussi
 * (la nouvelle couleur doit durer après la marche).
 */
function closeupEdge(profile: RGB[], refCount: number): number | null {
  const k = 3
  const n = profile.length
  if (n < refCount + 2 * k + 8) return null
  const grad: number[] = new Array(n).fill(0)
  for (let i = k; i < n - k; i += 1) grad[i] = dist(profile[i - k]!, profile[i + k]!)
  const maxG = Math.max(...grad)
  if (maxG < 60) return null
  const sustain = Math.max(8, Math.round(n * 0.04))
  for (let i = Math.max(refCount, k); i < n - k - sustain; i += 1) {
    if (grad[i]! < Math.max(60, maxG * 0.45)) continue
    // Sommet local de la marche.
    let j = i
    while (j + 1 < n - k && grad[j + 1]! > grad[j]!) j += 1
    const before = profile[Math.max(0, j - k)]!
    let far = 0
    for (let t = j + k; t < j + k + sustain && t < n; t += 1) if (dist(profile[t]!, before) > grad[j]! * 0.5) far += 1
    if (far >= sustain * 0.8) return j
    i = j + k
  }
  return null
}

export function analyzeCornerCloseup(image: HTMLCanvasElement, corner: CornerKey, lit = false): CornerCloseup {
  // Coin introuvable : nouvel essai avec la luminosité réglée automatiquement.
  const retry = (): CornerCloseup => (lit ? { found: false } : analyzeCornerCloseup(image, corner, true))
  const iw = image.width
  const ih = image.height
  const scale = Math.min(1, MAX_SIDE / Math.max(iw, ih))
  const flipped = document.createElement('canvas')
  flipped.width = Math.max(1, Math.round(iw * scale))
  flipped.height = Math.max(1, Math.round(ih * scale))
  const fctx = flipped.getContext('2d')
  if (!fctx) return { found: false }
  const fx = corner === 'tr' || corner === 'br' ? -1 : 1
  const fy = corner === 'bl' || corner === 'br' ? -1 : 1
  fctx.translate(fx < 0 ? flipped.width : 0, fy < 0 ? flipped.height : 0)
  fctx.scale(fx, fy)
  fctx.drawImage(image, 0, 0, flipped.width, flipped.height)
  const px = new Pixels(flipped, lit)
  const { w, h } = px
  const s = Math.min(w, h)
  const ref = Math.max(2, Math.round(s * 0.012))

  const leftPts: Array<[number, number]> = []
  for (const y of linspace(h * 0.55, h * 0.97, 19)) {
    const row: RGB[] = []
    for (let x = 0; x < w * 0.85; x += 1) row.push(px.at(x, y))
    const e = closeupEdge(row, ref)
    if (e != null) leftPts.push([y, e])
  }
  const topPts: Array<[number, number]> = []
  for (const x of linspace(w * 0.55, w * 0.97, 19)) {
    const col: RGB[] = []
    for (let y = 0; y < h * 0.85; y += 1) col.push(px.at(x, y))
    const e = closeupEdge(col, ref)
    if (e != null) topPts.push([x, e])
  }
  const L = robustLine(leftPts, true)
  const T = robustLine(topPts, true)
  if (!L || !T) return retry()
  const c = intersect(L, T)
  if (!c) return retry()
  const unflip = (x: number, y: number) => ({ x: fx < 0 ? 1 - x / w : x / w, y: fy < 0 ? 1 - y / h : y / h })
  const seenAt = unflip(c.x, c.y)
  // Bords vus, du coin jusqu'au bout de l'image, pour le guide à l'écran.
  const topEnd = unflip(w, T.a * w + T.b)
  const leftEnd = unflip(L.a * h + L.b, h)
  const edges = [
    { x1: seenAt.x, y1: seenAt.y, x2: topEnd.x, y2: topEnd.y },
    { x1: seenAt.x, y1: seenAt.y, x2: leftEnd.x, y2: leftEnd.y },
  ]
  if (c.x < w * 0.03 || c.x > w * 0.7 || c.y < h * 0.03 || c.y > h * 0.7) {
    return lit ? { found: false, at: seenAt, edges } : { ...retry(), at: seenAt, edges }
  }
  // Les deux bords doivent être bien suivis (presque toutes les mesures sur la droite) et
  // former un angle droit : sinon les traits bleus ne collent pas à la carte et la vue
  // ne compte pas (avant, elle était gardée quand même).
  const tolPx = Math.max(3, s * 0.006)
  const onLine = (pts: Array<[number, number]>, ln: Line) =>
    pts.filter(([t, v]) => Math.abs(v - (ln.a * t + ln.b)) <= tolPx).length / Math.max(1, pts.length)
  const square = Math.abs(T.a + L.a) <= 0.1
  const tracked =
    onLine(leftPts, L) >= 0.6 && onLine(topPts, T) >= 0.6 && leftPts.length >= 12 && topPts.length >= 12
  if (!square || !tracked) {
    const again = lit ? null : analyzeCornerCloseup(image, corner, true)
    if (again && again.found && !again.unsure) return again
    return { found: false, unsure: true, at: seenAt, edges }
  }

  const norm = (x: number, y: number) => {
    const n = Math.hypot(x, y) || 1
    return { x: x / n, y: y / n }
  }
  // Bord du haut : y = aT·x + bT ; bord gauche : x = aL·y + bL.
  const dirTop = norm(1, T.a)
  const inTop = norm(-T.a, 1)
  const dirLeft = norm(L.a, 1)
  const inLeft = norm(1, -L.a)
  const at = (o: { x: number; y: number }, d: { x: number; y: number }, t: number, n: { x: number; y: number }, depth: number) =>
    px.at(o.x + d.x * t + n.x * depth, o.y + d.y * t + n.y * depth)

  // Fond : au-dessus du bord du haut et à gauche du bord gauche.
  const bgSamples: RGB[] = []
  for (const t of linspace(s * 0.15, s * 0.35, 8)) {
    bgSamples.push(at(c, dirTop, t, inTop, -Math.min(c.y * 0.5, s * 0.04)))
    bgSamples.push(at(c, dirLeft, t, inLeft, -Math.min(c.x * 0.5, s * 0.04)))
  }
  const bg = medianColor(bgSamples)

  // Couleur de la bordure, plus loin du coin (là où l'usure est rare).
  const refSamples: RGB[] = []
  for (const t of linspace(s * 0.32, s * 0.5, 10)) {
    for (const depth of [s * 0.01, s * 0.016]) {
      refSamples.push(at(c, dirTop, t, inTop, depth), at(c, dirLeft, t, inLeft, depth))
    }
  }
  const lum = (k: RGB) => k[0] * 0.3 + k[1] * 0.59 + k[2] * 0.11
  const sat = (k: RGB) => Math.max(...k) - Math.min(...k)
  const refLum = median(refSamples.map(lum))
  const refSat = median(refSamples.map(sat))
  const pale = refSat < 28 || (refLum > 190 && refSat < 35)
  // Bordure presque blanche : le blanchiment ne se voit pas.
  if (pale && refLum > 200) return { found: true, at: seenAt, edges }
  const whitish = (k: RGB) =>
    lum(k) > refLum + (pale ? 55 : 38) && sat(k) < Math.max(pale ? 14 : 20, refSat * 0.55)

  let total = 0
  let white = 0
  const R = s * 0.3
  const band = s * 0.022
  for (const [o, d, n] of [
    [c, dirTop, inTop],
    [c, dirLeft, inLeft],
  ] as const) {
    for (let t = 0; t <= R; t += 1.5) {
      for (let depth = 1.5; depth <= band; depth += 1.5) {
        const k = at(o, d, t, n, depth)
        // Arrondi du coin : ces points sont du fond, pas de la carte.
        if (dist(k, bg) < 45 && !whitish(k)) continue
        total += 1
        if (!whitish(k)) continue
        // Reflet : il déborde vers l'intérieur ; le blanchiment reste collé au bord.
        if (whitish(at(o, d, t, n, depth + s * 0.028))) continue
        white += 1
      }
    }
  }
  if (total < 50) return { found: false, at: seenAt, edges }
  const share = white / total
  return { found: true, at: seenAt, edges, share, grade: Math.max(8, gradeFromWhitening(share)) }
}

export interface EdgeNick {
  /** Zone du pré-grade (ex. back-edge-t, front-corner-tl). */
  zone: string
  /** Position dans la photo (0..1). */
  x: number
  y: number
  /** Profondeur de l'entaille, en part de la largeur de la carte. */
  depth: number
}

/**
 * Éclats, entailles et déchirures sur les tranches : le bord de la carte, suivi sur
 * une centaine de lignes par côté, doit être droit. Un creux net vers l'intérieur
 * sur quelques lignes de suite = un morceau de carton manquant.
 */
export async function findEdgeNicks(
  imageSrc: string,
  frame: FrameCorners,
  face: 'front' | 'back',
): Promise<EdgeNick[]> {
  try {
    const img = await loadImage(imageSrc)
    const px = new Pixels(img)
    const nicks: EdgeNick[] = []
    // Hors des coins arrondis (leur courbe passerait pour un creux).
    const lanes = linspace(0.07, 0.93, 131)
    const reach = 0.035
    const steps = 90
    for (const side of ['top', 'bottom', 'left', 'right'] as const) {
      const pos: Array<number | null> = []
      for (const lane of lanes) {
        const profile: RGB[] = []
        for (let i = 0; i <= steps; i += 1) {
          // De l'extérieur (fond) vers l'intérieur de la carte.
          const d = -reach + (2 * reach * i) / steps
          const [u, v] =
            side === 'top' ? [lane, d] : side === 'bottom' ? [lane, 1 - d] : side === 'left' ? [d, lane] : [1 - d, lane]
          const p = bilinear(frame, u, v)
          profile.push(px.at(p.x * px.w, p.y * px.h))
        }
        const e = face === 'back' ? backEdge(profile, 4) : cardEdge(profile, 4)
        pos.push(e == null ? null : -reach + (2 * reach * e) / steps)
      }
      const pts = pos
        .map((d, i) => (d == null ? null : ([lanes[i]!, d] as [number, number])))
        .filter((p): p is [number, number] => p != null)
      if (pts.length < 60) continue
      // Droite de référence (le bord sain) : médiane locale, robuste aux creux.
      const window = 15
      let run: number[] = []
      const flush = () => {
        if (run.length >= 2 && run.length <= 12) {
          const mid = run[Math.floor(run.length / 2)]!
          const lane = lanes[mid]!
          const depth = Math.max(...run.map((i) => (pos[i] ?? 0) - localMedian(i)))
          // Zone : coin si près d'un bout de la tranche, sinon la tranche.
          const end = lane < 0.12 ? 'start' : lane > 0.88 ? 'end' : null
          const sideKey = side === 'top' ? 't' : side === 'bottom' ? 'b' : side === 'left' ? 'l' : 'r'
          const corner =
            end == null
              ? null
              : side === 'top'
                ? end === 'start' ? 'tl' : 'tr'
                : side === 'bottom'
                  ? end === 'start' ? 'bl' : 'br'
                  : side === 'left'
                    ? end === 'start' ? 'tl' : 'bl'
                    : end === 'start' ? 'tr' : 'br'
          const [u, v] =
            side === 'top' ? [lane, 0] : side === 'bottom' ? [lane, 1] : side === 'left' ? [0, lane] : [1, lane]
          const p = bilinear(frame, u, v)
          nicks.push({
            zone: corner ? `${face}-corner-${corner}` : `${face}-edge-${sideKey}`,
            x: p.x,
            y: p.y,
            depth,
          })
        }
        run = []
      }
      const localMedian = (i: number) => {
        const vals: number[] = []
        for (let j = Math.max(0, i - window); j <= Math.min(pos.length - 1, i + window); j += 1) {
          if (pos[j] != null) vals.push(pos[j]!)
        }
        return median(vals)
      }
      // Bord mal suivi (fond chargé, main, sleeve) : mesures trop dispersées, on ne
      // conclut rien sur ce côté plutôt que d'inventer des éclats.
      const residuals: number[] = []
      for (let i = 0; i < pos.length; i += 1) {
        if (pos[i] != null) residuals.push(Math.abs(pos[i]! - localMedian(i)))
      }
      if (median(residuals) > 0.0015 || pts.length < lanes.length * 0.8) continue
      for (let i = 0; i < pos.length; i += 1) {
        const d = pos[i]
        // Creux vers l'intérieur d'au moins 0,5 % de la carte (≈ 0,3 mm).
        // Au-delà de 2 % (≈ la bordure), c'est le suivi du bord qui a sauté sur
        // l'illustration, pas un morceau de carte manquant.
        const dev = d == null ? 0 : d - localMedian(i)
        if (dev > 0.005 && dev < 0.02) run.push(i)
        else flush()
      }
      flush()
    }
    return nicks.slice(0, 8)
  } catch {
    return []
  }
}
