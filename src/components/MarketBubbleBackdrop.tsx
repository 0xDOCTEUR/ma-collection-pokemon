import { useEffect, useMemo, useRef, useState } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { coreRgbForCardName, mixRgb, trendFromBubbleRow, trendGlowRgb } from '../utils/pokemonTypes'
import {
  bubbleImageUrls,
  bubblePercentLabel,
  bubblePokemonName,
  isPokemonBubbleCard,
  isPokemonHomeSprite,
} from '../utils/pokemonSprites'
import type { PsaHuntCard, PsaHuntData } from '../utils/psaHunt'

/**
 * Fond animé de toute l'application : bulles en dérive continue.
 * Seulement les cartes Pokémon. Noyau = type. Logo = même image que l'onglet Pokémon.
 * Lueur = dégradé du type vers le vert (hausse) ou le rouge (baisse).
 * Pourcentage écrit à l'extérieur de la bulle.
 */

type BubbleRow = [string, number, number | null, number | null, number | null, number]

interface BubbleFile {
  cards: BubbleRow[]
}

interface BackdropItem {
  card: PsaHuntCard
  change: number | null
  core: [number, number, number]
  glow: [number, number, number]
  imageUrls: string[]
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
}

interface ImageSlot {
  urls: string[]
  index: number
  img: HTMLImageElement | null
  status: 'loading' | 'ok' | 'fail'
}

const BUBBLE_COUNT = 36
const MIN_ACTIVITY = 3
const KEEP_OUT_PAD = 22
const KEEP_OUT_SELECTOR = [
  '.site-top',
  '.page-topbar',
  '.page-title',
  '.page-lead',
  '.series-toolbar',
  '.series-blocs',
  '.series-head',
  '.bubbles-controls',
  '.bubbles-seg',
  '.binder-switch',
  '.binder-filters',
  '.binder-cards-head',
  '.pepites-head',
  '.pepites-legend',
  '.pepites-warn',
  'h1',
  'h2',
  'h3',
  '.poke-name',
  '.series-name',
  '.series-meta',
  '.tile-name',
  '.tile-num',
  '.grade-name',
  '.grade-num',
  '.rank-row',
  '.binder-slot-meta',
  '.estimate-set-name',
  '.home-headline',
  '.home-lead',
  '.home-path-label',
  '.tab-label',
  '.poke-tile',
  '.series-tile',
  '.tile',
  '.pepite',
  '.grade-row',
  '.footer',
].join(',')

interface Props {
  hunt: PsaHuntData | null
}

export function MarketBubbleBackdrop({ hunt }: Props) {
  const [file, setFile] = useState<BubbleFile | null>(null)
  const lang = useLangPref()

  useEffect(() => {
    let cancelled = false
    fetch(`${import.meta.env.BASE_URL}data/bubbles.json`, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error('missing')
        return res.json() as Promise<BubbleFile>
      })
      .then((data) => {
        if (!cancelled) setFile(data)
      })
      .catch(() => {
        /* le fond reste vide si les prix du marché manquent */
      })
    return () => {
      cancelled = true
    }
  }, [])

  const items = useMemo<BackdropItem[]>(() => {
    if (!file || !hunt) return []
    const cardById = new Map<string, PsaHuntCard>()
    for (const card of hunt.cards) {
      if (!cardById.has(card.cardId) && !/reverse/i.test(card.printing)) cardById.set(card.cardId, card)
    }
    const picked: Array<BackdropItem & { weight: number }> = []
    for (const row of file.cards) {
      const [cardId, eur, , , , activity] = row
      if (activity < MIN_ACTIVITY || eur <= 0) continue
      const card = cardById.get(cardId)
      if (!card) continue
      if (!isPokemonBubbleCard(card.name)) continue
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      const change = trendFromBubbleRow(row)
      const core = coreRgbForCardName(card.name)
      picked.push({
        card,
        change,
        core,
        glow: trendGlowRgb(change, core),
        imageUrls: bubbleImageUrls(card),
        pokemonName: bubblePokemonName(card.name),
        weight: Math.abs(change ?? 0) + Math.log10(eur + 10),
      })
    }
    picked.sort((a, b) => b.weight - a.weight)
    const top = picked.slice(0, Math.max(BUBBLE_COUNT * 3, BUBBLE_COUNT))
    // Mélange un peu pour ne pas n’avoir que les plus grosses variations.
    const mixed = [...top]
    for (let i = mixed.length - 1; i > 0; i -= 1) {
      const j = Math.floor(((i * 17 + 11) % (i + 1)))
      ;[mixed[i], mixed[j]] = [mixed[j]!, mixed[i]!]
    }
    return mixed.slice(0, BUBBLE_COUNT).map(({ card, change, core, glow, imageUrls, pokemonName }) => ({
      card,
      change,
      core,
      glow,
      imageUrls,
      pokemonName,
    }))
  }, [file, hunt, lang])

  if (items.length === 0) return null
  return <BubbleDrift items={items} />
}

