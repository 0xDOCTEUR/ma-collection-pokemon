export interface SetInfo {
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
    name: 'Règne Delta',
    shortName: 'Règne Delta',
    dataUrl: `${base}data/sets/me06.json`,
    populationUrl: `${base}data/population/me06.json`,
    // Logo officiel (série sortie le 6 novembre 2026), sinon le logo anglais.
    logo: 'https://assets.tcgdex.net/fr/me/me06/logo.webp',
    logoFallback: 'https://assets.tcgdex.net/en/me/me06/logo.webp',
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
