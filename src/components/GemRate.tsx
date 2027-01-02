import { filterCards } from '../search'
import { marketText, useMarketQuery } from '../search/market'
import { isStampedPrinting } from '../utils/psaHunt'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLangPref } from './LangPref'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  onCardImageError,
  USD_TO_EUR,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'

/**
 * Taux de PSA 10 : part des cartes envoyées chez PSA qui ont obtenu 10.
 * Taux bas = 10 rare (carte précieuse une fois en 10, mais risquée à envoyer).
 * Taux haut = 10 facile (moins de risque, mais PSA 10 plus courante).
 */

type Lang = 'en' | 'ja' | 'fr'
type Sort = 'hard' | 'easy'

const MIN_OPTIONS = [50, 200, 1000] as const
const LIMIT = 100

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  /** Menu de vue du marché, rangé dans la barre des filtres. */
  viewControl?: ReactNode
}

function money(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value)
}

function rateClass(rate: number): string {
  if (rate < 0.2) return 'gem-rate is-hard'
  if (rate < 0.5) return 'gem-rate is-mid'
  return 'gem-rate is-easy'
}

export function GemRate({ hunt, onOpenCard, viewControl }: Props) {
  const search = useMarketQuery()
  const pref = useLangPref()
  const [lang, setLang] = useState<Lang>(pref === 'all' ? 'en' : pref)
  // Suit la langue choisie dans la barre.
  useEffect(() => {
    if (pref !== 'all') setLang(pref)
  }, [pref])
  const [sort, setSort] = useState<Sort>('hard')
  const [minGraded, setMinGraded] = useState<number>(200)
  const [setFilter, setSetFilter] = useState('')

  const setOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const set of hunt?.sets ?? []) {
      if (set.language !== lang || seen.has(set.id)) continue
      seen.set(set.id, catalogSetName(set))
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [hunt, lang])

  const rows = useMemo(() => {
    if (!hunt) return []
    const seen = new Set<string>()
    const list: Array<{ card: PsaHuntCard; rate: number }> = []
    for (const card of hunt.cards) {
      // Versions tamponnées : population minuscule, prix gonflé, illustration identique.
      if (isStampedPrinting(card.printing)) continue
      if (card.set.language !== lang) continue
      if (setFilter && card.set.id !== setFilter) continue
      if (/reverse/i.test(card.printing)) continue
      // Dans une série choisie, on garde un seuil bas pour voir toutes ses cartes notées.
      if (card.total < (setFilter ? 20 : minGraded)) continue
      // Aucun 10 sur des centaines de notes : souvent une autre version mélangée, on écarte.
      if (card.psa10 === 0) continue
      const key = `${catalogSetName(card.set)}|${card.number}|${card.printing}|${card.total}|${card.psa10}`
      if (seen.has(key)) continue
      seen.add(key)
      list.push({ card, rate: card.psa10 / card.total })
    }
    list.sort((a, b) =>
      sort === 'hard' ? a.rate - b.rate || b.card.total - a.card.total : b.rate - a.rate,
    )
    return filterCards(list, search, { text: (r) => marketText(r.card) }).slice(0, LIMIT)
  }, [hunt, lang, sort, minGraded, setFilter, search])

  return (
    <div className="rankings">
      <FilterBar
        active={(setFilter ? 1 : 0) + (minGraded !== 200 ? 1 : 0)}
        filters={
          <>
            {pref === 'all' ? (
              <FilterGroup label="Langue">
                <div className="bubbles-seg" role="group" aria-label="Langue">
                  {(
                    [
                      ['en', 'Anglais'],
                      ['ja', 'Japonais'],
                      ['fr', 'Français'],
                    ] as Array<[Lang, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={lang === id ? 'is-on' : undefined}
                      onClick={() => {
                        setLang(id)
                        setSetFilter('')
                      }}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </FilterGroup>
            ) : null}
            {!setFilter ? (
              <label className="bubbles-select">
                Au moins
                <FilterSelect value={minGraded} onChange={(e) => setMinGraded(Number(e.target.value))}>
                  {MIN_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n.toLocaleString('fr-FR')} notées
                    </option>
                  ))}
                </FilterSelect>
              </label>
            ) : null}
            <label className="bubbles-select">
              Série
              <FilterSelect value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
                <option value="">Toutes les séries</option>
                {setOptions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label}
                  </option>
                ))}
              </FilterSelect>
            </label>
          </>
        }
      >
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Tri">
          <button
            type="button"
            className={sort === 'hard' ? 'is-on' : undefined}
            onClick={() => setSort('hard')}
          >
            Taux de PSA 10 : le plus faible
          </button>
          <button
            type="button"
            className={sort === 'easy' ? 'is-on' : undefined}
            onClick={() => setSort('easy')}
          >
            Taux de PSA 10 : le plus élevé
          </button>
        </div>
      </FilterBar>

      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && rows.length === 0 ? (
        <p className="state-msg">Aucune carte avec assez de notes PSA pour ce choix.</p>
      ) : null}

      <ol className="rank-list">
        {rows.map(({ card, rate }, i) => {
          const img = huntImageUrl(card, 'low')
          const name = frenchCardName(card.name.replace(/-Holo$/i, ''))
          return (
            <li key={`${card.cardId}-${card.printing}`}>
              <button type="button" className="rank-row" onClick={() => onOpenCard(card)}>
                <span className="rank-n">{i + 1}</span>
                <span className="rank-img">
                  {img ? (
                    <img
                      src={img}
                      alt=""
                      loading="lazy"
                      onError={(e) => onCardImageError(e.currentTarget, huntFallbackImageUrl(card))}
                    />
                  ) : null}
                </span>
                <span className="rank-txt">
                  <strong>
                    {name} <em>#{card.number}</em>
                  </strong>
                  <small>
                    {catalogSetName(card.set)}
                    {card.printing ? ` · ${card.printing}` : ''}
                  </small>
                  <small>
                    {card.psa10.toLocaleString('fr-FR')} PSA 10 sur{' '}
                    {card.total.toLocaleString('fr-FR')} notées
                    {card.psa10Usd != null
                      ? ` · PSA 10 ≈ ${money(card.psa10Usd * USD_TO_EUR)}`
                      : ''}
                  </small>
                </span>
                <span className="rank-val">
                  <b className={rateClass(rate)}>
                    {(rate * 100).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %
                  </b>
                  <small>taux de 10</small>
                </span>
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
