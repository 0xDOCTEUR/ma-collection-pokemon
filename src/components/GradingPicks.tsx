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

type Sort = 'multiple' | 'gain' | 'rate'
type Lang = 'all' | 'en' | 'ja'

const MULTIPLES = [2, 3, 4] as const
const BANDS = [
  { id: 'all', label: 'Tous', min: 0, max: Infinity },
  { id: 'low', label: '< 20 €', min: 0, max: 20 },
  { id: 'mid', label: '20 – 100 €', min: 20, max: 100 },
  { id: 'high', label: '> 100 €', min: 100, max: Infinity },
] as const
type BandId = (typeof BANDS)[number]['id']

/** En dessous, le taux de 10 n'est pas fiable. */
const MIN_GRADED = 20
const MIN_TENS = 5
const MAX_MULTIPLE = 25

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

function readFee(text: string): number {
  const n = Number(text.replace(',', '.'))
  return Number.isFinite(n) && n >= 0 ? n : 25
}

/**
 * Cartes à acheter en loose pour les faire grader : la PSA 10 vaut plusieurs
 * fois le prix de la carte brute, une fois les frais de gradation payés.
 */
export function GradingPicks({ hunt, onOpenCard }: Props) {
  const [minMultiple, setMinMultiple] = useState<number>(3)
  const [band, setBand] = useState<BandId>('all')
  const pref = useLangPref()
  const [lang, setLang] = useState<Lang>(pref === 'en' || pref === 'ja' ? pref : 'all')
  // Suit la langue choisie dans la barre (pas de cotes PSA françaises ici).
  useEffect(() => {
    if (pref === 'en' || pref === 'ja') setLang(pref)
    else if (pref === 'all') setLang('all')
  }, [pref])
  const [sort, setSort] = useState<Sort>('multiple')
  const [feeText, setFeeText] = useState('25')
  const [setFilter, setSetFilter] = useState('')
  const fee = readFee(feeText)

  const rows = useMemo(() => {
    if (!hunt) return []
    const b = BANDS.find((x) => x.id === band)!
    const seen = new Set<string>()
    const list: Array<{
      card: PsaHuntCard
      raw: number
      psa: number
      multiple: number
      gain: number
      rate: number
    }> = []
    for (const card of hunt.cards) {
      if (card.set.language === 'fr') continue
      if (lang !== 'all' && card.set.language !== lang) continue
      if (setFilter && card.set.id !== setFilter) continue
      if (/reverse/i.test(card.printing)) continue
      if (card.rawUsd == null || card.psa10Usd == null) continue
      if (card.total < MIN_GRADED) continue
      if (seen.has(card.cardId)) continue
      seen.add(card.cardId)
      const raw = card.rawUsd * USD_TO_EUR
      const psa = card.psa10Usd * USD_TO_EUR
      if (raw < 3 || raw < b.min || raw >= b.max) continue
      const multiple = psa / raw
      if (multiple < minMultiple) continue
      // Au-delà de ×25, ou avec moins de 5 notes 10, les deux prix ne parlent
      // presque toujours pas de la même version (1re édition, variante…).
      if (multiple > MAX_MULTIPLE || card.psa10 < MIN_TENS) continue
      const gain = psa - raw - fee
      if (gain <= 0) continue
      list.push({ card, raw, psa, multiple, gain, rate: card.psa10 / card.total })
    }
    list.sort((x, y) =>
      sort === 'gain'
        ? y.gain - x.gain
        : sort === 'rate'
          ? y.rate - x.rate
          : y.multiple - x.multiple,
    )
    return list
  }, [hunt, band, lang, sort, minMultiple, fee, setFilter])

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

  const shown = rows.slice(0, 90)

  return (
    <div className="grading-picks">
      <p className="bubbles-sub">
        La PSA 10 vaut au moins {minMultiple} fois le prix en loose, et il reste un gain une fois
        payés les frais de gradation. Le <b>taux de 10</b> dit combien de cartes envoyées chez PSA
        ont vraiment eu 10 : plus il est bas, plus c’est risqué.
      </p>

      <div className="bubbles-controls">
        <div className="bubbles-seg" role="group" aria-label="Multiplicateur minimum">
          {MULTIPLES.map((m) => (
            <button
              key={m}
              type="button"
              className={minMultiple === m ? 'is-on' : undefined}
              onClick={() => setMinMultiple(m)}
            >
              ×{m} et plus
            </button>
          ))}
        </div>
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
            <option value="multiple">Plus gros multiplicateur</option>
            <option value="gain">Plus gros gain</option>
            <option value="rate">Meilleur taux de 10</option>
          </select>
        </label>
        <label className="bubbles-select grading-fee">
          Frais PSA
          <input
            inputMode="decimal"
            value={feeText}
            onChange={(e) => setFeeText(e.target.value)}
            aria-label="Frais de gradation en euros"
          />
          €
        </label>
      </div>

      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && rows.length === 0 ? (
        <p className="state-msg">Aucune carte avec ces réglages.</p>
      ) : null}
      {hunt && rows.length > 0 ? (
        <p className="bubbles-sub">
          {rows.length.toLocaleString('fr-FR')} cartes
          {rows.length > shown.length ? ` · les ${shown.length} premières affichées` : ''}
        </p>
      ) : null}

      <div className="pepites-grid">
        {shown.map(({ card, raw, psa, multiple, gain, rate }) => {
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
                  <span className="is-gain">+{money(gain)} si 10</span>
                  <span className={risky ? 'is-risky' : undefined}>
                    Taux de 10 : {Math.round(rate * 100)} %
                  </span>
                </div>
              </div>
            </button>
          )
        })}
      </div>

      <p className="bubbles-sub pepites-foot">
        Prix CardPrice (marché américain), convertis en euros. Gain = PSA 10 − loose − frais, si la
        carte obtient bien 10. Pas un conseil d’achat.
      </p>
    </div>
  )
}
