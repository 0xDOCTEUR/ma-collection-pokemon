import { useCallback, useEffect, useState } from 'react'
import { emptyCriterion } from '../utils/pregrade/scoring'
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

function createEmptyDraft(): PreGradeDraft {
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
    corners: emptyCriterion(10),
    edges: emptyCriterion(10),
    surface: emptyCriterion(10),
    zones: mergeZoneScores(),
    wizardStep: 0,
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
      corners: stored.corners ?? emptyCriterion(10),
      edges: stored.edges ?? emptyCriterion(10),
      surface: stored.surface ?? emptyCriterion(10),
      zones: mergeZoneScores(stored.zones),
      wizardStep: clampWizardStep(stored.wizardStep),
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
      patch({ zones })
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
