import {
  BUBBLEDEX_BUBBLE,
  BUBBLEDEX_BUBBLE_COLOR,
  BUBBLEDEX_BURST_PATH,
  BUBBLEDEX_ICON_GRADIENT,
  BUBBLEDEX_SMALL_BUBBLE,
} from './dockexMark'

/** Dessine le logo BubbleDex (icône + nom) sur un canvas. */
export function drawPokedocLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  ballSize = 36,
) {
  const cy = y + ballSize / 2
  const fontSize = Math.round(ballSize * 0.72)

  ctx.save()

  // Icône : carré arrondi en dégradé, bulle blanche percée d'un éclat, petite bulle (repère 200 × 200).
  const scale = ballSize / 200
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(scale, scale)
  const bg = ctx.createLinearGradient(0, 0, 200, 200)
  bg.addColorStop(0, BUBBLEDEX_ICON_GRADIENT[0])
  bg.addColorStop(1, BUBBLEDEX_ICON_GRADIENT[1])
  ctx.fillStyle = bg
  ctx.beginPath()
  ctx.roundRect(0, 0, 200, 200, 44)
  ctx.fill()
  ctx.fillStyle = BUBBLEDEX_BUBBLE_COLOR
  for (const c of [BUBBLEDEX_BUBBLE, BUBBLEDEX_SMALL_BUBBLE]) {
    ctx.beginPath()
    ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2)
    ctx.fill()
  }
  // L'éclat est peint avec le dégradé du fond : il « perce » la bulle.
  ctx.fillStyle = bg
  ctx.fill(new Path2D(BUBBLEDEX_BURST_PATH))
  ctx.restore()

  const textX = x + ballSize + ballSize * 0.28
  const textY = cy + ballSize * 0.18
  ctx.font = `700 ${fontSize}px Fredoka, Outfit, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  // « Bubble » en blanc cassé, « Dex » en rouge : les couleurs du site.
  ctx.fillStyle = '#f4f1ec'
  ctx.fillText('Bubble', textX, textY)
  const bw = ctx.measureText('Bubble').width
  ctx.fillStyle = '#e63946'
  ctx.fillText('Dex', textX + bw, textY)
  const w = bw + ctx.measureText('Dex').width
  const textWidth = w

  ctx.restore()

  return {
    width: ballSize + ballSize * 0.28 + textWidth,
    height: ballSize,
  }
}
