import { cardmarketEurFor, type FrPriceLookup } from '../utils/frPrices'
import { isStampedPrinting } from '../utils/psaHunt'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLangPref } from './LangPref'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
  onCardImageError,
  huntImageUrl,
  USD_TO_EUR,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'

interface Props {
  hunt: PsaHuntData | null
  frPrices?: FrPriceLookup | null
  onOpenCard: (card: PsaHuntCard) => void
  /** Menu de vue du marché, rangé dans la barre des filtres. */
  viewControl?: ReactNode
}

type Sort = 'demand' | 'gain' | 'expected' | 'recent'
type Lang = 'all' | 'en' | 'ja'
type BandId = 'all' | 'low' | 'mid' | 'high'

const BANDS: Array<{ id: BandId; label: string; min: number; max: number }> = [
  { id: 'all', label: 'Tous', min: 0, max: Infinity },
  { id: 'low', label: '< 20 €', min: 0, max: 20 },
  { id: 'mid', label: '20 – 100 €', min: 20, max: 100 },
  { id: 'high', label: '> 100 €', min: 100, max: Infinity },
]

/** En dessous, une faible pop PSA 10 vient trop souvent d’un manque d’intérêt. */
const MIN_GRADED = 200
const MIN_TENS = 10
const MIN_RAW = 8
const MIN_MULTIPLE = 3
const MAX_MULTIPLE = 15
const MIN_GAIN = 20
const FEE = 25
const SHOWN = 90

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

/**
 * Cartes assez demandées pour qu’un gain de gradation soit pertinent.
 * On classe d’abord par popularité, pas par le plus gros multiplicateur.
 */
/** Nouvelles cartes notées PSA sur 7 et 30 jours (historique quotidien du site). */
function usePopGrowth(): {
  since: string
  days: number
  cards: Record<string, [number | null, number | null]>
} | null {
  const [data, setData] = useState<{
    since: string
    days: number
    cards: Record<string, [number | null, number | null]>
  } | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/pop-growth.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.cards) setData(json)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return data
}

/** Prix PSA 9 / PSA 8 (USD) des cartes candidates, relevés chaque jour. */
function usePsa9(): Record<string, [number | null, number | null]> | null {
  const [data, setData] = useState<Record<string, [number | null, number | null]> | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/psa9.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!cancelled && json?.cards) setData(json.cards)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])
  return data
}

