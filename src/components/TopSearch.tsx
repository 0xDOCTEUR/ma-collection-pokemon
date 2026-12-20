import { createContext, useContext, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/**
 * Emplacement unique de la recherche, en haut de chaque page (à côté du bouton Retour).
 * Chaque page y place sa propre barre : même endroit partout, seul ce qui est filtré change.
 */
export const SearchSlotContext = createContext<HTMLElement | null>(null)

export function TopSearch({ children }: { children: ReactNode }) {
  const slot = useContext(SearchSlotContext)
  return slot ? createPortal(children, slot) : <>{children}</>
}
