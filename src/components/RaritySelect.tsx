import { useEffect, useRef, useState } from 'react'

type Shape = 'circle' | 'diamond' | 'star' | 'sparkle'
interface RarityMark {
  shape: Shape
  count: number
  color: string
  text?: string
}

const WHITE = '#f4f1ec'
const SILVER = '#c9d1db'
const GOLD = '#f0c24b'

/** Symbole imprimé en bas des cartes pour chaque rareté (ère Écarlate et Violet). */
export function rarityMark(rarity: string): RarityMark | null {
  const r = rarity
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (/^(commune|common)$/.test(r)) return { shape: 'circle', count: 1, color: WHITE }
  if (/^(peu commune|uncommon)$/.test(r)) return { shape: 'diamond', count: 1, color: WHITE }
  if (/hyper/.test(r)) return { shape: 'star', count: 3, color: GOLD }
  if (/(illustration speciale|special illustration)/.test(r))
    return { shape: 'star', count: 2, color: GOLD }
  if (/illustration/.test(r)) return { shape: 'star', count: 1, color: GOLD }
  if (/(chromatique|shiny).*(ultra)/.test(r)) return { shape: 'sparkle', count: 2, color: GOLD }
  if (/(chromatique|shiny)/.test(r)) return { shape: 'sparkle', count: 1, color: GOLD }
  if (/ultra/.test(r)) return { shape: 'star', count: 2, color: SILVER }
  if (/double/.test(r)) return { shape: 'star', count: 2, color: WHITE }
  if (/ace/.test(r)) return { shape: 'star', count: 0, color: GOLD, text: 'ACE' }
  if (/promo/.test(r)) return { shape: 'star', count: 1, color: WHITE, text: 'PROMO' }
  if (/rare/.test(r)) return { shape: 'star', count: 1, color: WHITE }
  return null
}

function Glyph({ shape, color }: { shape: Shape; color: string }) {
  const common = { width: 12, height: 12, viewBox: '0 0 24 24', 'aria-hidden': true } as const
  if (shape === 'circle')
    return (
      <svg {...common}>
        <circle cx="12" cy="12" r="8" fill={color} />
      </svg>
    )
  if (shape === 'diamond')
    return (
      <svg {...common}>
        <path d="M12 3 21 12 12 21 3 12z" fill={color} />
      </svg>
    )
  if (shape === 'sparkle')
    return (
      <svg {...common}>
        <path
          d="M12 2c.8 5.2 4.8 9.2 10 10-5.2.8-9.2 4.8-10 10-.8-5.2-4.8-9.2-10-10 5.2-.8 9.2-4.8 10-10z"
          fill={color}
        />
      </svg>
    )
  return (
    <svg {...common}>
      <path
        d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.4l-5.9 3.1 1.2-6.5-4.8-4.6 6.6-.9z"
        fill={color}
      />
    </svg>
  )
}

/** Abréviation utilisée par les collectionneurs (souvent venue du japonais). */
export function rarityCode(rarity: string): string | null {
  const r = rarity
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (/^(commune|common)$/.test(r)) return 'C'
  if (/^(peu commune|uncommon)$/.test(r)) return 'U'
  if (/hyper/.test(r)) return 'UR'
  if (/(illustration speciale|special illustration)/.test(r)) return 'SAR'
  if (/illustration/.test(r)) return 'AR'
  if (/(chromatique|shiny).*ultra/.test(r)) return 'SSR'
  if (/(chromatique|shiny)/.test(r)) return 'S'
  if (/ultra/.test(r)) return 'SR'
  if (/double/.test(r)) return 'RR'
  if (/ace/.test(r)) return 'ACE'
  if (/^rare$/.test(r)) return 'R'
  return null
}

export function RarityIcon({ rarity }: { rarity: string }) {
  const mark = rarityMark(rarity)
  if (!mark) return <span className="rarity-icon is-empty" aria-hidden="true" />
  return (
    <span className="rarity-icon" aria-hidden="true">
      {mark.text ? (
        <b style={{ color: mark.color }}>{mark.text}</b>
      ) : (
        Array.from({ length: mark.count }, (_, i) => (
          <Glyph key={i} shape={mark.shape} color={mark.color} />
        ))
      )}
    </span>
  )
}

/** Menu « Toutes les raretés » avec le symbole de chaque rareté, comme sur les cartes. */
export function RaritySelect({
  value,
  options,
  onChange,
}: {
  value: string
  options: string[]
  onChange: (value: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  const pick = (v: string) => {
    onChange(v)
    setOpen(false)
  }

  return (
    <div className="rarity-select" ref={ref}>
      <button
        type="button"
        className="rarity-select-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {value !== 'all' ? <RarityIcon rarity={value} /> : null}
        <span>{value === 'all' ? 'Toutes les raretés' : value}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="m6 9 6 6 6-6"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.6"
            strokeLinecap="round"
          />
        </svg>
      </button>
      {open ? (
        <ul className="rarity-select-list" role="listbox">
          <li>
            <button
              type="button"
              role="option"
              aria-selected={value === 'all'}
              className={value === 'all' ? 'is-on' : undefined}
              onClick={() => pick('all')}
            >
              <span className="rarity-icon is-empty" aria-hidden="true" />
              Toutes les raretés
            </button>
          </li>
          {options.map((r) => (
            <li key={r}>
              <button
                type="button"
                role="option"
                aria-selected={value === r}
                className={value === r ? 'is-on' : undefined}
                onClick={() => pick(r)}
              >
                <RarityIcon rarity={r} />
                <span className="rarity-name">{r}</span>
                {rarityCode(r) ? <span className="rarity-code">{rarityCode(r)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
