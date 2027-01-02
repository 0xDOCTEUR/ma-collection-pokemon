import { filterCards } from '../search'
import { marketText, useMarketQuery } from '../search/market'
import { useMemo, useState, type ReactNode } from 'react'
import { cardmarketEurFor, type FrPriceLookup } from '../utils/frPrices'
import { frenchCardName } from '../utils/generations'
import { packsPerRarity, STAR_POKEMON } from '../utils/investSignal'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  isStampedPrinting,
  onCardImageError,
  USD_TO_EUR,
  type PsaHuntCard,
  type PsaHuntData,
  type PsaHuntSet,
} from '../utils/psaHunt'
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'

/**
 * Chasse aux pépites : chaque carte reçoit un score selon les critères de Doc —
 * époque (avant Épée et Bouclier, bien moins imprimée), rareté, rareté en booster,
 * promos et tirages limités, rareté des PSA 10, et langue.
 */

interface Props {
  hunt: PsaHuntData | null
  frPrices?: FrPriceLookup | null
  onOpenCard: (card: PsaHuntCard) => void
  viewControl?: ReactNode
}

const MODERN_SERIES = /sword|shield|scarlet|violet|mega evolution/i
// Séries « Other » anglaises de l'ère moderne (2020 et après).
const MODERN_OTHER = /celebration|pokemon go|crown zenith|shining fates|champion'?s path|hidden fates|151|paldea|prismatic|surging|journey|destined|black bolt|white flare|ascended|trick or trade 202|mcdonald'?s.*20(2[0-9])/i
// Japonaises : le catalogue les range de la plus récente à la plus ancienne ; l'ère Épée et
// Bouclier commence à « Sword (Japanese) ». Les promos et cartes anciennes en tête de liste
// (distributeurs, CoroCoro, Battle Road…) sont des tirages anciens.
const JP_OLD_SPECIAL = /vending|corocoro|battle road|unnumbered|how i became|pcg-p|adv-p|dp-p|dpt-p|bw-p|xy promos|sun & moon promos|^p promo|^t promo|legends promos|ppp/i

/** Promos de coffrets, tirages limités, films, concours et trophées. */
const LIMITED = /promo|trophy|tournament|championship|world|prize|contest|illustration contest|movie|film|anniversary|premium|special box|collection box|campaign|gym challenge|league|winner|staff|pre-?release|jumbo|munch|van gogh|corocoro|battle road|vending|lottery|exclusive/i
const TROPHY = /trophy|tournament|championship|winner|prize|contest|staff|lottery|world/i

const RARITY_SCORE: Array<[RegExp, number, string]> = [
  [/gold star|rare holo star|star\b/i, 10, 'Étoile (Star)'],
  [/special (art|illustration)|character super|super rare holo|shiny secret/i, 8, 'Illustration spéciale'],
  [/secret|rainbow|hyper|gold|crystal|shining|prism|amazing/i, 7, 'Secrète / Hyper rare'],
  [/art rare|illustration rare|character rare|trainer gallery|ultra|super rare|full art|legend|triple rare/i, 6, 'Ultra / Illustration rare'],
  [/rare holo (ex|gx|v|vmax|vstar|lv\.?x|prime|break)|double rare|rare (prime|break|ace)|ace spec/i, 5, 'Rare EX / GX / V'],
  [/holo rare|rare holo|promo/i, 3, 'Holo'],
  [/^rare$/i, 2, 'Rare'],
  [/uncommon/i, 1, 'Peu commune'],
  [/common/i, 0, 'Commune'],
]
function rarityScore(r: string): [number, string] {
  for (const [re, s, label] of RARITY_SCORE) if (re.test(r)) return [s, label]
  return [2, r || 'Inconnue']
}

function preSwsh(set: PsaHuntSet, jpOrder: Map<string, number>, jpSwordIdx: number): boolean {
  if (set.language === 'ja') {
    if (JP_OLD_SPECIAL.test(set.name)) return true
    const i = jpOrder.get(set.id) ?? -1
    return jpSwordIdx >= 0 && i > jpSwordIdx
  }
  if (MODERN_SERIES.test(set.series)) return false
  if (set.series === 'Other' && MODERN_OTHER.test(set.name)) return false
  return true
}

