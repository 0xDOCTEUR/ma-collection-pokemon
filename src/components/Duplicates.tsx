import { CARD_PLACEHOLDER } from '../utils/imageFallback'
import { useMemo, useState } from 'react'
import { euroValue, formatPrice } from '../api/pokemon'
import { printedNumber } from '../utils/cardNumber'
import type { PokemonCard } from '../types'
import { FilterSelect } from './FilterSelect'

interface SetOption {
  id: string
  name: string
}

interface Props {
  sets: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  getCount: (setId: string, id: string, variant: 'normal' | 'reverse') => number
  onOpenCard: (setId: string, card: PokemonCard) => void
}

interface DupRow {
  key: string
  setId: string
  setName: string
  card: PokemonCard
  variant: 'normal' | 'reverse'
  copies: number
}

function money(value: number): string {
  return value.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
}

/** Toutes les cartes possédées en plusieurs exemplaires : de quoi préparer des échanges. */
export function Duplicates({ sets, cardsBySet, getCount, onOpenCard }: Props) {
  const rows = useMemo(() => {
    const out: DupRow[] = []
    for (const set of sets) {
      for (const card of cardsBySet[set.id] ?? []) {
        for (const variant of ['normal', 'reverse'] as const) {
          if (variant === 'reverse' && !card.hasReverse) continue
          const copies = getCount(set.id, card.id, variant)
          if (copies >= 2) {
            out.push({
              key: `${set.id}|${card.id}|${variant}`,
              setId: set.id,
              setName: set.name,
              card,
              variant,
              copies,
            })
          }
        }
      }
    }
    return out.sort((a, b) => euroValue(b.card, b.variant) - euroValue(a.card, a.variant))
  }, [sets, cardsBySet, getCount])

  // Séries que je collectionne (au moins une carte) : pour lister ce qui me manque.
  const ownedSets = useMemo(
    () =>
      sets.filter((set) =>
        (cardsBySet[set.id] ?? []).some(
          (c) => getCount(set.id, c.id, 'normal') > 0 || getCount(set.id, c.id, 'reverse') > 0,
        ),
      ),
    [sets, cardsBySet, getCount],
  )
  const [wantSetId, setWantSetId] = useState<string>('')
  const wantSet = ownedSets.find((s) => s.id === wantSetId) ?? ownedSets[0]
  const missing = useMemo(() => {
    if (!wantSet) return []
    return (cardsBySet[wantSet.id] ?? []).filter((c) => getCount(wantSet.id, c.id, 'normal') === 0)
  }, [wantSet, cardsBySet, getCount])

  const spare = rows.reduce((n, r) => n + r.copies - 1, 0)
  const spareValue = rows.reduce((n, r) => n + (r.copies - 1) * euroValue(r.card, r.variant), 0)

  const [copied, setCopiedWhat] = useState<'' | 'dups' | 'want' | 'trade'>('')

  const dupLines = () =>
    rows.map(
      (r) =>
        `• ${r.card.name} ${printedNumber(r.card)}${r.variant === 'reverse' ? ' (reverse)' : ''} — ${r.setName} ×${r.copies - 1}`,
    )
  const wantLines = () => missing.map((c) => `• ${c.name} ${printedNumber(c)}`)

  const copy = async (what: 'dups' | 'want' | 'trade') => {
    const parts: string[] = []
    if (what !== 'want') parts.push(`À échanger :\n${dupLines().join('\n')}`)
    if (what !== 'dups' && wantSet)
      parts.push(`Je recherche (${wantSet.name}) :\n${wantLines().join('\n')}`)
    try {
      await navigator.clipboard.writeText(parts.join('\n\n'))
      setCopiedWhat(what)
      window.setTimeout(() => setCopiedWhat(''), 2000)
    } catch {
      /* presse-papiers indisponible */
    }
  }

  if (rows.length === 0) {
    return (
      <section className="panel duplicates-empty">
        <h2>Mes doublons</h2>
        <p className="muted">
          Aucun doublon pour l’instant. Dès qu’une carte est à 2 exemplaires ou plus, elle apparaît
          ici.
        </p>
      </section>
    )
  }

  return (
    <section className="duplicates-page">
      <header className="panel duplicates-head">
        <div>
          <h2>Mes doublons</h2>
          <p className="muted">
            {spare} carte{spare > 1 ? 's' : ''} en trop · {money(spareValue)}
          </p>
        </div>
        <div className="duplicates-actions">
          <button type="button" className="btn ghost" onClick={() => copy('dups')}>
            {copied === 'dups' ? 'Copié ✓' : 'Copier mes doublons'}
          </button>
          {wantSet ? (
            <>
              <label className="duplicates-want">
                <span>Il me manque</span>
                <FilterSelect value={wantSet.id} onChange={(e) => setWantSetId(e.target.value)}>
                  {ownedSets.map((set) => (
                    <option key={set.id} value={set.id}>
                      {set.name}
                    </option>
                  ))}
                </FilterSelect>
              </label>
              <button type="button" className="btn ghost" onClick={() => copy('want')}>
                {copied === 'want' ? 'Copié ✓' : `Copier mes ${missing.length} manquantes`}
              </button>
              <button type="button" className="btn primary duplicates-trade" onClick={() => copy('trade')}>
                {copied === 'trade' ? 'Annonce copiée ✓' : 'Copier l’annonce d’échange'}
              </button>
            </>
          ) : null}
        </div>
      </header>
      <div className="duplicates-grid">
        {rows.map((r) => (
          <button
            key={r.key}
            type="button"
            className="duplicate-card"
            onClick={() => onOpenCard(r.setId, r.card)}
          >
            <span className="duplicate-media">
              <img src={r.card.imageSmall || CARD_PLACEHOLDER} alt="" loading="lazy" />
              <span className="duplicate-badge">×{r.copies - 1}</span>
            </span>
            <span className="duplicate-name">
              {r.card.name} <span className="duplicate-num">{printedNumber(r.card)}</span>
            </span>
            <span className="duplicate-set">
              {r.setName}
              {r.variant === 'reverse' ? ' · Reverse' : ''}
            </span>
            <span className="duplicate-price">{formatPrice(r.card, r.variant)}</span>
          </button>
        ))}
      </div>
    </section>
  )
}
