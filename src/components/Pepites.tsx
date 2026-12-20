import { useEffect, useMemo, useState } from 'react'
import { MarketBubbleBackdrop } from './MarketBubbleBackdrop'
import { MarketBubbles } from './MarketBubbles'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { GemRate } from './GemRate'
import { PokemonLink, SeriesLink } from './NavLinks'
import { frenchCardName } from '../utils/generations'
import { DemandPicks } from './DemandPicks'
import { GradingPicks } from './GradingPicks'
import { MarketRankings } from './MarketRankings'
import {
  catalogSetName,
  huntFallbackImageUrl,
  onCardImageError,
  huntImageUrl,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'

/** [cardId, prix €, hausse %, jours tenus sur 21, mouvements de prix 30 j, prix de référence €] */
type PepiteRow = [string, number, number, number, number, number]

interface BubbleFile {
  updated: string
  source: string
  pepites?: PepiteRow[]
}

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  onOpenFrenchCard?: (tcgdexCardId: string, localId: string) => void
}

type PepiteMode = 'bubbles' | 'rise' | 'grade' | 'demand' | 'gemrate' | 'wanted' | 'expensive'
const MODES: Array<{ id: PepiteMode; label: string }> = [
  { id: 'bubbles', label: 'Bulles' },
  { id: 'rise', label: 'Hausses' },
  { id: 'grade', label: 'À grader' },
  { id: 'demand', label: 'Opportunités' },
  { id: 'gemrate', label: 'Taux de PSA 10' },
  { id: 'wanted', label: 'Recherchées' },
  { id: 'expensive', label: 'Plus chères' },
]

type Band = 'all' | 'low' | 'mid' | 'high'
type Sort = 'rise' | 'price'

const BANDS: Array<{ id: Band; label: string; test: (eur: number) => boolean }> = [
  { id: 'all', label: 'Tous les prix', test: () => true },
  { id: 'low', label: '< 20 €', test: (e) => e < 20 },
  { id: 'mid', label: '20 – 100 €', test: (e) => e >= 20 && e <= 100 },
  { id: 'high', label: '> 100 €', test: (e) => e > 100 },
]

const SORTS: Array<{ id: Sort; label: string }> = [
  { id: 'rise', label: 'Plus forte hausse' },
  { id: 'price', label: 'Prix' },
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
export function Pepites({ hunt, onOpenCard, onOpenFrenchCard }: Props) {
  const [file, setFile] = useState<BubbleFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [band, setBand] = useState<Band>('all')
  const [sort, setSort] = useState<Sort>('rise')
  const [setFilter, setSetFilter] = useState('')
  const [mode, setMode] = useState<PepiteMode>(() => {
    try {
      const saved = localStorage.getItem('pokedoc-pepites-mode')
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

  return (
    <section className="pepites-page">
      <MarketBubbleBackdrop hunt={hunt} />
      <header className="pepites-head">
        <h2>Marché</h2>
        <p className="pepites-legend">
          Fond animé : le centre de chaque bulle suit le type du Pokémon, le bord indique la
          tendance (vert = hausse, rouge = baisse, gris = pas de tendance).
        </p>
        <div className="bubbles-seg pepites-modes" role="tablist" aria-label="Type de pépites">
          {MODES.map((m) => (
            <button
              key={m.id}
              type="button"
              role="tab"
              aria-selected={mode === m.id}
              className={mode === m.id ? 'is-on' : undefined}
              onClick={() => switchMode(m.id)}
            >
              {m.label}
            </button>
          ))}
        </div>
      </header>
      {mode === 'bubbles' ? (
        <MarketBubbles hunt={hunt} onOpenCard={onOpenCard} />
      ) : mode === 'grade' ? (
        <GradingPicks hunt={hunt} onOpenCard={onOpenCard} />
      ) : mode === 'demand' ? (
        <DemandPicks hunt={hunt} onOpenCard={onOpenCard} />
      ) : mode === 'gemrate' ? (
        <GemRate hunt={hunt} onOpenCard={onOpenCard} />
      ) : mode === 'wanted' || mode === 'expensive' ? (
        <MarketRankings
          key={mode}
          mode={mode}
          hunt={hunt}
          onOpenCard={onOpenCard}
          onOpenFrenchCard={onOpenFrenchCard}
        />
      ) : (
        <>
          <header className="pepites-head">
            <p className="bubbles-sub">
              Cartes dont la cote monte <b>et tient</b> : au moins +20 % par rapport à il y a 2 à 4
              mois, maintenu au moins 18 jours sur les 3 dernières semaines, avec des ventes
              régulières. Les pics d’un jour sont écartés.
            </p>
            <p className="pepites-warn">
              Un mouvement repéré dans les prix passés, pas une prédiction ni un conseil d’achat.
            </p>
          </header>

          <div className="bubbles-controls">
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
            <label className="bubbles-select">
              Série
              <select value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
                <option value="">Toutes les séries</option>
                {setOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="bubbles-select">
              Trier
              <select value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
                {SORTS.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {error ? <p className="state-msg">{error}</p> : null}
          {!file && !error ? <p className="state-msg">Chargement…</p> : null}
          {file && !hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
          {file && hunt && items.length === 0 ? (
            <p className="state-msg">Aucune pépite dans cette tranche de prix pour l’instant.</p>
          ) : null}

          <div className="pepites-grid">
            {items.map(({ card, eur, rise, held, baseEur }) => {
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
                    <span className="pepite-rise">+{Math.round(rise)} %</span>
                  </div>
                  <div className="pepite-body">
                    <strong>
                      <PokemonLink name={frenchCardName(card.name)}>
                        {frenchCardName(card.name)}
                      </PokemonLink>{' '}
                      <em>#{card.number}</em>
                    </strong>
                    <small>
                      <SeriesLink setId={card.set.id} name={catalogSetName(card.set)}>
                        {catalogSetName(card.set)}
                      </SeriesLink>
                    </small>
                    <div className="pepite-price">
                      <b>{money(eur)}</b>
                      <span>contre {money(baseEur)} il y a 2-4 mois</span>
                    </div>
                    <div className="pepite-tags">
                      <span>Tenu {held}/21 jours</span>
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
  )
}
