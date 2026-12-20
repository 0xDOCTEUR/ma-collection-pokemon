import { useLayoutEffect } from 'react'

/** Tuiles des pages : Pokémon, séries, cartes, marché, classeur, pré-grade. */
const TILE_SELECTOR = [
  '.poke-tile',
  '.series-tile',
  '.tile',
  '.pepite',
  '.rank-row',
  '.grade-row:not(.grade-head)',
  '.binder-slot',
  '.hunt-binder-card',
  '.hunt-card',
  '.pregrade-hero',
  '.pregrade-step',
  '.pregrade-panel',
  '.pregrade-summary-card',
  '.lists-cart-row',
  '.idea-card',
].join(',')

const EDGES = ['left', 'bottom', 'right', 'top'] as const
const WAVE_SIZE = 4
const WAVE_GAP_MS = 90
const MAX_WAVE = 14

function stampTiles(root: ParentNode) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  const tiles = root.querySelectorAll<HTMLElement>(TILE_SELECTOR)
  tiles.forEach((el, index) => {
    if (el.dataset.enterReady === '1') return
    el.dataset.enterReady = '1'
    if (reduceMotion) return

    const edge = EDGES[index % EDGES.length]
    const wave = Math.min(Math.floor(index / WAVE_SIZE), MAX_WAVE)
    el.classList.add('tile-enter', `from-${edge}`)
    el.style.setProperty('--enter-delay', `${wave * WAVE_GAP_MS}ms`)

    const clear = () => {
      el.classList.remove('tile-enter', `from-${edge}`)
      el.style.removeProperty('--enter-delay')
    }
    el.addEventListener('animationend', clear, { once: true })
  })
}

/**
 * Les tuiles glissent depuis hors de l'écran, par vagues, chacune depuis un bord.
 * Une fois arrivées, elles restent en place.
 */
export function useTileEnterFromEdges() {
  useLayoutEffect(() => {
    const root = document.querySelector('.app')
    if (!root) return

    stampTiles(root)
    const observer = new MutationObserver(() => stampTiles(root))
    observer.observe(root, { childList: true, subtree: true })
    return () => observer.disconnect()
  }, [])
}
