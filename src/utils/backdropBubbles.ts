/** En dessous de 2 % en valeur absolue, la bulle n'est pas affichée. */
export const BACKDROP_MIN_ABS_CHANGE = 2
/** Rayon minimal : diamètre 56 px, assez pour voir le Pokémon. */
export const BACKDROP_MIN_RADIUS = 28
export const BACKDROP_MAX_RADIUS = 72
/** Variation à partir de laquelle la bulle atteint sa taille maximale. */
export const BACKDROP_FULL_ABS_CHANGE = 50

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
