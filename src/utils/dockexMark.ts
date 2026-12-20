/** Logo BubbleDex : une bulle blanche dont l'éclat découpé laisse voir le fond, et une petite bulle.
 *  Repère 0 0 200 200 ; le fond est un carré arrondi rouge (le rouge du menu). */
/** Couleurs du site : rouge du menu (fond), blanc cassé du texte (bulle). */
export const BUBBLEDEX_ICON_GRADIENT = ['#e63946', '#e63946'] as const
export const BUBBLEDEX_BUBBLE_COLOR = '#f4f1ec'
export const BUBBLEDEX_BUBBLE = { cx: 92, cy: 108, r: 62 }
export const BUBBLEDEX_SMALL_BUBBLE = { cx: 160, cy: 48, r: 18 }
/** L'éclat, peint avec le même dégradé que le fond : il « perce » la bulle. */
export const BUBBLEDEX_BURST_PATH =
  'M87.0 99.4L72.2 10.3L73.0 100.6ZM83.5 106.1L149.3 60.0L76.5 93.9ZM77.6 106.6L174.0 134.2L82.4 93.4ZM73.0 99.4L74.4 163.8L87.0 100.6ZM77.6 93.4L14.2 123.9L82.4 106.6ZM84.0 94.3L32.5 66.7L76.0 105.7ZM89 100A9 9 0 1 0 71 100A9 9 0 1 0 89 100Z'
