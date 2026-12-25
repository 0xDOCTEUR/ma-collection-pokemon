import { useEffect, useRef } from 'react'

/**
 * Bouton « retour » du téléphone : il ferme d'abord la fenêtre ouverte (fiche, image agrandie),
 * puis seulement ensuite change de page. Chaque fenêtre ouverte occupe une entrée d'historique.
 */
const open: Array<{ close: () => void }> = []
/** Entrées d'historique qui appartiennent aux fenêtres. */
let entries = 0
/** Retours déclenchés par nous (fenêtre fermée au bouton) : la page ne doit pas y réagir. */
let ignored = 0
let timer: number | null = null

function reconcile() {
  timer = null
  if (open.length > entries) {
    while (entries < open.length) {
      window.history.pushState({ pokedocOverlay: entries + 1 }, '')
      entries += 1
    }
  } else if (entries > open.length) {
    const extra = entries - open.length
    entries = open.length
    ignored += 1
    window.history.go(-extra)
  }
}

/** Après le rendu : passer d'une fiche à une autre ne touche pas à l'historique. */
function schedule() {
  timer ??= window.setTimeout(reconcile, 0)
}

/** Nouvelle page. Ouverte depuis une fenêtre, elle prend sa place dans l'historique. */
export function pushPage(state: unknown) {
  if (entries > 0) {
    window.history.replaceState(state, '')
    entries = 0
    schedule()
  } else window.history.pushState(state, '')
}

/** À appeler sur `popstate`. Vrai si le retour concernait une fenêtre et non la page. */
export function handleOverlayPop(): boolean {
  if (ignored > 0) {
    ignored -= 1
    return true
  }
  if (entries === 0) return false
  entries -= 1
  open.at(-1)?.close()
  return true
}

/** Une fenêtre affichée : le retour du téléphone appelle `onClose`. */
export function useBackClose(onClose: () => void) {
  const latest = useRef(onClose)
  useEffect(() => {
    latest.current = onClose
  })
  useEffect(() => {
    const entry = { close: () => latest.current() }
    open.push(entry)
    schedule()
    return () => {
      open.splice(open.indexOf(entry), 1)
      schedule()
    }
  }, [])
}
