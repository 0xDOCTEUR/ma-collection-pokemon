/** Défaut entouré sur la photo d'une face (coordonnées 0..1 de l'image). */
export interface DefectMark {
  x: number
  y: number
  /** Rayon, en fraction de la largeur de l'image. */
  r: number
  type: string
  severity: DefectSeverity
}

export type DefectSeverity = 'light' | 'medium' | 'strong'

export const SEVERITIES: Array<{
  id: DefectSeverity
  label: string
  color: string
  /** Note maximale suggérée pour la zone. */
  cap: number
}> = [
  { id: 'light', label: 'Léger', color: '#f0c24b', cap: 9 },
  { id: 'medium', label: 'Visible', color: '#ff8a3d', cap: 8 },
  { id: 'strong', label: 'Net', color: '#ff4d5e', cap: 7 },
]

export function severityInfo(id: DefectSeverity) {
  return SEVERITIES.find((s) => s.id === id) ?? SEVERITIES[0]!
}

/** Types de défauts proposés, par origine. */
export const DEFECT_TYPES: Array<{ group: string; types: string[] }> = [
  {
    group: 'Manipulation',
    types: [
      'Blanchiment',
      'Coin émoussé',
      'Éclat de bord',
      'Rayure',
      'Pli',
      'Bosselure (dent)',
      'Trace de doigt',
    ],
  },
  {
    group: 'Impression',
    types: ['Ligne d’impression', 'Tache d’encre', 'Décalage d’impression', 'Coupe irrégulière'],
  },
  {
    group: 'Environnement',
    types: ['Salissure / tache', 'Gondolement', 'Décoloration', 'Trace d’humidité'],
  },
]

export const DEFAULT_DEFECT_TYPE = 'Blanchiment'

export function normalizeMarks(raw: unknown): DefectMark[] {
  if (!Array.isArray(raw)) return []
  const out: DefectMark[] = []
  for (const m of raw) {
    if (!m || typeof m !== 'object') continue
    const o = m as Partial<DefectMark>
    if (typeof o.x !== 'number' || typeof o.y !== 'number') continue
    out.push({
      x: Math.min(1, Math.max(0, o.x)),
      y: Math.min(1, Math.max(0, o.y)),
      r: typeof o.r === 'number' && o.r > 0 ? Math.min(0.3, o.r) : 0.02,
      type: typeof o.type === 'string' && o.type ? o.type : DEFAULT_DEFECT_TYPE,
      severity: SEVERITIES.some((s) => s.id === o.severity)
        ? (o.severity as DefectSeverity)
        : 'light',
    })
  }
  return out
}

/** Numéros cerclés ①②③… pour les légendes. */
export function markNumber(i: number): string {
  const circled = '①②③④⑤⑥⑦⑧⑨⑩'
  return circled[i] ?? `(${i + 1})`
}
