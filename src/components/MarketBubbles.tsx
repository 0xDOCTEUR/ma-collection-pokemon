import { filterCards } from '../search'
import { marketText, useMarketQuery } from '../search/market'
import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS, resolveSetLogo } from '../utils/frenchSets'
import { SeriesLink } from './NavLinks'
import { frenchCardName } from '../utils/generations'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  type PsaHuntCard,
  type PsaHuntData,
} from '../utils/psaHunt'
import { BACKDROP_MIN_RADIUS, backdropChangeVisible } from '../utils/backdropBubbles'
import { marketPeriodLabel } from '../utils/pricePeriod'
import { FilterSelect } from './FilterSelect'
import { FilterBar, FilterGroup } from './FilterBar'
import { layoutZoom } from '../utils/layoutWidth'

/**
 * Vue Bulles du marché : un cadre dédié avec les bulles, plus les filtres et les listes.
 * Les bulles du fond global restent dans MarketBubbleBackdrop, séparément.
 * Sous 2 % de variation absolue, la bulle n'est pas rendue (même seuil que le fond).
 * Diamètre minimal 56 px, assez pour le Pokémon si l'image existe.
 * Données : public/data/bubbles.json, recalculé chaque jour (scripts/build-bubbles.mjs).
 */

type BubbleRow = [string, number, number | null, number | null, number | null, number]

interface BubbleFile {
  updated: string
  source: string
  cards: BubbleRow[]
}

type Period = 0 | 1 | 2
const PERIODS: Array<{ id: Period; label: string }> = [
  { id: 0, label: '24 h' },
  { id: 1, label: '7 jours' },
  { id: 2, label: '30 jours' },
]

type Band = 'low' | 'mid' | 'high'
const BANDS: Array<{ id: Band; label: string; min: number; max: number }> = [
  { id: 'low', label: 'Moins de 100 €', min: 0, max: 100 },
  { id: 'mid', label: '100 à 1 000 €', min: 100, max: 1000 },
  { id: 'high', label: 'Plus de 1 000 €', min: 1000, max: Infinity },
]

const COUNTS = [30, 60, 100]
/** En dessous, trop peu de ventes : variations peu fiables. */
const MIN_ACTIVITY = 5

interface Item {
  card: PsaHuntCard
  eur: number
  change: number
  /** Même nom qu'une autre bulle affichée (ex. Lugia LÉGENDE haut/bas) : on montre le numéro. */
  dup?: boolean
  /** Bulle de série : `card` est alors la carte la plus chère de la série (pour l'image). */
  series?: { setId: string; name: string; count: number }
}

/** Il faut assez de cartes suivies pour qu'une variation de série ait un sens. */
const MIN_SERIES_CARDS = 8

function itemKey(item: Item): string {
  return item.series ? `set:${item.series.setId}` : item.card.cardId
}

function itemName(item: Item): string {
  return item.series ? item.series.name : frenchCardName(item.card.name)
}

function itemSub(item: Item): string {
  return item.series
    ? `${item.series.count} cartes suivies`
    : `${catalogSetName(item.card.set)} · ${item.card.number}`
}

interface Body {
  item: Item
  x: number
  y: number
  vx: number
  vy: number
  r: number
}

function money(value: number): string {
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value >= 100 ? 0 : 2,
  }).format(value)
}

function pctLabel(value: number): string {
  const sign = value > 0 ? '+' : value < 0 ? '−' : ''
  return `${sign}${Math.abs(value).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} %`
}

function formatDay(iso: string): string {
  const [y, m, d] = iso.split('-')
  return `${d}/${m}/${y}`
}

const imageCache = new Map<string, HTMLImageElement | null>()

function cardImage(card: PsaHuntCard): HTMLImageElement | null {
  const img = loadImage(huntImageUrl(card, 'low'))
  if (img === null) return loadImage(huntFallbackImageUrl(card))
  return img
}

function imageState(img: HTMLImageElement | null): 'ok' | 'loading' | 'missing' {
  if (!img) return 'missing'
  if (!img.complete) return 'loading'
  return img.naturalWidth > 0 ? 'ok' : 'missing'
}

