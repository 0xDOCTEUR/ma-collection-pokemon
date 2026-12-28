import { useEffect, useMemo, useRef, useState } from 'react'
import type { CardStatus, CardVariant, FilterStatus, PokemonCard } from '../types'
import { GOAL_LABEL, goalsFor, type CollectionGoal } from '../utils/collectionGoal'
import {
  downloadText,
  formatList,
  goalEntries,
  slugify,
  type ListEntry,
  type ListFormat,
} from '../utils/lists'

interface Props {
  setName: string
  cards: PokemonCard[]
  getStatus: (cardId: string, variant: CardVariant) => CardStatus
  /** Choix de la grille au moment d'ouvrir le panneau : la liste part de ce qu'on regardait. */
  initialShow?: FilterStatus
  initialGoal?: CollectionGoal
  onClose?: () => void
}

const SHOW: [FilterStatus, string][] = [
  ['owned', 'Possédées'],
  ['missing', 'Manquantes'],
  ['all', 'Toutes'],
]

const FORMATS: [ListFormat, string][] = [
  ['numbers', 'Numéros'],
  ['numbers-names', 'Numéro + nom'],
  ['csv', 'Tableau CSV'],
]

const FILE_SHOW: Record<FilterStatus, string> = {
  owned: 'possedees',
  missing: 'manquantes',
  all: 'toutes',
}

export function ExportPanel({
  setName,
  cards,
  getStatus,
  initialShow,
  initialGoal,
  onClose,
}: Props) {
  const goals = useMemo(() => goalsFor(cards), [cards])
  const [show, setShow] = useState<FilterStatus>(initialShow ?? 'owned')
  const [goalPick, setGoal] = useState<CollectionGoal>(initialGoal ?? 'full')
  const goal = goals.includes(goalPick) ? goalPick : 'full'
  const [format, setFormat] = useState<ListFormat>('numbers-names')
  const [copied, setCopied] = useState(false)
  const panelRef = useRef<HTMLElement>(null)
  // Ouvert depuis « Exporter la liste » : on l'amène au centre de l'écran.
  useEffect(() => {
    panelRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [])

  const counts = useMemo(() => {
    const out = {} as Record<FilterStatus, number>
    for (const [id] of SHOW) out[id] = goalEntries(cards, getStatus, goal, id).length
    return out
  }, [cards, getStatus, goal])

  const entries = useMemo(
    () => goalEntries(cards, getStatus, goal, show),
    [cards, getStatus, goal, show],
  )
  const text = useMemo(() => formatList(entries, format), [entries, format])
  const perVersion = goal === 'master' || goal === 'reverse'

  const filename = `${slugify(setName) || 'collection'}-${FILE_SHOW[show]}-${goal}.${format === 'csv' ? 'csv' : 'txt'}`

  async function copy() {
    if (!text) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  const emptyMessage =
    show === 'owned'
      ? 'Aucune carte possédée pour le moment. Coche « J’ai » sur tes cartes.'
      : show === 'missing'
        ? 'Bravo, tu as tout ! Aucune carte manquante.'
        : 'Aucune carte dans cette série.'

  return (
    <section className="export panel" id="export" ref={panelRef}>
      <div className="export-head">
        <div>
          <h2>Voir et télécharger les listes</h2>
          <p className="muted">Les reverses sont notées avec un R (ex. 25R).</p>
        </div>
        {onClose ? (
          <button type="button" className="panel-close" onClick={onClose}>
            Fermer <span aria-hidden="true">×</span>
          </button>
        ) : null}
      </div>

      <div className="bubbles-controls export-controls">
        <div className="bubbles-seg" role="group" aria-label="Afficher">
          {SHOW.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={show === id ? 'is-on' : undefined}
              aria-pressed={show === id}
              onClick={() => setShow(id)}
            >
              {label} <small>{counts[id]}</small>
            </button>
          ))}
        </div>
        {goals.length > 1 && (
          <div className="bubbles-seg" role="group" aria-label="Objectif">
            {goals.map((g) => (
              <button
                key={g}
                type="button"
                className={goal === g ? 'is-on' : undefined}
                aria-pressed={goal === g}
                onClick={() => setGoal(g)}
              >
                {GOAL_LABEL[g]}
              </button>
            ))}
          </div>
        )}
        <div className="bubbles-seg" role="group" aria-label="Format">
          {FORMATS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={format === id ? 'is-on' : undefined}
              aria-pressed={format === id}
              onClick={() => setFormat(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {entries.length === 0 ? (
        <p className="muted export-empty">{emptyMessage}</p>
      ) : (
        <>
          <p className="muted export-count">
            {entries.length} {perVersion ? 'version' : 'carte'}
            {entries.length > 1 ? 's' : ''}
            {!perVersion && show !== 'owned' ? ' · manquantes dans leur version la moins chère' : ''}
          </p>
          <textarea className="export-box" readOnly value={text} rows={8} />
          <div className="export-actions">
            <button type="button" className="btn primary" onClick={copy}>
              {copied ? 'Copié !' : 'Copier la liste'}
            </button>
            <button type="button" className="btn ghost" onClick={() => downloadText(text, filename)}>
              Télécharger ({filename})
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export type { ListEntry }
