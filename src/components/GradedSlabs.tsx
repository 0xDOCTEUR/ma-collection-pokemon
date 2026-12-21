import { useMemo } from 'react'
import { gradedLabel, useGraded, type GradedInfo } from '../utils/graded'
import type { PokemonCard } from '../types'

interface SetOption {
  id: string
  name: string
}

interface GradedRow {
  key: string
  setId: string
  setName: string
  card: PokemonCard | null
  cardId: string
  variant: 'normal' | 'reverse'
  graded: GradedInfo
}

interface Props {
  sets: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  onOpenCard: (setId: string, card: PokemonCard) => void
}

function parseGradedKey(
  key: string,
): { setId: string; cardId: string; variant: 'normal' | 'reverse' } | null {
  const parts = key.split('|')
  if (parts.length < 3) return null
  const variant = parts[parts.length - 1]
  if (variant !== 'normal' && variant !== 'reverse') return null
  const setId = parts[0]
  const cardId = parts.slice(1, -1).join('|')
  if (!setId || !cardId) return null
  return { setId, cardId, variant }
}

/** Vue des cartes déjà gradées : un boîtier par variante notée. */
export function GradedSlabs({ sets, cardsBySet, onOpenCard }: Props) {
  const gradedMap = useGraded()
  const setNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const set of sets) map.set(set.id, set.name)
    return map
  }, [sets])

  const rows = useMemo(() => {
    const out: GradedRow[] = []
    for (const [key, graded] of Object.entries(gradedMap)) {
      const parsed = parseGradedKey(key)
      if (!parsed || !graded) continue
      const cards = cardsBySet[parsed.setId] ?? []
      const card = cards.find((item) => item.id === parsed.cardId) ?? null
      out.push({
        key,
        setId: parsed.setId,
        setName: setNameById.get(parsed.setId) ?? parsed.setId,
        card,
        cardId: parsed.cardId,
        variant: parsed.variant,
        graded,
      })
    }
    out.sort((a, b) => {
      const bySet = a.setName.localeCompare(b.setName, 'fr')
      if (bySet !== 0) return bySet
      const an = a.card?.number ?? a.cardId
      const bn = b.card?.number ?? b.cardId
      const byNum = an.localeCompare(bn, undefined, { numeric: true })
      if (byNum !== 0) return byNum
      return a.variant.localeCompare(b.variant)
    })
    return out
  }, [gradedMap, cardsBySet, setNameById])

  if (rows.length === 0) {
    return (
      <section className="panel graded-slabs-empty">
        <h2>Mes cartes gradées</h2>
        <p>
          Aucune carte gradée pour l’instant. Ouvre une fiche, clique sur le symbole de
          gradation, puis indique la société et la note.
        </p>
      </section>
    )
  }

  return (
    <section className="graded-slabs-page">
      <header className="panel graded-slabs-head">
        <h2>Mes cartes gradées</h2>
        <p className="muted">
          {rows.length} boîtier{rows.length > 1 ? 's' : ''} · clique pour ouvrir la fiche
        </p>
      </header>
      <div className="graded-slabs-grid">
        {rows.map((row) => {
          const name = row.card?.name ?? row.cardId
          const image = row.card?.imageSmall
          return (
            <button
              key={row.key}
              type="button"
              className="graded-slab"
              onClick={() => {
                if (row.card) onOpenCard(row.setId, row.card)
              }}
              disabled={!row.card}
              title={`${name} · ${gradedLabel(row.graded)}`}
            >
              <span className="graded-slab-case">
                <span className="slab-badge graded-slab-label">
                  <span className="slab-badge-grade">{gradedLabel(row.graded)}</span>
                  {row.graded.value != null ? (
                    <span className="slab-badge-value">
                      {row.graded.value.toLocaleString('fr-FR')} €
                    </span>
                  ) : null}
                </span>
                <span className="graded-slab-window">
                  {image ? (
                    <img src={image} alt="" loading="lazy" />
                  ) : (
                    <span className="graded-slab-fallback">{name}</span>
                  )}
                </span>
              </span>
              <span className="graded-slab-meta">
                <strong>
                  {name}
                  {row.variant === 'reverse' ? ' · R' : ''}
                </strong>
                <small>
                  {row.setName}
                  {row.card?.number ? ` · ${row.card.number}` : ''}
                </small>
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}
