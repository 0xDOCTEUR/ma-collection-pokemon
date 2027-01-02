import { filterCards } from '../search'
import { marketText, useMarketQuery } from '../search/market'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { isRecentRelease, releaseDateOf } from './InvestPanel'
import { matchesLangPref, useLangPref } from './LangPref'
import BACKTEST from '../data/opportunityBacktestFr.json'
import { SETS } from '../sets'
import { FRENCH_SETS } from '../utils/frenchSets'
import { cardmarketEurFor, loadFrPrices, type FrPriceLookup } from '../utils/frPrices'
import { frenchCardName } from '../utils/generations'
import {
  evaluate,
  GRADE_TEXT,
  loadOpportunities,
  ownedLabel,
  VERDICT_LABEL,
  type OppFile,
  type Opportunity,
} from '../utils/opportunities'
import { COSTS } from '../utils/opportunityEngine'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  onCardImageError,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'

type Side = 'buy' | 'mine' | 'avoid'
type Band = 'all' | 'low' | 'mid' | 'high'
const SIDES: Array<{ id: Side; label: string }> = [
  { id: 'buy', label: 'Bon moment' },
  { id: 'mine', label: 'Mes cartes' },
  { id: 'avoid', label: 'À éviter' },
]
const BANDS: Array<{ id: Band; label: string; test: (eur: number) => boolean }> = [
  { id: 'all', label: 'Tous les prix', test: () => true },
  { id: 'low', label: '< 50 €', test: (e) => e < 50 },
  { id: 'mid', label: '50 – 150 €', test: (e) => e >= 50 && e <= 150 },
  { id: 'high', label: '> 150 €', test: (e) => e > 150 },
]

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}
const pct0 = (v: number) => `${Math.round(v * 100)} %`

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  viewControl: ReactNode
  /** Identifiants des cartes possédées, pour « Mes cartes ». */
  ownedCardIds?: Set<string>
}

type Item = Opportunity & { card: PsaHuntCard; price: number }

function badge(side: Side, o: Opportunity): { text: string; tone: string } {
  if (side === 'mine') {
    return { text: ownedLabel(o), tone: o.sell ? 'is-sell' : 'is-neutral' }
  }
  return { text: VERDICT_LABEL[o.verdict], tone: side === 'buy' ? 'is-buy' : 'is-sell' }
}

/** Résultat du test sur les ventes françaises, bon ou mauvais, juste au-dessus des cartes. */
function Proof({ side }: { side: Side }) {
  const { all, good, fresh, sell } = BACKTEST
  if (side === 'buy')
    return (
      <p className="opp-proof">
        En France, <b>{pct0(good.m3.loses10)}</b> des cartes en hausse régulière ont perdu plus de
        10&nbsp;% en 3 mois, contre {pct0(all.m3.loses10)} en moyenne. L’avantage est réel mais
        petit, et pas encore prouvé pour les séries d’avant 2023.
      </p>
    )
  if (side === 'mine')
    return (
      <p className="opp-proof">
        En France, <b>{pct0(sell.m6.loses10)}</b> des cartes en « Vente possible » ont perdu plus de
        10&nbsp;% en 6 mois, contre {pct0(all.m6.loses10)} en moyenne ({sell.m6.cards} cartes
        jugées).
      </p>
    )
  const young = SETS.filter((s) => isRecentRelease(releaseDateOf(s.id))).map((s) => s.name)
  return (
    <>
      {young.length ? (
        <p className="opp-proof">
          <b>Trop récent : {young.join(', ')}.</b> En France, {pct0(fresh.m6.loses10)} des cartes
          rares achetées moins de 3 mois après la sortie ont perdu plus de 10&nbsp;% en 6 mois,
          contre {pct0(all.m6.loses10)} en moyenne.
        </p>
      ) : null}
      <p className="opp-proof">
        Les cartes ci-dessous ont flambé au-dessus de leur ancien sommet :{' '}
        <b>{pct0(sell.m6.loses10)}</b> ont perdu plus de 10&nbsp;% en 6 mois.
      </p>
    </>
  )
}

function Method({ updated }: { updated: string }) {
  return (
    <details className="opp-method">
      <summary>Comment c’est calculé</summary>
      <ul>
        <li>
          <b>Bon moment :</b> hausse régulière de 5 à 25 % en 3 mois, toujours en cours, série
          sortie depuis plus de 6 mois, et les autres cartes du même Pokémon montent aussi.
        </li>
        <li>
          <b>Éviter :</b> série de moins de 3 mois, ou carte qui a pris 50 % en 3 mois et dépasse
          son ancien sommet. Si tu l’as déjà, c’est « Vente possible ».
        </li>
        <li>
          <b>Bon prix :</b> tu rentres dans tes frais même si la cote ne bouge plus (
          {pct0(COSTS.saleFee)} de commission et {COSTS.shippingEur} € d’envoi).
        </li>
        <li>
          <b>Le test :</b> {BACKTEST.all.cards} cartes rares sorties depuis 2023, sur{' '}
          {BACKTEST.months} mois. La tendance vient des prix américains, le résultat vient des
          ventes eBay France.
        </li>
        <li>
          <b>Limites :</b> même au bon moment, {pct0(1 - BACKTEST.good.m6.paysFees)} des cartes
          n’ont pas couvert les frais de revente en 6 mois. Cartes japonaises : jamais en « Bon
          moment ».
        </li>
      </ul>
      <p>
        Prix du {new Date(`${updated}T12:00:00`).toLocaleDateString('fr-FR')} · TCGplayer
        (historique Rarebox / TCGCSV), eBay France et Cardmarket · 20 € minimum · Ce n’est pas un
        conseil financier.
      </p>
    </details>
  )
}

