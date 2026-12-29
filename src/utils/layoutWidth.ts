/**
 * Largeur de mise en page : 880 px en mode « ordinateur réduit » (téléphone en plein écran,
 * classe `fs` sur <html>), sinon la largeur de la fenêtre. À utiliser à la place de
 * window.innerWidth et des matchMedia de largeur.
 */
export const FS_WIDTH = 880
export const LAYOUT_EVENT = 'bubbledex-layout'

export function isScaledDesktop(): boolean {
  return typeof document !== 'undefined' && document.documentElement.classList.contains('fs')
}

export function layoutWidth(): number {
  if (typeof window === 'undefined') return 1280
  return isScaledDesktop() ? FS_WIDTH : window.innerWidth
}

/** Facteur de réduction appliqué au <body> en mode ordinateur réduit (1 sinon). */
export function layoutZoom(): number {
  if (!isScaledDesktop()) return 1
  const z = Number(getComputedStyle(document.documentElement).getPropertyValue('--fs-zoom'))
  return z > 0 ? z : 1
}

export function onLayoutChange(fn: () => void): () => void {
  window.addEventListener('resize', fn)
  window.addEventListener(LAYOUT_EVENT, fn)
  return () => {
    window.removeEventListener('resize', fn)
    window.removeEventListener(LAYOUT_EVENT, fn)
  }
}
