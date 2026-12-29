import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { CardVariant } from '../types'
import type { CustomList } from '../hooks/useCustomLists'
import { listItemKey } from '../hooks/useCustomLists'
import { layoutZoom } from '../utils/layoutWidth'

interface Props {
  lists: CustomList[]
  setId: string
  cardId: string
  variant?: CardVariant
  createList: (name: string) => string
  addCard: (listId: string, setId: string, cardId: string, variant: CardVariant) => void
  removeCard: (listId: string, setId: string, cardId: string, variant: CardVariant) => void
  compact?: boolean
}

export function AddToListMenu({
  lists,
  setId,
  cardId,
  variant = 'normal',
  createList,
  addCard,
  removeCard,
}: Props) {
  const [open, setOpen] = useState(false)
  const [draftName, setDraftName] = useState('')
  const [toast, setToast] = useState<string | null>(null)
  const [coords, setCoords] = useState<{ top: number; left: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const key = listItemKey(setId, cardId, variant)
  const inAny = lists.some((list) => list.selected.includes(key))

  function placeMenu() {
    const btn = triggerRef.current
    if (!btn) return
    // Mode ordinateur réduit : mesures de l'écran ramenées dans les unités de la page.
    const z = layoutZoom()
    const r = btn.getBoundingClientRect()
    const rect = { top: r.top / z, bottom: r.bottom / z, left: r.left / z, right: r.right / z }
    const innerW = window.innerWidth / z
    const innerH = window.innerHeight / z
    const menuWidth = 260
    const gap = 6
    const left = Math.min(Math.max(8, rect.right - menuWidth), innerW - menuWidth - 8)
    const below = rect.bottom + gap
    const estimatedHeight = 220
    const top =
      below + estimatedHeight > innerH - 8
        ? Math.max(8, rect.top - estimatedHeight - gap)
        : below
    setCoords({ top, left })
  }

  useLayoutEffect(() => {
    if (!open) {
      setCoords(null)
      return
    }
    placeMenu()
  }, [open])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: MouseEvent) => {
      const target = event.target as Node
      if (triggerRef.current?.contains(target)) return
      if (menuRef.current?.contains(target)) return
      setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false)
    }
    const onReposition = () => placeMenu()
    window.addEventListener('mousedown', onPointer)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onReposition)
    window.addEventListener('scroll', onReposition, true)
    return () => {
      window.removeEventListener('mousedown', onPointer)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onReposition)
      window.removeEventListener('scroll', onReposition, true)
    }
  }, [open])

  function flash(message: string) {
    setToast(message)
    window.setTimeout(() => setToast(null), 1400)
  }

  function handleToggle(list: CustomList) {
    const has = list.selected.includes(key)
    if (has) {
      removeCard(list.id, setId, cardId, variant)
      flash(`Retiré de « ${list.name} »`)
    } else {
      addCard(list.id, setId, cardId, variant)
      flash(`Ajouté à « ${list.name} »`)
    }
  }

  function handleCreate() {
    const id = createList(draftName.trim() || 'Achats')
    addCard(id, setId, cardId, variant)
    setDraftName('')
    setOpen(false)
    flash('Ajouté à la nouvelle liste')
  }

  const menu =
    open && coords
      ? createPortal(
          <div
            ref={menuRef}
            className="add-list-dropdown add-list-dropdown-portal"
            role="menu"
            style={{ top: coords.top, left: coords.left }}
            onClick={(e) => e.stopPropagation()}
          >
            {lists.length === 0 ? (
              <p className="add-list-empty">Aucune liste pour l’instant.</p>
            ) : (
              <ul className="add-list-options">
                {lists.map((list) => {
                  const checked = list.selected.includes(key)
                  return (
                    <li key={list.id}>
                      <button
                        type="button"
                        role="menuitemcheckbox"
                        aria-checked={checked}
                        className={checked ? 'add-list-option active' : 'add-list-option'}
                        onClick={() => handleToggle(list)}
                      >
                        <span>{checked ? '✓' : '+'}</span>
                        <span>{list.name}</span>
                        <small>{list.selected.length}</small>
                      </button>
                    </li>
                  )
                })}
              </ul>
            )}
            <div className="add-list-create">
              <input
                type="text"
                value={draftName}
                onChange={(e) => setDraftName(e.target.value)}
                placeholder="Nouvelle liste…"
                aria-label="Nom de la nouvelle liste"
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleCreate()
                }}
              />
              <button type="button" className="btn primary" onClick={handleCreate}>
                Créer
              </button>
            </div>
          </div>,
          document.body,
        )
      : null

  return (
    <div className="add-list-menu compact">
      <button
        ref={triggerRef}
        type="button"
        className={inAny ? 'btn ghost add-list-trigger is-on' : 'btn ghost add-list-trigger'}
        aria-expanded={open}
        aria-label={inAny ? 'Dans une liste' : 'Ajouter à une liste'}
        title={inAny ? 'Dans une liste' : 'Ajouter à une liste'}
        onClick={(e) => {
          e.preventDefault()
          e.stopPropagation()
          setOpen((v) => !v)
        }}
      >
        <svg className="tile-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
          <path
            d="M12 20.5s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7.6a4.3 4.3 0 0 1 7.5 2.7c0 5.6-7.5 10.2-7.5 10.2z"
            fill={inAny ? 'currentColor' : 'none'}
            stroke="currentColor"
            strokeWidth="2"
            strokeLinejoin="round"
          />
        </svg>
      </button>
      {toast && <span className="add-list-toast">{toast}</span>}
      {menu}
    </div>
  )
}
