export interface SetInfo {
  /** Nombre de cartes de la série (fichier public/data/sets/<id>.json). */
  cardCount?: number
  id: string
  name: string
  shortName: string
  dataUrl: string
  populationUrl: string
  /** Recensement PSA des cartes françaises, même numéro que la série. */
  frenchPopulationUrl?: string
  logo: string
  logoFallback?: string
  /** Carte phare affichée derrière le logo (série hors catalogue PSA). */
  chaseImage?: string
}

const base = import.meta.env.BASE_URL

export const SETS: SetInfo[] = [
  {
    id: 'sv03.5',
    cardCount: 207,
    name: 'Pokémon 151',
    shortName: '151',
    dataUrl: `${base}data/sets/sv03.5.json`,
    populationUrl: `${base}data/population/sv03.5.json`,
    frenchPopulationUrl: `${base}data/population/sv03.5-fr.json`,
    logo: 'https://assets.tcgdex.net/fr/sv/sv03.5/logo.webp',
    logoFallback: 'https://images.pokemontcg.io/sv3pt5/logo.png',
  },
  {
    id: 'me06',
    cardCount: 141,
    name: 'Règne Delta',
    shortName: 'Règne Delta',
    dataUrl: `${base}data/sets/me06.json`,
    populationUrl: `${base}data/population/me06.json`,
    // Copie locale légère : Poképédia est plus lent, et le fichier d’origine pèse trop.
    logo: `${base}logos/regne-delta.webp`,
    logoFallback:
      'https://www.pokepedia.fr/images/thumb/0/0a/Logo_M%C3%A9ga-%C3%89volution_R%C3%A8gne_Delta_JCC.png/300px-Logo_M%C3%A9ga-%C3%89volution_R%C3%A8gne_Delta_JCC.png',
    chaseImage: 'https://assets.tcgdex.net/fr/me/me06/138/high.webp',
  },
  {
    id: '30th',
    cardCount: 161,
    name: '30ᵉ Anniversaire',
    shortName: '30ᵉ Anniversaire',
    dataUrl: `${base}data/sets/30th.json`,
    populationUrl: `${base}data/population/30th.json`,
    logo: 'https://images.scrydex.com/pokemon/me55-logo/logo',
    logoFallback: 'https://images.pokemontcg.io/me55/logo.png',
    chaseImage: 'https://images.scrydex.com/pokemon/me55-B/large',
  },
  {
    id: '30th-c',
    cardCount: 30,
    name: '30ᵉ Anniversaire — Collection classique',
    shortName: '30ᵉ Anniv. Classique',
    dataUrl: `${base}data/sets/30th-c.json`,
    populationUrl: `${base}data/population/30th-c.json`,
    logo: 'https://images.scrydex.com/pokemon/me55c-logo/logo',
    logoFallback: 'https://images.pokemontcg.io/me55c/logo.png',
    chaseImage: 'https://images.scrydex.com/pokemon/me55c-4/large',
  },
  {
    id: 'me05',
    cardCount: 120,
    name: 'Nuit Noire',
    shortName: 'Nuit Noire',
    dataUrl: `${base}data/sets/me05.json`,
    populationUrl: `${base}data/population/me05.json`,
    logo: 'https://assets.tcgdex.net/fr/me/me05/logo.webp',
    logoFallback: 'https://assets.tcgdex.net/fr/me/me05/logo.png',
    chaseImage: 'https://assets.tcgdex.net/fr/me/me05/116/high.webp',
  },
  {
    id: 'me04',
    cardCount: 122,
    name: 'Chaos Ascendant',
    shortName: 'Chaos Ascendant',
    dataUrl: `${base}data/sets/me04.json`,
    populationUrl: `${base}data/population/me04.json`,
    logo: 'https://assets.tcgdex.net/fr/me/me04/logo.webp',
    logoFallback: 'https://assets.tcgdex.net/fr/me/me04/logo.png',
    chaseImage: 'https://assets.tcgdex.net/fr/me/me04/116/high.webp',
  },
  {
    id: 'me03',
    cardCount: 124,
    name: 'Équilibre Parfait',
    shortName: 'Équilibre Parfait',
    dataUrl: `${base}data/sets/me03.json`,
    populationUrl: `${base}data/population/me03.json`,
    logo: 'https://assets.tcgdex.net/fr/me/me03/logo.webp',
    logoFallback: 'https://assets.tcgdex.net/fr/me/me03/logo.png',
    chaseImage: 'https://assets.tcgdex.net/fr/me/me03/124/high.webp',
  },
]

export type AppTab =
  | 'accueil'
  | 'collection'
  | 'series'
  | 'pokemon'
  | 'scan'
  | 'estimation'
  | 'listes'
  | 'doublons'
  | 'inventaire'
  | 'controle'
  | 'bulles'
  | 'pepites'
  | 'pregrade'
  | 'liens'
  | 'gradees'
