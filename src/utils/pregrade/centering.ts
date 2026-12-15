import type {
  BorderInsets,
  CenteringMeasure,
  FrameCorners,
  FramePoint,
  PreGradeSide,
} from './types'
import { DEFAULT_FRAME } from './types'

/** Transforme deux bordures en ratio type 55/45 (le plus large en premier). */
export function borderPairToRatio(a: number, b: number): { major: number; minor: number } {
  const sum = a + b
  if (sum <= 0.0001) return { major: 50, minor: 50 }
  const leftShare = Math.round((a / sum) * 100)
  const rightShare = 100 - leftShare
  const major = Math.max(leftShare, rightShare)
  const minor = Math.min(leftShare, rightShare)
  return { major, minor }
}

export function formatRatio(pair: { major: number; minor: number }): string {
  return `${pair.major}/${pair.minor}`
}

/**
 * Seuils de centrage PSA (pire ratio « major », ex. 56 pour 56/44).
 *
 * Recto :
 *   ≤55/45 → 10
 *   ≤60/40 → 9
 *   ≤65/35 → 8
 *   ≤70/30 → 7
 *   ≤80/20 → 6
 *   ≤85/15 → 5
 *   sinon  → 4
 *
 * Verso :
 *   ≤75/25 → 10
 *   ≤90/10 → 9
 *   sinon  → 8 (plafond)
 */
export const CENTERING_THRESHOLDS = {
  front: [
    { maxMajor: 55, grade: 10 },
    { maxMajor: 60, grade: 9 },
    { maxMajor: 65, grade: 8 },
    { maxMajor: 70, grade: 7 },
    { maxMajor: 80, grade: 6 },
    { maxMajor: 85, grade: 5 },
  ],
  back: [
    { maxMajor: 75, grade: 10 },
    { maxMajor: 90, grade: 9 },
  ],
  backFloor: 8,
} as const

/** Limite « major » pour un PSA 10 selon la face. */
export function psa10CenteringLimit(side: PreGradeSide): number {
  return side === 'front' ? 55 : 75
}

export function gradeFromWorstRatio(worstMajor: number, side: PreGradeSide): number {
  const table = side === 'front' ? CENTERING_THRESHOLDS.front : CENTERING_THRESHOLDS.back
  for (const row of table) {
    if (worstMajor <= row.maxMajor) return row.grade
  }
  return side === 'back' ? CENTERING_THRESHOLDS.backFloor : 4
}

export function measureCentering(insets: BorderInsets, side: PreGradeSide): CenteringMeasure {
  const lr = borderPairToRatio(insets.left, insets.right)
  const tb = borderPairToRatio(insets.top, insets.bottom)
  const worstMajor = Math.max(lr.major, tb.major)
  const suggestedGrade = gradeFromWorstRatio(worstMajor, side)
  return {
    lr,
    tb,
    worstMajor,
    label: `G/D ${formatRatio(lr)} · H/B ${formatRatio(tb)}`,
    suggestedGrade,
  }
}

/** Pourcentage de bordure → style inset du guide (mint). */
export function insetsToGuideStyle(insets: BorderInsets): {
  left: string
  right: string
  top: string
  bottom: string
} {
  return {
    left: `${insets.left * 100}%`,
    right: `${insets.right * 100}%`,
    top: `${insets.top * 100}%`,
    bottom: `${insets.bottom * 100}%`,
  }
}

export function clampInset(value: number): number {
  return Math.min(0.35, Math.max(0.01, value))
}

/**
 * Coins du cadre : on autorise toute la photo, jusqu'au bord exact. Une carte
 * collée au bord de l'image (photo recadrée serré) doit pouvoir être cadrée.
 */
export function clampFrameCoord(value: number): number {
  return Math.min(1, Math.max(0, Math.round(value * 10000) / 10000))
}

export function clampFramePoint(point: FramePoint): FramePoint {
  return { x: clampFrameCoord(point.x), y: clampFrameCoord(point.y) }
}

function isFramePoint(value: unknown): value is FramePoint {
  return (
    !!value &&
    typeof value === 'object' &&
    typeof (value as FramePoint).x === 'number' &&
    typeof (value as FramePoint).y === 'number'
  )
}

export function cloneDefaultFrame(): FrameCorners {
  return {
    tl: { ...DEFAULT_FRAME.tl },
    tr: { ...DEFAULT_FRAME.tr },
    br: { ...DEFAULT_FRAME.br },
    bl: { ...DEFAULT_FRAME.bl },
  }
}

/** Cadre trop plat / écrasé (ex. brouillon corrompu) → inutilisable. */
export function isDegenerateFrame(frame: FrameCorners): boolean {
  const xs = [frame.tl.x, frame.tr.x, frame.br.x, frame.bl.x]
  const ys = [frame.tl.y, frame.tr.y, frame.br.y, frame.bl.y]
  return Math.max(...xs) - Math.min(...xs) < 0.18 || Math.max(...ys) - Math.min(...ys) < 0.22
}

export function normalizeFrame(raw?: Partial<FrameCorners> | null): FrameCorners {
  if (!raw) return cloneDefaultFrame()
  const next = {
    tl: clampFramePoint(isFramePoint(raw.tl) ? raw.tl : DEFAULT_FRAME.tl),
    tr: clampFramePoint(isFramePoint(raw.tr) ? raw.tr : DEFAULT_FRAME.tr),
    br: clampFramePoint(isFramePoint(raw.br) ? raw.br : DEFAULT_FRAME.br),
    bl: clampFramePoint(isFramePoint(raw.bl) ? raw.bl : DEFAULT_FRAME.bl),
  }
  return isDegenerateFrame(next) ? cloneDefaultFrame() : next
}

