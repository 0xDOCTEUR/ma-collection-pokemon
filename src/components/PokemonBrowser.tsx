import { TopSearch } from './TopSearch'
import { useMemo, useState } from 'react'
import { cardHasSpecies, normalizeCardName, GENERATION_OPTIONS, pokemonOptions } from '../utils/generations'
import { correctQuery, matchesQuery } from '../search'
import { pokemonSpriteUrl } from '../utils/pokemonSprites'
import { SearchField } from './SearchField'

/**
 * Page « Pokémon » : tous les Pokémon en grille avec leur image, filtrables par génération.
 * Un clic montre toutes les cartes (toutes les illustrations) de ce Pokémon.
 */

interface Props {
  onOpenPokemon: (name: string) => void
  /** Nom de chaque carte possédée. */
  ownedNames?: string[]
}

const lastView: { generation: number | null; query: string } = { generation: 1, query: '' }

/** Cartes possédées d'un Pokémon : noms français ou anglais (Nidoran ♀/♂ : anglais seulement). */
function countOwned(p: { phrase: string; label: string }, names: string[]): number {
  const french = p.phrase.startsWith('nidoran') ? p.phrase : normalizeCardName(p.label)
  return names.filter((name) => cardHasSpecies(name, p.phrase) || cardHasSpecies(name, french)).length
}

export function PokemonBrowser({ onOpenPokemon, ownedNames = [] }: Props) {
  // Gardés en mémoire pour retrouver la même vue avec « Retour ».
  const [generation, setGenerationState] = useState<number | null>(lastView.generation)
  const [query, setQueryState] = useState(lastView.query)
  const setGeneration = (g: number | null) => {
    lastView.generation = g
    setGenerationState(g)
  }
  const setQuery = (q: string) => {
    lastView.query = q
    setQueryState(q)
  }
  const q = query.trim()

  const list = useMemo(() => {
    // Nidoran ♀ et ♂ : deux Pokémon distincts (le « Nidoran » seul n'a pas d'image).
    const base = pokemonOptions(q ? null : generation)
      .filter((p) => p.phrase !== 'nidoran')
      .map((p) =>
        p.phrase === 'nidoran f'
          ? { ...p, label: 'Nidoran♀' }
          : p.phrase === 'nidoran m'
            ? { ...p, label: 'Nidoran♂' }
            : p,
      )
    const seen = new Set<string>()
    const unique = base.filter((p) => {
      const key = p.label.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
    if (!q) return unique
    // « Mew rgb » : si rien ne colle, on retire les derniers mots jusqu'à trouver le Pokémon.
    // Rien du tout : on recommence avec la faute de frappe corrigée.
    for (const typed of [q, correctQuery(q)]) {
      if (!typed) continue
      const words = typed.split(/\s+/)
      for (let n = words.length; n >= 1; n--) {
        const part = words.slice(0, n).join(' ')
        const hits = unique.filter((p) => matchesQuery(`${p.label} ${p.phrase}`, part))
        if (hits.length > 0) return hits
      }
    }
    return []
  }, [generation, q])

  const owned = useMemo(
    () => new Map(list.map((p) => [p.phrase, countOwned(p, ownedNames)])),
    [list, ownedNames],
  )

  return (
    <section className="series-page">
      <div className="series-toolbar">
        <TopSearch>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Nom d’un Pokémon…"
            aria-label="Chercher un Pokémon"
          />
        </TopSearch>
      </div>

      {!q ? (
        <nav className="series-blocs" aria-label="Génération">
          {GENERATION_OPTIONS.map((g) => (
            <a
              key={g.id}
              href="#"
              className={generation === g.id ? 'is-on' : undefined}
              onClick={(e) => {
                e.preventDefault()
                setGeneration(g.id)
              }}
            >
              {g.label.replace('Génération ', 'Gén. ')}
            </a>
          ))}
        </nav>
      ) : null}

      {list.length === 0 ? <p className="state-msg">Aucun Pokémon ne correspond.</p> : null}

      <div className="poke-grid">
        {list.map((p) => (
          <button
            key={p.phrase}
            type="button"
            className="poke-tile"
            onClick={() => onOpenPokemon(p.label)}
            title={`Toutes les cartes ${p.label}`}
          >
            <span className="poke-sprite">
              <img
                src={pokemonSpriteUrl(p.phrase)}
                alt=""
                loading="lazy"
                onError={(e) => {
                  e.currentTarget.style.visibility = 'hidden'
                }}
              />
            </span>
            <span className="poke-name">{p.label}</span>
            {owned.get(p.phrase) ? (
              <span className="poke-owned" title={`${owned.get(p.phrase)} carte(s) possédée(s)`}>
                {owned.get(p.phrase)}
              </span>
            ) : null}
          </button>
        ))}
      </div>
    </section>
  )
}
