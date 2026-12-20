import { englishCardName, mainSpecies } from './generations'

/**
 * Même image que l'onglet Pokémon : sprite HOME de Pokémon Database,
 * nommé d'après le nom anglais.
 */
export function pokemonSpriteUrl(phrase: string): string {
  const slug = phrase
    .replace(/^farfetch d$/, 'farfetchd')
    .replace(/^sirfetch d$/, 'sirfetchd')
    .trim()
    .replace(/\s+/g, '-')
  return `https://img.pokemondb.net/sprites/home/normal/${slug}.png`
}

/** URL du logo pour une carte. `null` si le Pokémon n'est pas reconnu. */
export function pokemonSpriteUrlForCardName(name: string): string | null {
  const species = mainSpecies(name) ?? mainSpecies(englishCardName(name))
  if (!species || species === 'nidoran') return null
  return pokemonSpriteUrl(species)
}
