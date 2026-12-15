import { useEffect, useMemo, useRef, useState } from 'react'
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
  onPickCatalog?: (item: {
    name: string
    number: string
    setName: string
    catalogId?: string
  }) => void
  onOpenScan?: () => void
  /** Sans en-tête de panneau (parcours étape). */
  embedded?: boolean
}

export function CardIdentityForm({
  value,
  hunt,
  onChange,
  onPickCatalog,
  onOpenScan,
  embedded = false,
}: Props) {
  const [suggestIndex, setSuggestIndex] = useState(0)
  const [suggestOpen, setSuggestOpen] = useState(false)
  const wrapRef = useRef<HTMLDivElement>(null)

  const suggestions = useMemo(
    () => buildPokemonSuggestions(hunt, value.name, 6),
    [hunt, value.name],
  )

  useEffect(() => {
    if (!suggestOpen) return
    const onDoc = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setSuggestOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSuggestOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('mousedown', onDoc)
      document.removeEventListener('keydown', onKey)
    }
  }, [suggestOpen])

  useEffect(() => {
    if (suggestions.length === 0) setSuggestOpen(false)
  }, [suggestions.length])

  function field<K extends keyof CardIdentity>(key: K, next: CardIdentity[K]) {
    onChange({ ...value, [key]: next })
  }

  function pick(item: (typeof suggestions)[number]) {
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
    setSuggestOpen(false)
  }

  function onNameKeyDown(e: React.KeyboardEvent<HTMLInputElement>) {
    if (!suggestOpen || suggestions.length === 0) {
      if (e.key === 'ArrowDown' && suggestions.length > 0) {
        e.preventDefault()
        setSuggestOpen(true)
      }
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSuggestIndex((i) => (i + 1) % suggestions.length)
    } else if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSuggestIndex((i) => (i - 1 + suggestions.length) % suggestions.length)
    } else if (e.key === 'Enter') {
      e.preventDefault()
      const item = suggestions[Math.min(suggestIndex, suggestions.length - 1)]
      if (item) pick(item)
    } else if (e.key === 'Tab') {
      setSuggestOpen(false)
    }
  }

  const body = (
    <>
      {!embedded && onOpenScan ? (
        <div className="pregrade-identity-scan">
          <button type="button" className="btn primary" onClick={onOpenScan}>
            Scanner pour remplir
          </button>
        </div>
      ) : null}

      <div className="pregrade-form-grid">
        <div className="pregrade-field pregrade-field-wide pregrade-name-wrap" ref={wrapRef}>
          <label className="pregrade-field-label" htmlFor="pregrade-card-name">
            Nom
          </label>
          <input
            id="pregrade-card-name"
            value={value.name}
            onChange={(e) => {
              onChange({ ...value, name: e.target.value, catalogId: undefined })
              setSuggestOpen(true)
              setSuggestIndex(0)
            }}
            onFocus={() => {
              if (suggestions.length > 0 && !value.catalogId) setSuggestOpen(true)
            }}
            onKeyDown={onNameKeyDown}
            role="combobox"
            aria-expanded={suggestOpen && suggestions.length > 0}
            aria-autocomplete="list"
            placeholder="Ex. Dracaufeu ex"
            autoComplete="off"
          />
          {suggestOpen && suggestions.length > 0 ? (
            <div className="pregrade-suggest">
              <SearchSuggest
                items={suggestions}
                activeIndex={suggestIndex}
                onHover={setSuggestIndex}
                onPick={pick}
              />
            </div>
          ) : null}
        </div>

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
      </div>

      {embedded && onOpenScan ? (
        <div className="pregrade-identity-scan is-embedded">
          <button type="button" className="btn ghost" onClick={onOpenScan}>
            Scanner pour remplir
          </button>
        </div>
      ) : null}
    </>
  )

  if (embedded) return <div className="pregrade-identity-embedded">{body}</div>

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>Identité de la carte</h2>
          <p>Nom, numéro, extension, rareté et langue.</p>
        </div>
        {onOpenScan ? (
          <button type="button" className="btn primary" onClick={onOpenScan}>
            Scanner pour remplir
          </button>
        ) : null}
      </header>
      {body}
    </section>
  )
}
