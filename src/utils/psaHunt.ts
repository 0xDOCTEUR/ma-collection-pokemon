import { CARD_PLACEHOLDER } from './imageFallback'
import FX from '../data/fx.json'
import { FRENCH_SETS, frenchCardImageUrl, frenchSetName } from './frenchSets'
import { printingLabel } from './population'
import { rarityFromPrinting, rarityLabel } from './rarity'

/** Même conversion que le reste de l’appli : les prix de la source sont en dollars. */
/** Taux du jour, relevé à chaque mise en ligne. */
export const USD_TO_EUR: number = FX.usdToEur

/** À changer quand public/data/psa-hunt.json ou psa-french.json est régénéré. */
export const PSA_HUNT_VERSION = '2026-11-25b'

/** Mots en plus pour la recherche : « 30 ans », « collection 30 ans », nom anglais. */
const SET_SEARCH: Record<string, string> = {
  me55: '30e anniversaire collection 30 ans 30th celebration',
  'french-30c-fr-30th-celebration': '30e anniversaire collection 30 ans 30th celebration',
  me55c:
    '30e anniversaire collection 30 ans collection classique 30th celebration classic collection',
  'french-30c-fr-30th-celebration-classic-collection':
    '30e anniversaire collection 30 ans collection classique 30th celebration classic collection',
  'jp-24721': '30e anniversaire collection 30 ans 30th celebration japon',
  'jp-24856': '30e anniversaire collection 30 ans mentali noctali deck premium japon',
}

export function catalogSetName(set: { id: string; name: string }): string {
  return tidySetName(rawCatalogSetName(set))
}

function rawCatalogSetName(set: { id: string; name: string }): string {
  const direct = frenchSetName(set.id, '')
  if (direct) return direct
  // Série du recensement PSA français (« Svi FR-Scarlet & Violet ») : nom
  // français de la série anglaise correspondante (« Écarlate et Violet »).
  const alias = FRENCH_PSA_ALIAS.get(set.id)
  if (alias) {
    const viaAlias = frenchSetName(alias, '')
    if (viaAlias) return viaAlias
  }
  return frenchPsaLabel(set.name.replace(/^\w+ FR-/, ''))
}

/**
 * Séries japonaises : il n'existe pas de nom français officiel, on garde le nom usuel
 * (anglais) et on indique la série française qui reprend ces cartes.
 */
