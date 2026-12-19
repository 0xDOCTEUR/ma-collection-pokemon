import { useEffect, useMemo, useState } from 'react'
import { robustPrice, type FrPriceRow } from '../utils/frPrices'
import { useLangPref } from './LangPref'
import { PokemonLink, SeriesLink } from './NavLinks'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
  onCardImageError,
  tcgdexCardFallbackImage,
  huntImageUrl,
  USD_TO_EUR,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'

type Lang = 'en' | 'ja' | 'fr'
type Mode = 'wanted' | 'expensive'
type WantedSort = 'graded' | 'traded'
type PriceSort = 'raw' | 'psa10'

interface Props {
  mode: Mode
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  /** Ouvre une carte française (identifiant TCGdex) dans la Collection. */
  onOpenFrenchCard?: (tcgdexCardId: string, localId: string) => void
}

const LANGS: Array<{ id: Lang; label: string }> = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'Anglais' },
  { id: 'ja', label: 'Japonais' },
]

const LIMIT = 60
/** Une seule série : on montre toute la série (ou presque). */
const SET_LIMIT = 400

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

/** Mouvements de prix sur 30 jours (≈ ventes), depuis les données des bulles. */
function useActivity(enabled: boolean): Map<string, number> | null {
  const [map, setMap] = useState<Map<string, number> | null>(null)
  useEffect(() => {
    if (!enabled || map) return
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { cards?: Array<[string, number, number, number, number, number]> } | null) => {
        if (cancelled || !data?.cards) return
        setMap(new Map(data.cards.map((row) => [row[0], row[5]])))
      })
      .catch(() => {
        /* ignore */
      })
    return () => {
      cancelled = true
    }
  }, [enabled, map])
  return map
}

/** Prix Cardmarket de toutes les cartes françaises (collecte quotidienne). */
interface FrPricesFile {
  updated: string
  source: string
  sets: Array<{ id: string; name: string }>
  cards: Array<
    [
      string,
      string,
      number,
      string,
      number | null,
      number | null,
      number | null,
      number | null,
      string | null,
    ]
  >
}

