/** Libellé de durée réellement utilisée pour une variation de prix. */

function parseDay(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number)
  if (!y || !m || !d) return 0
  return Date.UTC(y, m - 1, d)
}

/** Nombre de jours calendaires entre deux dates AAAA-MM-JJ. */
export function daysBetweenIso(fromIso: string, toIso: string): number | null {
  const from = parseDay(fromIso)
  const to = parseDay(toIso)
  if (!from || !to) return null
  return Math.round((to - from) / 86_400_000)
}

/**
 * Durée lisible. 1 jour = 24 heures, 365 jours = 1 an, 1825 jours = 5 ans.
 * Les autres écarts restent en jours : on n’arrondit pas vers une période choisie.
 */
export function periodLabelFromDays(days: number): string | null {
  if (!Number.isFinite(days) || days < 0) return null
  const n = Math.round(days)
  if (n === 0) return null
  if (n === 1) return '24 heures'
  if (n === 365) return '1 an'
  if (n === 1825) return '5 ans'
  return `${n} jours`
}

/** Durée entre deux dates de relevé. `null` si une date manque. */
export function periodLabelFromDates(fromIso: string, toIso: string): string | null {
  const days = daysBetweenIso(fromIso, toIso)
  if (days == null) return null
  return periodLabelFromDays(days)
}

/** Périodes des colonnes de bubbles.json : 24 h, 7 jours, 30 jours. */
export function marketPeriodLabel(period: 0 | 1 | 2): string {
  if (period === 0) return '24 heures'
  if (period === 1) return '7 jours'
  return '30 jours'
}

export function marketPeriodDays(period: 0 | 1 | 2): number {
  if (period === 0) return 1
  if (period === 1) return 7
  return 30
}
