import { useEffect, useMemo, useState } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { PokemonLink, SeriesLink } from './NavLinks'
import { frenchCardName } from '../utils/generations'
import { catalogSetName, type PsaHuntCard, type PsaHuntData } from '../utils/psaHunt'

/**
 * Onglet Bulles du marché : filtres et listes. Les bulles elles-mêmes
 * flottent en arrière-plan de toute l'application (MarketBubbleBackdrop).
 * Données : public/data/bubbles.json, recalculé chaque jour (scripts/build-bubbles.mjs).
 */

type BubbleRow = [string, number, number | null, number | null, number | null, number]

interface BubbleFile {
  updated: string
  source: string
  cards: BubbleRow[]
}

type Period = 0 | 1 | 2
const PERIODS: Array<{ id: Period; label: string }> = [
  { id: 0, label: '24 h' },
  { id: 1, label: '7 jours' },
  { id: 2, label: '30 jours' },
]

type Band = 'low' | 'mid' | 'high'
const BANDS: Array<{ id: Band; label: string; min: number; max: number }> = [
  { id: 'low', label: 'Moins de 100 €', min: 0, max: 100 },
  { id: 'mid', label: '100 à 1 000 €', min: 100, max: 1000 },
  { id: 'high', label: 'Plus de 1 000 €', min: 1000, max: Infinity },
]

const COUNTS = [30, 60, 100]
/** En dessous, trop peu de ventes : variations peu fiables. */
const MIN_ACTIVITY = 5

interface Item {
  card: PsaHuntCard
  eur: number
  change: number
  /** Même nom qu'une autre bulle affichée (ex. Lugia LÉGENDE haut/bas) : on montre le numéro. */
  dup?: boolean
  /** Bulle de série : `card` est alors la carte la plus chère de la série (pour l'image). */
  series?: { setId: string; name: string; count: number }
}

/** Il faut assez de cartes suivies pour qu'une variation de série ait un sens. */
const MIN_SERIES_CARDS = 8

function itemKey(item: Item): string {
  return item.series ? `set:${item.series.setId}` : item.card.cardId
}

function itemName(item: Item): string {
  return item.series ? item.series.name : frenchCardName(item.card.name)
}

function itemSub(item: Item): string {
  return item.series
    ? `${item.series.count} cartes suivies`
    : `${catalogSetName(item.card.set)} · ${item.card.number}`
}

function money(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value)
}

function pctLabel(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
}