export function DemandPicks({ hunt, frPrices = null, onOpenCard, viewControl }: Props) {
  const growth = usePopGrowth()
  const psa9Prices = usePsa9()
  const [safeIn9, setSafeIn9] = useState(false)
  const pref = useLangPref()
  const [lang, setLang] = useState<Lang>(pref === 'en' || pref === 'ja' ? pref : 'all')
  useEffect(() => {
    if (pref === 'en' || pref === 'ja') setLang(pref)
    else if (pref === 'all') setLang('all')
  }, [pref])
  const [band, setBand] = useState<BandId>('all')
  const [sort, setSort] = useState<Sort>('demand')
  const [setFilter, setSetFilter] = useState('')

  const rows = useMemo(() => {
    if (!hunt) return []
    const priceBand = BANDS.find((x) => x.id === band)!
    const best = new Map<string, PsaHuntCard>()
    for (const card of hunt.cards) {
      // Versions tamponnées : population minuscule, prix gonflé, illustration identique.
      if (isStampedPrinting(card.printing)) continue
      if (card.set.language === 'fr') continue
      if (lang !== 'all' && card.set.language !== lang) continue
      if (setFilter && card.set.id !== setFilter) continue
      if (/reverse/i.test(card.printing)) continue
      if (card.rawUsd == null || card.psa10Usd == null) continue
      const prev = best.get(card.cardId)
      if (!prev || card.total > prev.total) best.set(card.cardId, card)
    }

    const list: Array<{
      card: PsaHuntCard
      raw: number
      /** Le prix brut vient de Cardmarket (Europe) ou, à défaut, du marché américain. */
      rawFromUs: boolean
      psa: number
      multiple: number
      gain: number
      rate: number
      psa9: number | null
      gain9: number | null
      expected: number
    }> = []

    for (const card of best.values()) {
      if (card.total < MIN_GRADED || card.psa10 < MIN_TENS) continue
      // Prix brut européen (Cardmarket) quand il existe et reste plausible, sinon américain.
      const usRaw = card.rawUsd! * USD_TO_EUR
      const cm = cardmarketEurFor(frPrices, card.set.id, card.number)
      const useCm = cm != null && cm >= usRaw * 0.25 && cm <= usRaw * 4
      const raw = useCm ? cm! : usRaw
      const rawFromUs = !useCm
      const psa = card.psa10Usd! * USD_TO_EUR
      if (raw < MIN_RAW || raw < priceBand.min || raw >= priceBand.max) continue
      const multiple = psa / raw
      if (multiple < MIN_MULTIPLE || multiple > MAX_MULTIPLE) continue
      const gain = psa - raw - FEE
      if (gain < MIN_GAIN) continue
      const rate = card.psa10 / card.total
      const usd9 = psa9Prices?.[card.cardId]?.[0] ?? null
      // Prix PSA 9 douteux (égal ou presque au PSA 10, ou très sous le brut) : on l'écarte.
      const psa9Raw = usd9 != null ? usd9 * USD_TO_EUR : null
      const psa9 = psa9Raw != null && psa9Raw < psa * 0.9 && psa9Raw >= raw * 0.5 ? psa9Raw : null
      const gain9 = psa9 != null ? psa9 - raw - FEE : null
      if (safeIn9 && (gain9 == null || gain9 < 0)) continue
      // Gain moyen : 10 selon le taux de PSA 10 de la carte, sinon 9 (ou rien si pas de prix PSA 9).
      const expected = rate * gain + (1 - rate) * (gain9 ?? -FEE)
      list.push({ card, raw, rawFromUs, psa, multiple, gain, rate, psa9, gain9, expected })
    }

    const recent = (c: PsaHuntCard) => {
      const g = growth?.cards[`${c.cardId}|${c.printing || ''}`]
      return g?.[1] ?? g?.[0] ?? 0
    }
    list.sort((a, b) =>
      sort === 'recent'
        ? recent(b.card) - recent(a.card) || b.card.total - a.card.total
        : sort === 'gain'
          ? b.gain - a.gain || b.card.total - a.card.total
          : sort === 'expected'
            ? b.expected - a.expected || b.gain - a.gain
            : b.card.total - a.card.total || b.gain - a.gain,
    )
    return list
  }, [hunt, band, lang, sort, setFilter, growth, psa9Prices, safeIn9, frPrices])

  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const set of hunt?.sets ?? []) {
      if (set.language === 'fr') continue
      if (lang !== 'all' && set.language !== lang) continue
      if (!seen.has(set.id)) seen.set(set.id, catalogSetName(set))
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [hunt, lang])

  const shown = rows.slice(0, SHOWN)

  return (
    <div className="grading-picks">
      <p className="bubbles-sub">
        Cartes assez demandées (200 notées au moins, 8 € minimum) avec un vrai gain en PSA 10. Prix
        PSA du marché américain, en euros, 25 € de frais déduits. Pas un conseil d’achat.
      </p>

      <div className="bubbles-controls">
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Prix en loose">
          {BANDS.map((x) => (
            <button
              key={x.id}
              type="button"
              className={band === x.id ? 'is-on' : undefined}
              onClick={() => setBand(x.id)}
            >
              {x.label}
            </button>
          ))}
        </div>
        {pref === 'all' || pref === 'fr' ? (
          <label className="bubbles-select">
            Langue
            <select
              value={lang}
              onChange={(e) => {
                setLang(e.target.value as Lang)
                setSetFilter('')
              }}
            >
              <option value="all">Anglais + japonais</option>
              <option value="en">Anglais</option>
              <option value="ja">Japonais</option>
            </select>
          </label>
        ) : null}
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
            <option value="demand">Plus envoyées chez PSA</option>
            <option value="recent">Plus notées récemment</option>
            <option value="gain">Plus gros gain (si PSA 10)</option>
            <option value="expected">Meilleur gain moyen</option>
          </select>
        </label>
        <label className="bubbles-check">
          <input type="checkbox" checked={safeIn9} onChange={(e) => setSafeIn9(e.target.checked)} />
          Rentable même en PSA 9
        </label>
      </div>

      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && rows.length === 0 ? (
        <p className="state-msg">Aucune carte assez demandée avec ces réglages.</p>
      ) : null}
      {hunt && rows.length > 0 ? (
        <p className="bubbles-sub">
          {rows.length.toLocaleString('fr-FR')} cartes
          {rows.length > shown.length ? ` · les ${shown.length} premières affichées` : ''}
        </p>
      ) : null}

      {/* Une ligne par carte : prix et gains alignés en colonnes, comme un tableau. */}
      <div className="grade-list" role="list">
        <div className="grade-row grade-head" aria-hidden="true">
          <span />
          <span>Carte</span>
          <span>Brut</span>
          <span>PSA 9</span>
          <span>PSA 10</span>
          <span>Gain si 9</span>
          <span>Gain si 10</span>
        </div>
        {shown.map(({ card, raw, rawFromUs, psa, gain, rate, psa9, gain9 }) => {
          const img = huntImageUrl(card, 'low')
          const risky = rate < 0.2
          return (
            <div
              key={card.cardId}
              role="listitem"
              className="grade-row"
              onClick={() => onOpenCard(card)}
            >
              <span className="grade-thumb">
                {img ? (
                  <img
                    src={img}
                    alt=""
                    loading="lazy"
                    onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(card))}
                  />
                ) : null}
              </span>
              <span className="grade-name">
                <strong>
                  {frenchCardName(card.name)} <em>#{card.number}</em>
                </strong>
                <small>
                  {card.set.language === 'ja' ? <span className="grade-lang">JP</span> : null}
                  {catalogSetName(card.set)}
                  {risky ? (
                    <span className="grade-lang is-risky" title="Peu de cartes obtiennent 10">
                      10 rare
                    </span>
                  ) : null}
                </small>
              </span>
              <span className="grade-num" data-label="Brut">
                {money(raw)}
                {rawFromUs ? (
                  <small
                    className="grade-src"
                    title="Prix du marché américain (pas de cote Cardmarket)"
                  >
                    {' '}
                    US
                  </small>
                ) : null}
              </span>
              <span className="grade-num" data-label="PSA 9">
                {psa9 != null ? money(psa9) : '—'}
              </span>
              <span className="grade-num" data-label="PSA 10">
                {money(psa)}
              </span>
              <span
                className={`grade-num grade-gain ${gain9 == null ? '' : gain9 >= 0 ? 'is-up' : 'is-down'}`}
                data-label="Si 9"
              >
                {gain9 == null ? '—' : `${gain9 >= 0 ? '+' : ''}${money(gain9)}`}
              </span>
              <span className="grade-num grade-gain is-up" data-label="Si 10">
                +{money(gain)}
              </span>
            </div>
          )
        })}
      </div>

      <p className="bubbles-sub pepites-foot">
        Gain moyen : la carte obtient 10 selon son taux de PSA 10, sinon 9.
      </p>
    </div>
  )
}
