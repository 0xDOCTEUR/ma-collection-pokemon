/** Séries « produits spéciaux » : Jumbo, decks championnat, divers. Cachées par défaut. */
export const SPECIAL_PRODUCT_SET_IDS = new Set(['en-1528', 'en-2282', 'en-2374'])

const SPECIAL_PRODUCT_NAMES = new Set([
  'cartes jumbo',
  'jumbo cards',
  'decks championnat du monde',
  'world championship decks',
  'cartes et produits divers',
  'miscellaneous cards & products',
])

export function isSpecialProductSet(set: {
  id: string
  name?: string
  huntSetId?: string
}): boolean {
  if (SPECIAL_PRODUCT_SET_IDS.has(set.id)) return true
  if (set.huntSetId && SPECIAL_PRODUCT_SET_IDS.has(set.huntSetId)) return true
  const name = (set.name ?? '').trim().toLowerCase()
  return SPECIAL_PRODUCT_NAMES.has(name)
}
