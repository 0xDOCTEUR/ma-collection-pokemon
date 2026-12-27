import { useEffect, useMemo, useRef, useState } from 'react'
import type { CardStatus, CardVariant, PokemonCard } from '../types'
import {
  buildEntries,
  downloadText,
  formatList,
  fullSetEntries,
  slugify,
  type ListEntry,
  type ListFormat,
} from '../utils/lists'

interface Props {
  setName: string
  cards: PokemonCard[]
  getStatus: (cardId: string, variant: CardVariant) => CardStatus
}

type ListKind = 'complete' | 'owned' | 'missing' | 'fullset'
/** Versions gardées dans la liste : normales, reverse ou les deux. */
type Versions = 'both' | 'normal' | 'reverse'

const KIND_LABEL: Record<ListKind, string> = {
  complete: 'Liste complète',
  owned: 'Cartes possédées',
  missing: 'Cartes manquantes',
  fullset: 'Full set : version la moins chère de chaque carte manquante',
}

function filterEntries(all: ListEntry[], kind: ListKind, versions: Versions = 'both'): ListEntry[] {
  if (versions !== 'both') all = all.filter((e) => e.variant === versions)
  if (kind === 'complete') return all
  if (kind === 'owned') return all.filter((e) => e.status === 'owned')
  return all.filter((e) => e.status !== 'owned')
}

export function ExportPanel({ setName, cards, getStatus }: Props) {
  const [format, setFormat] = useState<ListFormat>('numbers-names')
  const [kind, setKind] = useState<ListKind>('owned')
  const [versions, setVersions] = useState<Versions>('both')
  const panelRef = useRef<HTMLElement>(null)
  // Ouvert depuis « Exporter la liste » : on l'amène au centre de l'écran.
  useEffect(() => {
    panelRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }, [])
  const [copied, setCopied] = useState(false)

  const allEntries = useMemo(() => buildEntries(cards, getStatus), [cards, getStatus])
  const fullSet = useMemo(() => fullSetEntries(cards, getStatus), [cards, getStatus])
  const hasReverse = useMemo(() => cards.some((c) => c.hasReverse), [cards])
  /** Le full set choisit lui-même la version : le réglage « Versions » ne s'applique pas. */
  const pick = (target: ListKind) =>
    target === 'fullset' ? fullSet : filterEntries(allEntries, target, versions)

  const counts = useMemo(
    () => ({
      complete: filterEntries(allEntries, 'complete', versions).length,
      owned: filterEntries(allEntries, 'owned', versions).length,
      missing: filterEntries(allEntries, 'missing', versions).length,
      fullset: fullSet.length,
    }),
    [allEntries, versions, fullSet],
  )

  const entries = useMemo(
    () => (kind === 'fullset' ? fullSet : filterEntries(allEntries, kind, versions)),
    [allEntries, kind, versions, fullSet],
  )
  const text = useMemo(() => formatList(entries, format), [entries, format])

  const versionSuffix = versions === 'both' ? '' : versions === 'normal' ? '-normales' : '-reverse'
  const filenameBase = `${slugify(setName) || 'collection'}-${kind}${kind === 'fullset' ? '' : versionSuffix}`
  const filename = `${filenameBase}.${format === 'csv' ? 'csv' : 'txt'}`

  async function copy() {
    if (!text) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  function download() {
    if (!text) return
    downloadText(text, filename)
  }

  function downloadQuick(target: ListKind) {
    const list = pick(target)
    const body = formatList(list, 'numbers-names')
    const suffix = target === 'fullset' || versions === 'both' ? '' : versionSuffix
    downloadText(body, `${slugify(setName)}-${target}${suffix}.txt`)
  }

  const emptyMessage =
    kind === 'owned'
      ? 'Aucune carte possédée pour le moment. Coche « J’ai » sur tes cartes.'
      : kind === 'missing' || kind === 'fullset'
        ? 'Bravo, tu as tout ! Aucune carte manquante.'
        : 'Aucune carte dans cette série.'

  return (
    <section className="export panel" id="export" ref={panelRef}>
      <div className="export-head">
        <div>
          <h2>Voir et télécharger les listes</h2>
          <p className="muted">
            Possédées, manquantes ou complète · reverse notées avec un R (ex. 25R)
          </p>
        </div>
      </div>

      <div className="export-quick">
        <button type="button" className="btn primary" onClick={() => setKind('owned')}>
          Voir les possédées ({counts.owned})
        </button>
        <button type="button" className="btn ghost" onClick={() => downloadQuick('owned')}>
          Télécharger les possédées
        </button>
        <button type="button" className="btn ghost" onClick={() => downloadQuick('missing')}>
          Télécharger les manquantes
        </button>
        {hasReverse ? (
          <button type="button" className="btn ghost" onClick={() => downloadQuick('fullset')}>
            Télécharger le full set manquant
          </button>
        ) : null}
        <button type="button" className="btn ghost" onClick={() => downloadQuick('complete')}>
          Télécharger la liste complète
        </button>
      </div>

      <div className="export-filters">
        <label>
          Liste affichée
          <select value={kind} onChange={(e) => setKind(e.target.value as ListKind)}>
            <option value="owned">Possédées ({counts.owned})</option>
            <option value="missing">Manquantes ({counts.missing})</option>
            {hasReverse ? (
              <option value="fullset">Full set manquant ({counts.fullset})</option>
            ) : null}
            <option value="complete">Complète ({counts.complete})</option>
          </select>
        </label>
        <label>
          Versions
          <select
            value={kind === 'fullset' ? 'cheapest' : versions}
            disabled={kind === 'fullset'}
            onChange={(e) => setVersions(e.target.value as Versions)}
          >
            {kind === 'fullset' ? <option value="cheapest">La moins chère</option> : null}
            <option value="both">Normales + reverse</option>
            <option value="normal">Normales seulement</option>
            <option value="reverse">Reverse seulement</option>
          </select>
        </label>
        <label>
          Format
          <select value={format} onChange={(e) => setFormat(e.target.value as ListFormat)}>
            <option value="numbers">Numéros (1, 4, 25R…)</option>
            <option value="numbers-names">Numéro + nom</option>
            <option value="csv">Tableau CSV</option>
          </select>
        </label>
      </div>

      {entries.length === 0 ? (
        <p className="muted export-empty">{emptyMessage}</p>
      ) : (
        <>
          <p className="muted export-count">
            {KIND_LABEL[kind]} · {entries.length} version(s)
          </p>
          <textarea className="export-box" readOnly value={text} rows={8} />
          <div className="export-actions">
            <button type="button" className="btn primary" onClick={copy}>
              {copied ? 'Copié !' : 'Copier la liste'}
            </button>
            <button type="button" className="btn ghost" onClick={download}>
              Télécharger ({filename})
            </button>
          </div>
        </>
      )}
    </section>
  )
}

export type { ListEntry }
