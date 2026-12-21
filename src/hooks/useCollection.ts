import { useCallback, useEffect, useState } from 'react'
import type { CardStatus, CardVariant, CollectionMap, CollectionsBySet } from '../types'
import { cardCount, normalizeCardStatus, storedCount, variantKey } from '../types'

const STORAGE_KEY = 'pokemon-collection-v2'
const LEGACY_KEY = 'pokemon-151-collection-v1'
const LEGACY_SET = 'sv03.5'

function normalizeMap(map: CollectionMap): CollectionMap {
  const next: CollectionMap = {}
  for (const [key, raw] of Object.entries(map)) {
    const stored = storedCount(cardCount(raw))
    if (stored != null) next[key] = stored
  }
  return next
}

function load(): CollectionsBySet {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as CollectionsBySet
      const next: CollectionsBySet = {}
      for (const [setId, map] of Object.entries(parsed)) {
        next[setId] = normalizeMap(map)
      }
      return next
    }

    const legacy = localStorage.getItem(LEGACY_KEY)
    if (legacy) {
      return { [LEGACY_SET]: normalizeMap(JSON.parse(legacy) as CollectionMap) }
    }
  } catch {
    /* ignore */
  }
  return {}
}

export function useCollection() {
  const [collections, setCollections] = useState<CollectionsBySet>(() => load())
  const [savedAt, setSavedAt] = useState<number | null>(null)

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(collections))
    setSavedAt(Date.now())
  }, [collections])

  const getCount = useCallback(
    (setId: string, id: string, variant: CardVariant = 'normal'): number =>
      cardCount(collections[setId]?.[variantKey(id, variant)]),
    [collections],
  )

  const getStatus = useCallback(
    (setId: string, id: string, variant: CardVariant = 'normal'): CardStatus =>
      normalizeCardStatus(collections[setId]?.[variantKey(id, variant)]),
    [collections],
  )

  const setCount = useCallback(
    (setId: string, id: string, count: number, variant: CardVariant = 'normal') => {
      const key = variantKey(id, variant)
      const stored = storedCount(count)
      setCollections((prev) => {
        const setMap = { ...(prev[setId] ?? {}) }
        if (stored == null) delete setMap[key]
        else setMap[key] = stored
        return { ...prev, [setId]: setMap }
      })
    },
    [],
  )

  const setStatus = useCallback(
    (setId: string, id: string, status: CardStatus, variant: CardVariant = 'normal') => {
      const key = variantKey(id, variant)
      const nextStatus = normalizeCardStatus(status)
      setCollections((prev) => {
        const setMap = { ...(prev[setId] ?? {}) }
        if (nextStatus === 'missing') delete setMap[key]
        else if (cardCount(setMap[key]) <= 0) setMap[key] = 'owned'
        return { ...prev, [setId]: setMap }
      })
    },
    [],
  )

  const adjustCount = useCallback(
    (setId: string, id: string, delta: number, variant: CardVariant = 'normal') => {
      const key = variantKey(id, variant)
      setCollections((prev) => {
        const setMap = { ...(prev[setId] ?? {}) }
        const stored = storedCount(cardCount(setMap[key]) + delta)
        if (stored == null) delete setMap[key]
        else setMap[key] = stored
        return { ...prev, [setId]: setMap }
      })
    },
    [],
  )

  const markMany = useCallback(
    (setId: string, ids: string[], status: CardStatus, variant: CardVariant = 'normal') => {
      const nextStatus = normalizeCardStatus(status)
      setCollections((prev) => {
        const setMap = { ...(prev[setId] ?? {}) }
        for (const id of ids) {
          const key = variantKey(id, variant)
          if (nextStatus === 'missing') delete setMap[key]
          else if (cardCount(setMap[key]) <= 0) setMap[key] = 'owned'
        }
        return { ...prev, [setId]: setMap }
      })
    },
    [],
  )

  const resetSet = useCallback((setId: string) => {
    setCollections((prev) => {
      const next = { ...prev }
      delete next[setId]
      return next
    })
  }, [])

  return {
    collections,
    getStatus,
    getCount,
    setStatus,
    setCount,
    adjustCount,
    markMany,
    resetSet,
    savedAt,
  }
}