function useFrPrices(enabled: boolean): { file: FrPricesFile | null; missing: boolean } {
  const [file, setFile] = useState<FrPricesFile | null>(null)
  const [missing, setMissing] = useState(false)
  useEffect(() => {
    if (!enabled || file || missing) return
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/fr-prices.json`, { cache: 'no-cache' })
      .then((res) => (res.ok ? (res.json() as Promise<FrPricesFile>) : null))
      .then((data) => {
        if (cancelled) return
        if (data?.cards) setFile(data)
        else setMissing(true)
      })
      .catch(() => {
        if (!cancelled) setMissing(true)
      })
    return () => {
      cancelled = true
    }
  }, [enabled, file, missing])
  return { file, missing }
}

/**
 * Classements : cartes les plus recherchées (les plus envoyées chez PSA, ou
 * les plus échangées ce mois) et les plus chères, par langue.
 */
export function MarketRankings({ mode, hunt, onOpenCard, onOpenFrenchCard }: Props) {
  const pref = useLangPref()
  const [lang, setLang] = useState<Lang>(pref === 'all' ? 'fr' : pref)
  // Suit la langue choisie dans la barre.
  useEffect(() => {
    if (pref !== 'all') setLang(pref)
  }, [pref])
  /** '' = toutes les séries ; sinon l'identifiant de la série choisie. */
  const [setFilter, setSetFilter] = useState('')
  const [wantedSort] = useState<WantedSort>('graded')
  const [priceSort, setPriceSort] = useState<PriceSort>('raw')
  const activity = useActivity(mode === 'wanted' && wantedSort === 'traded')

  const langs = LANGS
  const effectiveLang = lang
  const frExpensive = mode === 'expensive' && effectiveLang === 'fr'
  const fr = useFrPrices(frExpensive)
  const frRows = useMemo(() => {
    if (!frExpensive || !fr.file) return []
    // Plusieurs cartes d'une même série au même prix exact (ex. promos XY à 5 550 €) :
    // erreur de correspondance chez la source, on les écarte.
    const sameprice = new Map<string, number>()
    for (const row of fr.file.cards) {
      const key = `${row[2]}|${row[4]}`
      sameprice.set(key, (sameprice.get(key) ?? 0) + 1)
    }
    return fr.file.cards
      .filter((row) => !setFilter || fr.file!.sets[row[2]]?.id === setFilter)
      .filter((row) => (row[4] ?? 0) < 50 || (sameprice.get(`${row[2]}|${row[4]}`) ?? 0) < 3)
      .map((row) => ({
        id: row[0],
        name: row[1],
        set: fr.file!.sets[row[2]]?.name ?? '',
        setId: fr.file!.sets[row[2]]?.id ?? '',
        number: row[3],
        // Médiane tendance / 30 j / 7 j : une vente isolée ne fausse pas le classement.
        eur: robustPrice(row as unknown as FrPriceRow) ?? 0,
        avg30: row[5],
        image: row[8],
      }))
      .filter((row) => row.eur > 0)
      .sort((a, b) => b.eur - a.eur)
      .slice(0, setFilter ? SET_LIMIT : LIMIT)
  }, [frExpensive, fr.file, setFilter])
  const tradedUnavailable = mode === 'wanted' && wantedSort === 'traded' && effectiveLang === 'fr'

  const rows = useMemo(() => {
    if (!hunt) return []
    const seen = new Set<string>()
    const list: Array<{ card: PsaHuntCard; value: number }> = []
    for (const card of hunt.cards) {
      if (card.set.language !== effectiveLang) continue
      if (setFilter && card.set.id !== setFilter) continue
      if (/reverse/i.test(card.printing)) continue
      const key = `${card.cardId}|${card.printing}`
      if (seen.has(key)) continue
      seen.add(key)
      let value: number | null = null
      if (mode === 'expensive') {
        const usd = priceSort === 'psa10' ? card.psa10Usd : card.rawUsd
        value = usd != null ? usd * USD_TO_EUR : null
      } else if (wantedSort === 'traded') {
        value = activity?.get(card.cardId) ?? null
      } else {
        value = card.total || null
      }
      if (value == null || value <= 0) continue
      list.push({ card, value })
    }
    list.sort((a, b) => b.value - a.value)
    return list.slice(0, setFilter ? SET_LIMIT : LIMIT)
  }, [hunt, effectiveLang, mode, priceSort, wantedSort, activity, setFilter])

  // Séries proposées dans le menu, pour la langue choisie.
  const setOptions = useMemo(() => {
    if (frExpensive) {
      return (fr.file?.sets ?? [])
        .map((set) => ({ id: set.id, label: set.name }))
        .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
    }
    const seen = new Map<string, string>()
    for (const set of hunt?.sets ?? []) {
      if (set.language === effectiveLang && !seen.has(set.id)) {
        seen.set(set.id, catalogSetName(set))
      }
    }
    return [...seen]
      .map(([id, label]) => ({ id, label }))
      .sort((a, b) => a.label.localeCompare(b.label, 'fr'))
  }, [frExpensive, fr.file, hunt, effectiveLang])

  const valueLabel =
    mode === 'expensive'
      ? priceSort === 'psa10'
        ? 'en PSA 10'
        : 'en loose'
      : wantedSort === 'traded'
        ? 'changements de prix / 30 j'
        : 'cartes envoyées chez PSA'

  return (
    <div className="rankings">
      <p className="bubbles-sub">
        {mode === 'expensive' ? (
          <>
            Les {LIMIT} cartes les plus chères, carte brute (loose) ou notée PSA 10. Prix CardPrice,
            marché américain, convertis en euros.
          </>
        ) : (
          <>
            Mesure de la demande : les cartes que les collectionneurs envoient le plus chez PSA. On
            ne paie la notation que pour les cartes qu’on veut garder ou revendre : c’est le
            meilleur indicateur public de ce qui est recherché.
          </>
        )}
      </p>

      <div className="bubbles-controls">
        {pref === 'all' ? (
          <div className="bubbles-seg" role="group" aria-label="Langue">
            {langs.map((l) => (
              <button
                key={l.id}
                type="button"
                className={effectiveLang === l.id ? 'is-on' : undefined}
                onClick={() => {
                  setLang(l.id)
                  setSetFilter('')
                }}
              >
                {l.label}
              </button>
            ))}
          </div>
        ) : null}
        <label className="bubbles-select">
          Série
          <select value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
            <option value="">Toutes les séries (classement global)</option>
            {setOptions.map((o) => (
              <option key={o.id} value={o.id}>
                {o.label}
              </option>
            ))}
          </select>
        </label>
        {frExpensive ? null : mode === 'expensive' ? (
          <div className="bubbles-seg" role="group" aria-label="Prix">
            <button
              type="button"
              className={priceSort === 'raw' ? 'is-on' : undefined}
              onClick={() => setPriceSort('raw')}
            >
              Loose
            </button>
            <button
              type="button"
              className={priceSort === 'psa10' ? 'is-on' : undefined}
              onClick={() => setPriceSort('psa10')}
            >
              PSA 10
            </button>
          </div>
        ) : null}
      </div>

      {frExpensive ? (
        <p className="bubbles-sub">
          Cartes françaises : prix de tendance Cardmarket, carte brute (loose), mis à jour chaque
          matin{fr.file ? ` (relevé du ${fr.file.updated.split('-').reverse().join('/')})` : ''}.
        </p>
      ) : null}
      {frExpensive && fr.missing ? (
        <p className="state-msg">Les prix français ne sont pas encore disponibles.</p>
      ) : null}
      {frExpensive && !fr.file && !fr.missing ? (
        <p className="state-msg">Chargement des prix français…</p>
      ) : null}
      {frExpensive ? (
        <ol className="rank-list">
          {frRows.map((row, i) => (
            <li key={row.id}>
              <button
                type="button"
                className="rank-row"
                onClick={() => onOpenFrenchCard?.(row.id, row.number)}
              >
                <span className="rank-n">{i + 1}</span>
                <span className="rank-img">
                  {row.image || tcgdexCardFallbackImage(row.setId, row.set, row.number) ? (
                    <img
                      src={
                        row.image
                          ? `${row.image}/low.webp`
                          : (tcgdexCardFallbackImage(row.setId, row.set, row.number) ?? '')
                      }
                      alt=""
                      loading="lazy"
                      onError={(e) =>
                        onCardImageError(
                          e.currentTarget,
                          tcgdexCardFallbackImage(row.setId, row.set, row.number),
                        )
                      }
                    />
                  ) : null}
                </span>
                <span className="rank-txt">
                  <strong>
                    <PokemonLink name={row.name}>{row.name}</PokemonLink> <em>#{row.number}</em>
                  </strong>
                  <small>
                    <SeriesLink setId={row.setId} name={row.set}>
                      {row.set}
                    </SeriesLink>
                  </small>
                </span>
                <span className="rank-val">
                  <b>{money(row.eur)}</b>
                  <small>
                    {row.avg30 != null ? `moy. 30 j ${money(row.avg30)}` : 'tendance Cardmarket'}
                  </small>
                </span>
              </button>
            </li>
          ))}
        </ol>
      ) : null}
      {tradedUnavailable ? (
        <p className="state-msg">
          Pas de suivi des ventes pour les cartes françaises. Choisis « Plus envoyées chez PSA ».
        </p>
      ) : null}
      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && !tradedUnavailable && !frExpensive && rows.length === 0 ? (
        <p className="state-msg">Chargement…</p>
      ) : null}

      <ol className="rank-list" hidden={frExpensive}>
        {rows.map(({ card, value }, i) => {
          const img = huntImageUrl(card, 'low')
          const content = (
            <>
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
                  <PokemonLink name={frenchCardName(card.name.replace(/-Holo$/i, ''))}>
                    {frenchCardName(card.name.replace(/-Holo$/i, ''))}
                  </PokemonLink>{' '}
                  <em>#{card.number}</em>
                </strong>
                <small>
                  <SeriesLink setId={card.set.id} name={catalogSetName(card.set)}>
                    {catalogSetName(card.set)}
                  </SeriesLink>
                  {card.printing ? ` · ${card.printing}` : ''}
                </small>
              </span>
              <span className="rank-val">
                <b>{mode === 'expensive' ? money(value) : count(value)}</b>
                <small>{valueLabel}</small>
              </span>
            </>
          )
          return (
            <li key={`${card.cardId}-${card.printing}`}>
              <button type="button" className="rank-row" onClick={() => onOpenCard(card)}>
                {content}
              </button>
            </li>
          )
        })}
      </ol>
    </div>
  )
}
