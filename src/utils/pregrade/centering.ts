import type { BorderInsets, CenteringMeasure, PreGradeSide } from './types'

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
 * Sous-note centrage PSA (avec demi-points).
 * Recto : ≤55/45 → 10, proche limite → 9,5, 60/40 → 9, etc.
 * Verso : plus tolérant (≤75/25 → 10).
 */
export function gradeFromWorstRatio(worstMajor: number, side: PreGradeSide): number {
  if (side === 'back') {
    if (worstMajor <= 75) return 10
    if (worstMajor <= 78) return 9.5
    if (worstMajor <= 80) return 9
    if (worstMajor <= 85) return 8
    if (worstMajor <= 90) return 7
    return 6
  }
  if (worstMajor <= 55) return 10
  if (worstMajor <= 57) return 9.5
  if (worstMajor <= 60) return 9
  if (worstMajor <= 62) return 8.5
  if (worstMajor <= 65) return 8
  if (worstMajor <= 70) return 7
  if (worstMajor <= 75) return 6
  if (worstMajor <= 80) return 5
  return 4
}

export function measureCentering(insets: BorderInsets, side: PreGradeSide): CenteringMeasure {
  const lr = borderPairToRatio(insets.left, insets.right)
  const tb = borderPairToRatio(insets.top, insets.bottom)
  const worst = Math.max(lr.major, tb.major)
  const suggestedGrade = gradeFromWorstRatio(worst, side)
  return {
    lr,
    tb,
    label: `G/D ${formatRatio(lr)} · H/B ${formatRatio(tb)}`,
    suggestedGrade,
  }
}

export function clampInset(value: number): number {
  return Math.min(0.35, Math.max(0.01, value))
}
