import { TopSearch } from './TopSearch'
import { useMemo, useState } from 'react'
import { GENERATION_OPTIONS, pokemonOptions } from '../utils/generations'
import { correctQuery, matchesQuery } from '../search'
import { pokemonSpriteUrl } from '../utils/pokemonSprites'
import { SearchField } from './SearchField'

/**
 * Page « Pokémon » : tous les Pokémon en grille avec leur image, filtrables par génération.
 * Un clic montre toutes les cartes (toutes les illustrations) de ce Pokémon.
 */

interface Props {
  onOpenPokemon: (name: string) => void
}

const lastView: { generation: number | null; query: string } = { generation: 1, query: '' }

export function PokemonBrowser({ onOpenPokemon }: Props) {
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
          </button>
        ))}
      </div>
    </section>
  )
}
