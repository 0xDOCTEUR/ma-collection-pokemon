import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import {
  coreRgbForCardName,
  mixRgb,
  trendGlowRgb,
  trendPeriodFromBubbleRow,
} from '../utils/pokemonTypes'
import { periodLabelFromDays } from '../utils/pricePeriod'
import {
  bubblePercentLabel,
  bubblePokemonName,
  isPokemonBubbleCard,
  pokemonSpriteUrlForCardName,
} from '../utils/pokemonSprites'
import {
  BACKDROP_MIN_RADIUS,
  BACKDROP_SPAWN_GAP_MS,
  backdropChangeVisible,
  backdropEaseVelocity,
  backdropFullyInside,
  backdropRadiusForChange,
  backdropSpawnFromEdge,
  type BackdropEdge,
} from '../utils/backdropBubbles'
import { layoutWidth } from '../utils/layoutWidth'

/**
 * Fond animé de toute l'application : bulles en dérive lente et continue.
 * Seulement les cartes Pokémon. Noyau = type. Logo = même image que l'onglet Pokémon.
 * Lueur = dégradé du type vers le vert (hausse) ou le rouge (baisse).
 * Pourcentage écrit à l'extérieur de la bulle.
 * Le canevas reste fixé à la fenêtre : le défilement ne change ni la place ni la visibilité.
 * Apparition une à une : chaque bulle naît hors écran, sur un bord différent, puis flotte vers l'intérieur.
 * L'entrée et la dérive forment un seul mouvement continu, sans arrêt net.
 * Pas de fondu : la bulle devient visible en entrant dans le cadre.
 * Sous 2 % de variation absolue, la bulle n'est pas rendue.
 * Une bulle visible a au moins 56 px de diamètre, assez pour le logo du Pokémon.
 * Plus la variation est grande, plus la bulle est grande.
 */

type BackdropRow = [
  string,
  string,
  string,
  string,
  number,
  number | null,
  number | null,
  number | null,
  number,
]

interface BackdropFile {
  cards: BackdropRow[]
}

interface BackdropItem {
  cardId: string
  name: string
  change: number | null
  periodDays: number | null
  core: [number, number, number]
  glow: [number, number, number]
  spriteUrl: string
  pokemonName: string
}

interface Body {
  item: BackdropItem
  x: number
  y: number
  vx: number
  vy: number
  r: number
  phase: number
  /** Instant de naissance, en millisecondes depuis le début de l'animation. */
  bornAt: number
  edge: BackdropEdge
  slot: number
  /** Faux tant que la bulle n'est pas encore entièrement entrée dans l'écran. */
  entered: boolean
  driftVx: number
  driftVy: number
}

interface ImageSlot {
  url: string
  img: HTMLImageElement | null
  status: 'loading' | 'ok' | 'fail'
}

const BUBBLE_COUNT = 36
const MIN_ACTIVITY = 3

let backdropPromise: Promise<BackdropFile | null> | null = null

function loadBackdropFile(): Promise<BackdropFile | null> {
  if (!backdropPromise) {
    backdropPromise = fetch(`${import.meta.env.BASE_URL}data/bubble-backdrop.json`)
      .then((res) => {
        if (!res.ok) throw new Error('missing')
        return res.json() as Promise<BackdropFile>
      })
      .catch(() => null)
  }
  return backdropPromise
}

loadBackdropFile()

