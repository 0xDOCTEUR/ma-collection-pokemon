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

  const update = useCallback(() => {
    const el = ref.current
    if (!el) return
    setCanLeft(el.scrollLeft > 4)
    setCanRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4)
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
  return (
    <div className="scroll-row">
      {canLeft ? (
        <button
          type="button"
          className="scroll-row-arrow is-left"
          aria-label="Défiler vers la gauche"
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
      {canRight ? (
        <button
          type="button"
          className="scroll-row-arrow is-right"
          aria-label="Défiler vers la droite"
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
