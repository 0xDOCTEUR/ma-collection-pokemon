import { startTransition, useEffect, useRef, useState, type InputHTMLAttributes } from 'react'
import { SEARCH_DEBOUNCE_MS } from '../search'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'value' | 'onChange'> {
  value: string
  onChange: (value: string) => void
  /** Délai avant de lancer la recherche (ms). */
  delay?: number
}

/**
 * Champ de recherche qui affiche chaque lettre tout de suite : la page (lourde)
 * n'est recalculée qu'une fois la frappe posée, en tâche de fond.
 */
export function SearchField({ value, onChange, delay = SEARCH_DEBOUNCE_MS, ...rest }: Props) {
  const [text, setText] = useState(value)
  const timer = useRef<number | null>(null)
  const sent = useRef(value)

  const input = useRef<HTMLInputElement | null>(null)
  // Valeur changée de l'extérieur (bouton « effacer », changement de série…).
  // Pendant la frappe, le parent peut renvoyer une valeur en retard d'une lettre : on ne
  // l'applique pas tant que le champ a le focus (sauf pour le vider), sinon les lettres
  // tapées seraient remplacées.
  useEffect(() => {
    if (value === sent.current) return
    const typing = input.current != null && document.activeElement === input.current
    if (typing && value !== '') return
    sent.current = value
    setText(value)
  }, [value])

  useEffect(
    () => () => {
      if (timer.current != null) window.clearTimeout(timer.current)
    },
    [],
  )

  function push(next: string) {
    sent.current = next
    startTransition(() => onChange(next))
  }

  return (
    <input
      ref={input}
      type="search"
      autoComplete="off"
      autoCorrect="off"
      spellCheck={false}
      {...rest}
      // Même apparence pour toutes les recherches du site.
      className={`site-search-input${rest.className ? ` ${rest.className}` : ''}`}
      value={text}
      onChange={(e) => {
        const next = e.target.value
        setText(next)
        if (timer.current != null) window.clearTimeout(timer.current)
        // Champ vidé : tout de suite. Sinon on attend une courte pause de frappe.
        if (!next) push(next)
        else timer.current = window.setTimeout(() => push(next), delay)
      }}
      onKeyDown={(e) => {
        if (e.key === 'Enter') {
          if (timer.current != null) window.clearTimeout(timer.current)
          push(text)
        }
        rest.onKeyDown?.(e)
      }}
    />
  )
}
