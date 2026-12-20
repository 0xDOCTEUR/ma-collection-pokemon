import { DOCDEX_MARK_PATH } from './dockexMark'

/** Dessine le logo DOCDEX (D étoilé + nom) sur un canvas. */
export function drawPokedocLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ballSize = 36,
) {
  const cx = x + ballSize / 2
  const cy = y + ballSize / 2
  const fontSize = Math.round(ballSize * 0.72)

  ctx.save()

  // Logo : le D doré à l'étoile découpée (repère 230 × 280, centré dans le carré).
  const scale = ballSize / 280
  ctx.save()
  ctx.translate(cx - 115 * scale, y)
  ctx.scale(scale, scale)
  ctx.translate(-60, -30)
  const gold = ctx.createLinearGradient(70, 40, 270, 300)
  gold.addColorStop(0, '#ffe7a3')
  gold.addColorStop(0.55, '#f0c24b')
  gold.addColorStop(1, '#d9962b')
  ctx.fillStyle = gold
  ctx.fill(new Path2D(DOCDEX_MARK_PATH), 'evenodd')
  ctx.restore()

  const textX = x + ballSize + ballSize * 0.28
  const textY = cy + ballSize * 0.18
  ctx.fillStyle = '#f4f1ec'
  ctx.letterSpacing = `${Math.round(fontSize * 0.06)}px`
  ctx.font = `700 ${fontSize * 0.85}px Unbounded, Outfit, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  // « DOC » en crème, « DEX » en doré, comme dans le logo du site.
  ctx.fillText('DOC', textX, textY)
  const docWidth = ctx.measureText('DOC').width
  ctx.fillStyle = '#f0c24b'
  ctx.fillText('DEX', textX + docWidth, textY)
  const textWidth = docWidth + ctx.measureText('DEX').width

  ctx.restore()

  return {
    width: ballSize + ballSize * 0.28 + textWidth,
    height: ballSize,
  }
}
