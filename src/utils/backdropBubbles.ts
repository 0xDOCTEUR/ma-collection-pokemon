/** En dessous de 2 % en valeur absolue, la bulle n'est pas affichée. */
export const BACKDROP_MIN_ABS_CHANGE = 2
/** Rayon minimal : diamètre 56 px, assez pour voir le Pokémon. */
export const BACKDROP_MIN_RADIUS = 28
export const BACKDROP_MAX_RADIUS = 72
/** Variation à partir de laquelle la bulle atteint sa taille maximale. */
export const BACKDROP_FULL_ABS_CHANGE = 50
/** Écart entre deux naissances : assez long pour voir chaque bulle arriver. */
export const BACKDROP_SPAWN_GAP_MS = 820
/** Vitesse d'entrée, proche d'un flottement, en pixels par image. */
export const BACKDROP_SPAWN_SPEED_MIN = 0.42
export const BACKDROP_SPAWN_SPEED_STEP = 0.04
/** Rapprochement progressif de la vitesse d'entrée vers la dérive, sans à-coup. */
export const BACKDROP_DRIFT_EASE = 0.022

/** Variation trop faible, ou absente : la bulle n'a pas d'intérêt. */
export function backdropChangeVisible(change: number | null): boolean {
  return change != null && Number.isFinite(change) && Math.abs(change) >= BACKDROP_MIN_ABS_CHANGE
}

/**
 * Taille liée à la variation absolue.
 * 2 % → rayon minimal. 50 % et plus → rayon maximal, borné par l'écran.
 * 0 si l'écran est trop petit pour le diamètre minimal.
 */
export function backdropRadiusForChange(change: number, minSide: number): number {
  const maxR = Math.min(BACKDROP_MAX_RADIUS, minSide * 0.09)
  if (maxR < BACKDROP_MIN_RADIUS) return 0
  const abs = Math.abs(change)
  const span = Math.max(0.0001, BACKDROP_FULL_ABS_CHANGE - BACKDROP_MIN_ABS_CHANGE)
  const t = Math.min(1, Math.max(0, (abs - BACKDROP_MIN_ABS_CHANGE) / span))
  return BACKDROP_MIN_RADIUS + (maxR - BACKDROP_MIN_RADIUS) * t
}

export const BACKDROP_EDGES = ['top', 'right', 'bottom', 'left'] as const
export type BackdropEdge = (typeof BACKDROP_EDGES)[number]

/** Marge hors écran : le halo et le pourcentage restent invisibles avant l'entrée. */
export function backdropOffscreenPad(radius: number): number {
  return radius * 2.2 + 18
}

/** Vitesse d'entrée douce, un peu différente d'une bulle à l'autre. */
export function backdropSpawnSpeed(index: number): number {
  return BACKDROP_SPAWN_SPEED_MIN + (index % 4) * BACKDROP_SPAWN_SPEED_STEP
}

/** Rapproche une vitesse de sa cible, sans saut. */
export function backdropEaseVelocity(current: number, target: number, ease = BACKDROP_DRIFT_EASE): number {
  return current + (target - current) * ease
}

/** Place la bulle hors écran, sur un bord différent à chaque index, avec une vitesse vers l'intérieur. */
export function backdropSpawnFromEdge(
  index: number,
  radius: number,
  width: number,
  height: number,
): { x: number; y: number; vx: number; vy: number; edge: BackdropEdge } {
  const edge = BACKDROP_EDGES[index % BACKDROP_EDGES.length]!
  const pad = backdropOffscreenPad(radius)
  const along = ((index * 37 + 11) % 100) / 100
  const speed = backdropSpawnSpeed(index)
  if (edge === 'top') {
    return {
      x: radius + along * Math.max(1, width - 2 * radius),
      y: -pad,
      vx: 0,
      vy: speed,
      edge,
    }
  }
  if (edge === 'bottom') {
    return {
      x: radius + along * Math.max(1, width - 2 * radius),
      y: height + pad,
      vx: 0,
      vy: -speed,
      edge,
    }
  }
  if (edge === 'left') {
    return {
      x: -pad,
      y: radius + along * Math.max(1, height - 2 * radius),
      vx: speed,
      vy: 0,
      edge,
    }
  }
  return {
    x: width + pad,
    y: radius + along * Math.max(1, height - 2 * radius),
    vx: -speed,
    vy: 0,
    edge,
  }
}

export function backdropFullyInside(
  x: number,
  y: number,
  radius: number,
  width: number,
  height: number,
): boolean {
  return x >= radius && x <= width - radius && y >= radius && y <= height - radius
}
