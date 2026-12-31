import { matchesSearchText, normalizeCardNumberKey, searchKey } from './frenchNames'
import { frenchCardName } from './generations'
import { catalogSetName, huntImageUrl, type PsaHuntData } from './psaHunt'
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
      language: row.set.language,
      prices: row.rawUsd ? [{ printing: row.printing, usd: row.rawUsd }] : undefined,
    }
    byKey.set(dedupe, entry)
    rows.push(entry)
  }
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

function entryMatchesQuery(entry: HuntSearchEntry, query: string): boolean {
  const compact = searchKey(query).replace(/ /g, '')
  if (/^[a-z]*\d+$/i.test(compact)) {
    const want = normalizeCardNumberKey(compact)
    if (entry.numberKey === want) return true
    // « 082 » trouve aussi SM82 / TG82…
    if (/^\d+$/.test(want) && entry.numberKey.endsWith(want)) return true
  }
  return matchesSearchText(entry.searchKey, query)
}

function scoreEntry(entry: HuntSearchEntry, query: string): number {
  const q = searchKey(query)
  const qNum = normalizeCardNumberKey(q.replace(/\s+/g, ''))
  let score = 0
  if (entry.numberKey === qNum || entry.numberKey === normalizeCardNumberKey(q)) score += 80
  if (entry.searchKey.startsWith(q)) score += 40
  if (entry.searchKey.includes(` ${q}`) || entry.searchKey.includes(q)) score += 20
  // Pénalise les lots / produits divers souvent peu utiles.
  if (/misc|product|collection|lot/i.test(entry.setName)) score -= 25
  if (/promo/i.test(entry.setName)) score += 5
  return score
}

export function findHuntSetIds(index: HuntSearchEntry[], query: string, limit = 40): string[] {
  const q = query.trim()
  if (q.length < 2 || index.length === 0) return []
  const bestBySet = new Map<string, number>()
  for (const entry of index) {
    if (!entryMatchesQuery(entry, q)) continue
    const score = scoreEntry(entry, q)
    const prev = bestBySet.get(entry.collectionSetId) ?? -Infinity
    if (score > prev) bestBySet.set(entry.collectionSetId, score)
  }
  return [...bestBySet.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([id]) => id)
}

export function buildPokemonSuggestionsFromIndex(
  index: HuntSearchEntry[],
  query: string,
  limit = 8,
): SearchSuggestItem[] {
  const q = query.trim()
  if (q.length < 2 || index.length === 0) return []
  const scored: Array<{ entry: HuntSearchEntry; score: number }> = []
  // « dracaufeu 199 » ou « dracaufeu 199/165 » : nom + numéro, la carte exacte d'abord.
  const numTok = q.match(/(?:^|\s)([a-z]{0,5}\d{1,4})(?:\s*\/\s*\d{1,4})?(?=\s|$)/i)
  const namePart = numTok ? q.replace(numTok[0], ' ').trim() : ''
  if (numTok && namePart.length >= 2) {
    const want = normalizeCardNumberKey(numTok[1]!)
    for (const entry of index) {
      if (!matchesSearchText(entry.searchKey, namePart)) continue
      const exact = entry.numberKey === want
      const loose = /^\d+$/.test(want) && entry.numberKey.replace(/^0+/, '').endsWith(want.replace(/^0+/, ''))
      if (!exact && !loose) continue
      scored.push({ entry, score: scoreEntry(entry, namePart) + (exact ? 100 : 60) })
    }
  }
  if (scored.length === 0) {
    for (const entry of index) {
      if (!entryMatchesQuery(entry, q)) continue
      scored.push({ entry, score: scoreEntry(entry, q) })
    }
  }
  scored.sort((a, b) => b.score - a.score || a.entry.name.localeCompare(b.entry.name, 'fr'))
  const seen = new Set<string>()
  const rows: SearchSuggestItem[] = []
  for (const { entry } of scored) {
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
    })
    if (rows.length >= limit) break
  }
  return rows
}
