import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useNarrow } from '../hooks/useNarrow'

const KEY = 'pokedoc-save-reminder'
const MIN_CARDS = 3

/** Téléphone, sans compte : prévient une fois que la collection n'existe que sur cet appareil. */
export function SaveReminder({ owned, onConnect }: { owned: number; onConnect: () => void }) {
  const narrow = useNarrow()
  const [closed, setClosed] = useState(() => {
    try {
      return localStorage.getItem(KEY) === '1'
    } catch {
      return false
    }
  })
  if (!narrow || closed || owned < MIN_CARDS) return null
  const close = () => {
    setClosed(true)
    try {
      localStorage.setItem(KEY, '1')
    } catch {
      /* stockage indisponible */
    }
  }
  return createPortal(
    <div className="save-reminder" role="status">
      <p>Ta collection est enregistrée uniquement sur ce téléphone.</p>
      <button
        type="button"
        className="save-reminder-go"
        onClick={() => {
          close()
          onConnect()
        }}
      >
        Sauvegarder
      </button>
      <button type="button" className="save-reminder-close" onClick={close} aria-label="Plus tard">
        ✕
      </button>
    </div>,
    document.body,
  )
}
