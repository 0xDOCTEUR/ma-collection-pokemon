export type ZoneId =
  | 'front-corner-tl'
  | 'front-corner-tr'
  | 'front-corner-bl'
  | 'front-corner-br'
  | 'back-corner-tl'
  | 'back-corner-tr'
  | 'back-corner-bl'
  | 'back-corner-br'
  | 'front-edge-t'
  | 'front-edge-r'
  | 'front-edge-b'
  | 'front-edge-l'
  | 'back-edge-t'
  | 'back-edge-r'
  | 'back-edge-b'
  | 'back-edge-l'
  | 'front-surface'
  | 'back-surface'

export type ZoneGroup = 'corners' | 'edges' | 'surface'

export type ZoneFace = 'front' | 'back'

export interface ZoneDef {
  id: ZoneId
  group: ZoneGroup
  face: ZoneFace
  label: string
  shortLabel: string
  /** Position CSS de l’aperçu zoomé. */
  position: string
  /** Origine du zoom (coin / bord). */
  origin: string
  scale: number
}

function corner(
  face: ZoneFace,
  corner: 'tl' | 'tr' | 'bl' | 'br',
  label: string,
  shortLabel: string,
  position: string,
  origin: string,
): ZoneDef {
  return {
    id: `${face}-corner-${corner}` as ZoneId,
    group: 'corners',
    face,
    label,
    shortLabel,
    position,
    origin,
    scale: 3.2,
  }
}

function edge(
  face: ZoneFace,
  edgeKey: 't' | 'r' | 'b' | 'l',
  label: string,
  shortLabel: string,
  position: string,
  origin: string,
): ZoneDef {
  return {
    id: `${face}-edge-${edgeKey}` as ZoneId,
    group: 'edges',
    face,
    label,
    shortLabel,
    position,
    origin,
    scale: 2.4,
  }
}

function surface(face: ZoneFace, label: string): ZoneDef {
  return {
    id: `${face}-surface` as ZoneId,
    group: 'surface',
    face,
    label,
    shortLabel: face === 'front' ? 'Recto' : 'Verso',
    position: '50% 45%',
    origin: '50% 50%',
    scale: 1.85,
  }
}

const CORNER_SPECS = [
  { key: 'tl' as const, label: 'haut gauche', short: 'HG', position: '0% 0%', origin: '0% 0%' },
  { key: 'tr' as const, label: 'haut droit', short: 'HD', position: '100% 0%', origin: '100% 0%' },
  { key: 'bl' as const, label: 'bas gauche', short: 'BG', position: '0% 100%', origin: '0% 100%' },
  { key: 'br' as const, label: 'bas droit', short: 'BD', position: '100% 100%', origin: '100% 100%' },
]

const EDGE_SPECS = [
  { key: 't' as const, label: 'haut', short: 'Haut', position: '50% 0%', origin: '50% 0%' },
  { key: 'r' as const, label: 'droite', short: 'Droite', position: '100% 50%', origin: '100% 50%' },
  { key: 'b' as const, label: 'bas', short: 'Bas', position: '50% 100%', origin: '50% 100%' },
  { key: 'l' as const, label: 'gauche', short: 'Gauche', position: '0% 50%', origin: '0% 50%' },
]

export const ZONE_DEFS: ZoneDef[] = [
  ...CORNER_SPECS.map((s) =>
    corner('front', s.key, `Recto · coin ${s.label}`, `R ${s.short}`, s.position, s.origin),
  ),
  ...CORNER_SPECS.map((s) =>
    corner('back', s.key, `Verso · coin ${s.label}`, `V ${s.short}`, s.position, s.origin),
  ),
  ...EDGE_SPECS.map((s) =>
    edge('front', s.key, `Recto · tranche ${s.label}`, `R ${s.short}`, s.position, s.origin),
  ),
  ...EDGE_SPECS.map((s) =>
    edge('back', s.key, `Verso · tranche ${s.label}`, `V ${s.short}`, s.position, s.origin),
  ),
  surface('front', 'Surface recto'),
  surface('back', 'Surface verso'),
]

/** Anciens ids → nouveaux (brouillons localStorage). */
const LEGACY_ZONE_MAP: Record<string, ZoneId> = {
  'corner-tl': 'back-corner-tl',
  'corner-tr': 'back-corner-tr',
  'corner-bl': 'back-corner-bl',
  'corner-br': 'back-corner-br',
  'edge-t': 'back-edge-t',
  'edge-r': 'back-edge-r',
  'edge-b': 'back-edge-b',
  'edge-l': 'back-edge-l',
  surface: 'front-surface',
}

export interface ZoneScore {
  grade: number
  note: string
}

export type ZoneScoreMap = Record<ZoneId, ZoneScore>

export function defaultZoneScores(): ZoneScoreMap {
  const out = {} as ZoneScoreMap
  for (const zone of ZONE_DEFS) {
    out[zone.id] = { grade: 10, note: '' }
  }
  return out
}

/** Fusionne un ancien brouillon avec les zones actuelles (recto + verso). */
export function mergeZoneScores(stored?: Partial<Record<string, ZoneScore>> | null): ZoneScoreMap {
  const base = defaultZoneScores()
  if (!stored) return base

  for (const [rawId, score] of Object.entries(stored)) {
    if (!score) continue
    const mapped = (LEGACY_ZONE_MAP[rawId] ?? rawId) as ZoneId
    if (mapped in base) {
      base[mapped] = {
        grade: typeof score.grade === 'number' ? score.grade : 10,
        note: typeof score.note === 'string' ? score.note : '',
      }
    }
  }
  return base
}

export function averageZoneGrades(ids: ZoneId[], scores: ZoneScoreMap): number {
  if (ids.length === 0) return 10
  const sum = ids.reduce((acc, id) => acc + scores[id].grade, 0)
  return sum / ids.length
}

export function zonesForGroup(group: ZoneGroup, face?: ZoneFace): ZoneDef[] {
  return ZONE_DEFS.filter(
    (z) => z.group === group && (face == null || z.face === face),
  )
}
