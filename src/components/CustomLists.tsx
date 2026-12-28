import { useEffect, useMemo, useRef, useState } from 'react'
import { SeriesLink } from './NavLinks'
import {
  fetchCardmarketLive,
  cardmarketEuroValue,
  euroValue,
  formatCardmarketPrice,
  formatPrice,
  tcgEuroValue,
  formatTcgPrice,
} from '../api/pokemon'
import { parseListItemKey, type CustomList } from '../hooks/useCustomLists'
import type { CardStatus, CardVariant, PokemonCard } from '../types'
import {
  downloadText,
  formatSearchList,
  slugify,
  type ListEntry,
  type ListFormat,
} from '../utils/lists'
import { downloadListImage } from '../utils/listImage'

/** Cote Cardmarket du jour sous la moyenne 30 jours : bon moment pour acheter. */
const GOOD_PRICE_RATIO = 0.9
const goodPriceCache = new Map<string, { now: number; avg30: number } | null>()

function useGoodPrices(cards: PokemonCard[]) {
  const [, bump] = useState(0)
  const ids = cards
    .filter((c) => !c.setId.startsWith('jp-'))
    .map((c) => c.tcgdexId)
    .filter((id): id is string => Boolean(id))
    .slice(0, 40)
  const idsKey = ids.join(',')
  useEffect(() => {
    let cancelled = false
    const todo = idsKey.split(',').filter((id) => id && !goodPriceCache.has(id))
    ;(async () => {
      for (const id of todo) {
        if (cancelled) return
        goodPriceCache.set(id, null)
        try {
          const stats = await fetchCardmarketLive(id)
          const now = stats?.avg1 ?? stats?.trend ?? null
          if (stats?.avg30 && now) goodPriceCache.set(id, { now, avg30: stats.avg30 })
        } catch {
          goodPriceCache.delete(id)
        }
        if (!cancelled) bump((n) => n + 1)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [idsKey])
  return (card: PokemonCard): number | null => {
    const hit = card.tcgdexId ? goodPriceCache.get(card.tcgdexId) : null
    if (!hit || hit.now > hit.avg30 * GOOD_PRICE_RATIO) return null
    return Math.round((1 - hit.now / hit.avg30) * 100)
  }
}

interface SetOption {
  id: string
  name: string
  shortName: string
}

interface Props {
  sets?: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  getStatus: (setId: string, id: string, variant: CardVariant) => CardStatus
  lists: CustomList[]
  createList: (name: string) => string
  renameList: (id: string, name: string) => void
  deleteList: (id: string) => void
  removeCard: (id: string, setId: string, cardId: string, variant: CardVariant) => void
  clearSelection: (id: string) => void
  /** Ouvre la fiche de la carte (aperçu). */
  onOpenCard?: (setId: string, card: PokemonCard) => void
}

export function CustomLists({
  sets = [],
  cardsBySet,
  getStatus,
  lists,
  createList,
  renameList,
  deleteList,
  removeCard,
  clearSelection,
  onOpenCard,
}: Props) {
  const [activeId, setActiveId] = useState<string | null>(lists[0]?.id ?? null)
  const [newName, setNewName] = useState('')
  // Sélection multiple pour supprimer plusieurs listes d'un coup.
  const [picking, setPicking] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [format, setFormat] = useState<ListFormat>('numbers-names')
  const [copied, setCopied] = useState(false)
  const [imageBusy, setImageBusy] = useState(false)
  const [imageError, setImageError] = useState<string | null>(null)
  const detailRef = useRef<HTMLElement>(null)

  const active = lists.find((l) => l.id === activeId) ?? lists[0] ?? null

  useEffect(() => {
    if (active && !lists.some((l) => l.id === active.id)) {
      setActiveId(lists[0]?.id ?? null)
    }
  }, [lists, active])

  const setNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const set of sets) map.set(set.id, set.name)
    return map
  }, [sets])

  // Cartes décochées : gardées dans la liste, mais hors du total à acheter et de l'export.
  const [excludedByList, setExcludedByList] = useState<Record<string, string[]>>(() => {
    try {
      return JSON.parse(localStorage.getItem('bubbledex-list-excluded-v1') ?? '{}')
    } catch {
      return {}
    }
  })
  const excluded = useMemo(
    () => new Set(active ? (excludedByList[active.id] ?? []) : []),
    [active, excludedByList],
  )
  const saveExcluded = (listId: string, keys: string[]) => {
    setExcludedByList((prev) => {
      const next = { ...prev, [listId]: keys }
      try {
        localStorage.setItem('bubbledex-list-excluded-v1', JSON.stringify(next))
      } catch {
        /* stockage indisponible */
      }
      return next
    })
  }
  const entryKey = (e: ListEntry) => `${e.card.setId}|${e.card.id}|${e.variant}`

  const selectedEntries = useMemo(() => {
    if (!active) return [] as ListEntry[]
    const entries: ListEntry[] = []
    for (const key of active.selected) {
      const parsed = parseListItemKey(key)
      if (!parsed) continue
      const card = (cardsBySet[parsed.setId] ?? []).find((c) => c.id === parsed.cardId)
      if (!card) continue
      if (parsed.variant === 'reverse' && !card.hasReverse) continue
      entries.push({
        card,
        variant: parsed.variant,
        status: getStatus(parsed.setId, parsed.cardId, parsed.variant),
        setName: setNameById.get(parsed.setId) ?? parsed.setId,
      })
    }
    return entries.sort((a, b) => {
      const bySet = (a.setName ?? '').localeCompare(b.setName ?? '', 'fr')
      if (bySet !== 0) return bySet
      const byNum = Number.parseInt(a.card.number, 10) - Number.parseInt(b.card.number, 10)
      if (byNum !== 0) return byNum
      return a.variant.localeCompare(b.variant)
    })
  }, [active, cardsBySet, getStatus, setNameById])

  const searchEntries = useMemo(
    () =>
      selectedEntries.filter(
        (entry) =>
          entry.status !== 'owned' &&
          !excluded.has(`${entry.card.setId}|${entry.card.id}|${entry.variant}`),
      ),
    [selectedEntries, excluded],
  )
  const toggleEntry = (e: ListEntry) => {
    if (!active) return
    const k = entryKey(e)
    const next = new Set(excluded)
    if (next.has(k)) next.delete(k)
    else next.add(k)
    saveExcluded(active.id, [...next])
  }
  const setVariantIncluded = (variant: 'normal' | 'reverse', include: boolean) => {
    if (!active) return
    const next = new Set(excluded)
    for (const e of selectedEntries) {
      if (e.variant !== variant) continue
      if (include) next.delete(entryKey(e))
      else next.add(entryKey(e))
    }
    saveExcluded(active.id, [...next])
  }
  const variantAllIncluded = (variant: 'normal' | 'reverse') =>
    selectedEntries.some((e) => e.variant === variant) &&
    selectedEntries.filter((e) => e.variant === variant).every((e) => !excluded.has(entryKey(e)))
  const alreadyOwnedCount = selectedEntries.filter((e) => e.status === 'owned').length

  const selectedValue = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + tcgEuroValue(e.card, e.variant), 0),
    [selectedEntries],
  )
  const selectedCardmarketValue = useMemo(
    () => selectedEntries.reduce((sum, e) => sum + cardmarketEuroValue(e.card, e.variant), 0),
    [selectedEntries],
  )
  const toBuyValue = useMemo(
    () => searchEntries.reduce((sum, e) => sum + tcgEuroValue(e.card, e.variant), 0),
    [searchEntries],
  )
  // Montants affichés : même prix que le Classeur (Cardmarket FR si fiable, sinon US).
  const listTotals = useMemo(() => {
    let total = 0
    let owned = 0
    for (const e of selectedEntries) {
      const v = euroValue(e.card, e.variant)
      total += v
      if (e.status === 'owned') owned += v
    }
    const toBuy = searchEntries.reduce((sum, e) => sum + euroValue(e.card, e.variant), 0)
    return { total, owned, toBuy }
  }, [selectedEntries, searchEntries])

  const money = (n: number) =>
    new Intl.NumberFormat('fr-FR', {
      style: 'currency',
      currency: 'EUR',
      maximumFractionDigits: 2,
    }).format(n)

  const goodPriceDrop = useGoodPrices(
    selectedEntries
      .filter((e) => e.variant === 'normal' && e.status !== 'owned')
      .map((e) => e.card),
  )
  const listValues = useMemo(() => {
    const map = new Map<string, { count: number; toBuy: number; total: number }>()
    for (const list of lists) {
      let count = 0
      let toBuy = 0
      let total = 0
      for (const key of list.selected) {
        const parsed = parseListItemKey(key)
        if (!parsed) continue
        const card = (cardsBySet[parsed.setId] ?? []).find((c) => c.id === parsed.cardId)
        if (!card) continue
        count += 1
        total += euroValue(card, parsed.variant)
        if (getStatus(parsed.setId, parsed.cardId, parsed.variant) !== 'owned') {
          toBuy += euroValue(card, parsed.variant)
        }
      }
      map.set(list.id, { count, toBuy, total })
    }
    return map
  }, [lists, cardsBySet, getStatus])

  const text = useMemo(() => {
    if (!active || searchEntries.length === 0) return ''
    const body = formatSearchList(searchEntries, format, {
      title: active.name,
      subtitle: 'Liste d’achat (cartes pas encore possédées)',
    })
    if (format !== 'csv') return body
    return `${body}\ntotal_cartes;${searchEntries.length}\ntotal_tcgplayer_eur;${toBuyValue.toFixed(2)}\ntotal_cardmarket_eur;${searchEntries.reduce((sum, entry) => sum + cardmarketEuroValue(entry.card, entry.variant), 0).toFixed(2)}`
  }, [active, format, searchEntries, toBuyValue])

  function openList(id: string) {
    setActiveId(id)
    window.requestAnimationFrame(() => {
      detailRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    })
  }

  function handleCreate() {
    const id = createList(newName || `Achats ${lists.length + 1}`)
    setActiveId(id)
    setNewName('')
  }

  async function copy() {
    if (!text) return
    await navigator.clipboard.writeText(text)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1600)
  }

  function download() {
    if (!active || !text) return
    const extension = format === 'csv' ? 'csv' : 'txt'
    downloadText(text, `${slugify(active.name)}-achats.${extension}`)
  }

  async function downloadImage() {
    if (!active || selectedEntries.length === 0 || imageBusy) return
    setImageBusy(true)
    setImageError(null)
    try {
      await downloadListImage({
        title: active.name,
        setName: 'Plusieurs séries',
        rows: selectedEntries.map((entry) => ({
          number: entry.card.number,
          name: `${entry.card.name}${entry.setName ? ` · ${entry.setName}` : ''}`,
          variantLabel: entry.variant === 'reverse' ? 'Reverse' : 'Normale',
          rarity: entry.card.rarity,
          tcgPrice: formatTcgPrice(entry.card, entry.variant),
          cardmarketPrice: formatCardmarketPrice(entry.card, entry.variant),
          imageUrl: entry.card.imageSmall,
        })),
        tcgTotal: money(selectedValue),
        cardmarketTotal: money(selectedCardmarketValue),
        filename: `${slugify(active.name)}-liste.png`,
      })
    } catch {
      setImageError('Impossible de créer l’image.')
    } finally {
      setImageBusy(false)
    }
  }

  return (
    <div className="lists-layout">
      <aside className="panel lists-sidebar">
        <h2>Mes listes</h2>
        <p className="muted lists-intro">
          Listes d’achat multi-séries. Ajoute des cartes depuis Collection avec le bouton « + Liste
          ».
        </p>

        <div className="lists-create">
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Ex. Achats week-end"
            aria-label="Nom de la nouvelle liste"
            onKeyDown={(e) => {
              if (e.key === 'Enter') handleCreate()
            }}
          />
          <button type="button" className="btn primary" onClick={handleCreate}>
            Créer
          </button>
        </div>

        {lists.length === 0 ? (
          <p className="state-msg">
            Aucune liste. Crée-en une, puis ajoute des cartes depuis Collection.
          </p>
        ) : (
          <>
          <div className="lists-pick-bar">
            {picking ? (
              <>
                <span className="muted">
                  {picked.size} sélectionnée{picked.size > 1 ? 's' : ''}
                </span>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    setPicked(picked.size === lists.length ? new Set() : new Set(lists.map((l) => l.id)))
                  }
                >
                  {picked.size === lists.length ? 'Aucune' : 'Toutes'}
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() =>
                    // Les listes sans carte : souvent des doublons créés par erreur.
                    setPicked(new Set(lists.filter((l) => !(listValues.get(l.id)?.count ?? 0)).map((l) => l.id)))
                  }
                >
                  Vides
                </button>
                <button
                  type="button"
                  className="btn ghost danger"
                  disabled={!picked.size}
                  onClick={() => {
                    const names = lists.filter((l) => picked.has(l.id)).map((l) => `« ${l.name} »`)
                    if (
                      window.confirm(
                        `Supprimer ${picked.size} liste${picked.size > 1 ? 's' : ''} ?\n${names.slice(0, 12).join(', ')}${names.length > 12 ? '…' : ''}\n\nC'est définitif.`,
                      )
                    ) {
                      for (const id of picked) deleteList(id)
                      setPicked(new Set())
                      setPicking(false)
                    }
                  }}
                >
                  Supprimer ({picked.size})
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  onClick={() => {
                    setPicking(false)
                    setPicked(new Set())
                  }}
                >
                  Annuler
                </button>
              </>
            ) : (
              <button type="button" className="btn ghost" onClick={() => setPicking(true)}>
                Sélectionner
              </button>
            )}
          </div>
          <ul className="lists-nav">
            {lists.map((list) => {
              const values = listValues.get(list.id)
              const activeList = active?.id === list.id
              const isPicked = picked.has(list.id)
              return (
                <li key={list.id}>
                  <button
                    type="button"
                    className={`lists-nav-item${activeList && !picking ? ' active' : ''}${isPicked ? ' is-picked' : ''}`}
                    aria-pressed={picking ? isPicked : undefined}
                    onClick={() =>
                      picking
                        ? setPicked((prev) => {
                            const next = new Set(prev)
                            if (next.has(list.id)) next.delete(list.id)
                            else next.add(list.id)
                            return next
                          })
                        : openList(list.id)
                    }
                  >
                    {picking ? <span className="lists-pick-box" aria-hidden="true">{isPicked ? '✓' : ''}</span> : null}
                    <span className="lists-nav-name">{list.name}</span>
                    <span className="lists-nav-meta">
                      {values?.count ?? 0} carte{(values?.count ?? 0) > 1 ? 's' : ''}
                      {values && values.total > 0 ? ` · ${money(values.total)}` : ''}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          </>
        )}
      </aside>

      <section className="panel lists-detail" ref={detailRef}>
        {!active ? (
          <p className="state-msg">Choisis ou crée une liste pour commencer.</p>
        ) : (
          <>
            <header className="lists-detail-head">
              <div>
                <label className="lists-rename">
                  Nom de la liste
                  <input
                    type="text"
                    value={active.name}
                    onChange={(e) => renameList(active.id, e.target.value)}
                  />
                </label>
              </div>
              <div className="hero-tool-actions">
                <button
                  type="button"
                  className="btn ghost danger"
                  onClick={() => {
                    if (window.confirm(`Supprimer la liste « ${active.name} » ?`)) {
                      deleteList(active.id)
                    }
                  }}
                >
                  Supprimer
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={selectedEntries.length === 0}
                  onClick={() => {
                    if (window.confirm('Vider toutes les cartes de cette liste ?')) {
                      clearSelection(active.id)
                    }
                  }}
                >
                  Vider
                </button>
              </div>
            </header>

            {selectedEntries.length > 0 ? (
              <div className="lists-include-bar">
                <span className="muted">À acheter :</span>
                {(['normal', 'reverse'] as const)
                  .filter((v) => selectedEntries.some((e) => e.variant === v))
                  .map((v) => {
                    const on = variantAllIncluded(v)
                    return (
                      <button
                        key={v}
                        type="button"
                        className={on ? 'lists-include-chip is-on' : 'lists-include-chip'}
                        aria-pressed={on}
                        onClick={() => setVariantIncluded(v, !on)}
                      >
                        {on ? '✓ ' : ''}
                        {v === 'normal' ? 'Normales' : 'Reverse'}
                      </button>
                    )
                  })}
              </div>
            ) : null}

            {selectedEntries.length === 0 ? (
              <p className="state-msg">
                Liste vide. Va dans Collection, ouvre une carte, puis clique sur « + Liste ».
              </p>
            ) : (
              <ul className="lists-cart">
                {selectedEntries.map((entry) => {
                  const parsedSetId = entry.card.setId
                  return (
                    <li
                      key={`${parsedSetId}|${entry.card.id}|${entry.variant}`}
                      className={
                        excluded.has(entryKey(entry))
                          ? 'lists-cart-row is-excluded'
                          : 'lists-cart-row'
                      }
                    >
                      <input
                        type="checkbox"
                        className="lists-cart-check"
                        checked={!excluded.has(entryKey(entry)) && entry.status !== 'owned'}
                        disabled={entry.status === 'owned'}
                        onChange={() => toggleEntry(entry)}
                        title={
                          entry.status === 'owned'
                            ? 'Déjà possédée : pas à acheter'
                            : 'Inclure dans les cartes à acheter et l’export'
                        }
                        aria-label={`Inclure ${entry.card.name} dans les cartes à acheter`}
                      />
                      <button
                        type="button"
                        className="lists-cart-thumb"
                        onClick={() => onOpenCard?.(parsedSetId, entry.card)}
                        title="Voir la fiche de la carte"
                        aria-label={`Voir la fiche de ${entry.card.name}`}
                      >
                        <img
                          src={entry.card.imageSmall}
                          alt=""
                          width={48}
                          height={67}
                          loading="lazy"
                        />
                      </button>
                      <div className="lists-cart-copy">
                        <strong>
                          {entry.card.number} — {entry.card.name}
                          {entry.variant === 'reverse' ? ' (reverse)' : ''}
                          {(() => {
                            if (entry.variant !== 'normal' || entry.status === 'owned') return null
                            const drop = goodPriceDrop(entry.card)
                            return drop != null ? (
                              <span
                                className="good-price-badge"
                                title="Cote du jour sous la moyenne des 30 derniers jours sur Cardmarket"
                              >
                                Bon prix −{drop} %
                              </span>
                            ) : null
                          })()}
                        </strong>
                        <span>
                          <SeriesLink setId={entry.card.setId} name={entry.setName}>
                            {entry.setName}
                          </SeriesLink>{' '}
                          · {entry.card.rarity} · {formatPrice(entry.card, entry.variant)}
                          {entry.status === 'owned' ? ' · déjà possédée' : ''}
                        </span>
                      </div>
                      <button
                        type="button"
                        className="btn ghost danger"
                        onClick={() =>
                          removeCard(active.id, parsedSetId, entry.card.id, entry.variant)
                        }
                      >
                        Retirer
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}

            {selectedEntries.length > 0 ? (
              <div className="lists-summary">
                <div>
                  <span className="lists-summary-label">À acheter</span>
                  <strong className="lists-summary-value">{money(listTotals.toBuy)}</strong>
                  <span className="lists-summary-sub">
                    {searchEntries.length} carte{searchEntries.length > 1 ? 's' : ''} retenue
                    {searchEntries.length > 1 ? 's' : ''}
                  </span>
                </div>
                <div className="lists-summary-side">
                  <span>
                    Valeur de la liste <strong>{money(listTotals.total)}</strong>
                  </span>
                  <span>
                    {selectedEntries.length} carte{selectedEntries.length > 1 ? 's' : ''}
                    {alreadyOwnedCount > 0
                      ? ` · ${alreadyOwnedCount} déjà possédée${alreadyOwnedCount > 1 ? 's' : ''} (${money(listTotals.owned)})`
                      : ''}
                  </span>
                </div>
              </div>
            ) : null}

            <div className="lists-export">
              <h3>Exporter les cartes à acheter</h3>
              <p className="muted">
                Les cartes déjà « J’ai » sont exclues de l’export ({alreadyOwnedCount}).
              </p>
              <div className="controls-row">
                <label>
                  Format
                  <select value={format} onChange={(e) => setFormat(e.target.value as ListFormat)}>
                    <option value="numbers-names">Numéros + noms</option>
                    <option value="numbers">Numéros seuls</option>
                    <option value="csv">CSV</option>
                  </select>
                </label>
                <button type="button" className="btn ghost" disabled={!text} onClick={copy}>
                  {copied ? 'Copié' : 'Copier'}
                </button>
                <button type="button" className="btn ghost" disabled={!text} onClick={download}>
                  Télécharger
                </button>
                <button
                  type="button"
                  className="btn ghost"
                  disabled={selectedEntries.length === 0 || imageBusy}
                  onClick={downloadImage}
                >
                  {imageBusy ? 'Image…' : 'Image PNG'}
                </button>
              </div>
              {imageError && <p className="state-msg error">{imageError}</p>}
              {text && <pre className="lists-export-preview">{text}</pre>}
            </div>
          </>
        )}
      </section>
    </div>
  )
}
