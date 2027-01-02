import { normalizeCardNumberKey, searchKey } from './frenchNames'
import { effectiveQuery, matchesQuery, searchCards } from '../search'
import { addSearchVocabulary, frenchCardName } from './generations'
import { catalogSetName, huntFallbackImageUrl, huntImageUrl, type PsaHuntData } from './psaHunt'
import type { SearchSuggestItem } from '../components/SearchSuggest'

export interface HuntSearchEntry {
  collectionSetId: string
  huntSetId: string
  cardId: string
  name: string
  /** Nom d'origine (anglais) de la carte. */
  englishName?: string
  number: string
  numberKey: string
  setName: string
  /** Texte déjà normalisé pour la recherche. */
  searchKey: string
  image?: string
  fallback?: string
  language?: string
  /** Prix brut TCGplayer (USD) de chaque impression (« » normale, Master Ball…), pour l'aperçu. */
  prices?: { printing: string; usd: number }[]
}

/** Index une seule fois : évite de recalculer les noms FR à chaque frappe. */
export function buildHuntSearchIndex(
  hunt: PsaHuntData,
  huntToCollection: Record<string, string> = {},
): HuntSearchEntry[] {
  const seen = new Set<string>()
  const rows: HuntSearchEntry[] = []
  const byKey = new Map<string, HuntSearchEntry>()
  for (const row of hunt.cards) {
    if (row.set.language === 'fr') continue
    const dedupe = `${row.set.id}:${row.number}:${row.name}`
    const known = byKey.get(dedupe)
    if (known) {
      if (row.rawUsd) (known.prices ??= []).push({ printing: row.printing, usd: row.rawUsd })
      continue
    }
    if (seen.has(dedupe)) continue
    seen.add(dedupe)
    const name = frenchCardName(row.name)
    const setName = catalogSetName(row.set)
    const hay = `${name} ${row.name} ${row.number} ${setName} ${row.set.id}${/^[RGB]$/i.test(row.number) ? ' RGB' : ''}`
    const entry: HuntSearchEntry = {
      collectionSetId: huntToCollection[row.set.id] ?? row.set.id,
      huntSetId: row.set.id,
      cardId: row.cardId,
      name,
      englishName: row.name,
      number: row.number,
      numberKey: normalizeCardNumberKey(row.number),
      setName,
      searchKey: searchKey(hay),
      image: huntImageUrl(row, 'low') ?? undefined,
      fallback: huntFallbackImageUrl(row) ?? undefined,
      language: row.set.language,
      prices: row.rawUsd ? [{ printing: row.printing, usd: row.rawUsd }] : undefined,
    }
    byKey.set(dedupe, entry)
    rows.push(entry)
  }
  addSearchVocabulary(rows.flatMap((row) => [row.name, row.englishName ?? '', row.setName]))
  return rows
}

let cachedIndex: { hunt: PsaHuntData; mapKey: string; rows: HuntSearchEntry[] } | null = null

/** Réutilise le même index tant que le catalogue hunt ne change pas. */
export function getHuntSearchIndex(
  hunt: PsaHuntData | null | undefined,
  huntToCollection: Record<string, string> = {},
): HuntSearchEntry[] {
  if (!hunt) return []
  const mapKey = JSON.stringify(huntToCollection)
  if (cachedIndex?.hunt === hunt && cachedIndex.mapKey === mapKey) return cachedIndex.rows
  const rows = buildHuntSearchIndex(hunt, huntToCollection)
  cachedIndex = { hunt, mapKey, rows }
  return rows
}

/** Classement du moteur partagé ; à défaut, simple présence des mots (« caufeu »). */
function findEntries(index: HuntSearchEntry[], query: string): HuntSearchEntry[] {
  const ranked = searchCards(query, { entries: index, limit: Infinity, fuzzy: false })
  return ranked.length ? ranked : index.filter((entry) => matchesQuery(entry.searchKey, query))
}

export function findHuntSetIds(index: HuntSearchEntry[], query: string, limit = 40): string[] {
  const q = query.trim()
  if (q.length < 2 || index.length === 0) return []
  return [...new Set(findEntries(index, q).map((entry) => entry.collectionSetId))].slice(0, limit)
}

export function buildPokemonSuggestionsFromIndex(
  index: HuntSearchEntry[],
  query: string,
  limit = 8,
): SearchSuggestItem[] {
  const q = query.trim()
  if (q.length < 2 || index.length === 0) return []
  const seen = new Set<string>()
  const rows: SearchSuggestItem[] = []
  const typed = effectiveQuery(q, (next) => findEntries(index, next).length > 0)
  for (const entry of findEntries(index, typed)) {
    const key = `${entry.huntSetId}:${entry.number}:${entry.name}`
    if (seen.has(key)) continue
    seen.add(key)
    rows.push({
      key,
      name: entry.name,
      number: entry.number,
      setName: entry.setName,
      searchText: `${entry.name} ${entry.number}`.replace(/\s+/g, ' ').trim(),
      image: entry.image,
      fallback: entry.fallback,
    })
    if (rows.length >= limit) break
  }
  return rows
}