interface KeepOut {
  left: number
  top: number
  right: number
  bottom: number
}

function bubbleReach(r: number): number {
  return r * 2.15 + 16
}

function collectKeepOut(): KeepOut[] {
  const out: KeepOut[] = []
  const nodes = document.querySelectorAll(KEEP_OUT_SELECTOR)
  for (const node of nodes) {
    const box = node.getBoundingClientRect()
    if (box.width < 2 || box.height < 2) continue
    if (box.bottom < -40 || box.top > window.innerHeight + 40) continue
    if (box.right < -40 || box.left > window.innerWidth + 40) continue
    out.push({
      left: box.left - KEEP_OUT_PAD,
      top: box.top - KEEP_OUT_PAD,
      right: box.right + KEEP_OUT_PAD,
      bottom: box.bottom + KEEP_OUT_PAD,
    })
  }
  return out
}

function hitsKeepOut(x: number, y: number, r: number, zones: KeepOut[]): boolean {
  const reach = bubbleReach(r)
  for (const z of zones) {
    const cx = Math.max(z.left, Math.min(x, z.right))
    const cy = Math.max(z.top, Math.min(y, z.bottom))
    const dx = x - cx
    const dy = y - cy
    if (dx * dx + dy * dy < reach * reach) return true
  }
  return false
}

function pushAwayFromKeepOut(b: Body, zones: KeepOut[]) {
  const reach = bubbleReach(b.r)
  for (const z of zones) {
    const inside = b.x >= z.left && b.x <= z.right && b.y >= z.top && b.y <= z.bottom
    if (inside) {
      const distL = b.x - z.left
      const distR = z.right - b.x
      const distT = b.y - z.top
      const distB = z.bottom - b.y
      const nearest = Math.min(distL, distR, distT, distB)
      if (nearest === distL) {
        b.x = z.left - reach
        b.vx = -Math.abs(b.vx) - 0.04
      } else if (nearest === distR) {
        b.x = z.right + reach
        b.vx = Math.abs(b.vx) + 0.04
      } else if (nearest === distT) {
        b.y = z.top - reach
        b.vy = -Math.abs(b.vy) - 0.04
      } else {
        b.y = z.bottom + reach
        b.vy = Math.abs(b.vy) + 0.04
      }
      continue
    }
    const cx = Math.max(z.left, Math.min(b.x, z.right))
    const cy = Math.max(z.top, Math.min(b.y, z.bottom))
    const dx = b.x - cx
    const dy = b.y - cy
    const dist = Math.hypot(dx, dy)
    if (dist > 0.001 && dist < reach) {
      const push = (reach - dist) * 0.55
      b.x += (dx / dist) * push
      b.y += (dy / dist) * push
      b.vx += (dx / dist) * 0.03
      b.vy += (dy / dist) * 0.03
    }
  }
  const speed = Math.hypot(b.vx, b.vy)
  if (speed > 0.42) {
    b.vx *= 0.42 / speed
    b.vy *= 0.42 / speed
  }
}

function placeAway(
  i: number,
  w: number,
  h: number,
  r: number,
  zones: KeepOut[],
): { x: number; y: number } {
  for (let attempt = 0; attempt < 28; attempt += 1) {
    const x = w * (0.06 + ((i * 37 + attempt * 17) % 88) / 100)
    const y = h * (0.08 + ((i * 53 + attempt * 29) % 84) / 100)
    if (!hitsKeepOut(x, y, r, zones)) return { x, y }
  }
  const gutter = Math.max(36, Math.min(90, w * 0.07))
  return {
    x: i % 2 === 0 ? gutter : w - gutter,
    y: h * (0.12 + ((i * 11) % 76) / 100),
  }
}

function startImageLoad(slot: ImageSlot) {
  const url = slot.urls[slot.index]
  if (!url) {
    slot.status = 'fail'
    slot.img = null
    return
  }
  const img = new Image()
  img.decoding = 'async'
  img.onload = () => {
    slot.img = img
    slot.status = 'ok'
  }
  img.onerror = () => {
    slot.index += 1
    startImageLoad(slot)
  }
  img.src = url
}

