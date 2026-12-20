import { TopSearch } from './TopSearch'
import { useMemo, useState } from 'react'
import { GENERATION_OPTIONS, pokemonOptions } from '../utils/generations'
import { matchesSearchText } from '../utils/frenchNames'
import { SearchField } from './SearchField'

/**
 * Page « Pokémon » : tous les Pokémon en grille avec leur image, filtrables par génération.
 * Un clic montre toutes les cartes (toutes les illustrations) de ce Pokémon.
 */

interface Props {
  onOpenPokemon: (name: string) => void
}

/** Image « Pokémon HOME » de Pokémon Database, nommée d'après le nom anglais. */
function spriteUrl(phrase: string): string {
  const slug = phrase
    .replace(/^farfetch d$/, 'farfetchd')
    .replace(/^sirfetch d$/, 'sirfetchd')
    .trim()
    .replace(/\s+/g, '-')
  return `https://img.pokemondb.net/sprites/home/normal/${slug}.png`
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
    return base.filter((p) => {
      const key = p.label.toLowerCase()
      if (seen.has(key)) return false
      seen.add(key)
      if (!q) return true
      return matchesSearchText(`${p.label} ${p.phrase}`, q)
    })
  }, [generation, q])

  return (
    <section className="series-page">
      <header className="series-head">
        <div>
          <p className="eyebrow">Collection</p>
          <h2>Pokémon</h2>
          <p className="muted">
            Choisis un Pokémon pour voir toutes ses cartes et ses différentes illustrations.
          </p>
        </div>
      </header>

      <div className="series-toolbar">
        <TopSearch>
          <SearchField
            value={query}
            onChange={setQuery}
            placeholder="Rechercher un Pokémon"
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
                src={spriteUrl(p.phrase)}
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
