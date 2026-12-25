import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { cardmarketEurFor, type FrPriceLookup } from '../utils/frPrices'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  onCardImageError,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'

/** [cardId, prix €, force du signal, potentiel 0-2, raisons] */
type Row = [string, number, number, number, string[]]
interface OppFile {
  updated: string
  source: string
  buy: Row[]
  sell: Row[]
}

type Side = 'buy' | 'sell'
type Band = 'all' | 'low' | 'mid' | 'high'
const BANDS: Array<{ id: Band; label: string; test: (eur: number) => boolean }> = [
  { id: 'all', label: 'Tous les prix', test: () => true },
  { id: 'low', label: '< 20 €', test: (e) => e < 20 },
  { id: 'mid', label: '20 – 100 €', test: (e) => e >= 20 && e <= 100 },
  { id: 'high', label: '> 100 €', test: (e) => e > 100 },
]

const POT_LABEL = ['Potentiel faible', 'Potentiel moyen', 'Bon potentiel']

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  viewControl: ReactNode
  /** Identifiants des cartes possédées : en tête de la liste « À vendre ». */
  ownedCardIds?: Set<string>
  /** Prix Cardmarket : affiché à la place du prix américain quand il existe (comme la fiche). */
  frPrices?: FrPriceLookup | null
}

/**
 * Opportunités : cartes en zone d'achat ou de vente selon les mêmes indicateurs que
 * l'onglet « Investir » de la fiche. Calculées chaque nuit, fiabilité bonne uniquement.
 */
export function Opportunities({
  hunt,
  onOpenCard,
  viewControl,
  ownedCardIds,
  frPrices = null,
}: Props) {
  const [file, setFile] = useState<OppFile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [side, setSide] = useState<Side>('buy')
  const [band, setBand] = useState<Band>('all')
  const [setFilter, setSetFilter] = useState('')
  const lang = useLangPref()

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/opportunities.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error('missing')
        return res.json() as Promise<OppFile>
      })
      .then((data) => {
        if (!cancelled) setFile(data)
      })
      .catch(() => {
        if (!cancelled) setError('Les opportunités ne sont pas encore calculées.')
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

  const rows = useMemo(() => {
    const list = (side === 'buy' ? file?.buy : file?.sell) ?? []
    return list
      .map(([cardId, usEur, strength, pot, reasons]) => {
        const card = cardById.get(cardId)
        const cm = card ? cardmarketEurFor(frPrices, card.set.id, card.number) : null
        return {
          card,
          eur: cm && cm > 0 ? cm : usEur,
          fromCardmarket: Boolean(cm && cm > 0),
          strength,
          pot,
          reasons,
          owned: Boolean(ownedCardIds?.has(cardId)),
        }
      })
      .filter((r): r is typeof r & { card: PsaHuntCard } => Boolean(r.card))
      .filter((r) => matchesLangPref(lang, r.card.set, (id) => Boolean(FRENCH_SETS[id])))
  }, [file, side, cardById, lang, ownedCardIds, frPrices])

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
    const out = rows
      .filter((r) => test(r.eur))
      .filter((r) => !setFilter || r.card.set.id === setFilter)
    // À vendre : tes cartes d'abord (l'ordre du calcul reste ensuite).
    if (side === 'sell') out.sort((a, b) => Number(b.owned) - Number(a.owned))
    return out
  }, [rows, band, setFilter, side])

  return (
    <>
      <div className="bubbles-controls">
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Acheter ou vendre">
          <button
            type="button"
            className={side === 'buy' ? 'is-on' : undefined}
            onClick={() => setSide('buy')}
          >
            À acheter
          </button>
          <button
            type="button"
            className={side === 'sell' ? 'is-on' : undefined}
            onClick={() => setSide('sell')}
          >
            À vendre
          </button>
        </div>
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
      </div>

      {error ? <p className="state-msg">{error}</p> : null}
      {!file && !error ? <p className="state-msg">Chargement…</p> : null}
      {file && hunt && items.length === 0 ? (
        <p className="state-msg">Aucune opportunité solide dans cette sélection aujourd’hui.</p>
      ) : null}

      <div className="pepites-grid">
        {items.map(({ card, eur, pot, reasons, owned, fromCardmarket }) => {
          const img = huntImageUrl(card, 'low')
          return (
            <button
              key={card.cardId}
              type="button"
              className="pepite opp-card"
              onClick={() => onOpenCard(card)}
            >
              <div className="pepite-img">
                {img ? (
                  <img
                    src={img}
                    alt=""
                    loading="lazy"
                    onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(card))}
                  />
                ) : null}
                <span className={side === 'buy' ? 'opp-badge is-buy' : 'opp-badge is-sell'}>
                  {side === 'buy' ? 'Acheter' : owned ? 'Vendre · à toi' : 'Vendre'}
                </span>
              </div>
              <div className="pepite-body">
                <strong>
                  {frenchCardName(card.name)} <em>#{card.number}</em>
                </strong>
                <small>{catalogSetName(card.set)}</small>
                <div className="pepite-price">
                  <b title={fromCardmarket ? 'Cardmarket' : 'Prix américain converti'}>
                    {money(eur)}
                  </b>
                  <span>
                    {fromCardmarket ? '' : 'prix US · '}
                    {POT_LABEL[pot] ?? ''}
                  </span>
                </div>
                <ul className="opp-reasons">
                  {reasons.map((r) => (
                    <li key={r}>{r}</li>
                  ))}
                </ul>
              </div>
            </button>
          )
        })}
      </div>

      {file ? (
        <p className="bubbles-sub pepites-foot">
          Calcul du {new Date(`${file.updated}T12:00:00`).toLocaleDateString('fr-FR')} · mêmes
          indicateurs que l’onglet Investir · fiabilité bonne, assez de ventes, 20 € minimum, 6 mois
          d’historique ·{` ${file.source}`}, converti en euros. Ce n’est pas un conseil financier.
        </p>
      ) : null}
    </>
  )
}
