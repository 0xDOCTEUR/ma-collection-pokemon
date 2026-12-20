import { useEffect, useMemo, useRef, useState } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { coreRgbForCardName, mixRgb, trendFromBubbleRow, trendGlowRgb } from '../utils/pokemonTypes'
import type { PsaHuntCard, PsaHuntData } from '../utils/psaHunt'

/**
 * Fond animé du marché : bulles en dérive continue.
 * Noyau = type du Pokémon. Lueur = dégradé du type vers le vert (hausse) ou le rouge (baisse).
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

const BUBBLE_COUNT = 36
const MIN_ACTIVITY = 3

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
      if (!matchesLangPref(lang, card.set, (id) => Boolean(FRENCH_SETS[id]))) continue
      const change = trendFromBubbleRow(row)
      const core = coreRgbForCardName(card.name)
      picked.push({
        card,
        change,
        core,
        glow: trendGlowRgb(change, core),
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
    return mixed.slice(0, BUBBLE_COUNT).map(({ card, change, core, glow }) => ({
      card,
      change,
      core,
      glow,
    }))
  }, [file, hunt, lang])

  if (items.length === 0) return null
  return <BubbleDrift items={items} />
}

function BubbleDrift({ items }: { items: BackdropItem[] }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const bodiesRef = useRef<Body[]>([])
  const sizeRef = useRef({ w: 0, h: 0 })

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
      bodiesRef.current = items.map((item, i) => {
        const old = previous.get(item.card.cardId)
        const r = Math.max(18, Math.min(minSide * 0.09, 28 + (i % 7) * 6 + Math.abs(item.change ?? 0) * 0.25))
        const angle = (i / items.length) * Math.PI * 2
        return {
          item,
          r,
          x: old ? old.x : w * (0.12 + ((i * 37) % 76) / 100),
          y: old ? old.y : h * (0.14 + ((i * 53) % 72) / 100),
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

    const step = () => {
      if (reduceMotion) return
      const { w, h } = sizeRef.current
      for (const b of bodiesRef.current) {
        b.x += b.vx + Math.sin(frame * 0.008 + b.phase) * 0.18
        b.y += b.vy + Math.cos(frame * 0.007 + b.phase) * 0.16
        b.x = wrap(b.x, w, b.r * 2.2)
        b.y = wrap(b.y, h, b.r * 2.2)
      }
    }

    const draw = () => {
      const { w, h } = sizeRef.current
      const dpr = canvas.width / Math.max(1, w)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      ctx.clearRect(0, 0, w, h)
      for (const b of bodiesRef.current) drawBackdropBubble(ctx, b)
    }

    const loop = () => {
      frame += 1
      step()
      draw()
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
    />
  )
}

function rgba(rgb: [number, number, number], alpha: number): string {
  return `rgba(${rgb[0]},${rgb[1]},${rgb[2]},${alpha})`
}

function drawBackdropBubble(ctx: CanvasRenderingContext2D, b: Body) {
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
}
