import { useMarketQuery } from '../search/market'
import { cardmarketEurFor, type FrPriceLookup } from '../utils/frPrices'
import { effectiveQuery, matchesQuery } from '../search'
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
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'

interface Props {
  hunt: PsaHuntData | null
  frPrices?: FrPriceLookup | null
  onOpenCard: (card: PsaHuntCard) => void
  /** Menu de vue du marché, rangé dans la barre des filtres. */
  viewControl?: ReactNode
}

type Sort = 'demand' | 'gain' | 'expected' | 'recent' | 'raw' | 'psa10' | 'pop10'
type Lang = 'all' | 'en' | 'ja'
type BandId = 'all' | 'low' | 'cheap' | 'mid' | 'high'

const BANDS: Array<{ id: BandId; label: string; min: number; max: number }> = [
  { id: 'all', label: 'Tous', min: 0, max: Infinity },
  { id: 'low', label: '< 20 €', min: 0, max: 20 },
  { id: 'cheap', label: '< 50 €', min: 0, max: 50 },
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

/** Pokémon parmi les plus recherchés par les collectionneurs (noms anglais du catalogue). */
const POPULAR = [
  'Pikachu', 'Charizard', 'Charmander', 'Mewtwo', 'Mew', 'Eevee', 'Umbreon', 'Espeon', 'Sylveon',
  'Vaporeon', 'Jolteon', 'Flareon', 'Leafeon', 'Glaceon', 'Gengar', 'Lugia', 'Ho-Oh', 'Rayquaza',
  'Snorlax', 'Lucario', 'Dragonite', 'Gyarados', 'Magikarp', 'Blastoise', 'Squirtle', 'Venusaur',
  'Bulbasaur', 'Mimikyu', 'Greninja', 'Gardevoir', 'Tyranitar', 'Suicune', 'Celebi', 'Jirachi',
  'Psyduck', 'Jigglypuff', 'Togepi', 'Lapras', 'Ditto', 'Arceus', 'Giratina', 'Darkrai', 'Garchomp',
  'Pichu', 'Raichu', 'Dragapult', 'Ceruledge', 'Iono', 'Lillie', 'Cynthia', 'Misty', 'Erika',
]
const popularRe = new RegExp(`(^|[^a-z])(${POPULAR.map((n) => n.replace(/[-]/g, '\\$&')).join('|')})([^a-z]|$)`, 'i')
const PROMO_SET = /promo|corocoro|battle road|vending|unnumbered|-p\b|premium|special box|campaign/i
const isPromo = (c: PsaHuntCard) => PROMO_SET.test(c.set.name) || /promo/i.test(c.rarity) || /^[a-z]+\d|^\d+\/[a-z]/i.test(c.number)
const POP10: Array<{ id: string; label: string; max: number }> = [
  { id: 'all', label: 'Toutes', max: Infinity },
  { id: '2000', label: '≤ 2 000', max: 2000 },
  { id: '500', label: '≤ 500', max: 500 },
  { id: '150', label: '≤ 150', max: 150 },
]

/**
 * Séries encore imprimées : anglaises Écarlate et Violet / Méga-Évolution, japonaises depuis
 * « Scarlet ex » (le catalogue range les séries japonaises de la plus récente à la plus ancienne).
 */
function currentSetIds(hunt: PsaHuntData): Set<string> {
  const ids = new Set<string>()
  for (const set of hunt.sets) if (set.language === 'en' && /scarlet|mega evolution/i.test(set.series)) ids.add(set.id)
  const ja = hunt.sets.filter((x) => x.language === 'ja' && !PROMO_SET.test(x.name))
  const end = ja.findIndex((x) => /^scarlet ex/i.test(x.name))
  if (end >= 0) for (const x of ja.slice(0, end + 1)) ids.add(x.id)
  return ids
}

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
  const search = useMarketQuery()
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
  const [asc, setAsc] = useState(false)
  const [setFilter, setSetFilter] = useState('')
  // Critères « à la carte » (chasse de cartes à acheter en plusieurs exemplaires et faire grader).
  const [popularOnly, setPopularOnly] = useState(false)
  const [promoOnly, setPromoOnly] = useState(false)
  const [outOfPrint, setOutOfPrint] = useState(false)
  const [holoOnly, setHoloOnly] = useState(false)
  const [pop10, setPop10] = useState('all')
  const applyHunt = () => {
    setPopularOnly(true)
    setPromoOnly(true)
    setOutOfPrint(true)
    setHoloOnly(true)
    setPop10('2000')
    setBand('cheap')
    setLang('ja')
    setSetFilter('')
    setSort('expected')
  }
  const current = useMemo(() => (hunt ? currentSetIds(hunt) : new Set<string>()), [hunt])

  const rows = useMemo(() => {
    if (!hunt) return []
    const priceBand = BANDS.find((x) => x.id === band)!
    const best = new Map<string, PsaHuntCard>()
    const nameText = (card: PsaHuntCard) => `${frenchCardName(card.name)} ${card.name}`
    const typedName = effectiveQuery(search, (q) => hunt.cards.some((card) => matchesQuery(nameText(card), q)))
    for (const card of hunt.cards) {
      // Versions tamponnées : population minuscule, prix gonflé, illustration identique.
      if (isStampedPrinting(card.printing)) continue
      if (card.set.language === 'fr') continue
      if (lang !== 'all' && card.set.language !== lang) continue
      if (setFilter && card.set.id !== setFilter) continue
      if (/reverse/i.test(card.printing)) continue
      if (popularOnly && !popularRe.test(card.name)) continue
      if (typedName && !matchesQuery(nameText(card), typedName)) continue
      const promo = isPromo(card)
      if (promoOnly && !promo) continue
      if (outOfPrint && current.has(card.set.id)) continue
      // Holo : on écarte les communes et peu communes, sauf les promos (presque toutes holo).
      if (holoOnly && !promo && /^(common|uncommon|commune|peu commune)$/i.test(card.rarity)) continue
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
      psa9: number | null
      gain9: number | null
      expected: number
    }> = []

    for (const card of best.values()) {
      // Promos : tirages plus petits, donc moins de cartes notées pour un même intérêt.
      if (card.total < (isPromo(card) ? MIN_GRADED / 2 : MIN_GRADED) || card.psa10 < MIN_TENS) continue
      if (card.psa10 > (POP10.find((x) => x.id === pop10)?.max ?? Infinity)) continue
      // Prix brut européen (Cardmarket) quand il existe et reste plausible, sinon américain.
      const usRaw = card.rawUsd! * USD_TO_EUR
      const cm = cardmarketEurFor(frPrices, card.set.id, card.number)
      const useCm = cm != null && cm >= usRaw * 0.25 && cm <= usRaw * 4
      const raw = useCm ? cm! : usRaw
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
      list.push({ card, raw, psa, multiple, gain, rate, psa9, gain9, expected })
    }

    const recent = (c: PsaHuntCard) => {
      const g = growth?.cards[`${c.cardId}|${c.printing || ''}`]
      return g?.[1] ?? g?.[0] ?? 0
    }
    list.sort((a, b) =>
      sort === 'raw'
        ? b.raw - a.raw
        : sort === 'psa10'
          ? b.psa - a.psa
          : sort === 'pop10'
            ? b.card.psa10 - a.card.psa10
            : sort === 'recent'
        ? recent(b.card) - recent(a.card) || b.card.total - a.card.total
        : sort === 'gain'
          ? b.gain - a.gain || b.card.total - a.card.total
          : sort === 'expected'
            ? b.expected - a.expected || b.gain - a.gain
            : b.card.total - a.card.total || b.gain - a.gain,
    )
    if (asc) list.reverse()
    return list
  }, [hunt, band, lang, sort, setFilter, growth, psa9Prices, safeIn9, frPrices, asc, popularOnly, promoOnly, outOfPrint, holoOnly, pop10, search, current])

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
      <FilterBar
        active={(band !== 'all' ? 1 : 0) + (setFilter ? 1 : 0) + (pop10 !== 'all' ? 1 : 0) + (safeIn9 ? 1 : 0) + (popularOnly ? 1 : 0) + (promoOnly ? 1 : 0) + (holoOnly ? 1 : 0) + (outOfPrint ? 1 : 0)}
        filters={
          <>
            <FilterGroup label="Prix en loose">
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
            </FilterGroup>
            {pref === 'all' || pref === 'fr' ? (
              <label className="bubbles-select">
                Langue
                <FilterSelect
                  value={lang}
                  onChange={(e) => {
                    setLang(e.target.value as Lang)
                    setSetFilter('')
                  }}
                >
                  <option value="all">Anglais + japonais</option>
                  <option value="en">Anglais</option>
                  <option value="ja">Japonais</option>
                </FilterSelect>
              </label>
            ) : null}
            <label className="bubbles-select">
              Série
              <FilterSelect value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
                <option value="">Toutes les séries</option>
                {setOptions.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.label}
                  </option>
                ))}
              </FilterSelect>
            </label>
            <button type="button" className="hunt-preset" onClick={applyHunt} title="Pokémon recherchés, promos japonaises holo plus imprimées, pop PSA 10 ≤ 2 000, brut < 50 €">
              ★ Mes critères de chasse
            </button>
            <label className="bubbles-select">
              Pop PSA 10
              <FilterSelect value={pop10} onChange={(e) => setPop10(e.target.value)}>
                {POP10.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </FilterSelect>
            </label>
            <FilterGroup label="Critères">
              <label className="bubbles-check">
                <input type="checkbox" checked={safeIn9} onChange={(e) => setSafeIn9(e.target.checked)} />
                Rentable même en PSA 9
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={popularOnly} onChange={(e) => setPopularOnly(e.target.checked)} />
                Pokémon très recherchés
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={promoOnly} onChange={(e) => setPromoOnly(e.target.checked)} />
                Promos
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={holoOnly} onChange={(e) => setHoloOnly(e.target.checked)} />
                Holo
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={outOfPrint} onChange={(e) => setOutOfPrint(e.target.checked)} />
                Plus imprimées
              </label>
            </FilterGroup>
          </>
        }
      >
        {viewControl}
        <label className="bubbles-select">
          Trier
          <FilterSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="demand">Envois chez PSA</option>
            <option value="recent">Notations récentes</option>
            <option value="gain">Gain si PSA 10</option>
            <option value="expected">Gain moyen</option>
            <option value="raw">Prix brut</option>
            <option value="psa10">Prix PSA 10</option>
            <option value="pop10">Pop PSA 10</option>
          </FilterSelect>
        </label>
        <button
          type="button"
          className="hunt-order"
          onClick={() => setAsc((v) => !v)}
          title={asc ? 'Ordre croissant (cliquer pour décroissant)' : 'Ordre décroissant (cliquer pour croissant)'}
        >
          {asc ? '↑ Croissant' : '↓ Décroissant'}
        </button>
      </FilterBar>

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
        {shown.map(({ card, raw, psa, gain, rate, psa9, gain9 }) => {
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
