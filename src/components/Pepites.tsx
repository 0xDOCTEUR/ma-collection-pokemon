import { filterCards } from '../search'
import { MarketQueryContext, marketText } from '../search/market'
import { SearchField } from './SearchField'
import { TopSearch } from './TopSearch'
import type { FrPriceLookup } from '../utils/frPrices'
import { useEffect, useMemo, useRef, useState } from 'react'
import { MarketBubbles } from './MarketBubbles'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { GemRate } from './GemRate'
import { frenchCardName } from '../utils/generations'
import { DemandPicks } from './DemandPicks'
import { PepiteHunt } from './PepiteHunt'
import { MarketRankings } from './MarketRankings'
import { Opportunities } from './Opportunities'
import { SeriesCompare } from './SeriesCompare'
import {
  catalogSetName,
  huntFallbackImageUrl,
  onCardImageError,
  huntImageUrl,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'

/** [cardId, prix €, hausse %, jours tenus sur 21, mouvements de prix 30 j, prix de référence €] */
type PepiteRow = [string, number, number, number, number, number]

interface BubbleFile {
  updated: string
  source: string
  pepites?: PepiteRow[]
}

interface Props {
  hunt: PsaHuntData | null
  /** Prix Cardmarket du jour : le prix brut européen remplace le prix américain quand il existe. */
  frPrices?: FrPriceLookup | null
  onOpenCard: (card: PsaHuntCard) => void
  onOpenFrenchCard?: (tcgdexCardId: string, localId: string) => void
  /** Cartes possédées (identifiants), pour les opportunités de vente. */
  ownedCardIds?: Set<string>
}

type PepiteMode =
  'hunt' | 'opportunities' | 'compare' | 'bubbles' | 'rise' | 'demand' | 'gemrate' | 'wanted' | 'expensive'
/** 4 familles en haut, leurs vues juste à côté : plus de grand menu déroulant. */
const GROUPS: Array<{ id: string; label: string; views: Array<{ id: PepiteMode; label: string }> }> = [
  {
    id: 'trends',
    label: 'Tendances',
    views: [
      { id: 'rise', label: 'Hausses qui tiennent' },
      { id: 'bubbles', label: 'Bulles' },
      { id: 'wanted', label: 'Plus recherchées' },
      { id: 'expensive', label: 'Plus chères' },
    ],
  },
  {
    id: 'deals',
    label: 'Opportunités',
    views: [
      { id: 'hunt', label: 'Chasse aux pépites' },
      { id: 'opportunities', label: 'Opportunités' },
    ],
  },
  {
    id: 'grading',
    label: 'Gradation',
    views: [
      { id: 'demand', label: 'Cartes à faire grader' },
      { id: 'gemrate', label: 'Taux de PSA 10' },
    ],
  },
  { id: 'vintage', label: 'Vintage', views: [{ id: 'compare', label: 'Vintage, blocs et séries' }] },
]
const MODES = GROUPS.flatMap((g) => g.views)

type Band = 'all' | 'low' | 'mid' | 'high'
type Sort = 'rise' | 'price'

const BANDS: Array<{ id: Band; label: string; test: (eur: number) => boolean }> = [
  { id: 'all', label: 'Tous les prix', test: () => true },
  { id: 'low', label: '< 20 €', test: (e) => e < 20 },
  { id: 'mid', label: '20 – 100 €', test: (e) => e >= 20 && e <= 100 },
  { id: 'high', label: '> 100 €', test: (e) => e > 100 },
]

const SORTS: Array<{ id: Sort; label: string }> = [
  { id: 'rise', label: 'Hausse : la plus forte' },
  { id: 'price', label: 'Cote : la plus élevée' },
]

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

function formatDay(iso: string): string {
  const d = new Date(`${iso}T12:00:00`)
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('fr-FR')
}

/**
 * Pépites : cartes dont la hausse TIENT (plusieurs semaines, assez de ventes),
 * repérées dans l'historique des prix. Un mouvement repéré, pas une prédiction.
 */
export function Pepites({
  hunt,
  frPrices = null,
  onOpenCard,
  onOpenFrenchCard,
  ownedCardIds,
}: Props) {
  const [file, setFile] = useState<BubbleFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [band, setBand] = useState<Band>('all')
  const [sort, setSort] = useState<Sort>('rise')
  const [setFilter, setSetFilter] = useState('')
  const [search, setSearch] = useState('')
  const [mode, setMode] = useState<PepiteMode>(() => {
    try {
      const raw = localStorage.getItem('pokedoc-pepites-mode')
      // Ancien onglet « À grader » : fusionné dans la nouvelle vue.
      const saved = raw === 'grade' ? 'demand' : raw
      return MODES.some((m) => m.id === saved) ? (saved as PepiteMode) : 'rise'
    } catch {
      return 'rise'
    }
  })

  function switchMode(next: PepiteMode) {
    setMode(next)
    try {
      localStorage.setItem('pokedoc-pepites-mode', next)
    } catch {
      /* ignore */
    }
  }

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
        if (!cancelled) setError('Les données de marché ne sont pas encore disponibles.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  const lang = useLangPref()
  const cardById = useMemo(() => {
    const map = new Map<string, PsaHuntCard>()
    for (const card of hunt?.cards ?? []) {
      if (!map.has(card.cardId) && !/reverse/i.test(card.printing)) map.set(card.cardId, card)
    }
    return map
  }, [hunt])

  const items = useMemo(() => {
    const test = BANDS.find((b) => b.id === band)!.test
    const rows = (file?.pepites ?? [])
      .map(([cardId, eur, rise, held, moves, baseEur]) => ({
        card: cardById.get(cardId),
        eur,
        rise,
        held,
        moves,
        baseEur,
      }))
      .filter((row): row is typeof row & { card: PsaHuntCard } => Boolean(row.card))
      .filter((row) => test(row.eur))
      .filter((row) => matchesLangPref(lang, row.card.set, (id) => Boolean(FRENCH_SETS[id])))
      .filter((row) => !setFilter || row.card.set.id === setFilter)
    rows.sort((a, b) => (sort === 'price' ? b.eur - a.eur : b.rise - a.rise))
    return rows
  }, [file, cardById, band, sort, setFilter, lang])

  // Séries présentes parmi les pépites du jour.
  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const [cardId] of file?.pepites ?? []) {
      const set = cardById.get(cardId)?.set
      if (set && !seen.has(set.id)) {
        seen.set(set.id, `${catalogSetName(set)}${set.language === 'ja' ? ' (JP)' : ''}`)
      }
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [file, cardById])

  const group = GROUPS.find((g) => g.views.some((v) => v.id === mode)) ?? GROUPS[0]
  // Revenir sur une famille rouvre la dernière vue qu'on y regardait.
  const lastView = useRef<Record<string, PepiteMode>>({})
  lastView.current[group.id] = mode
  const viewControl =
    group.views.length > 1 ? (
      <div className="bubbles-seg market-views" role="group" aria-label="Vue">
        {group.views.map((v) => (
          <button key={v.id} type="button" className={v.id === mode ? 'is-on' : undefined} onClick={() => switchMode(v.id)}>
            {v.label}
          </button>
        ))}
      </div>
    ) : null

  const found = filterCards(items, search, { text: (row) => marketText(row.card) })

  return (
    <MarketQueryContext.Provider value={search}>
    <section className="pepites-page">
      <TopSearch>
        <SearchField
          value={search}
          onChange={setSearch}
          placeholder="Carte, numéro ou série…"
          aria-label="Chercher dans le marché"
        />
      </TopSearch>
      <header className="pepites-head"></header>
      <nav className="market-tabs" aria-label="Marché">
        {GROUPS.map((g) => (
          <button
            key={g.id}
            type="button"
            className={g === group ? 'is-on' : undefined}
            aria-current={g === group ? 'page' : undefined}
            onClick={() => switchMode(lastView.current[g.id] ?? g.views[0].id)}
          >
            {g.label}
          </button>
        ))}
      </nav>
      {mode === 'opportunities' ? (
        <Opportunities
          hunt={hunt}
          onOpenCard={onOpenCard}
          viewControl={viewControl}
          ownedCardIds={ownedCardIds}
        />
      ) : mode === 'compare' ? (
        <SeriesCompare hunt={hunt} viewControl={viewControl} />
      ) : mode === 'bubbles' ? (
        <MarketBubbles hunt={hunt} onOpenCard={onOpenCard} viewControl={viewControl} />
      ) : mode === 'hunt' ? (
        <PepiteHunt hunt={hunt} frPrices={frPrices} onOpenCard={onOpenCard} viewControl={viewControl} />
      ) : mode === 'demand' ? (
        <DemandPicks
          hunt={hunt}
          frPrices={frPrices}
          onOpenCard={onOpenCard}
          viewControl={viewControl}
        />
      ) : mode === 'gemrate' ? (
        <GemRate hunt={hunt} onOpenCard={onOpenCard} viewControl={viewControl} />
      ) : mode === 'wanted' || mode === 'expensive' ? (
        <MarketRankings
          key={mode}
          mode={mode}
          hunt={hunt}
          onOpenCard={onOpenCard}
          onOpenFrenchCard={onOpenFrenchCard}
          viewControl={viewControl}
        />
      ) : (
        <>
          <header className="pepites-head"></header>

          <FilterBar
            active={(band !== BANDS[0].id ? 1 : 0) + (setFilter ? 1 : 0)}
            filters={
              <>
                <FilterGroup label="Prix">
                  <div className="bubbles-seg" role="group" aria-label="Prix">
                    {BANDS.map((b) => (
                      <button
                        key={b.id}
                        type="button"
                        className={band === b.id ? 'is-on' : undefined}
                        onClick={() => setBand(b.id)}
                      >
                        {b.label}
                      </button>
                    ))}
                  </div>
                </FilterGroup>
                <FilterGroup label="Série">
                  <FilterSelect value={setFilter} onChange={(e) => setSetFilter(e.target.value)} aria-label="Série">
                    <option value="">Toutes les séries</option>
                    {setOptions.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </FilterSelect>
                </FilterGroup>
              </>
            }
          >
            {viewControl}
            <label className="bubbles-select">
              Trier
              <FilterSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </FilterSelect>
            </label>
          </FilterBar>

          {error ? <p className="state-msg">{error}</p> : null}
          {!file && !error ? <p className="state-msg">Chargement…</p> : null}
          {file && !hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
          {file && hunt && found.length === 0 ? (
            <p className="state-msg">Aucune pépite dans cette tranche de prix pour l’instant.</p>
          ) : null}

          <div className="pepites-grid">
            {found.map(({ card, eur, rise, baseEur }) => {
              const img = huntImageUrl(card, 'low')
              return (
                <button
                  key={card.cardId}
                  type="button"
                  className="pepite"
                  onClick={() => onOpenCard(card)}
                >
                  <div className="pepite-img">
                    {img ? (
                      <img
                        src={img}
                        alt=""
                        loading="lazy"
                        onError={(e) =>
                          onCardImageError(e.currentTarget, huntFallbackImageUrl(card))
                        }
                      />
                    ) : null}
                    <span className="pepite-rise">
                      +{Math.round(rise)} %<span className="price-period">2 à 4 mois</span>
                    </span>
                  </div>
                  <div className="pepite-body">
                    <strong>
                      {frenchCardName(card.name)} <em>#{card.number}</em>
                    </strong>
                    <small>{catalogSetName(card.set)}</small>
                    <div className="pepite-price">
                      <b>{money(eur)}</b>
                      <span>contre {money(baseEur)} il y a 2-4 mois</span>
                    </div>
                  </div>
                </button>
              )
            })}
          </div>

          {file ? (
            <p className="bubbles-sub pepites-foot">
              Prix du {formatDay(file.updated)} · {file.source} · converti en euros.
            </p>
          ) : null}
        </>
      )}
    </section>
    </MarketQueryContext.Provider>
  )
}
