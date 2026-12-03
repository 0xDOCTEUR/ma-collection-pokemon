import { useMemo, useState } from 'react'
import { buildPokemonSuggestions } from '../../utils/pokemonSuggest'
import type { PsaHuntData } from '../../utils/psaHunt'
import type { CardIdentity, PreGradeLanguage } from '../../utils/pregrade/types'
import { SearchSuggest } from '../SearchSuggest'

const LANGS: Array<{ id: PreGradeLanguage; label: string }> = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'Anglais' },
  { id: 'ja', label: 'Japonais' },
  { id: 'de', label: 'Allemand' },
  { id: 'es', label: 'Espagnol' },
  { id: 'it', label: 'Italien' },
  { id: 'other', label: 'Autre' },
]

interface Props {
  value: CardIdentity
  hunt: PsaHuntData | null
  onChange: (next: CardIdentity) => void
  onPickCatalog?: (item: { name: string; number: string; setName: string; catalogId?: string }) => void
  /** Ouvre le scanner pour remplir automatiquement l’identité. */
  onOpenScan?: () => void
}

export function CardIdentityForm({ value, hunt, onChange, onPickCatalog, onOpenScan }: Props) {
  const [suggestIndex, setSuggestIndex] = useState(0)
  const suggestions = useMemo(
    () => buildPokemonSuggestions(hunt, value.name, 6),
    [hunt, value.name],
  )

  function field<K extends keyof CardIdentity>(key: K, next: CardIdentity[K]) {
    onChange({ ...value, [key]: next })
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>1. Identité de la carte</h2>
          <p>Nom, numéro, extension, rareté, langue et prix d’achat.</p>
        </div>
        {onOpenScan ? (
          <button type="button" className="btn primary" onClick={onOpenScan}>
            Scanner pour remplir
          </button>
        ) : null}
      </header>

      <div className="pregrade-form-grid">
        <label className="pregrade-field pregrade-field-wide">
          Nom
          <input
            value={value.name}
            onChange={(e) => field('name', e.target.value)}
            placeholder="Ex. Dracaufeu ex"
            autoComplete="off"
          />
        </label>

        {suggestions.length > 0 && (
          <div className="pregrade-suggest">
            <SearchSuggest
              items={suggestions}
              activeIndex={suggestIndex}
              onHover={setSuggestIndex}
              onPick={(item) => {
                onChange({
                  ...value,
                  name: item.name,
                  number: item.number,
                  setName: item.setName,
                  catalogId: item.key,
                })
                onPickCatalog?.({
                  name: item.name,
                  number: item.number,
                  setName: item.setName,
                  catalogId: item.key,
                })
              }}
            />
          </div>
        )}

        <label className="pregrade-field">
          Numéro
          <input
            value={value.number}
            onChange={(e) => field('number', e.target.value)}
            placeholder="Ex. 006/165"
            autoComplete="off"
          />
        </label>

        <label className="pregrade-field">
          Extension
          <input
            value={value.setName}
            onChange={(e) => field('setName', e.target.value)}
            placeholder="Ex. Pokémon 151"
            autoComplete="off"
          />
        </label>

        <label className="pregrade-field">
          Rareté
          <input
            value={value.rarity}
            onChange={(e) => field('rarity', e.target.value)}
            placeholder="Ex. Illustration Rare"
            autoComplete="off"
          />
        </label>

        <label className="pregrade-field">
          Langue
          <select
            value={value.language}
            onChange={(e) => field('language', e.target.value as PreGradeLanguage)}
          >
            {LANGS.map((lang) => (
              <option key={lang.id} value={lang.id}>
                {lang.label}
              </option>
            ))}
          </select>
        </label>

        <label className="pregrade-field">
          Prix d’achat (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={value.purchasePrice || ''}
            onChange={(e) => field('purchasePrice', Number(e.target.value) || 0)}
            placeholder="0,00"
          />
        </label>
      </div>
    </section>
  )
}