export function MarketBubbleBackdrop() {
  const [file, setFile] = useState<BackdropFile | null>(null)
  const lang = useLangPref()

  useEffect(() => {
    let cancelled = false
    loadBackdropFile().then((data) => {
      if (!cancelled) setFile(data)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const items = useMemo<BackdropItem[]>(() => {
    if (!file) return []
    const picked: Array<BackdropItem & { weight: number }> = []
    for (const row of file.cards) {
      const [cardId, name, setId, language, eur, ch24, ch7, ch30, activity] = row
      if (typeof name !== 'string') continue
      if (activity < MIN_ACTIVITY || eur <= 0) continue
      if (!isPokemonBubbleCard(name)) continue
      if (!matchesLangPref(lang, { id: setId, language }, (id) => Boolean(FRENCH_SETS[id]))) continue
      const spriteUrl = pokemonSpriteUrlForCardName(name)
      if (!spriteUrl) continue
      const trend = trendPeriodFromBubbleRow([cardId, eur, ch24, ch7, ch30, activity])
      const change = trend?.change ?? null
      if (!backdropChangeVisible(change)) continue
      const core = coreRgbForCardName(name)
      picked.push({
        cardId,
        name,
        change,
        periodDays: trend?.days ?? null,
        core,
        glow: trendGlowRgb(change, core),
        spriteUrl,
        pokemonName: bubblePokemonName(name),
        weight: Math.abs(change ?? 0) + Math.log10(eur + 10),
      })
    }
    picked.sort((a, b) => b.weight - a.weight)
    const top = picked.slice(0, Math.max(BUBBLE_COUNT * 3, BUBBLE_COUNT))
    const mixed = [...top]
    for (let i = mixed.length - 1; i > 0; i -= 1) {
      const j = Math.floor((i * 17 + 11) % (i + 1))
      ;[mixed[i], mixed[j]] = [mixed[j]!, mixed[i]!]
    }
    return mixed.slice(0, BUBBLE_COUNT).map(({ cardId, name, change, periodDays, core, glow, spriteUrl, pokemonName }) => ({
      cardId,
      name,
      change,
      periodDays,
      core,
      glow,
      spriteUrl,
      pokemonName,
    }))
  }, [file, lang])

  if (items.length === 0) return null
  return <BubbleDrift items={items} />
}

function startImageLoad(slot: ImageSlot) {
  const img = new Image()
  img.decoding = 'async'
  img.onload = () => {
    slot.img = img
    slot.status = 'ok'
  }
  img.onerror = () => {
    slot.img = null
    slot.status = 'fail'
  }
  img.src = slot.url
}

function placeOnGrid(i: number, count: number, w: number, h: number): { x: number; y: number } {
  const cols = Math.max(1, Math.round(Math.sqrt((count * w) / Math.max(1, h))))
  const rows = Math.max(1, Math.ceil(count / cols))
  const col = i % cols
  const row = Math.floor(i / cols)
  const jitterX = ((i * 17) % 9) - 4
  const jitterY = ((i * 29) % 9) - 4
  return {
    x: ((col + 0.5) / cols) * w + jitterX,
    y: ((row + 0.5) / rows) * h + jitterY,
  }
}

/** Place chaque bulle dans une case différente, dans un ordre mélangé : pas toutes au même endroit. */
function spawnPlace(i: number, count: number, w: number, h: number): { x: number; y: number } {
  const slot = (i * 11 + 5) % Math.max(1, count)
  return placeOnGrid(slot, count, w, h)
}

function BubbleDrift({ items }: { items: BackdropItem[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodiesRef = useRef<Body[]>([])
  const sizeRef = useRef({ w: 0, h: 0 })
  const imagesRef = useRef(new Map<string, ImageSlot>())
  const bornClockRef = useRef(0)
  const itemsKeyRef = useRef('')
  const itemsKey = items.map((item) => item.cardId).join('|')

  useEffect(() => {
    for (const item of items) {
      if (imagesRef.current.has(item.cardId)) continue
      const slot: ImageSlot = { url: item.spriteUrl, img: null, status: 'loading' }
      imagesRef.current.set(item.cardId, slot)
      startImageLoad(slot)
    }
  }, [items])

  useLayoutEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches

    const layout = (reset: boolean) => {
      const { w, h } = sizeRef.current
      if (!w || !h) return
      const previous = new Map(bodiesRef.current.map((b) => [b.item.cardId, b]))
      const minSide = Math.min(w, h)
      if (reset || bornClockRef.current === 0) bornClockRef.current = performance.now()
      bodiesRef.current = items.flatMap((item, i) => {
        const old = previous.get(item.cardId)
        const r = backdropRadiusForChange(item.change ?? 0, minSide)
        if (r < BACKDROP_MIN_RADIUS) return []
        const driftVx = Math.cos((i / items.length) * Math.PI * 2) * (0.08 + (i % 5) * 0.02)
        const driftVy = Math.sin((i / items.length) * Math.PI * 2) * (0.07 + (i % 4) * 0.02)
        if (!reset && old) {
          return [{
            ...old,
            item,
            r,
            driftVx: old.driftVx,
            driftVy: old.driftVy,
          }]
        }
        if (reduceMotion) {
          const placed = spawnPlace(i, items.length, w, h)
          return [{
            item,
            r,
            x: placed.x,
            y: placed.y,
            vx: driftVx,
            vy: driftVy,
            phase: i * 0.7,
            bornAt: i * BACKDROP_SPAWN_GAP_MS,
            edge: backdropSpawnFromEdge(i, r, w, h).edge,
            slot: i,
            entered: true,
            driftVx,
            driftVy,
          }]
        }
        const spawn = backdropSpawnFromEdge(i, r, w, h)
        return [{
          item,
          r,
          x: spawn.x,
          y: spawn.y,
          vx: spawn.vx,
          vy: spawn.vy,
          phase: i * 0.7,
          bornAt: i * BACKDROP_SPAWN_GAP_MS,
          edge: spawn.edge,
          slot: i,
          entered: false,
          driftVx,
          driftVy,
        }]
      })
    }

    const resize = () => {
      const w = layoutWidth()
      const h = window.innerHeight
      const dpr = Math.min(2, Math.min(1.5, window.devicePixelRatio || 1))
      const nextW = Math.round(w * dpr)
      const nextH = Math.round(h * dpr)
      if (canvas.width !== nextW || canvas.height !== nextH) {
        canvas.width = nextW
        canvas.height = nextH
      }
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      const first = sizeRef.current.w === 0 || sizeRef.current.h === 0
      const itemsChanged = itemsKeyRef.current !== itemsKey
      if (itemsChanged) {
        itemsKeyRef.current = itemsKey
        bornClockRef.current = 0
      }
      sizeRef.current = { w, h }
      layout(first || itemsChanged || bodiesRef.current.length === 0)
      if (!first) {
        for (const b of bodiesRef.current) {
          if (!b.entered && !reduceMotion) {
            const spawn = backdropSpawnFromEdge(b.slot, b.r, w, h)
            b.x = spawn.x
            b.y = spawn.y
            b.vx = spawn.vx
            b.vy = spawn.vy
            b.edge = spawn.edge
            continue
          }
          b.x = Math.min(w + b.r, Math.max(-b.r, b.x))
          b.y = Math.min(h + b.r, Math.max(-b.r, b.y))
        }
      }
    }

    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [items, itemsKey])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let raf = 0

    const wrap = (value: number, max: number, pad: number) => {
      if (value < -pad) return max + pad
      if (value > max + pad) return -pad
      return value
    }

    const step = (elapsed: number) => {
      if (reduceMotion) return
      const { w, h } = sizeRef.current
      for (const b of bodiesRef.current) {
        if (elapsed < b.bornAt) continue
        const floatX = Math.sin(frame * 0.006 + b.phase) * 0.12
        const floatY = Math.cos(frame * 0.005 + b.phase) * 0.1
        if (!b.entered) {
          b.x += b.vx + floatX
          b.y += b.vy + floatY
          if (b.edge === 'top' || b.edge === 'bottom') {
            b.x = Math.min(w - b.r, Math.max(b.r, b.x))
          } else {
            b.y = Math.min(h - b.r, Math.max(b.r, b.y))
          }
          if (backdropFullyInside(b.x, b.y, b.r, w, h)) {
            b.entered = true
          }
          continue
        }
        b.vx = backdropEaseVelocity(b.vx, b.driftVx)
        b.vy = backdropEaseVelocity(b.vy, b.driftVy)
        b.x += b.vx + floatX
        b.y += b.vy + floatY
        b.x = wrap(b.x, w, b.r * 2.2)
        b.y = wrap(b.y, h, b.r * 2.2)
      }
    }

    const draw = (elapsed: number) => {
      const { w, h } = sizeRef.current
      if (!w || !h) return
      const dpr = canvas.width / Math.max(1, w)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (const b of bodiesRef.current) {
        if (elapsed < b.bornAt) continue
        if (b.r < BACKDROP_MIN_RADIUS) continue
        if (!backdropChangeVisible(b.item.change)) continue
        drawBackdropBubble(ctx, b, imagesRef.current)
      }
    }

    const loop = () => {
      frame += 1
      if (bornClockRef.current === 0) bornClockRef.current = performance.now()
      const elapsed = performance.now() - bornClockRef.current
      step(elapsed)
      // Fluidité : le fond bouge lentement, 20 images par seconde suffisent ; rien quand
      // l'onglet est caché. Le reste de la page garde tout le processeur.
      if (frame % 3 === 0 && !document.hidden) draw(elapsed)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [itemsKey])

  return (
    <canvas
      ref={canvasRef}
      className="market-bubble-backdrop"
      aria-hidden="true"
      data-bubble-cards={items.map((item) => item.name).join('|')}
      data-bubble-ids={items.map((item) => item.cardId).join('|')}
      data-bubble-changes={items.map((item) => String(item.change ?? '')).join('|')}
    />
  )
}

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
}

function drawPokemonName(ctx: CanvasRenderingContext2D, name: string, x: number, y: number, r: number) {
  const maxW = r * 1.55
  let fontSize = Math.max(9, Math.min(13, r * 0.34))
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `700 ${fontSize}px "DM Sans", system-ui, sans-serif`
  while (fontSize > 8 && ctx.measureText(name).width > maxW) {
    fontSize -= 0.5
    ctx.font = `700 ${fontSize}px "DM Sans", system-ui, sans-serif`
  }
  ctx.lineWidth = 3
  ctx.strokeStyle = 'rgba(8, 12, 18, 0.88)'
  ctx.strokeText(name, x, y, maxW)
  ctx.fillStyle = '#f4f7fb'
  ctx.fillText(name, x, y, maxW)
}

function drawBackdropBubble(
  ctx: CanvasRenderingContext2D,
  b: Body,
  images: Map<string, ImageSlot>,
) {
  const coreRgb = b.item.core
  const glowRgb = b.item.glow
  const mid = mixRgb(coreRgb, glowRgb, 0.45)
  const outer = mixRgb(coreRgb, glowRgb, 0.88)
  ctx.save()

  const halo = ctx.createRadialGradient(b.x, b.y, b.r * 0.35, b.x, b.y, b.r * 2.15)
  halo.addColorStop(0, rgba(coreRgb, 0.2))
  halo.addColorStop(0.38, rgba(mid, 0.16))
  halo.addColorStop(0.7, rgba(outer, 0.08))
  halo.addColorStop(1, rgba(glowRgb, 0))
  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r * 2.15, 0, Math.PI * 2)
  ctx.fillStyle = halo
  ctx.fill()

  const [cr, cg, cb] = coreRgb
  const core = ctx.createRadialGradient(b.x - b.r * 0.25, b.y - b.r * 0.28, b.r * 0.1, b.x, b.y, b.r)
  core.addColorStop(0, `rgba(${Math.min(255, cr + 36)},${Math.min(255, cg + 36)},${Math.min(255, cb + 36)},0.58)`)
  core.addColorStop(0.62, rgba(coreRgb, 0.44))
  core.addColorStop(1, rgba(mixRgb(coreRgb, glowRgb, 0.22), 0.22))
  ctx.beginPath()
  ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
  ctx.fillStyle = core
  ctx.fill()

  const slot = images.get(b.item.cardId)
  const sprite = slot?.status === 'ok' ? slot.img : null
  if (sprite && sprite.naturalWidth > 0) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r * 0.9, 0, Math.PI * 2)
    ctx.clip()
    ctx.globalAlpha = 0.94
    const size = b.r * 1.28
    ctx.drawImage(sprite, b.x - size / 2, b.y - size / 2 + b.r * 0.04, size, size)
    ctx.restore()
  } else {
    drawPokemonName(ctx, b.item.pokemonName, b.x, b.y, b.r)
  }

  const label = bubblePercentLabel(b.item.change)
  const labelY = b.y + b.r + 13
  ctx.font = '700 12px "DM Sans", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.lineWidth = 3.5
  ctx.strokeStyle = 'rgba(8, 12, 18, 0.88)'
  ctx.strokeText(label, b.x, labelY)
  ctx.fillStyle =
    b.item.change == null || b.item.change === 0 ? '#d7dee8' : b.item.change > 0 ? '#7dffc8' : '#ffb0b8'
  ctx.fillText(label, b.x, labelY)
  const period = b.item.periodDays != null ? periodLabelFromDays(b.item.periodDays) : null
  if (period) {
    const periodY = labelY + 13
    ctx.font = '600 10px "DM Sans", system-ui, sans-serif'
    ctx.strokeText(period, b.x, periodY)
    ctx.fillStyle = '#d7dee8'
    ctx.fillText(period, b.x, periodY)
  }
  ctx.restore()
}
