import { useEffect, useState } from 'react'

/**
 * Prix finaux affichés par les tableaux de la fiche (Marché, Gradation), partagés avec le haut de
 * fiche et l'onglet Investir pour que tout le monde montre les mêmes chiffres.
 */
export interface SheetPrices {
  /** État → prix (€), estimé ou non. */
  conditions?: Record<string, { eur: number; estimate: boolean }>
  /** « PSA 10 », « PCA 9 »… → prix (€). */
  grades?: Record<string, { eur: number; estimate: boolean }>
}

const store = new Map<string, SheetPrices>()
const EVENT = 'bubbledex-sheet-prices'

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)

export function publishSheetPrices(cardId: string, patch: SheetPrices) {
  const prev = store.get(cardId) ?? {}
  const next = { ...prev, ...patch }
  if (same(prev, next)) return
  store.set(cardId, next)
  window.dispatchEvent(new CustomEvent(EVENT, { detail: cardId }))
}

export function useSheetPrices(cardId: string): SheetPrices {
  const [value, setValue] = useState<SheetPrices>(() => store.get(cardId) ?? {})
  useEffect(() => {
    setValue(store.get(cardId) ?? {})
    const on = (e: Event) => {
      if ((e as CustomEvent).detail === cardId) setValue(store.get(cardId) ?? {})
    }
    window.addEventListener(EVENT, on)
    return () => window.removeEventListener(EVENT, on)
  }, [cardId])
  return value
}
