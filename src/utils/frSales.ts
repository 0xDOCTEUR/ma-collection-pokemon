import { useEffect, useState } from 'react'
import type { PokemonCard, PriceHistoryPoint } from '../types'
import { FRENCH_SETS } from './frenchSets'

/** public/data/fr-sales.json : prix médian des ventes eBay France, mois par mois. */
interface FrSalesFile {
  updated: string
  /** tcgdexId → [mois depuis décembre 2023, centimes, nombre de ventes] */
  cards: Record<string, Array<[month: number, cents: number, sales: number]>>
  /** Médiane des 30 jours avant le relevé, ou de 90 si la carte se vend peu. */
  recent: Record<string, [cents: number, sales: number, days: number]>
}

export interface FrSales {
  points: PriceHistoryPoint[]
  sales: number
  /** Dernier prix français : médiane d'un à trois mois, absente si le relevé date de plus de 2 mois. */
  recent: { median: number; sales: number } | null
}

let pending: Promise<FrSalesFile | null> | null = null
function load() {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/fr-sales.json`)
    .then((r) => (r.ok ? (r.json() as Promise<FrSalesFile>) : null))
    .catch(() => null)
  return pending
}

/** Un point au milieu de chaque mois, sans dépasser la date du relevé. */
export function toFrSales(file: FrSalesFile, id: string): FrSales | null {
  const rows = file.cards[id]
  if (!rows) return null
  const last = file.recent?.[id]
  return {
    points: rows.map(([month, cents]) => {
      const date = new Date(Date.UTC(2023, 11 + month, 15)).toISOString().slice(0, 10)
      return { date: date < file.updated ? date : file.updated, value: cents / 100, recorded: true }
    }),
    sales: rows.reduce((sum, r) => sum + r[2], 0),
    recent:
      last && Date.now() - Date.parse(file.updated) < 60 * 86400000
        ? { median: last[0] / 100, sales: last[1] }
        : null,
  }
}

/** Identifiant TCGdex de la version française (« sv04.5-234 »), même sans prix français du jour. */
export function frenchCardId(card: PokemonCard): string | undefined {
  if (card.tcgdexId) return card.tcgdexId
  const set = FRENCH_SETS[card.setId]?.tcgdexId ?? card.setId
  return /^\d+$/.test(card.number) ? `${set}-${card.number.padStart(3, '0')}` : undefined
}

/** Historique des ventes françaises d'une carte, s'il existe. */
export function useFrSales(id: string | undefined): FrSales | null {
  const [state, setState] = useState<{ id?: string; data: FrSales | null }>({ data: null })
  useEffect(() => {
    let alive = true
    void load().then(
      (file) => alive && setState({ id, data: file && id ? toFrSales(file, id) : null }),
    )
    return () => {
      alive = false
    }
  }, [id])
  return state.id === id ? state.data : null
}
