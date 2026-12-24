import { FRENCH_NAMES, foldName } from './frenchNames'
import PTCGO_CODES from '../data/ptcgoCodes.json'

export type Marketplace = 'leboncoin' | 'cardmarket' | 'ebay' | 'vinted'

/** Catégorie Leboncoin « Collection » (pas Électronique / Tablettes). */
const LEBONCOIN_COLLECTION = '40'

export const BUY_MARKETPLACES: Array<{ id: Marketplace; label: string }> = [
  { id: 'cardmarket', label: 'Cardmarket' },
  { id: 'leboncoin', label: 'Leboncoin' },
  { id: 'vinted', label: 'Vinted' },
  { id: 'ebay', label: 'eBay' },
]

export function encodeQuery(text: string): string {
  return encodeURIComponent(text.trim())
}

export function searchUrl(market: Marketplace, query: string): string {
  const q = encodeQuery(query)
  if (market === 'leboncoin') {
    return `https://www.leboncoin.fr/recherche?text=${q}&category=${LEBONCOIN_COLLECTION}`
  }
  if (market === 'cardmarket') {
    // searchMode=v2 = barre de recherche du haut (pas le filtre « Nom » avancé).
    return `https://www.cardmarket.com/fr/Pokemon/Products/Search?category=-1&searchMode=v2&searchString=${q}`
  }
  if (market === 'vinted') {
    // 4874 = Cartes à collectionner (pas Fiction / livres).
    return `https://www.vinted.fr/catalog?search_text=${q}&catalog[]=4874`
  }
  // LH_BIN=1 : achat immédiat seulement (pas les enchères), triés du moins cher au plus cher.
  return `https://www.ebay.fr/sch/i.html?_nkw=${q}&_sop=15&LH_BIN=1`
}

/**
 * Nom anglais d'une carte pour Cardmarket, qui nomme les cartes Pokémon en anglais :
 * « Dracaufeu-ex » → « Charizard ex », « Méga-Dracaufeu X-ex » → « Mega Charizard X ex ».
 * Les mots non traduits (dresseurs, objets) restent tels quels.
 */
export function englishCardName(name: string): string {
  const words = name
    .replace(/^Méga[-\s]/i, 'Mega ')
    .replace(/^M-/, 'M ')
    .replace(/-(ex|EX|GX|V|VMAX|VSTAR|V-UNION)\b/g, ' $1')
    .split(/\s+/)
  const cap = (w: string) => w.charAt(0).toUpperCase() + w.slice(1)
  return words
    .map((w) => {
      const en = FRENCH_NAMES[foldName(w)]
      return en ? cap(en) : w
    })
    .join(' ')
}

/** Code de série Cardmarket (MEW, PAL, EVO…), d'après l'identifiant pokemontcg.io. */
function setCodeOf(card: BuyCard): string | null {
  const codes = PTCGO_CODES as Record<string, string>
  const fromId = card.id?.includes('-') ? card.id.slice(0, card.id.lastIndexOf('-')) : null
  return (fromId && codes[fromId]) || (card.setId && codes[card.setId]) || null
}

/** Numéro d’affichage type catalogue : 1 → 001, 12 → 012, TG01 reste TG01. */
function padCatalogNum(value: string | number): string {
  const raw = String(value).trim()
  if (!/^\d+$/.test(raw)) return raw
  return raw.padStart(3, '0')
}

type BuyCard = {
  /** Identifiant pokemontcg.io (ex. sv3pt5-199) : lien direct vers la fiche Cardmarket. */
  id?: string
  setId?: string
  name: string
  number: string
  printedTotal?: number
}

/**
 * Lien direct vers la fiche produit Cardmarket, via la redirection gratuite de pokemontcg.io.
 * Plus de recherche approximative : on tombe pile sur la bonne carte.
 */
export function cardmarketDirectUrl(id: string | undefined): string | null {
  if (!id || /^(en|jp)-/.test(id) || !/^[a-z0-9]+-[A-Za-z0-9]+$/.test(id)) return null
  return `https://prices.pokemontcg.io/cardmarket/${id}`
}

/**
 * Mots-clés selon le site :
 * - Cardmarket : « Bulbizarre 1 » (barre du haut)
 * - Leboncoin / Vinted : « bulbizarre 001/165 »
 */
export function cardBuyQuery(card: BuyCard, market: Marketplace = 'cardmarket'): string {
  // Si le numéro stocké contient déjà un « / », ne garder que la partie locale.
  const localRaw = String(card.number).split('/')[0]?.trim() || String(card.number)
  if (market === 'cardmarket') {
    // Cardmarket nomme ses cartes en anglais avec le code de série et le numéro sur 3 chiffres :
    // « Charizard ex (MEW 199) ». Sans code connu, le nom anglais seul.
    const en = englishCardName(card.name).replace(/\s+/g, ' ').trim()
    const code = setCodeOf(card)
    return code && /^\d+$/.test(localRaw) ? `${en} (${code} ${padCatalogNum(localRaw)})` : en
  }
  const local = padCatalogNum(localRaw)
  const total = card.printedTotal && card.printedTotal > 0 ? padCatalogNum(card.printedTotal) : null
  const num = total ? `${local}/${total}` : local
  // « Dracaufeu-ex » s'écrit souvent « dracaufeu ex » dans les annonces.
  return `${card.name.replace(/-/g, ' ')} ${num}`.replace(/\s+/g, ' ').trim().toLowerCase()
}

export type BuyLink = {
  id: Marketplace
  label: string
  url: string
}

export function buyLinksForCard(card: BuyCard): BuyLink[] {
  return BUY_MARKETPLACES.map((market) => ({
    id: market.id,
    label: market.label,
    // Recherche Cardmarket (nom + numéro) : la redirection directe de pokemontcg.io tombe
    // parfois en panne (erreur 502), la recherche marche toujours.
    url: searchUrl(market.id, cardBuyQuery(card, market.id)),
  }))
}

export interface SearchIdea {
  id: string
  title: string
  why: string
  query: string
}

export function lotIdeas(setName: string, shortName: string): SearchIdea[] {
  return [
    {
      id: 'lot-cartes',
      title: `Lots de cartes ${shortName}`,
      why: 'La recherche la plus efficace sur Leboncoin.',
      query: `lot cartes pokemon ${shortName}`,
    },
    {
      id: 'lot-set',
      title: `Lots ${shortName}`,
      why: 'Variante plus courte, souvent beaucoup d’annonces.',
      query: `pokemon ${shortName} lot`,
    },
    {
      id: 'lot-full',
      title: `Lots « ${setName} »`,
      why: 'Avec le nom complet de l’extension.',
      query: `lot pokemon ${setName}`,
    },
    {
      id: 'lot-bulk',
      title: `Lots reverse ${shortName}`,
      why: 'Utile pour combler beaucoup de reverse d’un coup.',
      query: `lot pokemon ${shortName} reverse`,
    },
  ]
}
