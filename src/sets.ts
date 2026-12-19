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
    // Logo officiel français (Poképédia) : TCGdex ne l'a pas encore publié.
    logo: 'https://www.pokepedia.fr/images/thumb/0/0a/Logo_M%C3%A9ga-%C3%89volution_R%C3%A8gne_Delta_JCC.png/300px-Logo_M%C3%A9ga-%C3%89volution_R%C3%A8gne_Delta_JCC.png',
    logoFallback:
      'https://www.pokepedia.fr/images/0/0a/Logo_M%C3%A9ga-%C3%89volution_R%C3%A8gne_Delta_JCC.png',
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
  | 'bulles'
  | 'pepites'
  | 'pregrade'
