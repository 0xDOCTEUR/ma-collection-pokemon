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
  /** Repéré par l'analyse automatique, à confirmer. */
  auto?: boolean
  /** Stylo : points [dx, dy, dx, dy…] relatifs au centre, en fraction de la largeur. */
  pts?: number[]
  /** Stylo : épaisseur du trait, en fraction de la largeur. */
  pw?: number
  /** Stylo : tracé refermé (zone délimitée). */
  closed?: boolean
}

export type MarkShape = 'circle' | 'box' | 'line' | 'pen'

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
      { name: 'Point d’encre', shape: 'circle' },
      { name: 'Impression décalée', shape: 'box' },
      { name: 'Coupe irrégulière', shape: 'line' },
    ],
  },
  {
    group: 'Manipulation',
    category: 'handling',
    types: [
      { name: 'Blanchiment', shape: 'box' },
      { name: 'Coin abîmé', shape: 'circle' },
      { name: 'Rayure', shape: 'line' },
      { name: 'Pli', shape: 'line' },
      { name: 'Bosse', shape: 'circle' },
    ],
  },
  {
    group: 'Dommage',
    category: 'damage',
    types: [
      { name: 'Tache', shape: 'box' },
      { name: 'Déchirure', shape: 'line' },
      { name: 'Humidité', shape: 'box' },
      { name: 'Stylo / écriture', shape: 'line' },
    ],
  },
]

/** Anciens noms de défauts → catégorie (repères déjà posés). */
const LEGACY_CATEGORY: Record<string, DefectCategory> = {
  'Tache d’encre': 'factory',
  'Décalage d’impression': 'factory',
  'Point d’impression': 'factory',
  'Salissure / tache': 'damage',
  'Trace d’humidité': 'damage',
  Décoloration: 'damage',
  'Écriture / stylo': 'damage',
}

export function defectCategory(type: string): DefectCategory {
  for (const g of DEFECT_TYPES) if (g.types.some((t) => t.name === type)) return g.category
  return LEGACY_CATEGORY[type] ?? 'handling'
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
      ...(o.auto ? { auto: true } : {}),
    })
  }
  return out
}

/** Numéros cerclés ①②③… pour les légendes. */
export function markNumber(i: number): string {
  const circled = '①②③④⑤⑥⑦⑧⑨⑩'
  return circled[i] ?? `(${i + 1})`
}

/**
 * Note la plus haute permise par un défaut, selon son origine et sa gravité :
 * un défaut d'usine léger est toléré, une tache ou une déchirure pèse lourd.
 */
export function markCap(m: Pick<DefectMark, 'type' | 'severity'>): number {
  const caps: Record<DefectCategory, Record<DefectSeverity, number>> = {
    factory: { light: 10, medium: 9, strong: 8 },
    handling: { light: 9, medium: 8, strong: 6 },
    damage: { light: 7, medium: 5, strong: 3 },
  }
  return caps[defectCategory(m.type)][m.severity]
}

/** Note conseillée d'une carte : centrage, pire défaut, et accumulation de petits défauts. */
export function suggestGlobalGrade(centering: number, marks: DefectMark[]): number {
  let g = Math.min(10, centering)
  for (const m of marks) g = Math.min(g, markCap(m))
  const handling = marks.filter((m) => defectCategory(m.type) !== 'factory')
  if (handling.length >= 3) g = Math.min(g, 8)
  if (handling.length >= 6) g = Math.min(g, 7)
  return Math.max(1, Math.floor(g))
}
