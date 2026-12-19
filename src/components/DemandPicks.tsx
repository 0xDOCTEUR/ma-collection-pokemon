import { useEffect, useMemo, useState } from 'react'
import { useLangPref } from './LangPref'
import { PokemonLink, SeriesLink } from './NavLinks'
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
  onOpenCard: (card: PsaHuntCard) => void
}

type Sort = 'demand' | 'gain'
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
const MIN_SALES = 5
const SHOWN = 90

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

function count(value: number): string {
  return value.toLocaleString('fr-FR')
}

/** Mouvements de prix sur 30 jours, quand le suivi existe. */
function useSales(): Map<string, number> | null {
  const [map, setMap] = useState<Map<string, number> | null>(null)
  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cards?: Array<[string, number, number, number, number, number]> } | null) => {
        if (cancelled || !data?.cards) return
        setMap(new Map(data.cards.map((row) => [row[0], row[5]])))
      })
      .catch(() => {
        /* sans ventes, le filtre de demande PSA reste actif */
      })
    return () => {
      cancelled = true
    }
  }, [])
  return map
}

/**
 * Cartes assez demandées pour qu’un gain de gradation soit pertinent.
 * On classe d’abord par popularité, pas par le plus gros multiplicateur.
 */
export function DemandPicks({ hunt, onOpenCard }: Props) {
  const pref = useLangPref()
  const [lang, setLang] = useState<Lang>(pref === 'en' || pref === 'ja' ? pref : 'all')
  useEffect(() => {
    if (pref === 'en' || pref === 'ja') setLang(pref)
    else if (pref === 'all') setLang('all')
  }, [pref])
  const [band, setBand] = useState<BandId>('all')
  const [sort, setSort] = useState<Sort>('demand')
  const [setFilter, setSetFilter] = useState('')
  const sales = useSales()

  const rows = useMemo(() => {
    if (!hunt) return []
    const priceBand = BANDS.find((x) => x.id === band)!
    const best = new Map<string, PsaHuntCard>()
    for (const card of hunt.cards) {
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
      psa: number
      multiple: number
      gain: number
      rate: number
      sales: number | null
    }> = []

    for (const card of best.values()) {
      if (card.total < MIN_GRADED || card.psa10 < MIN_TENS) continue
      const raw = card.rawUsd! * USD_TO_EUR
      const psa = card.psa10Usd! * USD_TO_EUR
      if (raw < MIN_RAW || raw < priceBand.min || raw >= priceBand.max) continue
      const multiple = psa / raw
      if (multiple < MIN_MULTIPLE || multiple > MAX_MULTIPLE) continue
      const gain = psa - raw - FEE
      if (gain < MIN_GAIN) continue
      const sold = sales?.get(card.cardId) ?? null
      if (sold != null && sold < MIN_SALES) continue
      list.push({
        card,
        raw,
        psa,
        multiple,
        gain,
        rate: card.psa10 / card.total,
        sales: sold,
      })
    }

    list.sort((a, b) =>
      sort === 'gain'
        ? b.gain - a.gain || b.card.total - a.card.total
        : b.card.total - a.card.total || b.gain - a.gain,
    )
    return list
  }, [hunt, band, lang, sort, setFilter, sales])

  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const set of hunt?.sets ?? []) {
      if (set.language === 'fr') continue
      if (lang !== 'all' && set.language !== lang) continue
      if (!seen.has(set.id))
        seen.set(set.id, `${catalogSetName(set)}${set.language === 'ja' ? ' (JP)' : ''}`)
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [hunt, lang])

  const shown = rows.slice(0, SHOWN)

  return (
    <div className="grading-picks">
      <p className="bubbles-sub">
        Cartes <b>assez demandées</b> pour qu’un gain de gradation compte : au moins 200 envois chez
        PSA, prix sans note d’au moins 8 €, et un vrai gain si la carte obtient 10. Les cartes trop
        peu envoyées sont cachées, même si elles ont peu de PSA 10.
      </p>
      <p className="pepites-warn">
        Classées d’abord par popularité. Pas un conseil d’achat. Les prix PSA sont ceux du marché
        américain, convertis en euros.
      </p>

      <div className="bubbles-controls">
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
            <option value="gain">Plus gros gain</option>
          </select>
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

      <div className="pepites-grid">
        {shown.map(({ card, raw, psa, multiple, gain, rate, sales: sold }) => {
          const img = huntImageUrl(card, 'low')
          const risky = rate < 0.2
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
                    onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(card))}
                  />
                ) : null}
                <span className="pepite-rise is-mult">×{multiple.toFixed(1)}</span>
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
                  {card.set.language === 'ja' ? ' · JP' : ''}
                  {card.printing ? ` · ${card.printing}` : ''}
                </small>
                <div className="grading-prices">
                  <span>
                    Loose <b>{money(raw)}</b>
                  </span>
                  <span>
                    PSA 10 <b>{money(psa)}</b>
                  </span>
                </div>
                <div className="pepite-tags">
                  <span>
                    {count(card.total)} envoyées · {count(card.psa10)} en 10
                  </span>
                  <span className="is-gain">+{money(gain)} si 10</span>
                  <span className={risky ? 'is-risky' : undefined}>
                    Taux de 10 : {Math.round(rate * 100)} %
                  </span>
                  {sold != null ? <span>{count(sold)} ventes / 30 j</span> : null}
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <p className="bubbles-sub pepites-foot">
        Gain = PSA 10 − loose − 25 € de frais, si la carte obtient bien 10. Une carte sans chiffre de
        ventes reste affichée si elle est assez envoyée chez PSA.
      </p>
    </div>
  )
}
