import { normalizeMarks } from '../utils/pregrade/defects'
import { useCallback, useEffect, useState } from 'react'
import { criteriaFromZones } from '../utils/pregrade/scoring'
import { normalizeFrame } from '../utils/pregrade/centering'
import {
  DEFAULT_FRAME,
  DEFAULT_IDENTITY,
  DEFAULT_INSETS,
  type BorderInsets,
  type CardIdentity,
  type CriterionScore,
  type FrameCorners,
  type PreGradeDraft,
  type PreGradeWizardStep,
} from '../utils/pregrade/types'
import { mergeZoneScores, type ZoneScoreMap } from '../utils/pregrade/zones'

const STORAGE_KEY = 'pokedoc-pregrade-draft-v1'

type StoredDraft = Omit<PreGradeDraft, 'frontImage' | 'backImage'> & {
  /** Anciens brouillons — ignorés. */
  market?: unknown
  fees?: unknown
  frameCoordSpace?: 'photo'
}

function clampWizardStep(value: unknown): PreGradeWizardStep {
  const n = typeof value === 'number' ? value : Number(value)
  if (n === 1 || n === 2 || n === 3 || n === 4) return n
  return 0
}

/** Ancien parcours (0 Carte, 2 Centrage, 3 État, 4 Rapport) → nouveau parcours en 10 étapes. */
function flowFromStored(stored: { flowStep?: unknown; flowMax?: unknown; wizardStep?: unknown }) {
  const clamp = (v: unknown) => {
    const n = typeof v === 'number' ? Math.round(v) : NaN
    return Number.isFinite(n) ? Math.min(9, Math.max(0, n)) : null
  }
  const step = clamp(stored.flowStep)
  if (step != null) return { flowStep: step, flowMax: Math.max(step, clamp(stored.flowMax) ?? step) }
  const old = clampWizardStep(stored.wizardStep)
  const mapped = old === 4 ? 9 : old === 3 ? 3 : old === 2 ? 1 : 0
  return { flowStep: mapped, flowMax: mapped }
}

function createEmptyDraft(): PreGradeDraft {
  const zones = mergeZoneScores()
  return {
    identity: { ...DEFAULT_IDENTITY },
    frontImage: null,
    backImage: null,
    frontInsets: { ...DEFAULT_INSETS },
    backInsets: { ...DEFAULT_INSETS },
    frontFrame: normalizeFrame(DEFAULT_FRAME),
    backFrame: normalizeFrame(DEFAULT_FRAME),
    frameCoordSpace: 'photo',
    centeringFront: 10,
    centeringBack: 10,
    // Coins / bords / surface viennent toujours des zones (non inspectée = 9).
    ...criteriaFromZones(zones),
    zones,
    wizardStep: 0,
    flowStep: 0,
    flowMax: 0,
    updatedAt: new Date().toISOString(),
  }
}

/** Ancien format = coords stage ; sans géométrie d’écran on remet le cadre par défaut. */
function migrateFrame(
  raw: FrameCorners | undefined,
  space: PreGradeDraft['frameCoordSpace'],
): FrameCorners {
  if (space === 'photo') return normalizeFrame(raw)
  return normalizeFrame(DEFAULT_FRAME)
}

function readStored(): StoredDraft | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return null
    return JSON.parse(raw) as StoredDraft
  } catch {
    return null
  }
}

export function usePreGradeDraft() {
  const [draft, setDraft] = useState<PreGradeDraft>(() => {
    const stored = readStored()
    if (!stored) return createEmptyDraft()
    const { market: _m, fees: _f, ...rest } = stored
    const zones = mergeZoneScores(stored.zones)
    return {
      ...createEmptyDraft(),
      ...rest,
      frontImage: null,
      backImage: null,
      identity: {
        ...DEFAULT_IDENTITY,
        ...stored.identity,
        purchasePrice: undefined,
      },
      frontInsets: { ...DEFAULT_INSETS, ...stored.frontInsets },
      backInsets: { ...DEFAULT_INSETS, ...stored.backInsets },
      frontFrame: migrateFrame(
        stored.frontFrame as FrameCorners | undefined,
        stored.frameCoordSpace,
      ),
      backFrame: migrateFrame(
        stored.backFrame as FrameCorners | undefined,
        stored.frameCoordSpace,
      ),
      frameCoordSpace: 'photo',
      ...criteriaFromZones(zones),
      zones,
      wizardStep: clampWizardStep(stored.wizardStep),
      ...flowFromStored(stored),
      faceMarks: stored.faceMarks
        ? {
            ...(stored.faceMarks.front ? { front: normalizeMarks(stored.faceMarks.front) } : {}),
            ...(stored.faceMarks.back ? { back: normalizeMarks(stored.faceMarks.back) } : {}),
          }
        : undefined,
      globalGradeId: typeof stored.globalGradeId === 'string' ? stored.globalGradeId : null,
    }
  })

  useEffect(() => {
    const { frontImage: _f, backImage: _b, ...meta } = draft
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(meta))
    } catch {
      /* ignore quota */
    }
  }, [draft])

  const patch = useCallback((partial: Partial<PreGradeDraft>) => {
    setDraft((prev) => ({
      ...prev,
      ...partial,
      frameCoordSpace: 'photo',
      updatedAt: new Date().toISOString(),
    }))
  }, [])

  const setIdentity = useCallback(
    (identity: CardIdentity) => {
      patch({ identity })
    },
    [patch],
  )

  const setInsets = useCallback(
    (side: 'front' | 'back', insets: BorderInsets) => {
      if (side === 'front') patch({ frontInsets: insets })
      else patch({ backInsets: insets })
    },
    [patch],
  )

  const setCriterion = useCallback(
    (key: 'corners' | 'edges' | 'surface', value: CriterionScore) => {
      patch({ [key]: value })
    },
    [patch],
  )

  const setZones = useCallback(
    (zones: ZoneScoreMap) => {
      patch({ zones, ...criteriaFromZones(zones) })
    },
    [patch],
  )

  const reset = useCallback(() => {
    setDraft(createEmptyDraft())
    try {
      localStorage.removeItem(STORAGE_KEY)
    } catch {
      /* ignore */
    }
  }, [])

  return {
    draft,
    setDraft,
    patch,
    setIdentity,
    setInsets,
    setCriterion,
    setZones,
    reset,
  }
}
