import { DOCDEX_ICON_GRADIENT, DOCDEX_MARK_PATH } from './dockexMark'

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
  const bg = ctx.createLinearGradient(20, 20, 320, 320)
  bg.addColorStop(0, DOCDEX_ICON_GRADIENT[0])
  bg.addColorStop(1, DOCDEX_ICON_GRADIENT[1])
  ctx.fillStyle = bg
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
  // Même style qu'à l'époque de POKEDOC : dégradé jaune → rouge.
  const word = 'DOCDEX'
  const w = ctx.measureText(word).width
  const grad = ctx.createLinearGradient(textX, textY - fontSize, textX + w, textY)
  grad.addColorStop(0, '#f0c24b')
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
