import { useEffect, useState } from 'react'
import { cardmarketEurFor, loadFrPrices, type FrPriceLookup } from './frPrices'
import {
  breakEvenPrice,
  finalVerdict,
  isSellSignal,
  pickEuQuote,
  reasonsFor,
  riseNeeded,
  type EuQuote,
  type Grade,
  type OppVerdict,
  type Regime,
} from './opportunityEngine'

/** Ligne de public/data/opportunities.json (scripts/build-bubbles.mjs). */
export type OppRow = [
  cardId: string,
  usEur: number,
  verdict: OppVerdict,
  regime: Regime,
  ch1: number | null,
  ch3: number | null,
  fromRecord: number,
  spread: number,
  speciesRise: number | null,
  speciesCards: number,
  ageYears: number | null,
  japanese: 0 | 1,
  /** Ventes conclues : [médiane €, nombre, jours]. */
  sales: [number, number, number] | null,
  ch6: number | null,
  pastPeak: 0 | 1,
]

export interface OppFile {
  v: number
  updated: string
  cards: OppRow[]
}

export interface Opportunity {
  cardId: string
  verdict: OppVerdict
  regime: Regime
  grade: Grade
  note: string | null
  reasons: string[]
  usEur: number
  eu: EuQuote | null
  /** Prix auquel on rentre dans ses frais si la cote ne bouge plus. */
  goodPrice: number | null
  /** Hausse nécessaire en achetant à la cote. */
  riseNeeded: number | null
  /** Flambée au-dessus de l'ancien sommet : le seul signal de vente qui tient dans le test. */
  sell: boolean
  speciesRise: number | null
}

let pending: Promise<OppFile | null> | null = null

export function loadOpportunities(): Promise<OppFile | null> {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/opportunities.json`, { cache: 'no-cache' })
    .then(async (res) => {
      const data = res.ok ? ((await res.json()) as OppFile) : null
      if (data?.v !== 2) throw new Error('missing')
      return data
    })
    .catch(() => {
      pending = null
      return null
    })
  return pending
}

/** La liste et la fiche passent toutes les deux par ici : elles ne peuvent pas se contredire. */
export function evaluate(row: OppRow, cardmarket: number | null): Opportunity {
  const [cardId, usEur, base, regime, ch1, ch3, fromRecord, spread] = row
  const metrics = { ch1, ch3, ch6: row[13], fromRecord, spread, pastPeak: row[14] === 1 }
  const sales = row[12]
  const quote = pickEuQuote(
    cardmarket,
    sales ? { value: sales[0], count: sales[1], days: sales[2] } : null,
  )
  const final = finalVerdict(base, usEur, quote)
  // Prix européen contredit par le prix américain : on ne l'affiche pas comme s'il était sûr.
  const eu = final.conflict ? null : quote
  const reasons = reasonsFor(regime, metrics, {
    speciesRise: row[8],
    speciesCards: row[9],
    ageYears: row[10],
    japanese: row[11] === 1,
  })
  const reliable = eu != null && (final.verdict === 'buy' || final.verdict === 'watch')
  return {
    cardId,
    verdict: final.verdict,
    regime,
    grade: final.grade,
    note: final.note,
    reasons: final.note ? [final.note, ...reasons].slice(0, 3) : reasons,
    usEur,
    eu,
    goodPrice: reliable ? breakEvenPrice(eu.value) : null,
    riseNeeded: reliable ? riseNeeded(eu.value) : null,
    sell: isSellSignal(metrics, regime),
    speciesRise: row[8],
  }
}

/** Verdict d'une carte pour sa fiche. `undefined` : chargement ; `null` : carte non suivie. */
export function useOpportunity(
  cardId: string | null,
  setId: string,
  number: string,
): Opportunity | null | undefined {
  const [state, setState] = useState<{ id: string | null; value: Opportunity | null }>()
  useEffect(() => {
    let cancelled = false
    Promise.all([loadOpportunities(), loadFrPrices().catch(() => null)]).then(
      ([file, prices]: [OppFile | null, FrPriceLookup | null]) => {
        if (cancelled) return
        const row = file?.cards.find((r) => r[0] === cardId)
        setState({
          id: cardId,
          value: row ? evaluate(row, cardmarketEurFor(prices, setId, number)) : null,
        })
      },
    )
    return () => {
      cancelled = true
    }
  }, [cardId, setId, number])
  return state?.id === cardId ? state.value : undefined
}

export const VERDICT_LABEL: Record<OppVerdict, string> = {
  buy: 'Acheter',
  watch: 'À surveiller',
  wait: 'Attendre',
  avoid: 'Éviter',
  none: 'Pas d’avis',
}

/** Pour une carte qu'on possède déjà. */
export function ownedLabel(o: Opportunity): string {
  if (o.sell) return 'Vente possible'
  if (o.verdict === 'avoid') return 'Prix instable'
  if (o.verdict === 'none') return 'Pas d’avis'
  return 'Garder'
}

export const GRADE_TEXT: Record<Grade, string> = {
  A: 'ventes conclues',
  B: 'cote Cardmarket',
  C: 'prix US seulement',
}
