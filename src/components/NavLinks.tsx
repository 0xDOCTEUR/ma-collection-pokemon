import {
  createContext,
  useContext,
  type KeyboardEvent,
  type MouseEvent,
  type ReactNode,
} from 'react'

/**
 * Liens internes : un nom de série ouvre la série dans Collection, un nom de Pokémon
 * lance la recherche sur toutes les séries. Fonctionne aussi à l'intérieur d'une ligne
 * déjà cliquable (on ne propage pas le clic).
 */
export interface NavLinksApi {
  /** Identifiant de série de la collection, ou null si la série n'y existe pas. */
  resolveSeries: (setId: string, name?: string) => string | null
  openSeries: (collectionSetId: string) => void
  openPokemon: (name: string) => void
}

const NavLinksContext = createContext<NavLinksApi | null>(null)

export const NavLinksProvider = NavLinksContext.Provider

/** Garde le nom du Pokémon et retire les suffixes de carte (ex, V, VSTAR, GX, LÉGENDE…). */
export function pokemonSearchName(name: string): string {
  return name
    .replace(/\s*[◇☆★δ]\s*/g, ' ')
    .replace(
      /[\s-]+(ex|EX|GX|V|VMAX|VSTAR|V-UNION|LV\.?\s*X|LÉGENDE|LEGEND|BREAK|Prime|Star|δ).*$/u,
      '',
    )
    .replace(/\s*\(.*\)\s*$/, '')
    .trim()
}

function linkProps(action: () => void) {
  return {
    role: 'link' as const,
    tabIndex: 0,
    onClick: (e: MouseEvent) => {
      e.stopPropagation()
      e.preventDefault()
      action()
    },
    onKeyDown: (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.stopPropagation()
        e.preventDefault()
        action()
      }
    },
  }
}

export function SeriesLink({
  setId,
  name,
  children,
}: {
  setId: string
  name?: string
  children: ReactNode
}) {
  const api = useContext(NavLinksContext)
  const target = api?.resolveSeries(setId, name) ?? null
  if (!api || !target) return <>{children}</>
  return (
    <span className="nav-link" title="Ouvrir la série" {...linkProps(() => api.openSeries(target))}>
      {children}
    </span>
  )
}

export function PokemonLink({
  name,
  number,
  children,
}: {
  name: string
  /** Numéro de la carte (« 199/165 ») : le lien mène à cette carte précise, pas à tout le Pokémon. */
  number?: string
  children: ReactNode
}) {
  const api = useContext(NavLinksContext)
  const base = pokemonSearchName(name)
  if (!api || base.length < 2) return <>{children}</>
  const query = number ? `${base} ${number}` : base
  return (
    <span
      className="nav-link"
      title={number ? `Voir ${base} ${number}` : `Voir toutes les cartes ${base}`}
      {...linkProps(() => api.openPokemon(query))}
    >
      {children}
    </span>
  )
}
