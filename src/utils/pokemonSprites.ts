import { englishCardName, mainSpecies, speciesLabel } from './generations'
import { huntFallbackImageUrl, huntImageUrl, type PsaHuntCard } from './psaHunt'

/**
 * Même image que l'onglet Pokémon : sprite HOME de Pokémon Database,
 * nommé d'après le nom anglais. Image fixe, pas d'animation.
 */
export function pokemonSpriteUrl(phrase: string): string {
  const slug = phrase
    .replace(/^farfetch d$/, 'farfetchd')
    .replace(/^sirfetch d$/, 'sirfetchd')
    .trim()
    .replace(/\s+/g, '-')
  return `https://img.pokemondb.net/sprites/home/normal/${slug}.png`
}

const SPECIES_BY_CARD_NAME = new Map<string, string | null>()

/** Espèce reconnue sur une carte. Nidoran ♀ / ♂ gardent leur forme, car ♀ et ♂ disparaissent sinon. */
export function pokemonSpeciesForCardName(name: string): string | null {
  if (SPECIES_BY_CARD_NAME.has(name)) return SPECIES_BY_CARD_NAME.get(name) ?? null
  const species = mainSpecies(name) ?? mainSpecies(englishCardName(name))
  let found: string | null = species
  if (species === 'nidoran') {
    if (name.includes('♀') || /nidoran\s*f\b/i.test(name) || /\b(female|femelle)\b/i.test(name)) {
      found = 'nidoran f'
    } else if (name.includes('♂') || /nidoran\s*m\b/i.test(name) || /\b(male|mâle)\b/i.test(name)) {
      found = 'nidoran m'
    }
  }
  if (SPECIES_BY_CARD_NAME.size > 80_000) SPECIES_BY_CARD_NAME.clear()
  SPECIES_BY_CARD_NAME.set(name, found)
  return found
}

/** URL du logo pour une carte. `null` si ce n'est pas un Pokémon reconnu, ou Nidoran sans sexe. */
export function pokemonSpriteUrlForCardName(name: string): string | null {
  const species = pokemonSpeciesForCardName(name)
  if (!species || species === 'nidoran') return null
  return pokemonSpriteUrl(species)
}

/** Carte Pokémon avec un logo possible. Les dresseurs et énergies sont exclus. */
export function isPokemonBubbleCard(name: string): boolean {
  return pokemonSpriteUrlForCardName(name) != null
}

function addUrl(urls: string[], url: string | null | undefined) {
  if (url && !urls.includes(url)) urls.push(url)
}

/**
 * Images déjà utilisées par le site, dans l'ordre d'essai.
 * D'abord le logo de l'onglet Pokémon, puis l'image de carte (français, anglais, secours).
 */
export function bubbleImageUrls(card: PsaHuntCard): string[] {
  const urls: string[] = []
  addUrl(urls, pokemonSpriteUrlForCardName(card.name))
  const primary = huntImageUrl(card, 'low')
  addUrl(urls, primary)
  if (primary?.includes('assets.tcgdex.net/fr/')) {
    addUrl(urls, primary.replace('assets.tcgdex.net/fr/', 'assets.tcgdex.net/en/'))
  }
  addUrl(urls, huntFallbackImageUrl(card))
  return urls
}

/** Nom du Pokémon, seulement si aucune image du site n'a chargé. */
export function bubblePokemonName(cardName: string): string {
  const species = pokemonSpeciesForCardName(cardName)
  if (species && species !== 'nidoran') return speciesLabel(species)
  return cardName
}

/** Pourcentage déjà connu. On n'invente pas de chiffre. */
export function bubblePercentLabel(change: number | null): string {
  if (change == null || !Number.isFinite(change)) return '—'
  if (change === 0) return '0 %'
  const sign = change > 0 ? '+' : '−'
  return `${sign}${Math.abs(change).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
}

export function isPokemonHomeSprite(url: string): boolean {
  return url.includes('img.pokemondb.net/sprites/home/')
}
