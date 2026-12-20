import { useEffect, useMemo, useState } from 'react'
import { FRENCH_SETS } from '../utils/frenchSets'
import { frenchPsaAlias, huntImageUrl, type PsaHuntData } from '../utils/psaHunt'

/**
 * Marché français : uniquement des données françaises / européennes.
 * - prix : cote Cardmarket du jour des cartes françaises (TCGdex), comparée à la moyenne 30 j ;
 * - PSA : populations PSA réelles des cartes françaises.
 */
export type FrenchView = 'fr-moves' | 'fr-expensive' | 'fr-rare10'

type Row = [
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

interface Entry {
  id: string
  name: string
  setName: string
  setId: string
  localId: string
  price: number
  avg30: number | null
  change: number | null
  image: string | null
  psa10?: number
  total?: number
}

const BANDS = [
  { id: 'all', label: 'Tous les prix', test: () => true },
  { id: 'low', label: '< 20 €', test: (e: number) => e < 20 },
  { id: 'mid', label: '20 – 100 €', test: (e: number) => e >= 20 && e <= 100 },
  { id: 'high', label: '> 100 €', test: (e: number) => e > 100 },
] as const

function money(value: number): string {
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

function numKey(n: string): string {
  return String(n)
    .trim()
    .toLowerCase()
    .replace(/^([a-z]*)0+(?=\d)/, '$1')
}

let cache: Promise<{ sets: Array<{ id: string; name?: string }>; cards: Row[] } | null> | null =
  null
function loadRows() {
  cache ??= fetch(`${import.meta.env.BASE_URL}data/fr-prices.json`)
    .then((res) => (res.ok ? res.json() : null))
    .catch(() => null)
  return cache
}

export function FrenchMarket({
  view,
  hunt,
  onOpenFrenchCard,
}: {
  view: FrenchView
  hunt: PsaHuntData | null
  onOpenFrenchCard?: (tcgdexCardId: string, localId: string) => void
}) {
  const [data, setData] = useState<{
    sets: Array<{ id: string; name?: string }>
    cards: Row[]
  } | null>(null)
  const [band, setBand] = useState<(typeof BANDS)[number]['id']>('all')
  const [down, setDown] = useState(false)

  useEffect(() => {
    let cancelled = false
    loadRows().then((d) => {
      if (!cancelled) setData(d)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const entries = useMemo<Entry[]>(() => {
    if (!data) return []
    const out: Entry[] = []
    for (const row of data.cards) {
      const [id, name, setIdx, localId, trend, avg30, , avg7, image] = row
      const set = data.sets[setIdx]
      if (!set) continue
      // Prix robuste : médiane de la tendance, de la moyenne 7 j et de la moyenne 30 j.
      const vals = [trend, avg7, avg30]
        .filter((v): v is number => v != null && v > 0)
        .sort((a, b) => a - b)
      if (!vals.length) continue
      const price = vals[Math.floor(vals.length / 2)]
      const change =
        trend != null && avg30 != null && avg30 >= 1 && trend / avg30 < 4 && avg30 / trend < 4
          ? (trend / avg30 - 1) * 100
          : null
      out.push({
        id,
        name,
        setName: set.name ?? set.id,
        setId: set.id,
        localId,
        price,
        avg30,
        change,
        image: image ? (/\.(png|jpe?g|webp)$/i.test(image) ? image : `${image}/low.webp`) : null,
      })
    }
    return out
  }, [data])

  // Image de secours : celle du catalogue PSA pour la même série et le même numéro.
  const huntImages = useMemo(() => {
    const map = new Map<string, string>()
    if (!hunt) return map
    const tcgOf = new Map<string, string>()
    for (const [id, meta] of Object.entries(FRENCH_SETS))
      if (meta.tcgdexId) tcgOf.set(id, meta.tcgdexId)
    for (const c of hunt.cards) {
      const tcg = tcgOf.get(c.set.id)
      if (!tcg) continue
      const url = huntImageUrl(c, 'low')
      const key = `${tcg}|${numKey(c.number)}`
      if (url && !map.has(key)) map.set(key, url)
    }
    return map
  }, [hunt])

  // Populations PSA françaises, rattachées par série (via la série anglaise) et numéro.
  const frPop = useMemo(() => {
    const map = new Map<string, { psa10: number; total: number }>()
    if (!hunt) return map
    for (const c of hunt.cards) {
      if (c.set.language !== 'fr' || /reverse/i.test(c.printing)) continue
      const en = frenchPsaAlias(c.set.id)
      const tcg = en ? FRENCH_SETS[en]?.tcgdexId : undefined
      if (!tcg) continue
      const key = `${tcg}|${numKey(c.number)}`
      const prev = map.get(key)
      if (!prev || c.total > prev.total) map.set(key, { psa10: c.psa10, total: c.total })
    }
    return map
  }, [hunt])

  const shown = useMemo(() => {
    const test = BANDS.find((b) => b.id === band)!.test
    if (view === 'fr-moves') {
      return entries
        .filter((e) => e.change != null && e.price >= 2 && test(e.price))
        .sort((a, b) => (down ? a.change! - b.change! : b.change! - a.change!))
        .slice(0, 60)
    }
    if (view === 'fr-expensive') {
      return entries
        .filter((e) => test(e.price))
        .sort((a, b) => b.price - a.price)
        .slice(0, 60)
    }
    // PSA 10 rares en français : cartes à au moins 20 € dont peu d'exemplaires sont PSA 10.
    const list: Entry[] = []
    for (const e of entries) {
      if (e.price < 20 || !test(e.price)) continue
      const pop = frPop.get(`${e.setId}|${numKey(e.localId)}`)
      // Au moins 10 cartes notées et au moins un PSA 10 : sinon « 0 PSA 10 » ne dit rien.
      if (!pop || pop.total < 10 || pop.psa10 < 1) continue
      list.push({ ...e, psa10: pop.psa10, total: pop.total })
    }
    return list.sort((a, b) => a.psa10! - b.psa10! || b.price - a.price).slice(0, 60)
  }, [entries, frPop, view, band, down])

  return (
    <div className="grading-picks">
      <p className="bubbles-sub">
        {view === 'fr-moves'
          ? 'Cartes françaises : cote Cardmarket du jour comparée à sa moyenne sur 30 jours.'
          : view === 'fr-expensive'
            ? 'Cartes françaises les plus chères sur Cardmarket aujourd’hui.'
            : 'Cartes françaises à 20 € ou plus, notées au moins 10 fois, avec le moins de PSA 10 (populations PSA réelles).'}
      </p>

      <div className="bubbles-controls">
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
        {view === 'fr-moves' ? (
          <div className="bubbles-seg" role="group" aria-label="Sens">
            <button
              type="button"
              className={!down ? 'is-on' : undefined}
              onClick={() => setDown(false)}
            >
              Hausses
            </button>
            <button
              type="button"
              className={down ? 'is-on' : undefined}
              onClick={() => setDown(true)}
            >
              Baisses
            </button>
          </div>
        ) : null}
      </div>

      {!data ? <p className="state-msg">Chargement des prix Cardmarket…</p> : null}
      {data && shown.length === 0 ? (
        <p className="state-msg">Aucune carte avec ces réglages.</p>
      ) : null}

      {shown.length > 0 ? (
        <div className="grade-list" role="list">
          <div className="grade-row grade-head fr-row" aria-hidden="true">
            <span />
            <span>Carte</span>
            <span>Cardmarket</span>
            <span>{view === 'fr-rare10' ? 'PSA 10' : 'Moy. 30 j'}</span>
            <span>{view === 'fr-rare10' ? 'Notées' : 'Variation'}</span>
          </div>
          {shown.map((e) => (
            <div
              key={e.id}
              role="listitem"
              className="grade-row fr-row"
              onClick={() => onOpenFrenchCard?.(e.id, e.localId)}
            >
              <span className="grade-thumb">
                {(() => {
                  const fallback = huntImages.get(`${e.setId}|${numKey(e.localId)}`) ?? null
                  const src = e.image ?? fallback
                  return src ? (
                    <img
                      src={src}
                      alt=""
                      loading="lazy"
                      onError={(ev) => {
                        const img = ev.currentTarget
                        if (fallback && img.src !== fallback) img.src = fallback
                      }}
                    />
                  ) : null
                })()}
              </span>
              <span className="grade-name">
                <strong>
                  {e.name} <em>#{e.localId}</em>
                </strong>
                <small>
                  <span className="grade-lang">FR</span>
                  {e.setName}
                </small>
              </span>
              <span className="grade-num" data-label="Cardmarket">
                {money(e.price)}
              </span>
              {view === 'fr-rare10' ? (
                <>
                  <span className="grade-num grade-gain is-up" data-label="PSA 10">
                    {e.psa10}
                  </span>
                  <span className="grade-num" data-label="Notées">
                    {e.total}
                  </span>
                </>
              ) : (
                <>
                  <span className="grade-num" data-label="Moy. 30 j">
                    {e.avg30 != null ? money(e.avg30) : '—'}
                  </span>
                  <span
                    className={`grade-num grade-gain ${e.change == null ? '' : e.change >= 0 ? 'is-up' : 'is-down'}`}
                    data-label="Variation"
                  >
                    {e.change == null
                      ? '—'
                      : `${e.change >= 0 ? '+' : ''}${e.change.toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`}
                  </span>
                </>
              )}
            </div>
          ))}
        </div>
      ) : null}
      <p className="bubbles-sub pepites-foot">
        Prix Cardmarket (marché européen) relevés chaque jour. Pas un conseil d’achat.
      </p>
    </div>
  )
}
