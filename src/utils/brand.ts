import { DOCDEX_ICON_BG, DOCDEX_MARK_PATH } from './dockexMark'

/** Dessine le logo DOCDEX (D étoilé + nom) sur un canvas. */
export function drawPokedocLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ballSize = 36,
) {
  const cy = y + ballSize / 2
  const fontSize = Math.round(ballSize * 0.72)

  ctx.save()

  // Icône : carré arrondi bleu électrique, le D à l'étoile posé en sombre dessus (repère 300 × 300).
  const scale = ballSize / 300
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(-20, -20)
  ctx.fillStyle = DOCDEX_ICON_BG
  ctx.beginPath()
  ctx.roundRect(20, 20, 300, 300, 70)
  ctx.fill()
  ctx.translate(31, 31)
  ctx.scale(0.82, 0.82)
  ctx.fillStyle = '#0c1118'
  ctx.fill(new Path2D(DOCDEX_MARK_PATH), 'evenodd')
  ctx.restore()

  const textX = x + ballSize + ballSize * 0.28
  const textY = cy + ballSize * 0.18
  ctx.font = `800 ${fontSize}px Outfit, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  // Même style qu'à l'époque de POKEDOC : dégradé blanc → rouge.
  const word = 'DOCDEX'
  const w = ctx.measureText(word).width
  const grad = ctx.createLinearGradient(textX, textY - fontSize, textX + w, textY)
  grad.addColorStop(0.1, '#ffffff')
  grad.addColorStop(0.5, '#ff8a8f')
  grad.addColorStop(1, '#e63946')
  ctx.fillStyle = grad
  ctx.fillText(word, textX, textY)
  const textWidth = w

  ctx.restore()

  return {
    width: ballSize + ballSize * 0.28 + textWidth,
    height: ballSize,
  }
}
