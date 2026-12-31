/** Défaut entouré sur la photo d'une face (coordonnées 0..1 de l'image). */
export interface DefectMark {
  x: number
  y: number
  /** Rayon, en fraction de la largeur de l'image. */
  r: number
  type: string
  severity: DefectSeverity
  /** Forme du repère : cercle (point), zone (carré coloré) ou trait (rayure, pli). */
  shape?: MarkShape
  /** Zone : largeur et hauteur, en fraction de la largeur de l'image. */
  w?: number
  h?: number
  /** Trait : angle en degrés (la demi-longueur est r). */
  angle?: number
}

export type MarkShape = 'circle' | 'box' | 'line'

export const MARK_SHAPES: Array<{ id: MarkShape; label: string; icon: string }> = [
  { id: 'circle', label: 'Cercle', icon: '◯' },
  { id: 'box', label: 'Zone', icon: '▢' },
  { id: 'line', label: 'Trait', icon: '╱' },
]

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

/**
 * Origine du défaut, qui donne sa couleur : vert = d'usine (souvent toléré),
 * orange = mauvaise manipulation, rouge = dommage (tache, déchirure…).
 */
export type DefectCategory = 'factory' | 'handling' | 'damage'

export const DEFECT_CATEGORIES: Record<DefectCategory, { label: string; color: string }> = {
  factory: { label: 'Défaut d’usine', color: '#35d07f' },
  handling: { label: 'Manipulation', color: '#ff8a3d' },
  damage: { label: 'Dommage', color: '#ff4d5e' },
}

/** Types de défauts proposés, par origine, avec la forme la plus adaptée. */
export const DEFECT_TYPES: Array<{
  group: string
  category: DefectCategory
  types: Array<{ name: string; shape: MarkShape }>
}> = [
  {
    group: 'Usine',
    category: 'factory',
    types: [
      { name: 'Ligne d’impression', shape: 'line' },
      { name: 'Tache d’encre', shape: 'circle' },
      { name: 'Décalage d’impression', shape: 'box' },
      { name: 'Coupe irrégulière', shape: 'line' },
      { name: 'Point d’impression', shape: 'circle' },
    ],
  },
  {
    group: 'Manipulation',
    category: 'handling',
    types: [
      { name: 'Blanchiment', shape: 'box' },
      { name: 'Coin émoussé', shape: 'circle' },
      { name: 'Éclat de bord', shape: 'circle' },
      { name: 'Rayure', shape: 'line' },
      { name: 'Pli', shape: 'line' },
      { name: 'Bosselure (dent)', shape: 'circle' },
      { name: 'Trace de doigt', shape: 'box' },
      { name: 'Gondolement', shape: 'box' },
    ],
  },
  {
    group: 'Dommage',
    category: 'damage',
    types: [
      { name: 'Salissure / tache', shape: 'box' },
      { name: 'Déchirure', shape: 'line' },
      { name: 'Trace d’humidité', shape: 'box' },
      { name: 'Décoloration', shape: 'box' },
      { name: 'Écriture / stylo', shape: 'line' },
    ],
  },
]

export function defectCategory(type: string): DefectCategory {
  for (const g of DEFECT_TYPES) if (g.types.some((t) => t.name === type)) return g.category
  return 'handling'
}

export function defectColor(type: string): string {
  return DEFECT_CATEGORIES[defectCategory(type)].color
}

export function defaultShape(type: string): MarkShape {
  for (const g of DEFECT_TYPES) {
    const t = g.types.find((x) => x.name === type)
    if (t) return t.shape
  }
  return 'circle'
}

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
      ...(o.shape === 'box' || o.shape === 'line' || o.shape === 'circle' ? { shape: o.shape } : {}),
      ...(typeof o.w === 'number' && o.w > 0 ? { w: Math.min(0.9, o.w) } : {}),
      ...(typeof o.h === 'number' && o.h > 0 ? { h: Math.min(1.3, o.h) } : {}),
      ...(typeof o.angle === 'number' ? { angle: o.angle } : {}),
    })
  }
  return out
}

/** Numéros cerclés ①②③… pour les légendes. */
export function markNumber(i: number): string {
  const circled = '①②③④⑤⑥⑦⑧⑨⑩'
  return circled[i] ?? `(${i + 1})`
}