function itemArtState(item: Item): 'ok' | 'loading' | 'missing' {
  if (item.series) return imageState(seriesLogo(item.series.setId))
  return imageState(cardImage(item.card))
}

/** Logo officiel d'une série (pour les bulles de séries). */
function seriesLogo(setId: string): HTMLImageElement | null {
  const { logo, logoFallback } = resolveSetLogo(setId)
  const img = loadImage(logo)
  if (img === null && logoFallback) return loadImage(logoFallback)
  return img
}

function loadImage(url: string | null | undefined): HTMLImageElement | null {
  if (!url) return null
  const cached = imageCache.get(url)
  if (cached !== undefined) return cached
  const img = new Image()
  img.decoding = 'async'
  img.onerror = () => imageCache.set(url, null)
  img.src = url
  imageCache.set(url, img)
  return img
}

interface Props {
  hunt: PsaHuntData | null
  onOpenCard: (card: PsaHuntCard) => void
  /** Menu de vue du marché, rangé dans la barre des filtres. */
  viewControl?: ReactNode
}

export function MarketBubbles({ hunt, onOpenCard, viewControl }: Props) {
  const search = useMarketQuery()
  const [file, setFile] = useState<BubbleFile | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [period, setPeriod] = useState<Period>(0)
  const [band, setBand] = useState<Band>('mid')
  const [count, setCount] = useState(60)
  const [activeOnly, setActiveOnly] = useState(true)
  const lang = useLangPref()
  const [view, setViewState] = useState<'cards' | 'series'>(() => {
    try {
      return localStorage.getItem('pokedoc-bubbles-view') === 'series' ? 'series' : 'cards'
    } catch {
      return 'cards'
    }
  })
  const setView = (next: 'cards' | 'series') => {
    setViewState(next)
    try {
      localStorage.setItem('pokedoc-bubbles-view', next)
    } catch {
      /* stockage indisponible */
    }
  }
  const [seriesFilter, setSeriesFilter] = useState<{ id: string; name: string } | null>(null)

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error('missing')
        return res.json() as Promise<BubbleFile>
      })
      .then((data) => {
        if (!cancelled) setFile(data)
      })
      .catch(() => {
        if (!cancelled) setLoadError('Les données des bulles ne sont pas encore disponibles.')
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

  const items = useMemo<Item[]>(() => {
    if (!file) return []
    const range = BANDS.find((b) => b.id === band)!
    const out: Item[] = []
    for (const row of file.cards) {
      const [cardId, eur, , , , activity] = row
      const change = row[2 + period] as number | null
      if (change == null || !backdropChangeVisible(change)) continue
      if (!seriesFilter && (eur < range.min || eur >= range.max)) continue
      if (activeOnly && activity < MIN_ACTIVITY) continue
      const card = cardById.get(cardId)
      if (!card) continue
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      if (seriesFilter && card.set.id !== seriesFilter.id) continue
      out.push({ card, eur, change })
    }
    out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    const top = filterCards(out, search, { text: (it) => marketText(it.card) }).slice(0, count)
    const seen = new Map<string, number>()
    for (const it of top) seen.set(it.card.name, (seen.get(it.card.name) ?? 0) + 1)
    for (const it of top) if ((seen.get(it.card.name) ?? 0) > 1) it.dup = true
    return top
  }, [file, cardById, band, period, count, activeOnly, seriesFilter, lang, search])

  // Bulles par série : variation de la valeur totale des cartes suivies de la série
  // (comme un indice : les cartes chères pèsent plus).
  const seriesItems = useMemo<Item[]>(() => {
    if (!file) return []
    const groups = new Map<string, { now: number; before: number; count: number; top: Item }>()
    for (const row of file.cards) {
      const [cardId, eur, , , , activity] = row
      const change = row[2 + period] as number | null
      if (change == null || change <= -100 || eur <= 0) continue
      if (activeOnly && activity < MIN_ACTIVITY) continue
      const card = cardById.get(cardId)
      if (!card) continue
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      const g = groups.get(card.set.id)
      const before = eur / (1 + change / 100)
      if (!g) groups.set(card.set.id, { now: eur, before, count: 1, top: { card, eur, change } })
      else {
        g.now += eur
        g.before += before
        g.count += 1
        if (eur > g.top.eur) g.top = { card, eur, change }
      }
    }
    const out: Item[] = []
    for (const [setId, g] of groups) {
      if (g.count < MIN_SERIES_CARDS || g.before <= 0) continue
      const change = (g.now / g.before - 1) * 100
      if (!backdropChangeVisible(change)) continue
      out.push({
        card: g.top.card,
        eur: g.now,
        change,
        series: { setId, name: catalogSetName(g.top.card.set), count: g.count },
      })
    }
    out.sort((a, b) => Math.abs(b.change) - Math.abs(a.change))
    return filterCards(out, search, { text: (it) => it.series?.name ?? '' }).slice(0, count)
  }, [file, cardById, period, count, activeOnly, lang, search])

  const shown = view === 'series' ? seriesItems : items
  const openItem = (item: Item) => {
    if (item.series) {
      setSeriesFilter({ id: item.series.setId, name: item.series.name })
      setView('cards')
    } else onOpenCard(item.card)
  }

  const ups = useMemo(
    () =>
      [...shown]
        .filter((i) => i.change > 0)
        .sort((a, b) => b.change - a.change)
        .slice(0, 5),
    [shown],
  )
  const downs = useMemo(
    () =>
      [...shown]
        .filter((i) => i.change < 0)
        .sort((a, b) => a.change - b.change)
        .slice(0, 5),
    [shown],
  )

  const loading = !file && !loadError

  return (
    <section className="bubbles-page">
      <header className="bubbles-head">
        <div>
          <p className="eyebrow">Marché</p>
          <h2>Bulles du marché</h2>
          <p className="bubbles-sub">
            {view === 'series'
              ? 'Chaque bulle est une série : plus elle est grosse, plus la valeur de ses cartes a bougé. Vert = hausse, rouge = baisse. Clique une série pour voir ses cartes.'
              : 'Chaque bulle est une carte : plus elle est grosse, plus son prix a bougé. Vert = hausse, rouge = baisse. Clique une bulle pour ouvrir sa fiche.'}
          </p>
        </div>
      </header>

      <FilterBar
        active={(band !== 'mid' ? 1 : 0) + (count !== 60 ? 1 : 0) + (activeOnly ? 0 : 1)}
        filters={
          <>
            {view === 'cards' && !seriesFilter ? (
              <FilterGroup label="Tranche de prix">
                <div className="bubbles-seg" role="tablist" aria-label="Tranche de prix">
                  {BANDS.map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      role="tab"
                      aria-selected={band === b.id}
                      className={band === b.id ? 'is-on' : undefined}
                      onClick={() => setBand(b.id)}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </FilterGroup>
            ) : null}
            <FilterGroup label={view === 'series' ? 'Nombre de séries' : 'Nombre de cartes'}>
              <FilterSelect aria-label="Nombre" value={count} onChange={(e) => setCount(Number(e.target.value))}>
            {COUNTS.map((n) => (
              <option key={n} value={n}>
                Top {n}
              </option>
            ))}
          </FilterSelect>
            </FilterGroup>
            <FilterGroup label="Échanges">
            <label className="bubbles-check">
              <input
                type="checkbox"
                checked={activeOnly}
                onChange={(e) => setActiveOnly(e.target.checked)}
              />
              Masquer les cartes peu échangées
            </label>
            </FilterGroup>
          </>
        }
      >
        {viewControl}
        <div className="bubbles-seg" role="tablist" aria-label="Vue">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'cards'}
            className={view === 'cards' ? 'is-on' : undefined}
            onClick={() => setView('cards')}
          >
            Cartes
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'series'}
            className={view === 'series' ? 'is-on' : undefined}
            onClick={() => {
              setView('series')
              setSeriesFilter(null)
            }}
          >
            Séries
          </button>
        </div>
        <div className="bubbles-seg" role="tablist" aria-label="Période">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              role="tab"
              aria-selected={period === p.id}
              className={period === p.id ? 'is-on' : undefined}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>
      </FilterBar>

      {view === 'cards' && seriesFilter ? (
        <p className="bubbles-filter">
          Série : <strong>{seriesFilter.name}</strong>
          <button
            type="button"
            onClick={() => {
              setSeriesFilter(null)
              setView('series')
            }}
          >
            ← Retour aux séries
          </button>
          <button type="button" onClick={() => setSeriesFilter(null)}>
            Toutes les cartes ✕
          </button>
        </p>
      ) : null}
      {loading ? <p className="state-msg">Chargement des bulles…</p> : null}
      {loadError ? <p className="state-msg error">{loadError}</p> : null}
      {file && !hunt ? <p className="state-msg">Chargement du catalogue…</p> : null}

      {file && hunt ? (
        shown.length === 0 ? (
          <p className="state-msg">Aucune carte ne correspond à ces filtres.</p>
        ) : (
          <BubbleCanvas
            items={shown}
            onOpenItem={openItem}
            periodLabel={marketPeriodLabel(period)}
          />
        )
      ) : null}

      {file && hunt && shown.length > 0 ? (
        <div className="bubbles-movers">
          <MoverList
            title="Plus fortes hausses"
            items={ups}
            onOpenItem={openItem}
            periodLabel={marketPeriodLabel(period)}
          />
          <MoverList
            title="Plus fortes baisses"
            items={downs}
            onOpenItem={openItem}
            periodLabel={marketPeriodLabel(period)}
          />
        </div>
      ) : null}

      {file ? (
        <p className="bubbles-foot">
          Prix TCGplayer convertis en euros, au {formatDay(file.updated)} ·{' '}
          {file.cards.length.toLocaleString('fr-FR')} cartes suivies · source : historique Rarebox
          (tcgcsv.com). Mis à jour chaque jour.
          {activeOnly
            ? ' Les cartes dont le prix a changé moins de 5 fois en 30 jours sont masquées : leurs variations reflètent souvent une seule vente.'
            : ''}
        </p>
      ) : null}
    </section>
  )
}

