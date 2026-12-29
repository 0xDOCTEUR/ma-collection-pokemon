import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

interface Props {
  className?: string
  as?: 'div' | 'ul'
  children: ReactNode
}

/** Bande horizontale qui défile avec deux petites flèches, sans barre de défilement. */
export function ScrollRow({ className, as = 'div', children }: Props) {
  const ref = useRef<HTMLDivElement & HTMLUListElement>(null)
  const [canLeft, setCanLeft] = useState(false)
  const [canRight, setCanRight] = useState(false)

  // Garde-fou contre l'oscillation : afficher les flèches rétrécit la bande, ce qui peut faire
  // tenir les tuiles, donc cacher les flèches, donc élargir la bande… (vu en quittant le plein
  // écran sur téléphone : les tuiles « tremblaient »). Si l'état bascule en boucle, on garde
  // les flèches tant que la largeur ne change pas vraiment.
  const [locked, setLocked] = useState(false)
  const flips = useRef<number[]>([])
  const lastHas = useRef<boolean | null>(null)
  const lockWidth = useRef(0)

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    const left = el.scrollLeft > 4
    const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
    const has = left || right
    const outer = el.parentElement?.clientWidth ?? 0
    if (lockWidth.current && Math.abs(outer - lockWidth.current) > 24) {
      lockWidth.current = 0
      flips.current = []
      setLocked(false)
    }
    if (lastHas.current != null && has !== lastHas.current) {
      const now = performance.now()
      flips.current = [...flips.current.filter((t) => now - t < 1000), now]
      if (flips.current.length >= 4 && !lockWidth.current) {
        lockWidth.current = outer
        setLocked(true)
      }
    }
    lastHas.current = has
    setCanLeft(left)
    setCanRight(right)
  }, [])

  useEffect(() => {
    const el = ref.current
    if (!el) return
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [update, children])

  const step = (dir: 1 | -1) => {
    const el = ref.current
    if (!el) return
    // Une « page » entière : les tuiles sont dimensionnées pour tomber juste, jamais coupées.
    const gap = parseFloat(getComputedStyle(el).columnGap || '0') || 0
    el.scrollBy({ left: dir * (el.clientWidth + gap), behavior: 'smooth' })
  }

  const Tag = as
  const showArrows = canLeft || canRight || locked
  return (
    <div className={showArrows ? 'scroll-row has-arrows' : 'scroll-row'}>
      {/* Les flèches gardent leur place (à côté des tuiles, jamais dessus) : au bout de la
          bande elles s'effacent, et un clic à cet endroit n'ouvre rien. */}
      {showArrows ? (
        <button
          type="button"
          className={canLeft ? 'scroll-row-arrow is-left' : 'scroll-row-arrow is-left is-off'}
          aria-label="Défiler vers la gauche"
          disabled={!canLeft}
          onClick={() => step(-1)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="m14 6-6 6 6 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : null}
      <Tag ref={ref} className={className}>
        {children}
      </Tag>
      {showArrows ? (
        <button
          type="button"
          className={canRight ? 'scroll-row-arrow is-right' : 'scroll-row-arrow is-right is-off'}
          aria-label="Défiler vers la droite"
          disabled={!canRight}
          onClick={() => step(1)}
        >
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path
              d="m10 6 6 6-6 6"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.6"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>
        </button>
      ) : null}
    </div>
  )
}