function BubbleDrift({ items }: { items: BackdropItem[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodiesRef = useRef<Body[]>([])
  const sizeRef = useRef({ w: 0, h: 0 })
  const imagesRef = useRef(new Map<string, ImageSlot>())

  useEffect(() => {
    for (const item of items) {
      const key = item.card.cardId
      if (imagesRef.current.has(key)) continue
      const slot: ImageSlot = { urls: item.imageUrls, index: 0, img: null, status: 'loading' }
      imagesRef.current.set(key, slot)
      startImageLoad(slot)
    }
  }, [items])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const resize = () => {
      const w = window.innerWidth
      const h = window.innerHeight
      const dpr = Math.min(2, window.devicePixelRatio || 1)
      canvas.width = Math.round(w * dpr)
      canvas.height = Math.round(h * dpr)
      canvas.style.width = `${w}px`
      canvas.style.height = `${h}px`
      sizeRef.current = { w, h }
      layout()
    }
    const layout = () => {
      const { w, h } = sizeRef.current
      if (!w || !h) return
      const previous = new Map(bodiesRef.current.map((b) => [b.item.card.cardId, b]))
      const minSide = Math.min(w, h)
      const zones = collectKeepOut()
      bodiesRef.current = items.map((item, i) => {
        const old = previous.get(item.card.cardId)
        const r = Math.max(18, Math.min(minSide * 0.09, 28 + (i % 7) * 6 + Math.abs(item.change ?? 0) * 0.25))
        const angle = (i / items.length) * Math.PI * 2
        const placed = old && !hitsKeepOut(old.x, old.y, r, zones) ? old : placeAway(i, w, h, r, zones)
        return {
          item,
          r,
          x: placed.x,
          y: placed.y,
          vx: old?.vx ?? Math.cos(angle) * (0.12 + (i % 5) * 0.03),
          vy: old?.vy ?? Math.sin(angle) * (0.1 + (i % 4) * 0.03),
          phase: old?.phase ?? i * 0.7,
        }
      })
    }
    resize()
    window.addEventListener('resize', resize)
    return () => window.removeEventListener('resize', resize)
  }, [items])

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

    const step = (zones: KeepOut[]) => {
      if (reduceMotion) return
      const { w, h } = sizeRef.current
      for (const b of bodiesRef.current) {
        b.x += b.vx + Math.sin(frame * 0.008 + b.phase) * 0.18
        b.y += b.vy + Math.cos(frame * 0.007 + b.phase) * 0.16
        pushAwayFromKeepOut(b, zones)
        b.x = wrap(b.x, w, b.r * 2.2)
        b.y = wrap(b.y, h, b.r * 2.2)
        pushAwayFromKeepOut(b, zones)
      }
    }

    const draw = (zones: KeepOut[]) => {
      const { w, h } = sizeRef.current
      const dpr = canvas.width / Math.max(1, w)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (const b of bodiesRef.current) {
        if (hitsKeepOut(b.x, b.y, b.r, zones)) continue
        drawBackdropBubble(ctx, b, imagesRef.current)
      }
    }

    const loop = () => {
      frame += 1
      const zones = collectKeepOut()
      step(zones)
      draw(zones)
      raf = requestAnimationFrame(loop)
    }
    raf = requestAnimationFrame(loop)
    return () => cancelAnimationFrame(raf)
  }, [items])

  return (
    <canvas
      ref={canvasRef}
      className="market-bubble-backdrop"
      aria-hidden="true"
      data-bubble-cards={items.map((item) => item.card.name).join('|')}
    />
  )
}

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  r: number,
) {
  const size = r * 2
  const scale = Math.max(size / img.naturalWidth, size / img.naturalHeight)
  const w = img.naturalWidth * scale
  const h = img.naturalHeight * scale
  ctx.drawImage(img, x - w / 2, y - h / 2, w, h)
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

  const slot = images.get(b.item.card.cardId)
  const sprite = slot?.status === 'ok' ? slot.img : null
  if (sprite && sprite.naturalWidth > 0) {
    ctx.save()
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r * 0.9, 0, Math.PI * 2)
    ctx.clip()
    ctx.globalAlpha = 0.94
    const url = slot?.urls[slot.index] ?? ''
    if (isPokemonHomeSprite(url)) {
      const size = b.r * 1.28
      ctx.drawImage(sprite, b.x - size / 2, b.y - size / 2 + b.r * 0.04, size, size)
    } else {
      drawCoverImage(ctx, sprite, b.x, b.y, b.r * 0.9)
    }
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
}
