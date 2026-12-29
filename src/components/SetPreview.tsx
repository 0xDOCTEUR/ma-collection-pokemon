import { DATA_VERSION } from '../api/pokemon'
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useNarrow } from '../hooks/useNarrow'
import { createPortal } from 'react-dom'
import { SETS } from '../sets'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'
import { cardImageUrl, isStampedPrinting, toEur } from '../utils/psaHunt'
import {
  FRENCH_SETS,
  fetchTcgdexFrenchSet,
  normalizeCardNum,
  type TcgdexFrenchCardInfo,
} from '../utils/frenchSets'
import { layoutZoom } from '../utils/layoutWidth'

export interface PreviewCard {
  name: string
  number: string
  image?: string
  /** Image de secours si la première ne se charge pas. */
  fallback?: string
  eur: number | null
}

/** Séries internationales dont les motifs Master Ball / Poké Ball n'existent qu'au Japon. */
const JAPAN_ONLY_BALL_PATTERNS = new Set(['sv3pt5'])

const localCache = new Map<string, Promise<PreviewCard[]>>()

/** Cartes les plus chères d'une série locale (fichier public/data/sets). */
function loadLocalTop(setId: string, count: number): Promise<PreviewCard[]> {
  const set = SETS.find((s) => s.id === setId)
  if (!set) return Promise.resolve([])
  let req = localCache.get(setId)
  if (!req) {
    req = fetch(`${set.dataUrl}${set.dataUrl.includes('?') ? '&' : '?'}v=${DATA_VERSION}`)
      .then((r) => (r.ok ? r.json() : []))
      .then(
        (
          cards: {
            name: string
            number: string
            imageSmall?: string
            imageFallback?: string
            prices?: { eur: number | null } | null
            cardmarketPrices?: { eur: number | null } | null
          }[],
        ) =>
          cards
            .map((c) => ({
              name: c.name,
              number: c.number,
              image: c.imageSmall,
              fallback: c.imageFallback,
              eur: Math.max(c.cardmarketPrices?.eur ?? 0, c.prices?.eur ?? 0) || null,
            }))
            .sort((a, b) => (b.eur ?? 0) - (a.eur ?? 0)),
      )
      .catch(() => [])
    localCache.set(setId, req)
  }
  return req.then((list) => list.slice(0, count))
}

/** Les cartes phares d'une série : catalogue PSA, sinon fichier local. */
export function useSetTopCards(
  setId: string | null,
  index: HuntSearchEntry[] | undefined,
  count = 10,
): PreviewCard[] | null {
  const [local, setLocal] = useState<{ id: string; cards: PreviewCard[] } | null>(null)
  // Noms et images de la version française (TCGdex) : plus fiables que les photos du catalogue.
  const [fr, setFr] = useState<{ id: string; map: Map<string, TcgdexFrenchCardInfo> } | null>(null)
  useEffect(() => {
    if (!setId || !FRENCH_SETS[setId]) return
    let alive = true
    fetchTcgdexFrenchSet(setId).then((map) => alive && map && setFr({ id: setId, map }))
    return () => {
      alive = false
    }
  }, [setId])
  // Calcul mémorisé : sans ça, tout l'index était reparcouru à chaque survol de tuile.
  const fromIndex = useMemo(() => {
    if (!setId || !index) return []
    // Une ligne par impression recherchée : la normale, et les motifs Master Ball / Poké Ball
    // (bien plus chers sur 151, Évolutions Prismatiques…). Les reverses simples et les
    // versions tamponnées ne sont pas des cartes phares.
    const items: (PreviewCard & { key: string })[] = []
    for (const e of index) {
      if (e.collectionSetId !== setId) continue
      for (const p of e.prices ?? []) {
        const variant = /master\s*ball/i.test(p.printing)
          ? 'Master Ball'
          : /pok[eé]\s*ball/i.test(p.printing)
            ? 'Poké Ball'
            : p.printing === '' || (/holo/i.test(p.printing) && !/reverse/i.test(p.printing))
              ? ''
              : null
        if (variant == null || isStampedPrinting(p.printing)) continue
        // Motifs Master Ball / Poké Ball de 151 : exclusifs à la version japonaise (sv2a),
        // ils n'existent ni en français ni en anglais.
        if (variant && JAPAN_ONLY_BALL_PATTERNS.has(e.huntSetId)) continue
        const frInfo = fr?.id === setId ? fr.map.get(normalizeCardNum(e.number)) : undefined
        const name = frInfo?.name ?? e.name
        items.push({
          key: `${e.numberKey}|${variant}`,
          name: variant ? `${name} (${variant})` : name,
          number: e.number,
          image: frInfo?.imageSmall || e.image,
          // Photo du catalogue (CardPrice) si l'image TCGdex manque.
          fallback: cardImageUrl(e.cardId) ?? (frInfo?.imageSmall ? e.image : undefined),
          eur: toEur(p.usd),
        })
      }
    }
    const seen = new Set<string>()
    return items
      .sort((a, b) => (b.eur ?? 0) - (a.eur ?? 0))
      .filter((c) => (seen.has(c.key) ? false : (seen.add(c.key), true)))
      .slice(0, count)
      .map(({ key: _key, ...c }) => c)
  }, [setId, index, fr, count])
  const needLocal = Boolean(setId) && fromIndex.length === 0
  useEffect(() => {
    if (!setId || !needLocal) return
    let alive = true
    loadLocalTop(setId, count).then((cards) => alive && setLocal({ id: setId, cards }))
    return () => {
      alive = false
    }
  }, [setId, needLocal, count])
  if (!setId) return null
  if (fromIndex.length) return fromIndex
  return local?.id === setId ? local.cards : null
}

