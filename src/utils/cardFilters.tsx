import { useEffect, useState } from 'react'
import { sharpness } from './cardScan'

/** Réglage d'un filtre : intensité (1 = normal) et lissage (relief, pour les photos moins nettes). */
export interface FilterTune {
  k: number
  smooth: number
}

const TUNE_KEY = 'bubbledex-filter-tune'

/** Réglages mémorisés, un par filtre. */
export function useFilterTunes() {
  const [tunes, setTunes] = useState<Record<string, FilterTune>>(() => {
    try {
      return JSON.parse(localStorage.getItem(TUNE_KEY) || '{}') as Record<string, FilterTune>
    } catch {
      return {}
    }
  })
  useEffect(() => {
    try {
      localStorage.setItem(TUNE_KEY, JSON.stringify(tunes))
    } catch {
      /* stockage indisponible */
    }
  }, [tunes])
  // Relief : lissage « auto » (-1) par défaut, adapté à la netteté de la photo.
  const get = (id: string): FilterTune => tunes[id] ?? { k: 1, smooth: id === 'relief' ? -1 : 0 }
  const set = (id: string, t: Partial<FilterTune>) => setTunes((m) => ({ ...m, [id]: { ...get(id), ...t } }))
  return { get, set }
}

/** CSS du filtre selon son intensité. `reliefId` : id du filtre SVG du relief. */
export function filterCssFor(id: string, t: FilterTune, reliefId: string): string {
  const k = t.k
  switch (id) {
    case 'contrast':
      return `contrast(${(1 + 0.7 * k).toFixed(2)}) saturate(${(1 + 0.15 * k).toFixed(2)})`
    case 'edges':
      return `brightness(${Math.max(0.2, 1 - 0.28 * k).toFixed(2)}) contrast(${(1 + 0.9 * k).toFixed(2)})`
    case 'relief':
      return `url(#${reliefId})`
    case 'gray':
      return `grayscale(1) contrast(${(1 + 0.6 * k).toFixed(2)})`
    case 'invert':
      return `invert(${Math.min(1, k).toFixed(2)})${k > 1 ? ` contrast(${(1 + (k - 1) * 0.8).toFixed(2)})` : ''}`
    default:
      return 'none'
  }
}

/** Lissage effectif : la valeur choisie, ou l'auto (d'après la netteté) si « auto ». */
export function resolveTune(t: FilterTune, autoSmooth: number): FilterTune {
  return t.smooth < 0 ? { ...t, smooth: autoSmooth } : t
}

/** Lissage auto d'après la netteté mesurée d'une photo. */
export async function autoSmoothFor(url: string): Promise<number> {
  const img = new Image()
  await new Promise<void>((res, rej) => {
    img.onload = () => res()
    img.onerror = () => rej(new Error('image'))
    img.src = url
  })
  const c = document.createElement('canvas')
  const sc = Math.min(1, 900 / Math.max(img.naturalWidth, img.naturalHeight))
  c.width = Math.round(img.naturalWidth * sc)
  c.height = Math.round(img.naturalHeight * sc)
  c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height)
  const sh = sharpness(c)
  return sh < 150 ? 1.8 : sh < 330 ? 1 : 0.4
}

/** Filtre SVG du relief : lissage (efface le grain des photos moins nettes) puis gaufrage. */
export function ReliefSvg({ id, tune }: { id: string; tune: FilterTune }) {
  const k = tune.k
  const m = [-2 * k, -k, 0, -k, 1, k, 0, k, 2 * k].map((v) => v.toFixed(3)).join(' ')
  return (
    <svg width="0" height="0" style={{ position: 'absolute' }} aria-hidden="true">
      <filter id={id} colorInterpolationFilters="sRGB">
        {tune.smooth > 0 ? <feGaussianBlur stdDeviation={tune.smooth.toFixed(2)} /> : null}
        <feColorMatrix type="saturate" values="0" />
        <feConvolveMatrix order="3" kernelMatrix={m} divisor="1" preserveAlpha="true" />
      </filter>
    </svg>
  )
}

