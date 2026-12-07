import type { PsaHuntData } from './psaHunt'
import type { SearchSuggestItem } from '../components/SearchSuggest'
import { buildPokemonSuggestionsFromIndex, getHuntSearchIndex } from './huntSearchIndex'

/** Suggestions de cartes à partir du catalogue PSA / hunt. */
export function buildPokemonSuggestions(
  hunt: PsaHuntData | null | undefined,
  query: string,
  limit = 8,
  huntToCollection: Record<string, string> = {},
): SearchSuggestItem[] {
  return buildPokemonSuggestionsFromIndex(getHuntSearchIndex(hunt, huntToCollection), query, limit)
}
