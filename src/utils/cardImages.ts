import type { PokemonCard } from '../types'
import { tcgplayerImageUrl } from './frPrices'

/** Image du catalogue des cartes gradées : renvoie parfois un dos de carte quand il n'a pas la photo. */
const isCatalogImage = (url: string | undefined) => !!url && url.includes('api.cardprice.com')

/**
 * Images d'une carte, dans l'ordre où les essayer : image française, version anglaise TCGdex,
 * photo TCGplayer, et en dernier la photo du catalogue, qui peut être un simple dos de carte. `large` : grandes images (fiche) plutôt que vignettes (tuiles).
 */
export function cardImageChain(card: PokemonCard, large = false): string[] {
  const main = (large ? card.imageLarge : card.imageSmall) || card.imageSmall || ''
  // Variante (Poké Ball, Master Ball…) : sa propre photo montre le motif, on la garde en tête.
  if (/\((Master Ball|Poké Ball|Variante)\)$/.test(card.name) && main) {
    return [...new Set([main, card.imageFallback].filter((u): u is string => !!u))]
  }
  const size = large ? 'high' : 'low'
  const out: string[] = []
  const catalog: string[] = []
  const push = (u: string | undefined) => {
    if (!u) return
    if (isCatalogImage(u)) {
      // Identifiant « tcg-123456 » = produit TCGplayer : sa photo passe avant celle du catalogue,
      // qui affiche « NO IMAGE » ou une image vide quand il n'a pas la carte.
      const tcg = u.match(/\/cards\/tcg-(\d+)\.png/)?.[1]
      if (tcg) out.push(tcgplayerImageUrl(Number(tcg), large ? 400 : 200))
      catalog.push(u)
    } else out.push(u)
  }
  push(main)
  if (main.includes('assets.tcgdex.net/fr/')) push(main.replace('/fr/', '/en/'))
  const id = card.tcgdexId ?? ''
  const cut = id.lastIndexOf('-')
  if (cut > 0) {
    const set = id.slice(0, cut)
    const local = id.slice(cut + 1)
    const serie = set.match(/^(swsh|sv|sm|xy|me|bw|hgss|dp|pl)/)?.[1]
    if (serie) push(`https://assets.tcgdex.net/en/${serie}/${set}/${local}/${size}.webp`)
  }
  // TCGplayer : vraie photo de la carte (pokemontcg.io et le catalogue renvoient un dos de
  // carte quand ils n'ont pas l'image, on ne peut donc pas s'y fier).
  push(card.altImage)
  push(card.imageFallback)
  return [...new Set([...out, ...catalog])]
}
