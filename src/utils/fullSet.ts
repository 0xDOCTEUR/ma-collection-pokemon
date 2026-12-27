import { euroValue } from '../api/pokemon'
import type { CardStatus, CardVariant, PokemonCard } from '../types'

/** Prix de la version la moins chère d'une carte (normale ou reverse). */
export function cheapestValue(card: PokemonCard): number {
  const prices = [
    ...(card.hasNormal !== false ? [euroValue(card, 'normal')] : []),
    ...(card.hasReverse ? [euroValue(card, 'reverse')] : []),
  ].filter((v) => v > 0)
  return prices.length ? Math.min(...prices) : 0
}

/** Aucun exemplaire de ce numéro, ni normal ni reverse. */
export function missingForFullSet(
  card: PokemonCard,
  normalStatus: CardStatus,
  reverseStatus: CardStatus,
): boolean {
  const hasNormal = card.hasNormal !== false && normalStatus === 'owned'
  const hasReverse = Boolean(card.hasReverse) && reverseStatus === 'owned'
  return !hasNormal && !hasReverse
}

/** Version à acheter pour le full set : la moins chère (normale si les prix sont égaux ou inconnus). */
export function cheapestVariant(card: PokemonCard): CardVariant {
  if (!card.hasReverse) return 'normal'
  if (card.hasNormal === false) return 'reverse'
  const normal = euroValue(card, 'normal')
  const reverse = euroValue(card, 'reverse')
  return reverse > 0 && (normal <= 0 || reverse < normal) ? 'reverse' : 'normal'
}
