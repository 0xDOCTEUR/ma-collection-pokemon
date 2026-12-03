import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_FEES } from '../utils/pregrade/fees'
import { emptyCriterion } from '../utils/pregrade/scoring'
import { normalizeFrame } from '../utils/pregrade/centering'
import {
  DEFAULT_FRAME,
  DEFAULT_IDENTITY,
  DEFAULT_INSETS,
  DEFAULT_MARKET,
  type BorderInsets,
  type CardIdentity,
  type CriterionScore,
  type FeeConfig,
  type FrameCorners,
  type MarketPrices,
  type PreGradeDraft,
} from '../utils/pregrade/types'
import { mergeZoneScores, type ZoneScoreMap } from '../utils/pregrade/zones'

const STORAGE_KEY = 'pokedoc-pregrade-draft-v1'

type StoredDraft = Omit<PreGradeDraft, 'frontImage' | 'backImage'>

function createEmptyDraft(): PreGradeDraft {
  return {
    identity: { ...DEFAULT_IDENTITY },
    frontImage: null,
    backImage: null,
    frontInsets: { ...DEFAULT_INSETS },
    backInsets: { ...DEFAULT_INSETS },
    frontFrame: normalizeFrame(DEFAULT_FRAME),
    backFrame: normalizeFrame(DEFAULT_FRAME),
    centeringFront: 10,
    centeringBack: 10,
    corners: emptyCriterion(10),
    edges: emptyCriterion(10),
    surface: emptyCriterion(10),
    zones: mergeZoneScores(),
    market: { ...DEFAULT_MARKET },
    fees: { ...DEFAULT_FEES },
    updatedAt: new Date().toISOString(),
  }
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
    return {
      ...createEmptyDraft(),
      ...stored,
      frontImage: null,
      backImage: null,
      identity: { ...DEFAULT_IDENTITY, ...stored.identity },
      frontInsets: { ...DEFAULT_INSETS, ...stored.frontInsets },
      backInsets: { ...DEFAULT_INSETS, ...stored.backInsets },
      frontFrame: normalizeFrame(stored.frontFrame as FrameCorners | undefined),
      backFrame: normalizeFrame(stored.backFrame as FrameCorners | undefined),
      market: { ...DEFAULT_MARKET, ...stored.market },
      fees: { ...DEFAULT_FEES, ...stored.fees },
      corners: stored.corners ?? emptyCriterion(10),
      edges: stored.edges ?? emptyCriterion(10),
      surface: stored.surface ?? emptyCriterion(10),
      zones: mergeZoneScores(stored.zones),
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
      updatedAt: new Date().toISOString(),
    }))
  }, [])

  const setIdentity = useCallback((identity: CardIdentity) => {
    patch({ identity })
  }, [patch])

  const setInsets = useCallback((side: 'front' | 'back', insets: BorderInsets) => {
    if (side === 'front') patch({ frontInsets: insets })
    else patch({ backInsets: insets })
  }, [patch])

  const setCriterion = useCallback(
    (key: 'corners' | 'edges' | 'surface', value: CriterionScore) => {
      patch({ [key]: value })
    },
    [patch],
  )

  const setMarket = useCallback((market: MarketPrices) => {
    patch({ market })
  }, [patch])

  const setFees = useCallback((fees: FeeConfig) => {
    patch({ fees })
  }, [patch])

  const setZones = useCallback((zones: ZoneScoreMap) => {
    patch({ zones })
  }, [patch])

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
    setMarket,
    setFees,
    setZones,
    reset,
  }
}