type Lang = 'all' | 'en' | 'ja'
type Sort = 'score' | 'price' | 'pop10' | 'multiple' | 'gain'
/** Acheter brute pour la faire grader, ou acheter déjà gradée (PSA 10). */
type Goal = 'all' | 'grade' | 'graded'
const FEE = 25
const POP10 = [
  { id: 'all', label: 'Toutes', max: Infinity },
  { id: '2000', label: '≤ 2 000', max: 2000 },
  { id: '500', label: '≤ 500', max: 500 },
  { id: '100', label: '≤ 100', max: 100 },
]
const BUDGET = [
  { id: 'all', label: 'Tous les prix', max: Infinity },
  { id: '20', label: '< 20 €', max: 20 },
  { id: '50', label: '< 50 €', max: 50 },
  { id: '150', label: '< 150 €', max: 150 },
  { id: '500', label: '< 500 €', max: 500 },
]

function money(v: number): string {
  return v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: v < 100 ? 2 : 0 })
}

export function PepiteHunt({ hunt, frPrices = null, onOpenCard, viewControl }: Props) {
  const search = useMarketQuery()
  const [lang, setLang] = useState<Lang>('all')
  const [goal, setGoal] = useState<Goal>('all')
  const [oldOnly, setOldOnly] = useState(true)
  const [limitedOnly, setLimitedOnly] = useState(false)
  const [starOnly, setStarOnly] = useState(true)
  const [minRarity, setMinRarity] = useState(3)
  const [pop10, setPop10] = useState('2000')
  const [budget, setBudget] = useState('150')
  const [sort, setSort] = useState<Sort>('score')
  const [asc, setAsc] = useState(false)

  const base = useMemo(() => {
    if (!hunt) return []
    const ja = hunt.sets.filter((s) => s.language === 'ja')
    const jpOrder = new Map(ja.map((s, i) => [s.id, i]))
    const jpSwordIdx = ja.findIndex((s) => /^sword \(japanese\)/i.test(s.name))
    // Nombre de cartes de même rareté par série, pour la rareté en booster.
    const sameRarity = new Map<string, number>()
    for (const c of hunt.cards) {
      const k = `${c.set.id}|${c.rarity}`
      sameRarity.set(k, (sameRarity.get(k) ?? 0) + 1)
    }
    const best = new Map<string, PsaHuntCard>()
    for (const c of hunt.cards) {
      if (c.set.language === 'fr' || isStampedPrinting(c.printing) || /reverse/i.test(c.printing)) continue
      if (c.rawUsd == null) continue
      const prev = best.get(c.cardId)
      if (!prev || c.total > prev.total) best.set(c.cardId, c)
    }
    return [...best.values()].map((card) => {
      const usRaw = card.rawUsd! * USD_TO_EUR
      const cm = cardmarketEurFor(frPrices, card.set.id, card.number)
      const raw = cm != null && cm >= usRaw * 0.25 && cm <= usRaw * 4 ? cm : usRaw
      const psa = card.psa10Usd != null ? card.psa10Usd * USD_TO_EUR : null
      const old = preSwsh(card.set, jpOrder, jpSwordIdx)
      const limited = LIMITED.test(card.set.name) || LIMITED.test(card.printing) || /promo/i.test(card.rarity)
      const trophy = TROPHY.test(card.set.name) || TROPHY.test(card.printing)
      const star = STAR_POKEMON.test(card.name)
      const [rScore, rLabel] = rarityScore(card.rarity || (limited ? 'Promo' : ''))
      const per = packsPerRarity(card.rarity, card.set.id)
      const packs = per ? Math.round(per * (sameRarity.get(`${card.set.id}|${card.rarity}`) ?? 1)) : null
      const rate = card.total >= 30 ? card.psa10 / card.total : null
      const reasons: string[] = []
      let score = rScore
      if (rScore >= 6) reasons.push(rLabel)
      if (old) { score += 3; reasons.push('Avant Épée et Bouclier') }
      if (trophy) { score += 5; reasons.push('Trophée / concours') }
      else if (limited) { score += 3; reasons.push('Promo / tirage limité') }
      if (star) { score += 3; reasons.push('Pokémon culte') }
      if (card.total >= 50) {
        if (card.psa10 < 100) { score += 3; reasons.push(`${card.psa10} PSA 10 seulement`) }
        else if (card.psa10 < 500) { score += 2; reasons.push(`${card.psa10} PSA 10`) }
        else if (card.psa10 < 2000) score += 1
        else if (card.psa10 > 10000) score -= 2
      }
      if (packs != null) {
        if (packs >= 1000) { score += 2; reasons.push(`1 booster sur ~${packs.toLocaleString('fr-FR')}`) }
        else if (packs >= 200) score += 1
      }
      if (card.set.language === 'ja') reasons.push('Japonaise')
      // Gain si la carte sort en PSA 10 (frais de gradation compris), et gain moyen selon le taux de 10.
      const gain10 = psa != null ? psa - raw - FEE : null
      const expected = gain10 != null && rate != null ? rate * gain10 - (1 - rate) * FEE : null
      return { card, raw, psa, gain10, expected, old, limited, trophy, star, rScore, rLabel, packs, rate, score, reasons }
    })
  }, [hunt, frPrices])

  const rows = useMemo(() => {
    const maxPop = POP10.find((x) => x.id === pop10)!.max
    const maxRaw = BUDGET.find((x) => x.id === budget)!.max
    const list = base.filter(
      (r) =>
        (goal !== 'grade' ||
          (r.psa != null && r.psa >= r.raw * 3 && (r.gain10 ?? 0) >= 20 && r.rate != null && r.rate >= 0.4)) &&
        (goal !== 'graded' || (r.psa != null && r.psa < maxRaw)) &&
        (lang === 'all' || r.card.set.language === lang) &&
        (!oldOnly || r.old) &&
        (!limitedOnly || r.limited) &&
        (!starOnly || r.star) &&
        r.rScore >= minRarity &&
        r.card.psa10 <= maxPop &&
        r.raw >= 2 &&
        (goal === 'graded' || r.raw < maxRaw),
    )
    const key = (r: (typeof list)[number]) =>
      sort === 'gain' ? r.expected ?? -Infinity : sort === 'price' ? (goal === 'graded' ? r.psa ?? 0 : r.raw) : sort === 'pop10' ? r.card.psa10 : sort === 'multiple' ? (r.psa ?? 0) / r.raw : r.score
    list.sort((a, b) => key(b) - key(a) || b.card.total - a.card.total)
    if (asc) list.reverse()
    return filterCards(list, search, { text: (r) => marketText(r.card) })
  }, [base, goal, lang, oldOnly, limitedOnly, starOnly, minRarity, pop10, budget, sort, asc, search])
  const shown = rows.slice(0, 120)

  return (
    <div className="grading-picks pepite-hunt">
      <FilterBar
        active={(lang !== 'all' ? 1 : 0) + (minRarity !== 3 ? 1 : 0) + (pop10 !== '2000' ? 1 : 0) + (budget !== '150' ? 1 : 0) + (oldOnly ? 1 : 0) + (limitedOnly ? 1 : 0) + (starOnly ? 1 : 0)}
        filters={
          <>
            <label className="bubbles-select">
              Langue
              <FilterSelect value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
                <option value="all">Anglais + japonais</option>
                <option value="en">Anglais</option>
                <option value="ja">Japonais</option>
              </FilterSelect>
            </label>
            <label className="bubbles-select">
              Rareté minimum
              <FilterSelect value={String(minRarity)} onChange={(e) => setMinRarity(Number(e.target.value))}>
                <option value="0">Toutes</option>
                <option value="3">Holo et plus</option>
                <option value="5">EX / GX / V et plus</option>
                <option value="6">Ultra / illustration rare et plus</option>
                <option value="7">Secrète / hyper rare et plus</option>
                <option value="8">Illustration spéciale, Étoile</option>
              </FilterSelect>
            </label>
            <label className="bubbles-select">
              Pop PSA 10
              <FilterSelect value={pop10} onChange={(e) => setPop10(e.target.value)}>
                {POP10.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </FilterSelect>
            </label>
            <label className="bubbles-select">
              {goal === 'graded' ? 'Prix PSA 10' : 'Prix brut'}
              <FilterSelect value={budget} onChange={(e) => setBudget(e.target.value)}>
                {BUDGET.map((x) => (
                  <option key={x.id} value={x.id}>{x.label}</option>
                ))}
              </FilterSelect>
            </label>
            <FilterGroup label="Critères">
              <label className="bubbles-check">
                <input type="checkbox" checked={oldOnly} onChange={(e) => setOldOnly(e.target.checked)} />
                Avant Épée et Bouclier
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={limitedOnly} onChange={(e) => setLimitedOnly(e.target.checked)} />
                Promos, tirages limités, trophées
              </label>
              <label className="bubbles-check">
                <input type="checkbox" checked={starOnly} onChange={(e) => setStarOnly(e.target.checked)} />
                Pokémon cultes
              </label>
            </FilterGroup>
          </>
        }
      >
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Objectif">
          {([
            ['all', 'Toutes'],
            ['grade', 'Brute à faire grader'],
            ['graded', 'Déjà gradée PSA 10'],
          ] as Array<[Goal, string]>).map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={goal === id ? 'is-on' : undefined}
              onClick={() => {
                setGoal(id)
                if (id === 'grade') setSort('gain')
                if (id === 'graded' && sort === 'gain') setSort('score')
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <label className="bubbles-select">
          Trier
          <FilterSelect value={sort} onChange={(e) => setSort(e.target.value as Sort)}>
            <option value="score">Score pépite</option>
            <option value="price">Prix brut</option>
            <option value="pop10">Pop PSA 10</option>
            <option value="multiple">PSA 10 ÷ brut</option>
            <option value="gain">Gain moyen à la gradation</option>
          </FilterSelect>
        </label>
        <button type="button" className="hunt-order" onClick={() => setAsc((v) => !v)}>
          {asc ? '↑ Croissant' : '↓ Décroissant'}
        </button>
      </FilterBar>

      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && !rows.length ? <p className="state-msg">Aucune carte avec ces critères.</p> : null}
      {rows.length ? (
        <p className="bubbles-sub">
          {rows.length.toLocaleString('fr-FR')} cartes{rows.length > shown.length ? ` · les ${shown.length} premières affichées` : ''}. Ouvre une carte puis « Annonces » pour chercher les meilleures offres.
        </p>
      ) : null}

      <div className="grade-list" role="list">
        <div className="grade-row grade-head hunt-row" aria-hidden="true">
          <span />
          <span>Carte</span>
          <span>Score</span>
          <span>Brut</span>
          <span>PSA 10</span>
          <span>{goal === 'grade' ? 'Gain moyen' : 'Pop 10'}</span>
        </div>
        {shown.map((r) => {
          const img = huntImageUrl(r.card, 'low')
          return (
            <div key={r.card.cardId} role="listitem" className="grade-row hunt-row" onClick={() => onOpenCard(r.card)}>
              <span className="grade-thumb">
                {img ? (
                  <img src={img} alt="" loading="lazy" onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(r.card))} />
                ) : null}
              </span>
              <span className="grade-name">
                <strong>
                  {frenchCardName(r.card.name)} <em>#{r.card.number}</em>
                </strong>
                <small>
                  {r.card.set.language === 'ja' ? <span className="grade-lang">JP</span> : null}
                  {catalogSetName(r.card.set)}
                </small>
                <span className="hunt-reasons">
                  {r.reasons.filter((x) => x !== 'Japonaise').slice(0, 4).map((x) => (
                    <span key={x}>{x}</span>
                  ))}
                </span>
              </span>
              <span className="grade-num hunt-score" data-label="Score">{r.score}</span>
              <span className="grade-num" data-label="Brut">{money(r.raw)}</span>
              <span className="grade-num" data-label="PSA 10">{r.psa != null ? money(r.psa) : '—'}</span>
              {goal === 'grade' ? (
                <span className={`grade-num grade-gain ${(r.expected ?? 0) >= 0 ? 'is-up' : 'is-down'}`} data-label="Gain moyen" title={r.rate != null ? `${Math.round(r.rate * 100)} % de PSA 10, gain si 10 : ${money(r.gain10 ?? 0)}` : undefined}>
                  {r.expected != null ? `${r.expected >= 0 ? '+' : ''}${money(r.expected)}` : '—'}
                </span>
              ) : (
                <span className="grade-num" data-label="Pop 10">{r.card.psa10.toLocaleString('fr-FR')}</span>
              )}
            </div>
          )
        })}
      </div>
      <p className="bubbles-sub">
        Score : rareté (0 à 10) + 3 avant Épée et Bouclier + 3 promo / tirage limité (5 si trophée ou concours) + 3 Pokémon
        culte + 1 à 3 si peu de PSA 10 + 1 à 2 si très rare en booster. « Brute à faire grader » : PSA 10 au moins 3 fois le
        brut, au moins 40 % de PSA 10, gain moyen = taux de 10 × (PSA 10 − brut − 25 € de frais) − le reste × 25 €. Prix : Cardmarket quand il existe, sinon marché
        américain converti.
      </p>
    </div>
  )
}
