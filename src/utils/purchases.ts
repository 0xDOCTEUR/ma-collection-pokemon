import { useEffect, useState } from 'react'

/** Prix payé pour une carte (et frais : port, gradation…), pour savoir quand la revendre. */
export interface PurchaseInfo {
  price: number
  fees: number
}

export type PurchaseMap = Record<string, PurchaseInfo>

const KEY = 'bubbledex-purchases-v1'
const EVENT = 'bubbledex-purchases-change'

export function purchaseKey(setId: string, cardId: string, variant: string): string {
  return `${setId}|${cardId}|${variant}`
}

export function readPurchases(): PurchaseMap {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as PurchaseMap) : {}
  } catch {
    return {}
  }
}

export function setPurchase(key: string, info: PurchaseInfo | null) {
  const map = readPurchases()
  if (info && (info.price > 0 || info.fees > 0)) map[key] = info
  else delete map[key]
  try {
    localStorage.setItem(KEY, JSON.stringify(map))
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function usePurchases(): PurchaseMap {
  const [map, setMap] = useState<PurchaseMap>(readPurchases)
  useEffect(() => {
    const update = () => setMap(readPurchases())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return map
}

/** Gain (ou perte) si on revendait à la cote : cote − (prix payé + frais). */
export function purchaseGain(info: PurchaseInfo, currentValue: number) {
  const cost = info.price + info.fees
  const gain = currentValue - cost
  return { cost, gain, pct: cost > 0 ? (gain / cost) * 100 : 0 }
}
