import { DOCDEX_ICON_HOLO, DOCDEX_MARK_PATH } from './dockexMark'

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

  // Icône : carré arrondi holographique, le D à l'étoile posé en sombre dessus (repère 300 × 300).
  const scale = ballSize / 300
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  ctx.translate(-20, -20)
  const holo = ctx.createLinearGradient(20, 20, 320, 320)
  DOCDEX_ICON_HOLO.forEach((c, k) => holo.addColorStop([0, 0.38, 0.7, 1][k], c))
  ctx.fillStyle = holo
  ctx.beginPath()
  ctx.roundRect(20, 20, 300, 300, 70)
  ctx.fill()
  ctx.translate(36, 0)
  ctx.scale(0.86, 0.86)
  ctx.translate(18, 28)
  ctx.fillStyle = '#0c1118'
  ctx.fill(new Path2D(DOCDEX_MARK_PATH), 'evenodd')
  ctx.restore()

  const textX = x + ballSize + ballSize * 0.28
  const textY = cy + ballSize * 0.18
  ctx.font = `800 ${fontSize * 0.85}px Unbounded, Outfit, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  // Version « électrique » : DOC en jaune, DEX en bleu clair, avec un léger éclat.
  ctx.shadowBlur = fontSize * 0.4
  ctx.shadowColor = 'rgba(255, 203, 5, 0.45)'
  ctx.fillStyle = '#ffcb05'
  ctx.fillText('DOC', textX, textY)
  const docWidth = ctx.measureText('DOC').width
  ctx.shadowColor = 'rgba(139, 233, 255, 0.5)'
  ctx.fillStyle = '#8be9ff'
  ctx.fillText('DEX', textX + docWidth, textY)
  const textWidth = docWidth + ctx.measureText('DEX').width

  ctx.restore()

  return {
    width: ballSize + ballSize * 0.28 + textWidth,
    height: ballSize,
  }
}