/** Curseurs Intensité (+ Lissage pour le relief), pour le filtre choisi. */
export function FilterTuner({ id, tune, onChange, className, autoSmooth = 0.6 }: { id: string; tune: FilterTune; onChange: (t: Partial<FilterTune>) => void; className?: string; autoSmooth?: number }) {
  const auto = tune.smooth < 0
  const smooth = auto ? autoSmooth : tune.smooth
  if (id === 'none') return null
  return (
    <div className={className ? `filter-tuner ${className}` : 'filter-tuner'} onPointerDown={(e) => e.stopPropagation()}>
      <label>
        <span>Intensité</span>
        <input type="range" min={0.2} max={2.5} step={0.05} value={tune.k} onChange={(e) => onChange({ k: Number(e.target.value) })} />
        <b>{Math.round(tune.k * 100)} %</b>
      </label>
      {id === 'relief' ? (
        <label title="Efface le grain des photos moins nettes avant le relief">
          <span>Lissage</span>
          <input type="range" min={0} max={3} step={0.1} value={smooth} onChange={(e) => onChange({ smooth: Number(e.target.value) })} />
          <button type="button" className={auto ? 'filter-auto is-on' : 'filter-auto'} onClick={() => onChange({ smooth: -1 })} title="Lissage adapté à la netteté de la photo">
            Auto
          </button>
        </label>
      ) : null}
    </div>
  )
}

/** Image « relief » calculée (pour le rapport et le PDF, où les filtres SVG ne passent pas). */
export async function reliefImage(url: string, tune: FilterTune = { k: 1, smooth: -1 }, maxSide = 1200): Promise<string> {
  const img = new Image()
  await new Promise<void>((res, rej) => {
    img.onload = () => res()
    img.onerror = () => rej(new Error('image'))
    img.src = url
  })
  const sc = Math.min(1, maxSide / Math.max(img.naturalWidth, img.naturalHeight))
  const W = Math.max(1, Math.round(img.naturalWidth * sc))
  const H = Math.max(1, Math.round(img.naturalHeight * sc))
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(img, 0, 0, W, H)
  // Lissage adapté à la netteté : photo moins nette = plus de lissage (le grain n'est pas du relief).
  if (tune.smooth < 0) {
    const sh = sharpness(c)
    tune = { ...tune, smooth: sh < 150 ? 1.8 : sh < 330 ? 1 : 0.4 }
  }
  const d = ctx.getImageData(0, 0, W, H)
  const px = d.data
  let g = new Float32Array(W * H)
  for (let i = 0; i < W * H; i++) g[i] = 0.299 * px[i * 4]! + 0.587 * px[i * 4 + 1]! + 0.114 * px[i * 4 + 2]!
  // Lissage : flous en boîte successifs (≈ gaussien).
  const r = Math.round(tune.smooth * sc * 2)
  for (let pass = 0; pass < (r > 0 ? 2 : 0); pass++) {
    const tmp = new Float32Array(W * H)
    for (let y = 0; y < H; y++) {
      let acc = 0
      for (let x = -r; x <= r; x++) acc += g[y * W + Math.min(W - 1, Math.max(0, x))]!
      for (let x = 0; x < W; x++) {
        tmp[y * W + x] = acc / (2 * r + 1)
        acc += g[y * W + Math.min(W - 1, x + r + 1)]! - g[y * W + Math.max(0, x - r)]!
      }
    }
    const out = new Float32Array(W * H)
    for (let x = 0; x < W; x++) {
      let acc = 0
      for (let y = -r; y <= r; y++) acc += tmp[Math.min(H - 1, Math.max(0, y)) * W + x]!
      for (let y = 0; y < H; y++) {
        out[y * W + x] = acc / (2 * r + 1)
        acc += tmp[Math.min(H - 1, y + r + 1) * W + x]! - tmp[Math.max(0, y - r) * W + x]!
      }
    }
    g = out
  }
  const k = tune.k
  const K = [-2 * k, -k, 0, -k, 1, k, 0, k, 2 * k]
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      let v = 0
      let n = 0
      for (let j = -1; j <= 1; j++) {
        for (let i = -1; i <= 1; i++) {
          const yy = Math.min(H - 1, Math.max(0, y + j))
          const xx = Math.min(W - 1, Math.max(0, x + i))
          v += g[yy * W + xx]! * K[n]!
          n += 1
        }
      }
      const o = (y * W + x) * 4
      const cl = Math.max(0, Math.min(255, v))
      px[o] = cl
      px[o + 1] = cl
      px[o + 2] = cl
    }
  }
  ctx.putImageData(d, 0, 0)
  return c.toDataURL('image/jpeg', 0.9)
}
