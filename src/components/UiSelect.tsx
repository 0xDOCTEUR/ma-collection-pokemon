import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { layoutZoom } from '../utils/layoutWidth'

export interface UiOption<T extends string> {
  value: T
  label: string
}

interface Props<T extends string> {
  value: T
  options: UiOption<T>[]
  onChange: (value: T) => void
  /** Nom lu par les lecteurs d'écran quand aucune étiquette visible n'accompagne le menu. */
  ariaLabel?: string
  disabled?: boolean
}

/**
 * Menu déroulant au style du site (même bouton et même liste que le menu des raretés),
 * à la place du menu natif du téléphone, pour les tris et les filtres de tous les onglets.
 */
export function UiSelect<T extends string>({ value, options, onChange, ariaLabel, disabled }: Props<T>) {
  const [open, setOpen] = useState(false)
  const [alignRight, setAlignRight] = useState(false)
  const [openUp, setOpenUp] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const current = options.find((o) => o.value === value)

  useEffect(() => {
    if (!open) return
    const close = (e: Event) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false)
    document.addEventListener('mousedown', close)
    document.addEventListener('touchstart', close)
    document.addEventListener('keydown', esc)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('touchstart', close)
      document.removeEventListener('keydown', esc)
    }
  }, [open])

  // La liste s'ouvre vers la droite ; si elle sortirait de l'écran, elle s'aligne sur le bord droit.
  useLayoutEffect(() => {
    if (!open || !listRef.current || !ref.current) return
    const z = layoutZoom()
    const r = ref.current.getBoundingClientRect()
    const box = { top: r.top / z, bottom: r.bottom / z, left: r.left / z }
    const width = listRef.current.offsetWidth
    setAlignRight(box.left + width > window.innerWidth / z - 8)
    // Pas la place en dessous (barre de navigation du téléphone comprise) : la liste s'ouvre vers le haut.
    const height = listRef.current.offsetHeight
    const below = window.innerHeight / z - box.bottom - 90
    setOpenUp(below < height && box.top > below)
    listRef.current.querySelector<HTMLElement>('.is-on')?.scrollIntoView({ block: 'nearest' })
  }, [open])

  return (
    <div className="rarity-select ui-select" ref={ref}>
      <button
        type="button"
        className="rarity-select-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel ? `${ariaLabel} : ${current?.label ?? ''}` : undefined}
        disabled={disabled}
        onClick={() => setOpen((v) => !v)}
      >
        <span className="ui-select-value">{current?.label ?? ''}</span>
        <svg width="12" height="12" viewBox="0 0 24 24" aria-hidden="true">
          <path d="m6 9 6 6 6-6" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
        </svg>
      </button>
      {open ? (
        <ul
          ref={listRef}
          className={
            'rarity-select-list ui-select-list' + (alignRight ? ' is-right' : '') + (openUp ? ' is-up' : '')
          }
          role="listbox"
        >
          {options.map((o) => (
            <li key={o.value}>
              <button
                type="button"
                role="option"
                aria-selected={o.value === value}
                className={o.value === value ? 'is-on' : undefined}
                onClick={() => {
                  onChange(o.value)
                  setOpen(false)
                }}
              >
                <span className="ui-select-check" aria-hidden="true">
                  {o.value === value ? '✓' : ''}
                </span>
                {o.label}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}