const JP_FR_EQUIVALENT: Record<string, string> = {
  'Scarlet ex': 'Écarlate et Violet',
  'Violet ex': 'Écarlate et Violet',
  'Triplet Beat': 'Évolutions à Paldea',
  'Snow Hazard': 'Évolutions à Paldea',
  'Clay Burst': 'Évolutions à Paldea',
  'Pokemon Card 151': '151',
  'Ruler of the Black Flame': 'Flammes Obsidiennes',
  'Raging Surf': 'Faille Paradoxe',
  'Ancient Roar': 'Faille Paradoxe',
  'Future Flash': 'Faille Paradoxe',
  'Shiny Treasure ex': 'Destinées de Paldea',
  'Wild Force': 'Forces Temporelles',
  'Cyber Judge': 'Forces Temporelles',
  'Crimson Haze': 'Mascarade Crépusculaire',
  'Transformation Mask': 'Mascarade Crépusculaire',
  'Night Wanderer': 'Fable Nébuleuse',
  'Stellar Miracle': 'Couronne Stellaire',
  'Paradise Dragona': 'Couronne Stellaire',
  'Super Electric Breaker': 'Étincelles Déferlantes',
  'Terastal Fest ex': 'Évolutions Prismatiques',
  'Battle Partners': 'Aventures Ensemble',
  'Heat Wave Arena': 'Rivaux Destinés',
  'The Glory of Team Rocket': 'Rivaux Destinés',
  'Black Bolt': 'Foudre Noire',
  'White Flare': 'Flamme Blanche',
  'Mega Brave': 'Méga-Évolution',
  'Mega Symphonia': 'Méga-Évolution',
  'VSTAR Universe': 'Zénith Suprême',
  'Paradigm Trigger': 'Tempête Argentée',
  'Lost Abyss': 'Origine Perdue',
  'Dark Phantasma': 'Origine Perdue',
  'Pokemon GO': 'Pokémon GO',
  'Time Gazer': 'Astres Radieux',
  'Space Juggler': 'Astres Radieux',
  'Star Birth': 'Stars Étincelantes',
  'Battle Region': 'Stars Étincelantes',
  'Fusion Arts': 'Poing de Fusion',
  'Skyscraping Perfection': 'Évolution Céleste',
  'Blue Sky Stream': 'Évolution Céleste',
  'Eevee Heroes': 'Évolution Céleste',
  'Silver Lance': 'Règne de Glace',
  'Jet-Black Spirit': 'Règne de Glace',
  'Single Strike Master': 'Styles de Combat',
  'Rapid Strike Master': 'Styles de Combat',
  'Shiny Star V': 'Destinées Radieuses',
  'Amazing Volt Tackle': 'Voltage Éclatant',
  'Legendary Heartbeat': 'Voltage Éclatant',
  '25th Anniversary Collection': 'Célébrations',
  'Explosive Walker': 'Ténèbres Embrasées',
  'VMAX Rising': 'Clash des Rebelles',
  Sword: 'Épée et Bouclier',
  Shield: 'Épée et Bouclier',
  'Sword & Shield Promos': 'Promos Épée et Bouclier',
  'TAG TEAM GX: Tag All Stars': 'Éclipse Cosmique',
  'Alter Genesis': 'Éclipse Cosmique',
  'Dream League': 'Éclipse Cosmique',
  'Remix Bout': 'Harmonie des Esprits',
  'Miracle Twin': 'Harmonie des Esprits',
  'Sky Legend': 'Duo de Choc',
  'Double Blaze': 'Duo de Choc',
  'GG End': 'Duo de Choc',
  'Full Metal Wall': 'Duo de Choc',
  'Night Unison': 'Alliance Infaillible',
  'Tag Bolt': 'Alliance Infaillible',
  'Great Detective Pikachu': 'Détective Pikachu',
  'GX Ultra Shiny': 'Destinées Occultes',
  'Thunderclap Spark': 'Tonnerre Perdu',
  'Fairy Rise': 'Tonnerre Perdu',
  'Dark Order': 'Tonnerre Perdu',
  'Champion Road': 'Tempête Céleste',
  'Sky-Splitting Charisma': 'Tempête Céleste',
  'Dragon Storm': 'Majesté des Dragons',
  'Forbidden Light': 'Lumière Interdite',
  'SM5+: Ultra Force': 'Ultra-Prisme',
  'Ultra Sun': 'Ultra-Prisme',
  'Ultra Moon': 'Ultra-Prisme',
  'SM4+: GX Battle Boost': 'Invasion Carmin',
  'Ultradimensional Beasts': 'Invasion Carmin',
  'Awakened Heroes': 'Invasion Carmin',
  'SM3+: Shining Legends': 'Légendes Brillantes',
  'To Have Seen the Battle Rainbow': 'Ombres Ardentes',
  'Darkness that Consumes Light': 'Ombres Ardentes',
  'SM2+: Facing a New Trial': 'Gardiens Ascendants',
  'Islands Await You': 'Gardiens Ascendants',
  'Alolan Moonlight': 'Gardiens Ascendants',
  'sm1+: Enhanced Expansion Pack Sun & Moon': 'Soleil et Lune',
  'Collection Sun': 'Soleil et Lune',
  'Sun & Moon': 'Soleil et Lune',
  'Sun & Moon Starter Set': 'Soleil et Lune',
  'Sun & Moon Family Pokemon Card Game': 'Soleil et Lune',
  'Collection Moon': 'Soleil et Lune',
  'Sun & Moon Promos': 'Promos Soleil et Lune',
  'The Best of XY': 'Évolutions',
  'Expansion Pack 20th Anniversary': 'Évolutions',
  'Fever-Burst Fighter': 'Offensive Vapeur',
  'Cruel Traitor': 'Offensive Vapeur',
  'Awakening Psychic King': 'Impact des Destins',
  'Bandit Ring': 'Ciel Rugissant',
  'Emerald Break': 'Ciel Rugissant',
  'Gaia Volcano': 'Primo-Choc',
  'Tidal Storm': 'Primo-Choc',
  'Phantom Gate': 'Vigueur Spectrale',
  'Rising Fist': 'Poings Furieux',
  'Collection X': 'XY',
  'Collection Y': 'XY',
  'XY Promos': 'Promos XY',
  'Dragon Blade': 'Dragons Exaltés',
  'Dragon Blast': 'Dragons Exaltés',
  'Cold Flare': 'Glaciation Plasma',
  'Freeze Bolt': 'Glaciation Plasma',
  'Red Collection': 'Noir & Blanc',
  'Black Collection': 'Noir & Blanc',
  'BW-P Promotional cards': 'Promos Noir & Blanc',
  'HeartGold Collection': 'HeartGold SoulSilver',
  'SoulSilver Collection': 'HeartGold SoulSilver',
  'Advent of Arceus': 'Arceus',
  'Holon Phantom': 'EX Fantômes Holon',
  'Rocket Gang Strikes Back': 'EX Team Rocket Returns',
  'Base Expansion Pack': 'Set de Base',
  'Expansion Pack': 'Set de Base',
  'Pokemon Jungle': 'Jungle',
  'Mystery of the Fossils': 'Fossile',
  'Rocket Gang': 'Team Rocket',
  'MEGA Expansion 30th Celebration': '30ᵉ Anniversaire',
}

