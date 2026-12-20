import {
  BUBBLEDEX_BUBBLE,
  BUBBLEDEX_BUBBLE_COLOR,
  BUBBLEDEX_BURST_PATH,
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

  // Icône : bulle blanc cassé percée d'un éclat (le fond se voit au travers), et une petite bulle.
  const scale = ballSize / 140
  const layer = document.createElement('canvas')
  layer.width = 200
  layer.height = 200
  const l = layer.getContext('2d')
  if (l) {
    l.fillStyle = BUBBLEDEX_BUBBLE_COLOR
    l.beginPath()
    l.arc(BUBBLEDEX_BUBBLE.cx, BUBBLEDEX_BUBBLE.cy, BUBBLEDEX_BUBBLE.r, 0, Math.PI * 2)
    l.fill()
    l.globalCompositeOperation = 'destination-out'
    l.fill(new Path2D(BUBBLEDEX_BURST_PATH))
    l.globalCompositeOperation = 'source-over'
    l.beginPath()
    l.arc(
      BUBBLEDEX_SMALL_BUBBLE.cx,
      BUBBLEDEX_SMALL_BUBBLE.cy,
      BUBBLEDEX_SMALL_BUBBLE.r,
      0,
      Math.PI * 2,
    )
    l.fill()
    ctx.drawImage(layer, 30, 30, 148, 140, x, y, 148 * scale, 140 * scale)
  }

  const textX = x + ballSize + ballSize * 0.28
  const textY = cy + ballSize * 0.18
  ctx.font = `600 ${fontSize}px Fredoka, Outfit, system-ui, sans-serif`
  ctx.textBaseline = 'alphabetic'
  // Tout le nom en blanc cassé, comme la bulle.
  ctx.fillStyle = '#f4f1ec'
  ctx.fillText('Bubble', textX, textY)
  const bw = ctx.measureText('Bubble').width
  ctx.fillText('Dex', textX + bw, textY)
  const w = bw + ctx.measureText('Dex').width
  const textWidth = w

  ctx.restore()

  return {
    width: ballSize + ballSize * 0.28 + textWidth,
    height: ballSize,
  }
}
