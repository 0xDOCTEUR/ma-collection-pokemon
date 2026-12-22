import { useEffect, useState } from 'react'

/** Un exemplaire acheté : prix payé et frais (port, gradation…). */
export interface PurchaseCopy {
  price: number
  fees: number
}

/** Achats d'une version de carte : un prix par exemplaire. */
export interface PurchaseInfo {
  copies: PurchaseCopy[]
}

export type PurchaseMap = Record<string, PurchaseInfo>

const KEY = 'bubbledex-purchases-v1'
const EVENT = 'bubbledex-purchases-change'

export function purchaseKey(setId: string, cardId: string, variant: string): string {
  return `${setId}|${cardId}|${variant}`
}

/** Ancien format { price, fees } (un seul exemplaire) → { copies: [...] }. */
function normalize(raw: unknown): PurchaseInfo | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as { copies?: PurchaseCopy[]; price?: number; fees?: number }
  if (Array.isArray(r.copies))
    return { copies: r.copies.filter((c) => c && (c.price > 0 || c.fees > 0)) }
  if (typeof r.price === 'number') return { copies: [{ price: r.price, fees: r.fees ?? 0 }] }
  return null
}

export function readPurchases(): PurchaseMap {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
    const out: PurchaseMap = {}
    for (const [k, v] of Object.entries(raw)) {
      const info = normalize(v)
      if (info && info.copies.length) out[k] = info
    }
    return out
  } catch {
    return {}
  }
}

export function setPurchase(key: string, copies: PurchaseCopy[]) {
  const map = readPurchases()
  const kept = copies.filter((c) => c.price > 0 || c.fees > 0)
  if (kept.length) map[key] = { copies: kept }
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

/** Coût total, coût moyen et gain si on revendait chaque exemplaire à la cote. */
export function purchaseGain(info: PurchaseInfo, currentValue: number) {
  const n = info.copies.length
  const cost = info.copies.reduce((s, c) => s + c.price + c.fees, 0)
  const worth = currentValue * n
  const gain = worth - cost
  return {
    n,
    cost,
    average: n ? cost / n : 0,
    worth,
    gain,
    pct: cost > 0 ? (gain / cost) * 100 : 0,
  }
}