function MoverList({
  title,
  items,
  onOpenItem,
  periodLabel,
}: {
  title: string
  items: Item[]
  onOpenItem: (item: Item) => void
  periodLabel: string
}) {
  return (
    <div className="bubbles-list">
      <h3>{title}</h3>
      {items.length === 0 ? (
        <p className="bubbles-empty">Aucune sur cette sélection.</p>
      ) : (
        <ol>
          {items.map((item) => (
            <li key={itemKey(item)}>
              <button type="button" onClick={() => onOpenItem(item)}>
                <span className="bubbles-list-name">
                  {itemName(item)}
                  <small>
                    {item.series ? (
                      itemSub(item)
                    ) : (
                      <>
                        <SeriesLink setId={item.card.set.id} name={catalogSetName(item.card.set)}>
                          {catalogSetName(item.card.set)}
                        </SeriesLink>{' '}
                        · {item.card.number}
                      </>
                    )}
                  </small>
                </span>
                <span className="bubbles-list-price">{money(item.eur)}</span>
                <span className="bubbles-list-change">
                  <span className={item.change >= 0 ? 'is-up' : 'is-down'}>
                    {pctLabel(item.change)}
                  </span>
                  <span className="price-period">{periodLabel}</span>
                </span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  )
}

function BubbleCanvas({
  items,
  onOpenItem,
  periodLabel,
}: {
  items: Item[]
  onOpenItem: (item: Item) => void
  periodLabel: string
}) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodiesRef = useRef<Body[]>([])
  const sizeRef = useRef({ w: 0, h: 0 })
  const itemsRef = useRef(items)
  itemsRef.current = items
  const periodRef = useRef(periodLabel)
  periodRef.current = periodLabel
  const dragRef = useRef<{ body: Body; dx: number; dy: number; moved: number } | null>(null)
  const hoverRef = useRef<Body | null>(null)
  const [hover, setHover] = useState<{ item: Item; x: number; y: number } | null>(null)

  // Rayons : l'aire totale des bulles occupe environ la moitié du canevas.
  // Plancher 28 px de rayon (56 px de diamètre), comme le fond : assez pour le Pokémon.
  function radiusFor(list: Item[], w: number, h: number): number[] {
    const raw = list.map((i) => Math.sqrt(Math.abs(i.change) + 0.6))
    const sum = raw.reduce((s, r) => s + r * r, 0) || 1
    const k = Math.sqrt((0.5 * w * h) / (Math.PI * sum))
    const minR = BACKDROP_MIN_RADIUS
    const maxR = Math.max(minR, Math.min(w, h) * 0.2)
    return raw.map((r) => Math.max(minR, Math.min(maxR, r * k)))
  }

  function heightFor(list: Item[], w: number): number {
    let h = Math.round(Math.min(720, Math.max(420, w * (w < 640 ? 1.25 : 0.56))))
    for (let i = 0; i < 6; i += 1) {
      const radii = radiusFor(list, w, h)
      const area = radii.reduce((s, r) => s + Math.PI * r * r, 0)
      const needed = Math.ceil(area / (0.5 * Math.max(1, w)))
      if (needed <= h + 1) break
      h = Math.min(2400, Math.max(h, needed))
    }
    return h
  }

  function layout() {
    const { w, h } = sizeRef.current
    if (!w || !h) return
    const list = itemsRef.current
    const radii = radiusFor(list, w, h)
    const previous = new Map(bodiesRef.current.map((b) => [itemKey(b.item), b]))
    bodiesRef.current = list.map((item, i) => {
      const old = previous.get(itemKey(item))
      const r = radii[i]!
      return {
        item,
        r,
        x: old ? Math.min(w - r, Math.max(r, old.x)) : r + Math.random() * (w - 2 * r),
        y: old ? Math.min(h - r, Math.max(r, old.y)) : r + Math.random() * (h - 2 * r),
        vx: old?.vx ?? 0,
        vy: old?.vy ?? 0,
      }
    })
  }

  function applySize() {
    const wrap = wrapRef.current
    const canvas = canvasRef.current
    if (!wrap || !canvas) return
    const w = wrap.clientWidth
    const h = heightFor(itemsRef.current, w)
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const nextW = Math.round(w * dpr)
    const nextH = Math.round(h * dpr)
    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW
      canvas.height = nextH
      canvas.style.height = `${h}px`
    }
    sizeRef.current = { w, h }
    layout()
  }

  // Taille du canevas : suit la largeur, et grandit si le Top 100 ne tient plus à 56 px.
  useEffect(() => {
    const wrap = wrapRef.current
    if (!wrap) return
    let lastW = 0
    const ro = new ResizeObserver(() => {
      const w = wrap.clientWidth
      if (w === lastW) return
      lastW = w
      applySize()
    })
    ro.observe(wrap)
    applySize()
    lastW = wrap.clientWidth
    return () => ro.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    applySize()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [items])

  // Animation : légère attraction vers le centre, collisions, rebonds sur les bords.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    let frame = 0
    let raf = 0

    const step = () => {
      const { w, h } = sizeRef.current
      const bodies = bodiesRef.current
      const cx = w / 2
      const cy = h / 2
      for (const b of bodies) {
        if (dragRef.current?.body === b) continue
        b.vx += (cx - b.x) * 0.0009 + Math.sin(frame * 0.01 + b.r) * 0.012
        b.vy += (cy - b.y) * 0.0009 + Math.cos(frame * 0.012 + b.r) * 0.012
      }
      for (let i = 0; i < bodies.length; i += 1) {
        const a = bodies[i]!
        for (let j = i + 1; j < bodies.length; j += 1) {
          const b = bodies[j]!
          const dx = b.x - a.x
          const dy = b.y - a.y
          const min = a.r + b.r + 2
          const d2 = dx * dx + dy * dy
          if (d2 >= min * min || d2 === 0) continue
          const d = Math.sqrt(d2)
          const push = (min - d) / 2
          const nx = dx / d
          const ny = dy / d
          const aFixed = dragRef.current?.body === a
          const bFixed = dragRef.current?.body === b
          if (!aFixed) {
            a.x -= nx * push * (bFixed ? 2 : 1)
            a.y -= ny * push * (bFixed ? 2 : 1)
          }
          if (!bFixed) {
            b.x += nx * push * (aFixed ? 2 : 1)
            b.y += ny * push * (aFixed ? 2 : 1)
          }
        }
      }
      for (const b of bodies) {
        if (dragRef.current?.body === b) continue
        b.vx *= 0.9
        b.vy *= 0.9
        b.x += b.vx
        b.y += b.vy
        if (b.x < b.r) [b.x, b.vx] = [b.r, Math.abs(b.vx) * 0.5]
        if (b.x > w - b.r) [b.x, b.vx] = [w - b.r, -Math.abs(b.vx) * 0.5]
        if (b.y < b.r) [b.y, b.vy] = [b.r, Math.abs(b.vy) * 0.5]
        if (b.y > h - b.r) [b.y, b.vy] = [h - b.r, -Math.abs(b.vy) * 0.5]
      }
    }

    const draw = () => {
      const { w, h } = sizeRef.current
      const dpr = canvas.width / Math.max(1, w)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (const b of bodiesRef.current) {
        if (itemArtState(b.item) === 'missing') continue
        drawBubble(ctx, b, hoverRef.current === b, periodRef.current)
      }
    }

    const loop = () => {
      frame += 1
      step()
      draw()
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [])

  function hitTest(x: number, y: number): Body | null {
    const bodies = bodiesRef.current
    for (let i = bodies.length - 1; i >= 0; i -= 1) {
      const b = bodies[i]!
      if (itemArtState(b.item) === 'missing') continue
      if ((b.x - x) ** 2 + (b.y - y) ** 2 <= b.r * b.r) return b
    }
    return null
  }

  function localPoint(e: PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect()
    // Mode ordinateur réduit : mesures de l'écran ramenées dans les unités de la page.
    const z = layoutZoom()
    return { x: (e.clientX - rect.left) / z, y: (e.clientY - rect.top) / z }
  }

  return (
    <div className="bubbles-stage" ref={wrapRef}>
      <canvas
        ref={canvasRef}
        className="bubbles-canvas"
        role="img"
        aria-label={`Bulles des ${items.length} cartes qui ont le plus bougé`}
        onPointerDown={(e) => {
          const p = localPoint(e)
          const body = hitTest(p.x, p.y)
          if (!body) return
          e.currentTarget.setPointerCapture(e.pointerId)
          dragRef.current = { body, dx: p.x - body.x, dy: p.y - body.y, moved: 0 }
        }}
        onPointerMove={(e) => {
          const p = localPoint(e)
          const drag = dragRef.current
          if (drag) {
            const { w, h } = sizeRef.current
            const nx = Math.min(w - drag.body.r, Math.max(drag.body.r, p.x - drag.dx))
            const ny = Math.min(h - drag.body.r, Math.max(drag.body.r, p.y - drag.dy))
            drag.moved += Math.abs(nx - drag.body.x) + Math.abs(ny - drag.body.y)
            drag.body.vx = (nx - drag.body.x) * 0.5
            drag.body.vy = (ny - drag.body.y) * 0.5
            drag.body.x = nx
            drag.body.y = ny
            return
          }
          const body = hitTest(p.x, p.y)
          hoverRef.current = body
          e.currentTarget.style.cursor = body ? 'pointer' : 'default'
          setHover(body ? { item: body.item, x: p.x, y: p.y } : null)
        }}
        onPointerUp={() => {
          const drag = dragRef.current
          dragRef.current = null
          if (drag && drag.moved < 6) onOpenItem(drag.body.item)
        }}
        onPointerLeave={() => {
          hoverRef.current = null
          setHover(null)
        }}
      />
      {hover ? (
        <div
          className="bubbles-tip"
          style={{
            left: Math.min(hover.x + 14, (sizeRef.current.w || 0) - 220),
            top: hover.y + 14,
          }}
        >
          <strong>{itemName(hover.item)}</strong>
          <span>{itemSub(hover.item)}</span>
          <span>
            {money(hover.item.eur)} ·{' '}
            <b className={hover.item.change >= 0 ? 'is-up' : 'is-down'}>
              {pctLabel(hover.item.change)}
            </b>
            {' · '}
            <span className="price-period">{periodLabel}</span>
          </span>
        </div>
      ) : null}
    </div>
  )
}

function drawBubble(ctx: CanvasRenderingContext2D, b: Body, hovered: boolean, periodLabel: string) {
  const up = b.item.change >= 0
  const strength = Math.min(1, Math.abs(b.item.change) / 40)
  const base = up ? [34, 197, 94] : [239, 68, 68]
  const [r, g, bl] = base as [number, number, number]

  const grad = ctx.createRadialGradient(b.x, b.y, b.r * 0.15, b.x, b.y, b.r)
  grad.addColorStop(0, `rgba(${r},${g},${bl},${0.05 + strength * 0.12})`)
  grad.addColorStop(0.75, `rgba(${r},${g},${bl},${0.16 + strength * 0.22})`)
  grad.addColorStop(1, `rgba(${r},${g},${bl},${0.55 + strength * 0.35})`)
  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
  ctx.fillStyle = grad
  ctx.fill()
  ctx.lineWidth = hovered ? 2.5 : 1.25
  ctx.strokeStyle = `rgba(${r},${g},${bl},${hovered ? 1 : 0.85})`
  ctx.stroke()

  const showImage = b.r >= BACKDROP_MIN_RADIUS
  const showName = b.r >= 40
  let textY = b.y

  const logo = b.item.series ? seriesLogo(b.item.series.setId) : null
  if (showImage && logo && logo.complete && logo.naturalWidth > 0) {
    // Bulle de série : logo entier, centré au-dessus du nom.
    const maxW = b.r * 1.25
    const maxH = b.r * (showName ? 0.55 : 0.7)
    const k = Math.min(maxW / logo.naturalWidth, maxH / logo.naturalHeight)
    const w = logo.naturalWidth * k
    const h = logo.naturalHeight * k
    const top = b.y - b.r * (showName ? 0.62 : 0.45)
    ctx.drawImage(logo, b.x - w / 2, top, w, h)
    textY = top + h + Math.max(10, b.r * 0.16)
  } else if (showImage) {
    const img = cardImage(b.item.card)
    const ir = b.r * (showName ? 0.32 : 0.38)
    const iy = b.y - b.r * (showName ? 0.36 : 0.22)
    if (img && img.complete && img.naturalWidth > 0) {
      ctx.save()
      ctx.beginPath()
      ctx.arc(b.x, iy, ir, 0, Math.PI * 2)
      ctx.clip()
      // Recadre sur le haut de l'illustration de la carte.
      const sw = img.naturalWidth * 0.62
      const sh = sw
      const sx = (img.naturalWidth - sw) / 2
      const sy = img.naturalHeight * 0.11
      ctx.drawImage(img, sx, sy, sw, sh, b.x - ir, iy - ir, ir * 2, ir * 2)
      ctx.restore()
    }
    textY = iy + ir + Math.max(10, b.r * 0.2)
  }

  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = '#f4f1ec'

  if (showName) {
    const nameSize = Math.max(10, Math.min(15, b.r * 0.2))
    ctx.font = `600 ${nameSize}px "DM Sans", system-ui, sans-serif`
    const name = itemName(b.item)
    // Le numéro reste toujours visible quand deux bulles portent le même nom.
    const suffix = b.item.dup ? ` #${b.item.card.number}` : ''
    const maxW = b.r * 1.6
    let label = name
    while (label.length > 3 && ctx.measureText(label + suffix).width > maxW)
      label = label.slice(0, -1)
    label = (label !== name ? `${label.trimEnd()}…` : label) + suffix
    ctx.fillText(label, b.x, textY)
    textY += nameSize * 1.15
  }

  const pctSize = Math.max(10, Math.min(22, b.r * (showImage ? 0.26 : 0.42)))
  ctx.font = `700 ${pctSize}px "DM Sans", system-ui, sans-serif`
  const pctY = showImage || showName ? textY + pctSize * 0.15 : b.y
  ctx.fillText(pctLabel(b.item.change), b.x, pctY)
  const periodSize = Math.max(8, Math.min(11, b.r * 0.14))
  ctx.font = `600 ${periodSize}px "DM Sans", system-ui, sans-serif`
  ctx.fillStyle = 'rgba(244, 241, 236, 0.88)'
  ctx.fillText(periodLabel, b.x, pctY + pctSize * 0.85)
}
