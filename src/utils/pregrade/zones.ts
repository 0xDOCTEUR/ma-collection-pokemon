export type ZoneId =
  | 'corner-tl'
  | 'corner-tr'
  | 'corner-bl'
  | 'corner-br'
  | 'edge-t'
  | 'edge-r'
  | 'edge-b'
  | 'edge-l'
  | 'surface'

export type ZoneGroup = 'corners' | 'edges' | 'surface'

export interface ZoneDef {
  id: ZoneId
  group: ZoneGroup
  label: string
  /** Position CSS de l’aperçu zoomé. */
  position: string
  /** Origine du zoom (coin / bord). */
  origin: string
  scale: number
  /** Face préférée pour l’inspection (verso pour coins PSA). */
  preferredSide: 'front' | 'back'
}

export const ZONE_DEFS: ZoneDef[] = [
  {
    id: 'corner-tl',
    group: 'corners',
    label: 'Coin haut gauche',
    position: '0% 0%',
    origin: '0% 0%',
    scale: 3.2,
    preferredSide: 'back',
  },
  {
    id: 'corner-tr',
    group: 'corners',
    label: 'Coin haut droit',
    position: '100% 0%',
    origin: '100% 0%',
    scale: 3.2,
    preferredSide: 'back',
  },
  {
    id: 'corner-bl',
    group: 'corners',
    label: 'Coin bas gauche',
    position: '0% 100%',
    origin: '0% 100%',
    scale: 3.2,
    preferredSide: 'back',
  },
  {
    id: 'corner-br',
    group: 'corners',
    label: 'Coin bas droit',
    position: '100% 100%',
    origin: '100% 100%',
    scale: 3.2,
    preferredSide: 'back',
  },
  {
    id: 'edge-t',
    group: 'edges',
    label: 'Tranche haut',
    position: '50% 0%',
    origin: '50% 0%',
    scale: 2.4,
    preferredSide: 'back',
  },
  {
    id: 'edge-r',
    group: 'edges',
    label: 'Tranche droite',
    position: '100% 50%',
    origin: '100% 50%',
    scale: 2.4,
    preferredSide: 'back',
  },
  {
    id: 'edge-b',
    group: 'edges',
    label: 'Tranche bas',
    position: '50% 100%',
    origin: '50% 100%',
    scale: 2.4,
    preferredSide: 'back',
  },
  {
    id: 'edge-l',
    group: 'edges',
    label: 'Tranche gauche',
    position: '0% 50%',
    origin: '0% 50%',
    scale: 2.4,
    preferredSide: 'back',
  },
  {
    id: 'surface',
    group: 'surface',
    label: 'Surface (centre)',
    position: '50% 45%',
    origin: '50% 50%',
    scale: 1.85,
    preferredSide: 'front',
  },
]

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

export function averageZoneGrades(ids: ZoneId[], scores: ZoneScoreMap): number {
  if (ids.length === 0) return 10
  const sum = ids.reduce((acc, id) => acc + scores[id].grade, 0)
  return sum / ids.length
}
