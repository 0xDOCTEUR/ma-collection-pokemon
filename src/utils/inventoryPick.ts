import { useEffect, useState } from 'react'
import { cleanPurchase, nextId, readInventory, type InvCardRef, type InvPurchase, type Variant } from './inventory'

/**
 * Sélection de cartes dans les séries pour un achat de l'inventaire :
 * l'achat en cours de saisie est mis de côté, on coche les cartes dans les séries,
 * puis « Terminer la sélection » ramène dans l'inventaire avec les cartes ajoutées.
 */

export interface PickEntry {
  /** Série de la Collection et identifiant de carte (pour l'ajouter aussi à la collection). */
  setId: string
  cardId: string
  variant: Variant
  qty: number
  ref: InvCardRef
  eur: number | null
}

export interface PickSession {
  draft: InvPurchase
  picks: Record<string, PickEntry>
  addToCollection: boolean
  /** Sélection terminée : l'inventaire rouvre l'achat avec ces cartes. */
  done?: boolean
}

const KEY = 'bubbledex-inventory-pick'
const EVENT = 'bubbledex-inventory-pick-change'

export const pickKey = (setId: string, cardId: string, variant: Variant) =>
  `${setId}|${cardId}|${variant}`

export function readPick(): PickSession | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as PickSession | null
    return raw && raw.draft && raw.picks ? raw : null
  } catch {
    return null
  }
}

function write(session: PickSession | null) {
  try {
    if (session) localStorage.setItem(KEY, JSON.stringify(session))
    else localStorage.removeItem(KEY)
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function startPick(draft: InvPurchase) {
  write({ draft, picks: {}, addToCollection: true })
}

export function cancelPick() {
  write(null)
}

/** Abandon : on revient à l'achat tel qu'il était, sans les cartes cochées. */
export function abandonPick() {
  const s = readPick()
  if (s) write({ ...s, picks: {}, done: true })
}

export function finishPick() {
  const s = readPick()
  if (s) write({ ...s, done: true })
}

export function setPickAddToCollection(value: boolean) {
  const s = readPick()
  if (s) write({ ...s, addToCollection: value })
}

/** Ajoute ou retire des exemplaires d'une carte de la sélection. */
export function adjustPick(entry: Omit<PickEntry, 'qty'>, delta: number) {
  const s = readPick()
  if (!s || s.done) return
  const k = pickKey(entry.setId, entry.cardId, entry.variant)
  const qty = Math.max(0, (s.picks[k]?.qty ?? 0) + delta)
  const picks = { ...s.picks }
  if (qty > 0) picks[k] = { ...entry, qty }
  else delete picks[k]
  write({ ...s, picks })
}

/**
 * « + Achat » depuis la fiche d'une carte : prépare un achat avec cette carte
 * et le laisse prêt à rouvrir dans l'inventaire (prix, frais, état à compléter).
 */
export function startQuickPurchase(entry: Omit<PickEntry, 'qty'>) {
  const draft = cleanPurchase({
    id: nextId(readInventory().purchases),
    kind: 'carte',
    platform: 'Vinted',
    items: [],
  })
  const k = pickKey(entry.setId, entry.cardId, entry.variant)
  write({ draft, picks: { [k]: { ...entry, qty: 1 } }, addToCollection: false, done: true })
}

export function pickCount(session: PickSession | null): number {
  if (!session) return 0
  return Object.values(session.picks).reduce((n, p) => n + p.qty, 0)
}

export function usePickSession(): PickSession | null {
  const [s, setS] = useState<PickSession | null>(readPick)
  useEffect(() => {
    const update = () => setS(readPick())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return s
}