/** Opportunités : quand acheter, quoi éviter, et où en sont les cartes qu'on possède. */
export function Opportunities({ hunt, onOpenCard, viewControl, ownedCardIds }: Props) {
  const search = useMarketQuery()
  const [file, setFile] = useState<OppFile | null>(null)
  const [frPrices, setFrPrices] = useState<FrPriceLookup | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('buy')
  const [band, setBand] = useState<Band>('all')
  const [setFilter, setSetFilter] = useState('')
  const lang = useLangPref()

  useEffect(() => {
    let cancelled = false
    // Les deux ensemble : sans prix européen, aucune carte n'est conseillée à l'achat.
    Promise.all([loadOpportunities(), loadFrPrices().catch(() => null)]).then(([data, prices]) => {
      if (cancelled) return
      setFrPrices(prices)
      if (data) setFile(data)
      else setError('Les opportunités ne sont pas encore calculées.')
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

  const all = useMemo(() => {
    const out: Item[] = []
    for (const row of file?.cards ?? []) {
      const card = cardById.get(row[0])
      if (!card) continue
      const o = evaluate(row, cardmarketEurFor(frPrices, card.set.id, card.number))
      out.push({ ...o, card, price: o.eu?.value ?? o.usEur })
    }
    return out
  }, [file, cardById, frPrices])

  const rows = useMemo(() => {
    const list = all.filter((o) =>
      side === 'mine'
        ? ownedCardIds?.has(o.cardId)
        : o.verdict === side && matchesLangPref(lang, o.card.set, (id) => Boolean(FRENCH_SETS[id])),
    )
    if (side === 'mine') {
      list.sort((a, b) => Number(b.sell) - Number(a.sell) || b.price - a.price)
    } else if (side === 'buy') {
      // Même preuve pour toutes : les plus chères d'abord, ce sont celles où les frais pèsent le moins.
      list.sort((a, b) => b.price - a.price)
    } else {
      list.sort((a, b) => Number(b.sell) - Number(a.sell) || b.price - a.price)
    }
    return list
  }, [all, side, lang, ownedCardIds])

  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const r of rows) {
      if (!seen.has(r.card.set.id))
        seen.set(
          r.card.set.id,
          `${catalogSetName(r.card.set)}${r.card.set.language === 'ja' ? ' (JP)' : ''}`,
        )
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [rows])

  const items = useMemo(() => {
    const test = BANDS.find((b) => b.id === band)!.test
    const list = rows.filter((r) => test(r.price) && (!setFilter || r.card.set.id === setFilter))
    return filterCards(list, search, { text: (r) => marketText(r.card) })
  }, [rows, band, setFilter, search])

  return (
    <>
      <FilterBar
        active={(band !== 'all' ? 1 : 0) + (setFilter ? 1 : 0)}
        filters={
          <>
            <FilterGroup label="Prix">
              <div className="bubbles-seg" role="group" aria-label="Prix">
                {BANDS.map((b) => (
                  <button
                    key={b.id}
                    type="button"
                    className={band === b.id ? 'is-on' : undefined}
                    aria-pressed={band === b.id}
                    onClick={() => setBand(b.id)}
                  >
                    {b.label}
                  </button>
                ))}
              </div>
            </FilterGroup>
            <FilterGroup label="Série">
              <FilterSelect aria-label="Série" value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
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
        <div className="bubbles-seg" role="group" aria-label="Type d’opportunité">
          {SIDES.map((s) => (
            <button
              key={s.id}
              type="button"
              className={side === s.id ? 'is-on' : undefined}
              aria-pressed={side === s.id}
              onClick={() => {
                setSide(s.id)
                setSetFilter('')
              }}
            >
              {s.label}
            </button>
          ))}
        </div>
      </FilterBar>

      {error ? <p className="state-msg">{error}</p> : null}
      {!error && (!file || !hunt) ? <p className="state-msg">Chargement…</p> : null}
      {file && hunt ? <Proof side={side} /> : null}
      {file && hunt && items.length === 0 ? (
        <p className="state-msg">
          {side === 'mine'
            ? 'Aucune de tes cartes n’est suivie ici : il faut au moins 20 € et un historique de prix.'
            : 'Aucune carte dans cette sélection aujourd’hui.'}
        </p>
      ) : null}

      <div className="pepites-grid">
        {items.map((o) => {
          const img = huntImageUrl(o.card, 'low')
          const b = badge(side, o)
          return (
            <button
              key={o.cardId}
              type="button"
              className="pepite opp-card"
              onClick={() => onOpenCard(o.card)}
            >
              <div className="pepite-img">
                {img ? (
                  <img
                    src={img}
                    alt=""
                    loading="lazy"
                    onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(o.card))}
                  />
                ) : null}
                <span className={`opp-badge ${b.tone}`}>{b.text}</span>
              </div>
              <div className="pepite-body">
                <strong>
                  {frenchCardName(o.card.name)} <em>#{o.card.number}</em>
                </strong>
                <small>{catalogSetName(o.card.set)}</small>
                <div className="pepite-price">
                  <b>{money(o.price)}</b>
                  <span>{GRADE_TEXT[o.grade]}</span>
                </div>
                {side === 'buy' && o.goodPrice != null ? (
                  <span className="opp-target">Bon prix : {money(o.goodPrice)} ou moins</span>
                ) : null}
                <ul className="opp-reasons">
                  {o.reasons.slice(0, 2).map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            </button>
          )
        })}
      </div>

      {file ? <Method updated={file.updated} /> : null}
    </>
  )
}
