import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import BACKTEST from '../data/opportunityBacktest.json'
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

type Side = 'buy' | 'mine' | 'avoid'
type Band = 'all' | 'low' | 'mid' | 'high'
const SIDES: Array<{ id: Side; label: string }> = [
  { id: 'buy', label: 'À acheter' },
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

/** Résultat du test historique, bon ou mauvais, juste au-dessus des cartes concernées. */
function Proof({ side }: { side: Side }) {
  const { buy, sell, avoid, all, months } = BACKTEST
  return (
    <p className="opp-proof">
      {side === 'buy' ? (
        <>
          Testé sur {months} mois : <b>{pct0(buy.m3.loses10)} seulement</b> ont perdu plus de 10 %
          en 3 mois (contre {pct0(all.m3.loses10)} en temps normal), et {pct0(buy.m6.paysFees)} ont
          couvert leurs frais à 6 mois (contre {pct0(all.m6.paysFees)}).
        </>
      ) : side === 'mine' ? (
        <>
          Testé sur {months} mois : <b>{pct0(sell.m3.loses10)} des cartes</b> en « Vente possible »
          ont perdu plus de 10 % dans les 3 mois, contre {pct0(all.m3.loses10)} en temps normal.
        </>
      ) : (
        <>
          Testé sur {months} mois : quand un prix flambe ou s’agite,{' '}
          <b>{pct0(avoid.m3.loses10)} des cartes</b> perdent plus de 10 % en 3 mois, contre{' '}
          {pct0(all.m3.loses10)} en temps normal.
        </>
      )}
    </p>
  )
}

function Method({ updated }: { updated: string }) {
  return (
    <details className="opp-method">
      <summary>Comment c’est calculé</summary>
      <ul>
        <li>
          <b>Acheter :</b> hausse régulière de 5 à 25 % en 3 mois, toujours en cours, moins de 50 %
          en 6 mois, carte active, et les autres cartes du même Pokémon montent aussi.
        </li>
        <li>
          <b>Éviter :</b> prix qui flambe ou très agité.
        </li>
        <li>
          <b>Vente possible :</b> + 50 % en 3 mois et prix au-dessus de son ancien sommet.
        </li>
        <li>
          <b>Bon prix :</b> tu rentres dans tes frais même si la cote ne bouge plus (
          {pct0(COSTS.saleFee)} de commission et {COSTS.shippingEur} € d’envoi).
        </li>
        <li>
          <b>Limites :</b> le marché a surtout monté pendant le test, une vraie chute n’est donc pas
          testée. La tendance vient des prix américains. Cartes japonaises et séries de moins de 3
          ans : jamais en « Acheter », faute de preuve.
        </li>
      </ul>
      <p>
        Prix du {new Date(`${updated}T12:00:00`).toLocaleDateString('fr-FR')} · TCGplayer
        (historique Rarebox / TCGCSV) et Cardmarket · 20 € minimum · Ce n’est pas un conseil
        financier.
      </p>
    </details>
  )
}

/** Opportunités : quoi acheter, quoi éviter, et où en sont les cartes qu'on possède. */
export function Opportunities({ hunt, onOpenCard, viewControl, ownedCardIds }: Props) {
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
    return rows.filter((r) => test(r.price) && (!setFilter || r.card.set.id === setFilter))
  }, [rows, band, setFilter])

  return (
    <>
      <div className="bubbles-controls">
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
      </div>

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