/** Série française équivalente d'une série japonaise (« Night Wanderer » → « Fable Nébuleuse »). */
export function japaneseSetFrenchEquivalent(set: {
  name: string
  language?: string
}): string | null {
  if (set.language && set.language !== 'ja') return null
  const base = set.name.replace(/\s*\((Japanese|JP)\)$/, '')
  return JP_FR_EQUIVALENT[base] ?? null
}

/** Noms officiels français corrigés (fautes, anglais restant, formes incohérentes). */
const SET_NAME_FIXES: Record<string, string> = {
  'Tempète Plasma': 'Tempête Plasma',
  'Dragons Éxaltés': 'Dragons Exaltés',
  'Majesté Des Dragons': 'Majesté des Dragons',
  'Duels au Sommets': 'Duels au Sommet',
  'Rivaux Émergeants': 'Rivaux Émergents',
  'Platine : Arceus': 'Arceus',
  Expedition: 'Expédition',
  'Expedition — cartes de boîte': 'Expédition — cartes de boîte',
  'Promo DP': 'Promos Diamant & Perle',
  'Diamond and Pearl Promos': 'Promos Diamant & Perle',
  'Diamond and Pearl': 'Promos Diamant & Perle',
  'Promo Nintendo': 'Promos Nintendo',
  'SM Promos': 'Promos Soleil et Lune',
  'HGSS Promos': 'Promos HeartGold SoulSilver',
  'Black and White Promos': 'Promos Noir et Blanc',
  'Black and White': 'Promos Noir et Blanc',
  'WoTC Promo': 'Promos Wizards',
  'XY Promos': 'Promos XY',
  'Alternate Art Promos': 'Promos illustration alternative',
  'Burger King Promos': 'Promos Burger King',
  'Professor Program Promos': 'Promos Programme Professeur',
  'Kids WB Promos': 'Promos Kids WB',
  'Countdown Calendar Promos': 'Promos Calendrier de l’Avent',
  'Blister Exclusives': 'Exclusivités blister',
  'Deck Exclusives': 'Exclusivités deck',
  'Miscellaneous Cards & Products': 'Cartes et produits divers',
  'League & Championship Cards': 'Cartes Ligue et Championnat',
  'World Championship Decks': 'Decks Championnat du Monde',
  'Prize Pack Series Cards': 'Prize Pack',
  'Asian Regional Exclusives': 'Exclusivités Asie',
  'EX Ruby and Sapphire': 'EX Rubis & Saphir',
  'Jumbo Cards': 'Cartes Jumbo',
}