const euro = (n: number | null) =>
  n == null ? '' : `${n >= 100 ? Math.round(n) : n.toFixed(2).replace('.', ',')} €`

/** Aperçu flottant des cartes phares, ancré sur la tuile survolée. */
export function SetPreviewPopover({
  rect,
  title,
  cards,
}: {
  rect: DOMRect
  title: string
  cards: PreviewCard[] | null
}) {
  const narrow = useNarrow()
  // Zone réellement visible : sur téléphone en « version ordinateur » (ou après un zoom), elle
  // est plus petite que la page, et l'aperçu doit y tenir, pas seulement dans la page.
  // Mode ordinateur réduit (plein écran sur téléphone) : les mesures de l'écran sont réduites
  // par le zoom de la page, on les ramène dans les unités de la page.
  const z = layoutZoom()
  const vv = window.visualViewport
  const ox = (vv?.offsetLeft ?? 0) / z
  const oy = (vv?.offsetTop ?? 0) / z
  const vw = (vv?.width ?? window.innerWidth) / z
  const vh = (vv?.height ?? window.innerHeight) / z
  const width = narrow ? vw - 16 : Math.min(520, vw - 24)
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(400)
  useLayoutEffect(() => {
    // Hauteur naturelle (même si l'aperçu est réduit avec défilement).
    if (ref.current) setHeight(ref.current.scrollHeight)
  }, [cards])
  // Jamais par-dessus la tuile survolée : dessous, sinon dessus, sinon à côté,
  // sinon du côté le plus grand en hauteur réduite (on fait défiler l'aperçu).
  // Tuile ramenée dans le repère de la zone visible.
  rect = new DOMRect(rect.left / z - ox, rect.top / z - oy, rect.width / z, rect.height / z)
  const gap = 8
  const centeredLeft = Math.max(
    12,
    Math.min(rect.left + rect.width / 2 - width / 2, vw - width - 12),
  )
  const spaceBelow = vh - rect.bottom - gap * 2
  const spaceAbove = rect.top - gap * 2
  let left = centeredLeft
  let top: number
  let maxHeight: number | undefined
  if (height <= spaceBelow) top = rect.bottom + gap
  else if (height <= spaceAbove) top = rect.top - gap - height
  else if (rect.right + gap + width <= vw - 12 || rect.left - gap - width >= 12) {
    left = rect.right + gap + width <= vw - 12 ? rect.right + gap : rect.left - gap - width
    const h = Math.min(height, vh - gap * 2)
    top = Math.max(gap, Math.min(rect.top + rect.height / 2 - h / 2, vh - h - gap))
    maxHeight = vh - gap * 2
  } else if (spaceBelow >= spaceAbove) {
    top = rect.bottom + gap
    maxHeight = Math.max(120, spaceBelow)
  } else {
    maxHeight = Math.max(120, spaceAbove)
    top = rect.top - gap - maxHeight
  }
  if (narrow) {
    // Téléphone : une seule rangée à faire glisser, au-dessus ou au-dessous de la tuile, en
    // laissant libre la barre d'onglets. Jamais de défilement vertical dans l'aperçu.
    const bottom = vh - 72
    left = 8
    top =
      rect.bottom + gap + height <= bottom || bottom - rect.bottom > rect.top
        ? Math.min(rect.bottom + gap, bottom - height)
        : Math.max(gap, rect.top - gap - height)
    maxHeight = undefined
  }
  const style = {
    left: left + ox,
    width,
    top: top + oy,
    maxHeight,
    overflowY: maxHeight ? ('auto' as const) : undefined,
  }
  return createPortal(
    <div ref={ref} className="set-preview" style={style} role="tooltip">
      <strong className="set-preview-title">Cartes phares · {title}</strong>
      {cards == null ? (
        // Emplacements vides de la taille finale : l'aperçu ne saute plus quand les cartes arrivent.
        <ul className="set-preview-grid is-loading" aria-label="Chargement…">
          {Array.from({ length: 10 }, (_, i) => (
            <li key={i}>
              <span className="ph" />
              <span className="set-preview-name">&nbsp;</span>
              <span className="set-preview-price">&nbsp;</span>
            </li>
          ))}
        </ul>
      ) : cards.length === 0 ? (
        <p className="set-preview-empty">Pas encore de prix pour cette série.</p>
      ) : (
        <ul className="set-preview-grid">
          {cards.map((c) => (
            <li key={c.number + c.name}>
              {c.image ? (
                <img
                  src={c.image}
                  alt=""
                  loading="lazy"
                  onError={(ev) => {
                    // Image française, puis photo du catalogue, puis image anglaise TCGdex.
                    const img = ev.currentTarget
                    const chain = [
                      c.fallback,
                      c.image?.includes('assets.tcgdex.net/fr/')
                        ? c.image.replace('/fr/', '/en/')
                        : undefined,
                    ].filter(Boolean) as string[]
                    const step = Number(img.dataset.fb ?? '0')
                    if (step < chain.length) {
                      img.dataset.fb = String(step + 1)
                      img.src = chain[step]
                    } else {
                      img.style.visibility = 'hidden'
                    }
                  }}
                />
              ) : (
                <span className="ph" />
              )}
              <span className="set-preview-name">{c.name}</span>
              <span className="set-preview-price">{euro(c.eur)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>,
    document.body,
  )
}
