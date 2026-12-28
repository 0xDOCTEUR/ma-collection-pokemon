import { euroValue, isBaseCard } from '../api/pokemon'
import type { CardStatus, PokemonCard } from '../types'
import { cheapestValue, missingForFullSet } from './fullSet'

/**
 * Objectif de collection, avec les mêmes mots que la jauge des tuiles :
 * - base : une carte de chaque, secrètes exclues ;
 * - full : une carte de chaque numéro, normale ou reverse ;
 * - master : toutes les versions (normale et reverse) ;
 * - reverse : les reverses seules.
 */
export type CollectionGoal = 'base' | 'full' | 'master' | 'reverse'

export const GOAL_LABEL: Record<CollectionGoal, string> = {
  base: 'Base',
  full: 'Full',
  master: 'Master',
  reverse: 'Reverses',
}

export interface StatusRow {
  card: PokemonCard
  normalStatus: CardStatus
  reverseStatus: CardStatus
}

/** Objectifs qui ont un sens pour la série (pas de Master sans reverse, pas de Base sans secrètes). */
export function goalsFor(cards: PokemonCard[]): CollectionGoal[] {
  const goals: CollectionGoal[] = []
  const base = cards.filter(isBaseCard).length
  if (base > 0 && base < cards.length) goals.push('base')
  goals.push('full')
  if (cards.some((c) => c.hasReverse)) goals.push('master', 'reverse')
  return goals
}

/** La carte fait-elle partie de l'objectif ? */
export function inGoal(card: PokemonCard, goal: CollectionGoal): boolean {
  if (goal === 'base') return isBaseCard(card)
  if (goal === 'reverse') return Boolean(card.hasReverse)
  return true
}

/** La carte est-elle complète pour l'objectif ? */
export function ownedForGoal(row: StatusRow, goal: CollectionGoal): boolean {
  const { card, normalStatus, reverseStatus } = row
  if (goal === 'reverse') return Boolean(card.hasReverse) && reverseStatus === 'owned'
  if (goal === 'master') {
    const normalOk = card.hasNormal === false || normalStatus === 'owned'
    const reverseOk = !card.hasReverse || reverseStatus === 'owned'
    return normalOk && reverseOk
  }
  return !missingForFullSet(card, normalStatus, reverseStatus)
}

/** Ce qu'il reste à payer pour compléter la carte dans l'objectif. */
export function missingValueForGoal(row: StatusRow, goal: CollectionGoal): number {
  if (ownedForGoal(row, goal)) return 0
  const { card, normalStatus, reverseStatus } = row
  if (goal === 'reverse') return euroValue(card, 'reverse')
  if (goal === 'master') {
    let v = 0
    if (card.hasNormal !== false && normalStatus !== 'owned') v += euroValue(card, 'normal')
    if (card.hasReverse && reverseStatus !== 'owned') v += euroValue(card, 'reverse')
    return v
  }
  return cheapestValue(card)
}

/** Valeur de ce qu'on possède de la carte, pour l'objectif. */
export function ownedValueForGoal(row: StatusRow, goal: CollectionGoal): number {
  const { card, normalStatus, reverseStatus } = row
  let v = 0
  if (goal !== 'reverse' && card.hasNormal !== false && normalStatus === 'owned')
    v += euroValue(card, 'normal')
  if (card.hasReverse && reverseStatus === 'owned') v += euroValue(card, 'reverse')
  return v
}

export interface ProgressRow {
  /** Rareté, ou « reverse » pour la ligne des reverses. */
  key: string
  owned: number
  total: number
  /** Ce qu'il reste à payer (version la moins chère pour les raretés). */
  left: number
}

/** Progression par rareté (une carte compte dès qu'on l'a, normale ou reverse) et ligne des reverses. */
export function rarityProgress(rows: StatusRow[], order: string[]): ProgressRow[] {
  const byRarity = new Map<string, ProgressRow>()
  for (const r of order) byRarity.set(r, { key: r, owned: 0, total: 0, left: 0 })
  const reverse: ProgressRow = { key: 'reverse', owned: 0, total: 0, left: 0 }
  for (const row of rows) {
    const key = row.card.rarity || 'Autre'
    let entry = byRarity.get(key)
    if (!entry) {
      entry = { key, owned: 0, total: 0, left: 0 }
      byRarity.set(key, entry)
    }
    entry.total += 1
    if (ownedForGoal(row, 'full')) entry.owned += 1
    else entry.left += missingValueForGoal(row, 'full')
    if (row.card.hasReverse) {
      reverse.total += 1
      if (row.reverseStatus === 'owned') reverse.owned += 1
      else reverse.left += euroValue(row.card, 'reverse')
    }
  }
  const out = [...byRarity.values()].filter((r) => r.total > 0)
  if (reverse.total > 0) out.push(reverse)
  return out
}
