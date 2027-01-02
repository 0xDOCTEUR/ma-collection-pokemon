import { useEffect, useId, useRef, useState, type ReactNode } from 'react'

/**
 * Barre de filtres commune (Design System) : une seule ligne compacte.
 * À gauche, l'essentiel (vue, recherche, tri) ; à droite, un bouton « Filtres »
 * qui ouvre un menu avec les critères secondaires (langue, série, état…).
 * Rien n'est supprimé : les critères sont seulement rangés dans le menu.
 */
export function FilterBar({
  children,
  filters,
  active = 0,
  end,
  label = 'Filtres',
}: {
  /** Partie gauche, toujours visible. */
  children?: ReactNode
  /** Critères secondaires, rangés dans le menu « Filtres ». */
  filters?: ReactNode
  /** Nombre de critères secondaires réglés (pastille sur le bouton). */
  active?: number
  /** Boutons à droite, à côté de « Filtres » (ex. « Plein écran »). */
  end?: ReactNode
  label?: string
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  const popId = useId()

  useEffect(() => {
    if (!open) return
    const onDown = (e: PointerEvent) => {
      const t = e.target as HTMLElement
      // Les menus déroulants du site s'ouvrent dans le menu : un clic dedans ne le ferme pas.
      if (ref.current?.contains(t) || t.closest?.('.ui-select-list, .rarity-select-list')) return
      setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div className="fbar" ref={ref}>
      <div className="fbar-main">{children}</div>
      {filters || end ? (
        <div className="fbar-end">
          {end}
          {filters ? (
            <button
              type="button"
              className={'fbar-btn' + (open || active ? ' is-on' : '')}
              aria-expanded={open}
              aria-controls={popId}
              onClick={() => setOpen((v) => !v)}
            >
              <FilterIcon />
              {label}
              {active ? <span className="fbar-count">{active}</span> : null}
            </button>
          ) : null}
        </div>
      ) : null}
      {filters && open ? (
        <div className="fbar-pop" id={popId} role="dialog" aria-label={label}>
          {filters}
        </div>
      ) : null}
    </div>
  )
}

/** Un critère du menu « Filtres » : un titre discret et ses réglages. */
export function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="fbar-group">
      <span className="fbar-label">{label}</span>
      <div className="fbar-field">{children}</div>
    </div>
  )
}

function FilterIcon() {
  return (
    <svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h16M7 12h10M10 18h4" />
    </svg>
  )
}