export function MarketBubbles({ hunt, onOpenCard }: Props) {
  const [file, setFile] = useState<BubbleFile | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>(0)
  const [band, setBand] = useState<Band>('mid')
  const [count, setCount] = useState(60)
  const [activeOnly, setActiveOnly] = useState(true)
  const lang = useLangPref()
  const [view, setViewState] = useState<'cards' | 'series'>(() => {
    try {
      return localStorage.getItem('pokedoc-bubbles-view') === 'series' ? 'series' : 'cards'
    } catch {
      return 'cards'
    }
  })
  const setView = (next: 'cards' | 'series') => {
    setViewState(next)
    try {
      localStorage.setItem('pokedoc-bubbles-view', next)
    } catch {
      /* stockage indisponible */
    }
  }
  const [seriesFilter, setSeriesFilter] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error('missing')
        return res.json() as Promise<BubbleFile>
      })
      .then((data) => {
        if (!cancelled) setFile(data)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Les données des bulles ne sont pas encore disponibles.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const cardById = useMemo(() => {
    const map = new Map<string, PsaHuntCard>()
    for (const card of hunt?.cards ?? []) {
      if (!map.has(card.cardId) && !/reverse/i.test(card.printing)) map.set(card.cardId, card)
    }
    return map
  }, [hunt])

  const items = useMemo<Item[]>(() => {
    if (!file) return []
    const range = BANDS.find((b) => b.id === band)!
    const out: Item[] = []
    for (const row of file.cards) {
      const [cardId, eur, , , , activity] = row
      const change = row[2 + period] as number | null
      if (change == null) continue
      if (!seriesFilter && (eur < range.min || eur >= range.max)) continue
      if (activeOnly && activity < MIN_ACTIVITY) continue
      const card = cardById.get(cardId)
      if (!card) continue
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      if (seriesFilter && card.set.id !== seriesFilter.id) continue
      out.push({ card, eur, change })
    }
    out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    const top = out.slice(0, count)
    const seen = new Map<string, number>()
    for (const it of top) seen.set(it.card.name, (seen.get(it.card.name) ?? 0) + 1)
    for (const it of top) if ((seen.get(it.card.name) ?? 0) > 1) it.dup = true
    return top
  }, [file, cardById, band, period, count, activeOnly, seriesFilter, lang])

  // Bulles par série : variation de la valeur totale des cartes suivies de la série
  // (comme un indice : les cartes chères pèsent plus).
  const seriesItems = useMemo<Item[]>(() => {
    if (!file) return []
    const groups = new Map<string, { now: number; before: number; count: number; top: Item }>()
    for (const row of file.cards) {
      const [cardId, eur, , , , activity] = row
      const change = row[2 + period] as number | null
      if (change == null || change <= -100 || eur <= 0) continue
      if (activeOnly && activity < MIN_ACTIVITY) continue
      const card = cardById.get(cardId)
      if (!card) continue
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      const g = groups.get(card.set.id)
      const before = eur / (1 + change / 100)
      if (!g) groups.set(card.set.id, { now: eur, before, count: 1, top: { card, eur, change } })
      else {
        g.now += eur
        g.before += before
        g.count += 1
        if (eur > g.top.eur) g.top = { card, eur, change }
      }
    }
    const out: Item[] = []
    for (const [setId, g] of groups) {
      if (g.count < MIN_SERIES_CARDS || g.before <= 0) continue
      out.push({
        card: g.top.card,
        eur: g.now,
        change: (g.now / g.before - 1) * 100,
        series: { setId, name: catalogSetName(g.top.card.set), count: g.count },
      })
    }
    out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    return out.slice(0, count)
  }, [file, cardById, period, count, activeOnly, lang])

  const shown = view === 'series' ? seriesItems : items
  const openItem = (item: Item) => {
    if (item.series) {
      setSeriesFilter({ id: item.series.setId, name: item.series.name })
      setView('cards')
    } else onOpenCard(item.card)
  }

  const ups = useMemo(
    () =>
      [...shown]
        .filter((i) => i.change > 0)
        .sort((a, b) => b.change - a.change)
        .slice(0, 5),
    [shown],
  )
  const downs = useMemo(
    () =>
      [...shown]
        .filter((i) => i.change < 0)
        .sort((a, b) => a.change - b.change)
        .slice(0, 5),
    [shown],
  )

  const loading = !file && !loadError

  return (
    <section className="bubbles-page">
      <header className="bubbles-head">
        <div>
          <p className="eyebrow">Marché</p>
          <h2>Bulles du marché</h2>
          <p className="bubbles-sub">
            Les bulles du marché flottent en arrière-plan. Le logo du Pokémon est sur la bulle, le
            pourcentage est écrit à côté. Le centre suit le type. La lueur fond vers le vert si le
            prix monte, vers le rouge s’il baisse. La liste ci-dessous reste cliquable pour ouvrir
            une fiche.
          </p>
        </div>
      </header>

      <div className="bubbles-controls" role="group" aria-label="Filtres">
        <div className="bubbles-seg" role="tablist" aria-label="Vue">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'cards'}
            className={view === 'cards' ? 'is-on' : undefined}
            onClick={() => setView('cards')}
          >
            Cartes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'series'}
            className={view === 'series' ? 'is-on' : undefined}
            onClick={() => {
              setView('series')
              setSeriesFilter(null)
            }}
          >
            Séries
          </button>
        </div>
        <div className="bubbles-seg" role="tablist" aria-label="Période">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={period === p.id}
              className={period === p.id ? 'is-on' : undefined}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
        {view === 'cards' && !seriesFilter ? (
          <div className="bubbles-seg" role="tablist" aria-label="Tranche de prix">
            {BANDS.map((b) => (
              <button
                key={b.id}
                type="button"
                role="tab"
                aria-selected={band === b.id}
                className={band === b.id ? 'is-on' : undefined}
                onClick={() => setBand(b.id)}
              >
                {b.label}
              </button>
            ))}
          </div>
        ) : null}
        <label className="bubbles-select">
          {view === 'series' ? 'Séries' : 'Cartes'}
          <select value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                Top {n}
              </option>
            ))}
          </select>
        </label>
        <label className="bubbles-check">
          <input
            type="checkbox"
            checked={activeOnly}
            onChange={(e) => setActiveOnly(e.target.checked)}
          />
          Masquer les cartes peu échangées
        </label>
      </div>

      {view === 'cards' && seriesFilter ? (
        <p className="bubbles-filter">
          Série : <strong>{seriesFilter.name}</strong>
          <button
            type="button"
            onClick={() => {
              setSeriesFilter(null)
              setView('series')
            }}
          >
            ← Retour aux séries
          </button>
          <button type="button" onClick={() => setSeriesFilter(null)}>
            Toutes les cartes ✕
          </button>
        </p>
      ) : null}
      {loading ? <p className="state-msg">Chargement des bulles…</p> : null}
      {loadError ? <p className="state-msg error">{loadError}</p> : null}
      {file && !hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}

      {file && hunt && shown.length === 0 ? (
        <p className="state-msg">Aucune carte ne correspond à ces filtres.</p>
      ) : null}

      {file && hunt && shown.length > 0 ? (
        <div className="bubbles-movers">
          <MoverList title="Plus fortes hausses" items={ups} onOpenItem={openItem} />
          <MoverList title="Plus fortes baisses" items={downs} onOpenItem={openItem} />
        </div>
      ) : null}

      {file ? (
        <p className="bubbles-foot">
          Prix TCGplayer convertis en euros, au {formatDay(file.updated)} ·{' '}
          {file.cards.length.toLocaleString('fr-FR')} cartes suivies · source : historique Rarebox
          (tcgcsv.com). Mis à jour chaque jour.
          {activeOnly
            ? ' Les cartes dont le prix a changé moins de 5 fois en 30 jours sont masquées : leurs variations reflètent souvent une seule vente.'
            : ''}
        </p>
      ) : null}
    </section>
  )
}

function MoverList({
  title,
  items,
  onOpenItem,
}: {
  title: string
  items: Item[]
  onOpenItem: (item: Item) => void
}) {
  return (
    <div className="bubbles-list">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="bubbles-empty">Aucune sur cette sélection.</p>
      ) : (
        <ol>
          {items.map((item) => (
            <li key={itemKey(item)}>
              <button type="button" onClick={() => onOpenItem(item)}>
                <span className="bubbles-list-name">
                  {item.series ? (
                    itemName(item)
                  ) : (
                    <PokemonLink name={itemName(item)}>{itemName(item)}</PokemonLink>
                  )}
                  <small>
                    {item.series ? (
                      itemSub(item)
                    ) : (
                      <>
                        <SeriesLink setId={item.card.set.id} name={catalogSetName(item.card.set)}>
                          {catalogSetName(item.card.set)}
                        </SeriesLink>{' '}
                        · {item.card.number}
                      </>
                    )}
                  </small>
                </span>
                <span className="bubbles-list-price">{money(item.eur)}</span>
                <span className={item.change >= 0 ? 'is-up' : 'is-down'}>
                  {pctLabel(item.change)}
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}