export type FrameEdgeKey = 'top' | 'right' | 'bottom' | 'left'

/** Déplace un côté entier (pour agrandir/réduire facilement). */
export function setFrameEdge(
  frame: FrameCorners,
  edge: FrameEdgeKey,
  point: FramePoint,
): FrameCorners {
  if (edge === 'top') {
    return {
      ...frame,
      tl: clampFramePoint({ x: frame.tl.x, y: point.y }),
      tr: clampFramePoint({ x: frame.tr.x, y: point.y }),
    }
  }
  if (edge === 'bottom') {
    return {
      ...frame,
      bl: clampFramePoint({ x: frame.bl.x, y: point.y }),
      br: clampFramePoint({ x: frame.br.x, y: point.y }),
    }
  }
  if (edge === 'left') {
    return {
      ...frame,
      tl: clampFramePoint({ x: point.x, y: frame.tl.y }),
      bl: clampFramePoint({ x: point.x, y: frame.bl.y }),
    }
  }
  return {
    ...frame,
    tr: clampFramePoint({ x: point.x, y: frame.tr.y }),
    br: clampFramePoint({ x: point.x, y: frame.br.y }),
  }
}

export function frameEdgeMidpoint(frame: FrameCorners, edge: FrameEdgeKey): FramePoint {
  if (edge === 'top') return { x: (frame.tl.x + frame.tr.x) / 2, y: (frame.tl.y + frame.tr.y) / 2 }
  if (edge === 'bottom') return { x: (frame.bl.x + frame.br.x) / 2, y: (frame.bl.y + frame.br.y) / 2 }
  if (edge === 'left') return { x: (frame.tl.x + frame.bl.x) / 2, y: (frame.tl.y + frame.bl.y) / 2 }
  return { x: (frame.tr.x + frame.br.x) / 2, y: (frame.tr.y + frame.br.y) / 2 }
}

export function cloneFrame(frame: FrameCorners): FrameCorners {
  return {
    tl: { ...frame.tl },
    tr: { ...frame.tr },
    br: { ...frame.br },
    bl: { ...frame.bl },
  }
}

function lerpPoint(a: FramePoint, b: FramePoint, t: number): FramePoint {
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
  }
}

/** Mappe une coordonnée UV (0–1) dans le quadrilatère de la carte. */
export function frameBilinear(frame: FrameCorners, u: number, v: number): FramePoint {
  const top = lerpPoint(frame.tl, frame.tr, u)
  const bottom = lerpPoint(frame.bl, frame.br, u)
  return lerpPoint(top, bottom, v)
}

/** Contour intérieur (zone imprimée) à partir des bordures. */
export function innerFrameCorners(frame: FrameCorners, insets: BorderInsets): FrameCorners {
  return {
    tl: frameBilinear(frame, insets.left, insets.top),
    tr: frameBilinear(frame, 1 - insets.right, insets.top),
    br: frameBilinear(frame, 1 - insets.right, 1 - insets.bottom),
    bl: frameBilinear(frame, insets.left, 1 - insets.bottom),
  }
}

export function frameToSvgPoints(frame: FrameCorners): string {
  return [frame.tl, frame.tr, frame.br, frame.bl]
    .map((p) => `${(p.x * 100).toFixed(2)},${(p.y * 100).toFixed(2)}`)
    .join(' ')
}

/** Contour pour un trou evenodd (assombrir hors carte). */
export function frameToSvgPath(frame: FrameCorners): string {
  const pts = [frame.tl, frame.tr, frame.br, frame.bl].map(
    (p) => `${(p.x * 100).toFixed(2)} ${(p.y * 100).toFixed(2)}`,
  )
  return `M${pts[0]} L${pts[1]} L${pts[2]} L${pts[3]} Z`
}

export function moveFrame(frame: FrameCorners, dx: number, dy: number): FrameCorners {
  const moved = {
    tl: { x: frame.tl.x + dx, y: frame.tl.y + dy },
    tr: { x: frame.tr.x + dx, y: frame.tr.y + dy },
    br: { x: frame.br.x + dx, y: frame.br.y + dy },
    bl: { x: frame.bl.x + dx, y: frame.bl.y + dy },
  }
  const xs = [moved.tl.x, moved.tr.x, moved.br.x, moved.bl.x]
  const ys = [moved.tl.y, moved.tr.y, moved.br.y, moved.bl.y]
  const minX = Math.min(...xs)
  const maxX = Math.max(...xs)
  const minY = Math.min(...ys)
  const maxY = Math.max(...ys)
  let ox = 0
  let oy = 0
  if (minX < 0) ox = 0 - minX
  if (maxX > 1) ox = 1 - maxX
  if (minY < 0) oy = 0 - minY
  if (maxY > 1) oy = 1 - maxY
  return {
    tl: clampFramePoint({ x: moved.tl.x + ox, y: moved.tl.y + oy }),
    tr: clampFramePoint({ x: moved.tr.x + ox, y: moved.tr.y + oy }),
    br: clampFramePoint({ x: moved.br.x + ox, y: moved.br.y + oy }),
    bl: clampFramePoint({ x: moved.bl.x + ox, y: moved.bl.y + oy }),
  }
}

export type FrameCornerKey = keyof FrameCorners

export function setFrameCorner(
  frame: FrameCorners,
  key: FrameCornerKey,
  point: FramePoint,
): FrameCorners {
  return { ...frame, [key]: clampFramePoint(point) }
}
