import { useEffect, useMemo, useState } from 'react'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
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
}

const LANGS: Array<{ id: Lang; label: string }> = [
  { id: 'fr', label: 'Français' },
  { id: 'en', label: 'Anglais' },
  { id: 'ja', label: 'Japonais' },
]

const LIMIT = 60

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

/**
 * Classements : cartes les plus recherchées (les plus envoyées chez PSA, ou
 * les plus échangées ce mois) et les plus chères, par langue.
 */
export function MarketRankings({ mode, hunt, onOpenCard }: Props) {
  const [lang, setLang] = useState<Lang>(mode === 'expensive' ? 'en' : 'fr')
  const [wantedSort, setWantedSort] = useState<WantedSort>('graded')
  const [priceSort, setPriceSort] = useState<PriceSort>('raw')
  const activity = useActivity(mode === 'wanted' && wantedSort === 'traded')

  const langs = mode === 'expensive' ? LANGS.filter((l) => l.id !== 'fr') : LANGS
  const effectiveLang = langs.some((l) => l.id === lang) ? lang : langs[0]!.id
  const tradedUnavailable = mode === 'wanted' && wantedSort === 'traded' && effectiveLang === 'fr'

  const rows = useMemo(() => {
    if (!hunt) return []
    const seen = new Set<string>()
    const list: Array<{ card: PsaHuntCard; value: number }> = []
    for (const card of hunt.cards) {
      if (card.set.language !== effectiveLang) continue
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
    return list.slice(0, LIMIT)
  }, [hunt, effectiveLang, mode, priceSort, wantedSort, activity])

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
            Mesure de la demande : les cartes que les collectionneurs envoient le plus chez PSA (on
            ne fait noter que ce qui est recherché), ou celles dont le prix bouge le plus souvent ce
            mois-ci, signe de ventes fréquentes.
          </>
        )}
      </p>

      <div className="bubbles-controls">
        <div className="bubbles-seg" role="group" aria-label="Langue">
          {langs.map((l) => (
            <button
              key={l.id}
              type="button"
              className={effectiveLang === l.id ? 'is-on' : undefined}
              onClick={() => setLang(l.id)}
            >
              {l.label}
            </button>
          ))}
        </div>
        {mode === 'expensive' ? (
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
        ) : (
          <div className="bubbles-seg" role="group" aria-label="Mesure">
            <button
              type="button"
              className={wantedSort === 'graded' ? 'is-on' : undefined}
              onClick={() => setWantedSort('graded')}
            >
              Plus envoyées chez PSA
            </button>
            <button
              type="button"
              className={wantedSort === 'traded' ? 'is-on' : undefined}
              onClick={() => setWantedSort('traded')}
            >
              Plus échangées (30 j)
            </button>
          </div>
        )}
      </div>

      {mode === 'expensive' ? (
        <p className="pepites-warn">
          Pas encore de prix pour les cartes françaises : seuls l’anglais et le japonais sont
          classés.
        </p>
      ) : null}
      {tradedUnavailable ? (
        <p className="state-msg">
          Pas de suivi des ventes pour les cartes françaises. Choisis « Plus envoyées chez PSA ».
        </p>
      ) : null}
      {!hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}
      {hunt && !tradedUnavailable && rows.length === 0 ? (
        <p className="state-msg">Chargement…</p>
      ) : null}

      <ol className="rank-list">
        {rows.map(({ card, value }, i) => {
          const french = card.set.language === 'fr'
          const img = french ? null : huntImageUrl(card, 'low')
          const content = (
            <>
              <span className="rank-n">{i + 1}</span>
              <span className="rank-img">
                {img ? (
                  <img
                    src={img}
                    alt=""
                    loading="lazy"
                    onError={(e) => {
                      const el = e.currentTarget
                      const fb = huntFallbackImageUrl(card)
                      if (fb && el.dataset.fb !== '1') {
                        el.dataset.fb = '1'
                        el.src = fb
                      } else el.style.visibility = 'hidden'
                    }}
                  />
                ) : null}
              </span>
              <span className="rank-txt">
                <strong>
                  {frenchCardName(card.name.replace(/-Holo$/i, ''))}{' '}
                  <em>#{card.number}</em>
                </strong>
                <small>
                  {catalogSetName(card.set)}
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
              {french ? (
                <div className="rank-row">{content}</div>
              ) : (
                <button type="button" className="rank-row" onClick={() => onOpenCard(card)}>
                  {content}
                </button>
              )}
            </li>
          )
        })}
      </ol>
    </div>
  )
}