export function tidySetName(name: string): string {
  const fixed = SET_NAME_FIXES[name]
  if (fixed) return fixed
  return name
    .replace(/\s*\(Japanese\)$/, ' (JP)')
    .replace(/^Pokemon Card 151 \(JP\)$/, '151 (JP)')
    .replace(/^(.+?) Promotional [Cc]ards \(JP\)$/, 'Promos $1 (JP)')
    .replace(/^Promos Unnumbered \(JP\)$/, 'Promos non numérotées (JP)')
    .replace(
      /^Vending Machine cards Series (\d) \((\w+)\) \(JP\)$/,
      'Cartes distributeur série $1 ($2) (JP)',
    )
    .replace(/^McDonald['’]s Collection (\d{4})$/, 'Collection McDonald’s $1')
    .replace(/^McDonald['’]s Promos (\d{4})$/, 'Promos McDonald’s $1')
    .replace(/^McDonald['’]s 25th Anniversary Promos$/, 'Promos McDonald’s 25ᵉ anniversaire')
    .replace(/^Collection McDonald's/, 'Collection McDonald’s')
    .replace(/^POP Series (\d+)$/, 'POP Série $1')
    .replace(/^(SM|XY|BW|HGSS|DP) Trainer Kit: (.*)$/, 'Kit du Dresseur $1 : $2')
    .replace(/^Kit du Dresseur BW/, 'Kit du Dresseur Noir & Blanc')
    .replace(/^Kit du Dresseur DP/, 'Kit du Dresseur Diamant & Perle')
    .replace(/^Kit du Dresseur HGSS/, 'Kit du Dresseur HeartGold SoulSilver')
    .replace(/^Kit du Dresseur SM/, 'Kit du Dresseur Soleil et Lune')
    .replace('Excadrill', 'Minotaupe')
    .replace('Gyarados', 'Léviator')
    .replace('Alolan Sandslash & Alolan Ninetales', 'Sablaireau d’Alola & Feunard d’Alola')
    .replace('Pikachu Libre', 'Pikachu Catcheur')
    .replace(/^Trick or Trade BOOster Bundle/, 'Trick or Trade')
}

/** Libellés anglais du recensement PSA français → noms compréhensibles en français. */
function frenchPsaLabel(name: string): string {
  const exact: Record<string, string> = {
    Expedition: 'Expedition',
    'Expedition Box Topper': 'Expedition — cartes de boîte',
    'Basic Energies': 'Méga-Évolution — Énergie de base',
    'Chaos Rising': 'Chaos Ascendant',
    'Perfect Order': 'Équilibre Parfait',
    'Pitch Black': 'Nuit Noire',
    'Battle Academy': 'Académie de Combat',
    'Holiday Calendar': 'Calendrier de l’Avent',
    "Mcdonald's Collection": 'Collection McDonald’s',
    "McDonald's Collection": 'Collection McDonald’s',
    "Mcdonald's Collection French": 'Collection McDonald’s',
    'Me Black Star Promo': 'Promos Méga-Évolution',
    'Mega Evolution Black Star Promos': 'Promos Méga-Évolution',
    'Diamond & Pearl Lucario Deck': 'Deck Lucario (Diamant et Perle)',
    'Diamond & Pearl Manaphy Deck': 'Deck Manaphy (Diamant et Perle)',
    'EX Trainer Kit Latias': 'Kit du dresseur EX Latias',
    'EX Trainer Kit Latios': 'Kit du dresseur EX Latios',
    '2023 World Championship Deck: Lost Box Kyogre': 'Deck Championnats du monde 2023 (Kyogre)',
  }
  if (exact[name]) return exact[name]
  const prize = name.match(/^Play! Pokemon Prize Pack: Series (\d+)$/)
  if (prize) return `Prize Pack Play! Pokémon série ${prize[1]}`
  const first = name.match(/^My First Battle-(\w+) Deck$/)
  if (first) {
    const fr: Record<string, string> = {
      Bulbasaur: 'Bulbizarre',
      Pikachu: 'Pikachu',
      Squirtle: 'Carapuce',
    }
    return `Mon premier combat — deck ${fr[first[1]!] ?? first[1]}`
  }
  return name
}

export function catalogSetSearch(set: { id: string; name: string }): string {
  return `${catalogSetName(set)} ${set.name} ${SET_SEARCH[set.id] ?? ''} ${japaneseSetFrenchEquivalent(set as { name: string; language?: string }) ?? ''}`
}

export interface PsaHuntSet {
  id: string
  name: string
  series: string
  language: string
}

/** [série, id carte, nom, numéro, version, total noté, psa10, prix psa10 $, prix brut $, lien, rareté] */
export type PsaHuntTuple = [
  number,
  string,
  string,
  string,
  string,
  number,
  number,
  number | null,
  number | null,
  string,
  string?,
]

export interface PsaHuntFile {
  source: string
  sourceName: string
  fetchedAt: string
  sets: PsaHuntSet[]
  cards: PsaHuntTuple[]
}

export interface PsaHuntCard {
  key: string
  set: PsaHuntSet
  cardId: string
  name: string
  number: string
  printing: string
  total: number
  psa10: number
  psa10Usd: number | null
  rawUsd: number | null
  slug: string
  /** Nom français de la rareté. Vide si la source ne la donne pas. */
  rarity: string
}

export interface PsaHuntData {
  source: string
  sourceName: string
  fetchedAt: string
  frenchSource?: string
  frenchSourceName?: string
  frenchFetchedAt?: string
  sets: PsaHuntSet[]
  cards: PsaHuntCard[]
}

const SERIES_FR: Record<string, string> = {
  'Mega Evolution': 'Méga-Évolution',
  'Scarlet & Violet': 'Écarlate et Violet',
  'Sword & Shield': 'Épée et Bouclier',
  'Sun & Moon': 'Soleil et Lune',
  XY: 'XY',
  'Black & White': 'Noir et Blanc',
  'HeartGold & SoulSilver': 'HeartGold et SoulSilver',
  Platinum: 'Platine',
  POP: 'POP',
  'Diamond & Pearl': 'Diamant et Perle',
  EX: 'EX',
  'E-Card': 'e-Card',
  Neo: 'Neo',
  Gym: 'Gym',
  Base: 'Set de base',
  'Special Promos': 'Cartes promo',
  Japanese: 'Japon',
  Other: 'Autres',
}

export const SERIES_ORDER = [
  'Mega Evolution',
  'Scarlet & Violet',
  'Sword & Shield',
  'Sun & Moon',
  'XY',
  'Black & White',
  'HeartGold & SoulSilver',
  'Platinum',
  'Diamond & Pearl',
  'POP',
  'EX',
  'E-Card',
  'Neo',
  'Gym',
  'Base',
  'Special Promos',
  'Japanese',
  'Other',
]

const EXTRA_PRINTINGS: Record<string, string> = {
  Holo: 'Holo',
  HOLO: 'Holo',
  Holofoil: 'Holo',
  '1st Edition': '1re édition',
  '1st Edition Holofoil': '1re édition holo',
  'Holo 1st Edition': '1re édition holo',
  Shadowless: 'Sans ombre',
  'Shadowless Holofoil': 'Sans ombre holo',
  Unlimited: 'Illimitée',
  'Unlimited Holofoil': 'Illimitée holo',
  'Poke Ball': 'Poké Ball',
  'Gold Star': 'Étoile d’or',
  'Gold Star 1st Edition': 'Étoile d’or, 1re édition',
  'Cosmos Holo': 'Holo cosmos',
}

export function seriesLabel(series: string): string {
  return SERIES_FR[series] ?? series
}

export function huntPrintingLabel(label: string): string {
  if (!label) return 'Normale'
  return EXTRA_PRINTINGS[label] ?? printingLabel(label)
}

export function languageLabel(language: string): string {
  if (language === 'ja') return 'Japonais'
  if (language === 'en') return 'Anglais'
  if (language === 'fr') return 'Français'
  return language
}

export function toEur(usd: number | null): number | null {
  if (usd == null || !Number.isFinite(usd)) return null
  return usd * USD_TO_EUR
}

/**
 * Plus le nombre est grand, plus les trois signes sont réunis :
 * la carte non notée est déjà demandée, les notes 10 restent rares,
 * et la PSA 10 n'est pas déjà hors de prix par rapport à la carte brute.
 */
export function upsideScore(psa10: number, total: number, psaEur: number, rawEur: number): number {
  if (total <= 0 || psaEur <= 0 || rawEur <= 0) return 0
  const rate = psa10 / total
  const premium = psaEur / rawEur
  const scarcity = 1 / Math.log10(Math.max(psa10, 80) + 25)
  const lock = Math.max(0.08, 0.8 - rate)
  const demand = Math.log10(rawEur + 3)
  const room = premium < 1.2 ? 0.55 : premium > 10 ? 0.4 : premium > 6 ? 0.75 : 1
  return scarcity * lock * demand * room
}

export type PotentialLevel = 'open' | 'watch' | 'narrow' | 'unknown'

export interface CardPotential {
  level: PotentialLevel
  /** Libellé court pour la tuile. */
  title: string
  /** Phrase claire pour la fiche. */
  reason: string
  /** Combien de fois la note 10 coûte par rapport à la carte sans note. */
  premium: number | null
}

/** Pastilles du catalogue, pour filtrer facilement. */
export const INDICATOR_FILTERS = [
  { id: 'all', label: 'Tous les indicateurs', level: null },
  { id: 'Marge ouverte', label: 'Marge ouverte', level: 'open' as PotentialLevel },
  { id: 'À suivre', label: 'À suivre', level: 'watch' as PotentialLevel },
  { id: 'Déjà chère', label: 'Déjà chère', level: 'narrow' as PotentialLevel },
  { id: 'Déjà courante', label: 'Déjà courante', level: 'narrow' as PotentialLevel },
  { id: 'Marché faible', label: 'Marché faible', level: 'narrow' as PotentialLevel },
  { id: 'Pas assez d’infos', label: 'Pas assez d’infos', level: 'unknown' as PotentialLevel },
] as const

export type IndicatorFilterId = (typeof INDICATOR_FILTERS)[number]['id']

function withPremium(
  potential: Omit<CardPotential, 'premium'>,
  premium: number | null,
): CardPotential {
  return { ...potential, premium }
}

/**
 * Lecture d’aujourd’hui, pas une promesse de hausse.
 * Marge ouverte = les trois signes ensemble : la carte sans note se vend déjà,
 * les notes 10 restent peu nombreuses, et la note 10 n’est pas encore hors de prix.
 */
export function cardPotential(
  psa10: number,
  total: number,
  psaEur: number | null,
  rawEur: number | null,
): CardPotential {
  if (psaEur == null || rawEur == null || psaEur <= 0 || rawEur <= 0) {
    return withPremium(
      {
        level: 'unknown',
        title: 'Pas assez d’infos',
        reason:
          'Il manque un prix. Sans le prix de la note 10 et celui de la carte sans note, on ne voit pas s’il reste de la marge.',
      },
      null,
    )
  }
  if (total <= 0) {
    return withPremium(
      {
        level: 'unknown',
        title: 'Pas assez d’infos',
        reason:
          'Les côtes sont là. Le nombre de cartes déjà notées n’est pas encore publié, donc on ne voit pas si les notes 10 sont rares.',
      },
      null,
    )
  }

  const premium = psaEur / rawEur
  const rate = psa10 / total
  const wanted = rawEur >= 8
  const scarce = psa10 <= 500 && rate <= 0.6
  const room = premium >= 1.2 && premium <= 5

  if (!wanted) {
    return withPremium(
      {
        level: 'narrow',
        title: 'Marché faible',
        reason:
          'La carte sans note se vend encore peu. Une note 10 prend de la valeur seulement si des gens la cherchent déjà.',
      },
      premium,
    )
  }
  if (premium > 6) {
    return withPremium(
      {
        level: 'narrow',
        title: 'Déjà chère',
        reason:
          'La note 10 coûte déjà plusieurs fois la carte sans note. Une grande partie de la hausse possible est déjà dans le prix.',
      },
      premium,
    )
  }
  if (psa10 > 2500) {
    return withPremium(
      {
        level: 'narrow',
        title: 'Déjà courante',
        reason:
          'Beaucoup d’exemplaires sont déjà notés 10. Le côté rare de la note parfaite est en grande partie passé.',
      },
      premium,
    )
  }
  if (wanted && scarce && room) {
    return withPremium(
      {
        level: 'open',
        title: 'Marge ouverte',
        reason:
          'La carte sans note se vend déjà, les notes 10 restent peu nombreuses, et cette note n’est pas encore hors de prix.',
      },
      premium,
    )
  }
  if (premium < 1.2) {
    return withPremium(
      {
        level: 'watch',
        title: 'À suivre',
        reason:
          'Les notes 10 ne se vendent pas plus cher que la carte sans note. Le marché ne paie pas encore cette note.',
      },
      premium,
    )
  }
  if (premium > 5) {
    return withPremium(
      {
        level: 'watch',
        title: 'À suivre',
        reason:
          'La carte sans note se vend déjà, mais la note 10 est déjà bien plus chère. La marge est plus petite.',
      },
      premium,
    )
  }
  return withPremium(
    {
      level: 'watch',
      title: 'À suivre',
      reason: 'La carte sans note se vend déjà, mais les notes 10 sont déjà assez nombreuses.',
    },
    premium,
  )
}

export function cardImageUrl(cardId: string): string | null {
  if (!cardId || cardId.startsWith('fr:')) return null
  return `https://api.cardprice.com/images/cards/${encodeURIComponent(cardId)}.png`
}

/** Série française du recensement PSA → série anglaise équivalente (pour les images). */
const FRENCH_PSA_ALIAS = new Map<string, string>()

/** Série anglaise équivalente d'une série PSA française (ou undefined). */
export function frenchPsaAlias(setId: string): string | undefined {
  return FRENCH_PSA_ALIAS.get(setId)
}

const SERIES_PREFIX =
  /^(ex|platinum|black & white|diamond & pearl|heartgold soulsilver|xy|sun & moon|sword & shield|sv|scarlet & violet)\s+/i

function setKey(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, '')
}

/** Noms qui ne se correspondent pas d'une langue à l'autre : série anglaise choisie à la main. */
const FRENCH_PSA_MANUAL: Record<string, string> = {
  'Set de base': 'base1',
  Expedition: 'ecard1',
  Rocket: 'base5',
  'Heartgold & Soulsilver Triumphant': 'hgss4',
  'Svp FR-SV Black Star Promo': 'svp',
  'Black Star Promo': 'basep',
}

/** Relie chaque série PSA française à la série anglaise de même nom. */
function linkFrenchPsaSets(sets: Array<{ id: string; name: string; language: string }>): void {
  const english = new Map<string, string>()
  for (const set of sets) {
    if (set.language === 'en' && !english.has(setKey(set.name)))
      english.set(setKey(set.name), set.id)
  }
  for (const set of sets) {
    if (set.language !== 'fr') continue
    const manual = FRENCH_PSA_MANUAL[set.name]
    if (manual) {
      FRENCH_PSA_ALIAS.set(set.id, manual)
      continue
    }
    const names = [set.name]
    const coded = set.name.match(/^\w+ FR-(.*)$/)
    if (coded?.[1]) names.push(coded[1])
    for (const n of [...names]) names.push(n.replace(SERIES_PREFIX, ''))
    for (const n of names) {
      const id = english.get(setKey(n))
      if (id) {
        FRENCH_PSA_ALIAS.set(set.id, id)
        break
      }
    }
  }
}

/** Séries françaises du recensement PSA → dossier d'images TCGdex (français). */
const PSA_FRENCH_TO_TCGDEX: Record<string, { path: string; pad: boolean }> = {
  french: { path: 'base/base1', pad: false },
  'french-mew-fr-151': { path: 'sv/sv03.5', pad: true },
  'french-svp-fr-sv-black-star-promo': { path: 'sv/svp', pad: true },
  'french-paf-fr-paldean-fates': { path: 'sv/sv04.5', pad: true },
  'french-ssp-fr-surging-sparks': { path: 'sv/sv08', pad: true },
  'french-pfl-fr-phantasmal-flames': { path: 'me/me02', pad: true },
  'french-obf-fr-obsidian-flames': { path: 'sv/sv03', pad: true },
  'french-mep-fr-me-black-star-promo': { path: 'me/mep', pad: true },
  'french-pal-fr-paldea-evolved': { path: 'sv/sv02', pad: true },
  'french-par-fr-paradox-rift': { path: 'sv/sv04', pad: true },
}

/** Image française TCGdex quand la série existe en français. Sinon l’image de la source anglaise. */
export function huntImageUrl(card: PsaHuntCard, quality: 'low' | 'high' = 'low'): string | null {
  const psaFr = PSA_FRENCH_TO_TCGDEX[card.set.id]
  if (psaFr && /^\d+$/.test(card.number)) {
    const localId = psaFr.pad ? card.number.padStart(3, '0') : String(Number(card.number))
    return `https://assets.tcgdex.net/fr/${psaFr.path}/${localId}/${quality}.webp`
  }
  if (card.set.language === 'fr') {
    const alias = FRENCH_PSA_ALIAS.get(card.set.id)
    if (!alias) return null
    // Image française TCGdex si la série en a, sinon celle de la version anglaise (CardPrice).
    return (
      frenchCardImageUrl(alias, card.number, quality) ?? cardImageUrl(`${alias}-${card.number}`)
    )
  }
  if (card.set.language !== 'ja') {
    const frUrl = frenchCardImageUrl(card.set.id, card.number, quality)
    if (frUrl) return frUrl
  }
  return cardImageUrl(card.cardId)
}

/** Image de secours (CardPrice) si la carte précise n’a pas encore de visuel français sur TCGdex. */
export function huntFallbackImageUrl(card: PsaHuntCard): string | null {
  if (card.set.language === 'fr') {
    // Carte du recensement français : image CardPrice de la version anglaise.
    const alias = FRENCH_PSA_ALIAS.get(card.set.id)
    return alias ? cardImageUrl(`${alias}-${card.number}`) : null
  }
  return cardImageUrl(card.cardId)
}

export function cardPageUrl(slug: string): string {
  if (slug.startsWith('http://') || slug.startsWith('https://')) return slug
  return `https://cardprice.com/card/${slug}`
}

export function expand(file: PsaHuntFile): PsaHuntData {
  const cards: PsaHuntCard[] = []
  file.cards.forEach((row, index) => {
    const set = file.sets[row[0]]
    if (!set) return
    cards.push({
      key: `${row[0]}-${row[1]}-${row[4]}-${index}`,
      set,
      cardId: row[1],
      name: row[2],
      number: row[3],
      printing: row[4],
      total: row[5],
      psa10: row[6],
      psa10Usd: row[7],
      rawUsd: row[8],
      slug: row[9],
      rarity: rarityLabel(typeof row[10] === 'string' ? row[10] : '') || rarityFromPrinting(row[4]),
    })
  })
  return {
    source: file.source,
    sourceName: file.sourceName,
    fetchedAt: file.fetchedAt,
    sets: file.sets,
    cards,
  }
}

let pending: Promise<PsaHuntData> | null = null

async function loadHuntFile(url: string): Promise<PsaHuntFile> {
  const response = await fetch(url, { cache: 'no-cache' })
  if (!response.ok) {
    throw new Error('Le fichier des notes PSA est introuvable.')
  }
  return (await response.json()) as PsaHuntFile
}

export function loadPsaHunt(): Promise<PsaHuntData> {
  if (pending) return pending
  const base = import.meta.env.BASE_URL
  pending = Promise.all([
    loadHuntFile(`${base}data/psa-hunt.json?v=${PSA_HUNT_VERSION}`),
    loadHuntFile(`${base}data/psa-french.json?v=${PSA_HUNT_VERSION}`).catch(() => null),
  ])
    .then(([file, french]) => {
      const data = expand(file)
      if (!french) return data
      const extra = expand(french)
      data.cards.push(...extra.cards)
      data.sets.push(...extra.sets)
      data.frenchSource = french.source
      data.frenchSourceName = french.sourceName
      data.frenchFetchedAt = french.fetchedAt
      linkFrenchPsaSets(data.sets)
      return data
    })
    .catch((error: unknown) => {
      pending = null
      throw error
    })
  return pending
}

/**
 * Image TCGdex introuvable en français : on essaie la même carte en anglais,
 * puis on masque la case si rien ne vient.
 */
export function onCardImageError(img: HTMLImageElement, extraFallback?: string | null): void {
  const step = img.dataset.fb ?? ''
  if (!step && img.src.includes('assets.tcgdex.net/fr/')) {
    img.dataset.fb = 'en'
    img.src = img.src.replace('assets.tcgdex.net/fr/', 'assets.tcgdex.net/en/')
    return
  }
  if (step !== 'extra' && extraFallback) {
    img.dataset.fb = 'extra'
    img.src = extraFallback
    return
  }
  img.src = CARD_PLACEHOLDER
}

let TCGDEX_TO_HUNT: Map<string, string> | null = null

/**
 * Carte française TCGdex sans image (ni FR ni EN) : image CardPrice de la même
 * carte anglaise, retrouvée par la série (identifiant TCGdex ou nom français).
 */
export function tcgdexCardFallbackImage(
  tcgdexSetId: string,
  setName: string,
  localId: string,
): string | null {
  if (!TCGDEX_TO_HUNT) {
    TCGDEX_TO_HUNT = new Map()
    for (const [huntId, meta] of Object.entries(FRENCH_SETS)) {
      if (meta.tcgdexId && !TCGDEX_TO_HUNT.has(`id:${meta.tcgdexId}`)) {
        TCGDEX_TO_HUNT.set(`id:${meta.tcgdexId}`, huntId)
      }
      if (meta.name && !TCGDEX_TO_HUNT.has(`name:${meta.name}`)) {
        TCGDEX_TO_HUNT.set(`name:${meta.name}`, huntId)
      }
    }
  }
  const huntId = TCGDEX_TO_HUNT.get(`name:${setName}`) ?? TCGDEX_TO_HUNT.get(`id:${tcgdexSetId}`)
  if (!huntId || !localId) return null
  return cardImageUrl(`${huntId}-${localId.replace(/^0+(?=\d)/, '')}`)
}

/** Versions tamponnées (Pokémon Center, Staff, avant-première…) : population minuscule. */
export const STAMPED_PRINTING =
  /pok[eé]mon center|stamp|staff|pre-?release|league|winner|championship|gamestop|eb games|toys ?r ?us|professor program/i

export function isStampedPrinting(printing: string | null | undefined): boolean {
  return !!printing && STAMPED_PRINTING.test(printing)
}
