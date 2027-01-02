/**
 * Point d'entrée unique de la recherche du site. Toute règle de recherche se change ici
 * (ou dans les deux fichiers qu'il réunit) :
 *  - le découpage en mots et les accents : utils/frenchNames (matchesSearchText)
 *  - le classement par pertinence : ./rank
 */
import { useEffect, useState } from 'react'
import { matchesSearchText } from '../utils/frenchNames'
import { printedNumber } from '../utils/cardNumber'
import { correctSearchQuery } from '../utils/generations'

export { addSearchVocabulary } from '../utils/generations'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'
import type { PokemonCard } from '../types'
import { rankCards } from './rank'

/** Pause de frappe avant de lancer une recherche. */
export const SEARCH_DEBOUNCE_MS = 150

export type SearchScope = 'all' | 'collection'

export interface ScopeOptions<T> {
  /** « collection » : seulement ce que `isOwned` reconnaît comme possédé. */
  scope?: SearchScope
  isOwned?: (item: T) => boolean
}

export interface SearchOptions extends ScopeOptions<HuntSearchEntry> {
  entries: HuntSearchEntry[]
  setNames?: Map<string, string>
  limit?: number
  /** Faux pour ne jamais corriger les fautes de frappe. Vrai par défaut. */
  fuzzy?: boolean
}

/** Vrai si le texte contient tous les mots de la saisie. */
export const matchesQuery = matchesSearchText

/**
 * Correction des fautes de frappe (Pokémon, séries, dresseurs, cartes chargées) (1 faute dès 4 lettres, 2 dès 7).
 * Renvoie null quand il n'y a rien à corriger.
 */
export const correctQuery = correctSearchQuery

/**
 * La saisie à utiliser : telle quelle si elle trouve quelque chose, sinon sa version corrigée
 * si celle-ci trouve. La correction ne coûte donc rien aux recherches normales.
 */
export function effectiveQuery(query: string, hasMatch: (q: string) => boolean): string {
  if (!query.trim() || hasMatch(query)) return query
  const fixed = correctQuery(query)
  return fixed && hasMatch(fixed) ? fixed : query
}

/** Texte cherchable d'une carte : le même pour toutes les grilles du site. */
export function cardText(card: PokemonCard, setName = ''): string {
  const rgb = /^[RGB]$/i.test(card.number) ? ' RGB' : ''
  return `${card.name} ${card.searchAlias ?? ''}${rgb} ${card.number} ${card.number}/${card.printedTotal} ${printedNumber(card)} ${card.rarity} ${setName}`
}

function inScope<T>(items: T[], { scope = 'all', isOwned }: ScopeOptions<T>): T[] {
  if (scope === 'all') return items
  return items.filter((item) => isOwned?.(item) ?? false)
}

/** Les cartes les plus pertinentes d'abord (menus de suggestions). */
export function searchCards(query: string, options: SearchOptions): HuntSearchEntry[] {
  const { entries, setNames, limit = 8, fuzzy = true } = options
  const run = (q: string) =>
    options.scope === 'collection'
      ? // On classe tout le catalogue (index réutilisé) puis on garde les cartes possédées.
        inScope(rankCards(entries, q, setNames, Infinity), options).slice(0, limit)
      : rankCards(entries, q, setNames, limit)
  const found = run(query)
  if (found.length || !fuzzy) return found
  const fixed = correctQuery(query)
  return fixed ? run(fixed) : found
}

/** Filtre une liste en gardant son ordre (le tri choisi par l'utilisateur). */
export function filterCards<T>(
  items: T[],
  query: string,
  options: ScopeOptions<T> & { text: (item: T) => string },
): T[] {
  const list = inScope(items, options)
  if (!query.trim()) return list
  const q = effectiveQuery(query, (next) => list.some((item) => matchesQuery(options.text(item), next)))
  return list.filter((item) => matchesQuery(options.text(item), q))
}

/** La valeur, une fois la frappe posée (pour les champs qui ne sont pas un SearchField). */
export function useDebouncedValue<T>(value: T, delay = SEARCH_DEBOUNCE_MS): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}
