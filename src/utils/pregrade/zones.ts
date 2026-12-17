import { normalizeMarks, type DefectMark } from './defects'
import type { FrameCorners, FramePoint } from './types'
import { frameEdgeMidpoint, frameBilinear } from './centering'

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

export type ZoneKind =
  | 'corner-tl'
  | 'corner-tr'
  | 'corner-bl'
  | 'corner-br'
  | 'edge-t'
  | 'edge-r'
  | 'edge-b'
  | 'edge-l'
  | 'surface'

export interface ZoneDef {
  id: ZoneId
  group: ZoneGroup
  face: ZoneFace
  kind: ZoneKind
  label: string
  shortLabel: string
  /** Zoom de l’aperçu (taille du fond). */
  zoom: number
  /**
   * Point de focus par défaut (si pas encore de cadre),
   * en fraction de la photo (carte à peu près centrée).
   */
  fallbackFocus: FramePoint
}

function makeZone(
  face: ZoneFace,
  kind: ZoneKind,
  group: ZoneGroup,
  label: string,
  shortLabel: string,
  zoom: number,
  fallbackFocus: FramePoint,
): ZoneDef {
  return {
    id: `${face}-${kind}` as ZoneId,
    group,
    face,
    kind,
    label,
    shortLabel,
    zoom,
    fallbackFocus,
  }
}

const PREFIX = { front: 'R', back: 'V' } as const

export const ZONE_DEFS: ZoneDef[] = (['front', 'back'] as const).flatMap((face) => {
  const p = PREFIX[face]
  const faceLabel = face === 'front' ? 'Recto' : 'Verso'
  return [
    makeZone(face, 'corner-tl', 'corners', `${faceLabel} · coin haut gauche`, `${p} HG`, 4.2, {
      x: 0.22,
      y: 0.14,
    }),
    makeZone(face, 'corner-tr', 'corners', `${faceLabel} · coin haut droit`, `${p} HD`, 4.2, {
      x: 0.78,
      y: 0.14,
    }),
    makeZone(face, 'corner-bl', 'corners', `${faceLabel} · coin bas gauche`, `${p} BG`, 4.2, {
      x: 0.22,
      y: 0.86,
    }),
    makeZone(face, 'corner-br', 'corners', `${faceLabel} · coin bas droit`, `${p} BD`, 4.2, {
      x: 0.78,
      y: 0.86,
    }),
    makeZone(face, 'edge-t', 'edges', `${faceLabel} · tranche haut`, `${p} Haut`, 3.2, {
      x: 0.5,
      y: 0.12,
    }),
    makeZone(face, 'edge-r', 'edges', `${faceLabel} · tranche droite`, `${p} Droite`, 3.2, {
      x: 0.86,
      y: 0.5,
    }),
    makeZone(face, 'edge-b', 'edges', `${faceLabel} · tranche bas`, `${p} Bas`, 3.2, {
      x: 0.5,
      y: 0.88,
    }),
    makeZone(face, 'edge-l', 'edges', `${faceLabel} · tranche gauche`, `${p} Gauche`, 3.2, {
      x: 0.14,
      y: 0.5,
    }),
    makeZone(face, 'surface', 'surface', `Surface ${faceLabel.toLowerCase()}`, p, 2.1, {
      x: 0.5,
      y: 0.45,
    }),
  ]
})

/** Point à zoomer : priorise le cadre de centrage s’il existe. */
export function focusForZone(zone: ZoneDef, frame?: FrameCorners | null): FramePoint {
  if (!frame) return zone.fallbackFocus
  switch (zone.kind) {
    case 'corner-tl':
      return frame.tl
    case 'corner-tr':
      return frame.tr
    case 'corner-bl':
      return frame.bl
    case 'corner-br':
      return frame.br
    case 'edge-t':
      return frameEdgeMidpoint(frame, 'top')
    case 'edge-r':
      return frameEdgeMidpoint(frame, 'right')
    case 'edge-b':
      return frameEdgeMidpoint(frame, 'bottom')
    case 'edge-l':
      return frameEdgeMidpoint(frame, 'left')
    case 'surface':
      return frameBilinear(frame, 0.5, 0.45)
    default:
      return zone.fallbackFocus
  }
}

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
  /** false = non inspectée → compte comme 9 dans la note. */
  inspected: boolean
  /** Défauts entourés sur la photo de la face. */
  marks?: DefectMark[]
}

export type ZoneScoreMap = Record<ZoneId, ZoneScore>

/** Note effective d’une zone (non inspectée = 9). */
export function effectiveZoneGrade(score: ZoneScore | undefined): number {
  if (!score || !score.inspected) return 9
  return score.grade
}

export function defaultZoneScores(): ZoneScoreMap {
  const out = {} as ZoneScoreMap
  for (const zone of ZONE_DEFS) {
    out[zone.id] = { grade: 9, note: '', inspected: false }
  }
  return out
}

export function mergeZoneScores(
  stored?: Partial<Record<string, Partial<ZoneScore>>> | null,
): ZoneScoreMap {
  const base = defaultZoneScores()
  if (!stored) return base

  for (const [rawId, score] of Object.entries(stored)) {
    if (!score) continue
    const mapped = (LEGACY_ZONE_MAP[rawId] ?? rawId) as ZoneId
    if (mapped in base) {
      const inspected =
        typeof score.inspected === 'boolean'
          ? score.inspected
          : Boolean(
              (typeof score.note === 'string' && score.note.trim()) ||
                (typeof score.grade === 'number' && score.grade !== 10),
            )
      base[mapped] = {
        grade: typeof score.grade === 'number' ? score.grade : inspected ? 10 : 9,
        note: typeof score.note === 'string' ? score.note : '',
        inspected,
        marks: normalizeMarks((score as { marks?: unknown }).marks),
      }
    }
  }
  return base
}

/** true si aucune zone de ce groupe n'a encore été inspectée. */
/**
 * Vrai quand la note du critère ne vient que des zones pas encore inspectées
 * (comptées 9) : aucune zone inspectée n'a de défaut. Une telle note limite
 * l'estimation mais ne doit pas déclencher la pénalité « deux critères bas ».
 */
export function groupNotInspected(group: ZoneGroup, scores: ZoneScoreMap): boolean {
  return !ZONE_DEFS.filter((z) => z.group === group).some(
    (z) => scores[z.id]?.inspected && (scores[z.id]?.grade ?? 10) < 10,
  )
}

export function countUninspectedZones(scores: ZoneScoreMap): number {
  return ZONE_DEFS.reduce((n, z) => n + (scores[z.id]?.inspected ? 0 : 1), 0)
}

export function averageZoneGrades(ids: ZoneId[], scores: ZoneScoreMap): number {
  if (ids.length === 0) return 9
  const sum = ids.reduce((acc, id) => acc + effectiveZoneGrade(scores[id]), 0)
  return sum / ids.length
}

export function zonesForGroup(group: ZoneGroup, face?: ZoneFace): ZoneDef[] {
  return ZONE_DEFS.filter((z) => z.group === group && (face == null || z.face === face))
}
