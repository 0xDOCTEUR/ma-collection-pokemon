import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { SETS } from '../sets'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'
import { toEur } from '../utils/psaHunt'

export interface PreviewCard {
  name: string
  number: string
  image?: string
  eur: number | null
}

const localCache = new Map<string, Promise<PreviewCard[]>>()

/** Cartes les plus chères d'une série locale (fichier public/data/sets). */
function loadLocalTop(setId: string, count: number): Promise<PreviewCard[]> {
  const set = SETS.find((s) => s.id === setId)
  if (!set) return Promise.resolve([])
  let req = localCache.get(setId)
  if (!req) {
    req = fetch(set.dataUrl)
      .then((r) => (r.ok ? r.json() : []))
      .then(
        (
          cards: {
            name: string
            number: string
            imageSmall?: string
            prices?: { eur: number | null } | null
            cardmarketPrices?: { eur: number | null } | null
          }[],
        ) =>
          cards
            .map((c) => ({
              name: c.name,
              number: c.number,
              image: c.imageSmall,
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
  const fromIndex = (() => {
    if (!setId || !index) return []
    const seen = new Set<string>()
    return index
      .filter((e) => e.collectionSetId === setId && e.priceUsd)
      .sort((a, b) => (b.priceUsd ?? 0) - (a.priceUsd ?? 0))
      .filter((e) => {
        const k = e.numberKey
        if (seen.has(k)) return false
        seen.add(k)
        return true
      })
      .slice(0, count)
      .map((e) => ({
        name: e.name,
        number: e.number,
        image: e.image,
        eur: toEur(e.priceUsd ?? null),
      }))
  })()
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
  const width = Math.min(520, window.innerWidth - 24)
  const left = Math.max(
    12,
    Math.min(rect.left + rect.width / 2 - width / 2, window.innerWidth - width - 12),
  )
  const ref = useRef<HTMLDivElement>(null)
  const [height, setHeight] = useState(400)
  useLayoutEffect(() => {
    if (ref.current) setHeight(ref.current.offsetHeight)
  }, [cards])
  // Sous la tuile s'il y a la place, sinon au-dessus, sinon le plus haut possible à l'écran.
  const vh = window.innerHeight
  const top =
    rect.bottom + 8 + height <= vh - 8
      ? rect.bottom + 8
      : rect.top - 8 - height >= 8
        ? rect.top - 8 - height
        : Math.max(8, vh - height - 8)
  const style = { left, width, top }
  return createPortal(
    <div ref={ref} className="set-preview" style={style} role="tooltip">
      <strong className="set-preview-title">Cartes phares · {title}</strong>
      {cards == null ? (
        <p className="set-preview-empty">Chargement…</p>
      ) : cards.length === 0 ? (
        <p className="set-preview-empty">Pas encore de prix pour cette série.</p>
      ) : (
        <ul className="set-preview-grid">
          {cards.map((c) => (
            <li key={c.number + c.name}>
              {c.image ? <img src={c.image} alt="" loading="lazy" /> : <span className="ph" />}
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
