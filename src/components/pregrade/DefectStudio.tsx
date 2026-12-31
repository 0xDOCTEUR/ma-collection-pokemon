import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  DEFECT_CATEGORIES,
  DEFECT_TYPES,
  SEVERITIES,
  defaultShape,
  defectCategory,
  defectColor,
  severityInfo,
  type DefectMark,
  type DefectSeverity,
} from '../../utils/pregrade/defects'
import type { FrameCorners } from '../../utils/pregrade/types'
import { markShape } from './MarkGlyph'
import { FilterTuner, ReliefSvg, autoSmoothFor, filterCssFor, resolveTune, useFilterTunes } from '../../utils/cardFilters'

/** Filtres pour faire ressortir les défauts (appliqués à la photo seulement). */
const FILTERS: Array<{ id: string; label: string; css: string; help: string }> = [
  { id: 'none', label: 'Normal', css: 'none', help: 'La photo telle quelle.' },
  { id: 'relief', label: 'Relief', css: 'url(#pg-relief)', help: 'Rayures, plis et bosses en relief.' },
  { id: 'contrast', label: 'Contraste', css: 'contrast(1.7) saturate(1.15)', help: 'Taches et traces ressortent.' },
  { id: 'edges', label: 'Blanchiment', css: 'brightness(0.72) contrast(1.9)', help: 'Le blanc des coins et des bords saute aux yeux.' },
  { id: 'gray', label: 'N&B', css: 'grayscale(1) contrast(1.6)', help: 'Sans les couleurs du holo, les rayures se voient mieux.' },
  { id: 'invert', label: 'Négatif', css: 'invert(1)', help: 'Points blancs et fines lignes deviennent sombres.' },
]

const ZOOM_MIN = 0.5
const ZOOM_MAX = 8

type Drag =
  | { kind: 'pan'; id: number; x: number; y: number; px: number; py: number }
  | { kind: 'draw'; id: number; index: number; u: number; v: number; sx: number; sy: number }
  | { kind: 'move'; id: number; index: number; u: number; v: number; start: DefectMark }
  | { kind: 'handle'; id: number; index: number; handle: number; start: DefectMark }
  | { kind: 'pen'; id: number; index: number; u: number; v: number; pts: Array<[number, number]>; straight: boolean }

interface Props {
  image: string | null
  frame: FrameCorners
  marks: DefectMark[]
  onChange: (marks: DefectMark[]) => void
  faceLabel: string
}

/** Zone de la photo occupée par la carte (fractions), pour cadrer la vue au départ. */
function frameBox(frame: FrameCorners) {
  const xs = [frame.tl.x, frame.tr.x, frame.br.x, frame.bl.x]
  const ys = [frame.tl.y, frame.tr.y, frame.br.y, frame.bl.y]
  const x0 = Math.max(0, Math.min(...xs))
  const x1 = Math.min(1, Math.max(...xs))
  const y0 = Math.max(0, Math.min(...ys))
  const y1 = Math.min(1, Math.max(...ys))
  return x1 - x0 > 0.2 && y1 - y0 > 0.2 ? { x0, x1, y0, y1 } : { x0: 0, x1: 1, y0: 0, y1: 1 }
}

export function DefectStudio({ image, frame, marks, onChange, faceLabel }: Props) {
  const stageRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const [zoom, setZoom] = useState(1)
  const [pan, setPan] = useState({ x: 0, y: 0 })
  // Relief par défaut : c'est le filtre qui fait le mieux ressortir rayures, plis et bosses.
  const [filter, setFilter] = useState('relief')
  const tunes = useFilterTunes()
  const [autoSmooth, setAutoSmooth] = useState(0.8)
  useEffect(() => {
    if (!image) return
    let off = false
    void autoSmoothFor(image).then((v) => {
      if (!off) setAutoSmooth(v)
    }, () => undefined)
    return () => {
      off = true
    }
  }, [image])
  const [tool, setTool] = useState<string | null>(null)
  // Stylo : trace libre (ou droit), épaisseur au curseur ou à la molette, zone si on referme.
  const [pen, setPen] = useState(false)
  const [penStraight, setPenStraight] = useState(false)
  const [penW, setPenW] = useState(0.008)
  const penRef = useRef({ pen, tool, penW })
  penRef.current = { pen, tool, penW }
  const [severity, setSeverity] = useState<DefectSeverity>('light')
  const [selected, setSelected] = useState<number | null>(null)
  const dragRef = useRef<Drag | null>(null)
  const marksRef = useRef(marks)
  marksRef.current = marks
  const fitted = useRef<string | null>(null)
  const viewRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } })
  viewRef.current = { zoom, pan }
  /** Zoom vers un point (relatif au centre de la zone) : ce point reste sous le pointeur. */
  function zoomAt(f: number, mx = 0, my = 0) {
    const { zoom: z, pan: p } = viewRef.current
    const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z * f))
    setZoom(nz)
    setPan({ x: mx - ((mx - p.x) * nz) / z, y: my - ((my - p.y) * nz) / z })
  }

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const W = natural?.w ?? 1000
  const H = natural?.h ?? 1400
  /** Photo entière ajustée à la zone d'affichage (zoom 1). */
  const s0 = box ? Math.min(box.w / W, box.h / H) : 1
  const k = s0 * zoom // pixels écran par pixel de photo

  function fitCard() {
    if (!box || !natural) return
    const b = frameBox(frame)
    const bw = (b.x1 - b.x0) * W * s0
    const bh = (b.y1 - b.y0) * H * s0
    const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.min(box.w / bw, box.h / bh) * 0.94))
    const cx = ((b.x0 + b.x1) / 2 - 0.5) * W * s0
    const cy = ((b.y0 + b.y1) / 2 - 0.5) * H * s0
    setZoom(z)
    setPan({ x: -cx * z, y: -cy * z })
  }

  // Au chargement de la photo : on cadre sur la carte entière.
  useEffect(() => {
    if (!box || !natural || !image) return
    if (fitted.current === image) return
    fitted.current = image
    fitCard()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [box, natural, image])

  useEffect(() => {
    const el = stageRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      // Stylo armé : la molette règle l'épaisseur (Ctrl + molette = zoom).
      if (penRef.current.pen && penRef.current.tool && !e.ctrlKey) {
        setPenW((w) => Math.min(0.05, Math.max(0.002, w * (e.deltaY > 0 ? 0.88 : 1.14))))
        return
      }
      const rect = el.getBoundingClientRect()
      // Zoom vers le pointeur : le point sous la souris reste en place.
      const mx = e.clientX - rect.left - rect.width / 2
      const my = e.clientY - rect.top - rect.height / 2
      zoomAt(e.deltaY > 0 ? 0.88 : 1.14, mx, my)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'Escape') {
        setTool(null)
        setSelected(null)
        return
      }
      if (selected == null) return
      if (e.key === 'Delete' || e.key === 'Backspace') {
        e.preventDefault()
        remove(selected)
        return
      }
      const step = 1 / (k * W) // un pixel d'écran
      const d =
        e.key === 'ArrowLeft' ? [-step, 0] : e.key === 'ArrowRight' ? [step, 0] : e.key === 'ArrowUp' ? [0, -step * (W / H)] : e.key === 'ArrowDown' ? [0, step * (W / H)] : null
      if (!d) return
      e.preventDefault()
      const m = marksRef.current[selected]
      if (m) update(selected, { x: m.x + d[0]!, y: m.y + d[1]! })
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function update(i: number, patch: Partial<DefectMark>) {
    onChange(marksRef.current.map((m, j) => (j === i ? { ...m, ...patch, auto: false } : m)))
  }

  function remove(i: number) {
    onChange(marksRef.current.filter((_, j) => j !== i))
    setSelected(null)
  }

  /** Point du pointeur dans la photo (0..1). */
  function at(e: { clientX: number; clientY: number }) {
    const r = svgRef.current!.getBoundingClientRect()
    return { u: (e.clientX - r.left) / r.width, v: (e.clientY - r.top) / r.height }
  }

  /** Forme tracée entre deux points de la photo (fractions). */
  function shapeBetween(type: string, a: { u: number; v: number }, b: { u: number; v: number }): Partial<DefectMark> {
    const shape = defaultShape(type)
    const dxp = (b.u - a.u) * W
    const dyp = (b.v - a.v) * H
    if (shape === 'box') {
      return {
        x: (a.u + b.u) / 2,
        y: (a.v + b.v) / 2,
        w: Math.max(0.004, Math.abs(dxp) / W),
        h: Math.max(0.004, Math.abs(dyp) / W),
      }
    }
    if (shape === 'line') {
      return {
        x: (a.u + b.u) / 2,
        y: (a.v + b.v) / 2,
        r: Math.max(0.004, Math.hypot(dxp, dyp) / 2 / W),
        angle: (Math.atan2(dyp, dxp) * 180) / Math.PI,
      }
    }
    return { x: a.u, y: a.v, r: Math.max(0.004, Math.hypot(dxp, dyp) / W) }
  }

  function onStageDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 || !svgRef.current) return
    e.preventDefault()
    stageRef.current?.setPointerCapture(e.pointerId)
    if (tool && pen) {
      const p = at(e)
      const base: DefectMark = { x: p.u, y: p.v, r: 0.01, type: tool, severity, shape: 'pen', pts: [0, 0], pw: penW }
      const next = [...marksRef.current, base]
      onChange(next)
      setSelected(next.length - 1)
      dragRef.current = { kind: 'pen', id: e.pointerId, index: next.length - 1, u: p.u, v: p.v, pts: [[p.u, p.v]], straight: penStraight || e.shiftKey }
      return
    }
    if (tool) {
      const p = at(e)
      const shape = defaultShape(tool)
      const base: DefectMark = {
        x: p.u,
        y: p.v,
        r: shape === 'line' ? 0.045 : 0.03,
        type: tool,
        severity,
        shape,
        ...(shape === 'box' ? { w: 0.08, h: 0.08 } : {}),
        ...(shape === 'line' ? { angle: -35 } : {}),
      }
      const next = [...marksRef.current, base]
      onChange(next)
      setSelected(next.length - 1)
      dragRef.current = { kind: 'draw', id: e.pointerId, index: next.length - 1, u: p.u, v: p.v, sx: e.clientX, sy: e.clientY }
      return
    }
    setSelected(null)
    dragRef.current = { kind: 'pan', id: e.pointerId, x: e.clientX, y: e.clientY, px: pan.x, py: pan.y }
  }

  function onMarkDown(e: ReactPointerEvent<SVGElement>, index: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    stageRef.current?.setPointerCapture(e.pointerId)
    setSelected(index)
    const p = at(e)
    dragRef.current = { kind: 'move', id: e.pointerId, index, u: p.u, v: p.v, start: { ...marksRef.current[index]! } }
  }

  function onHandleDown(e: ReactPointerEvent<SVGElement>, index: number, handle: number) {
    if (e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    stageRef.current?.setPointerCapture(e.pointerId)
    dragRef.current = { kind: 'handle', id: e.pointerId, index, handle, start: { ...marksRef.current[index]! } }
  }

  function onMove(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (!d || d.id !== e.pointerId) return
    if (d.kind === 'pan') {
      const r = stageRef.current!.getBoundingClientRect()
      const z = r.width / (stageRef.current!.clientWidth || r.width)
      setPan({ x: d.px + (e.clientX - d.x) / z, y: d.py + (e.clientY - d.y) / z })
      return
    }
    const p = at(e)
    const m = marksRef.current[d.index]
    if (!m) return
    if (d.kind === 'pen') {
      const straight = d.straight || e.shiftKey
      if (straight) d.pts = [d.pts[0]!, [p.u, p.v]]
      else {
        const last = d.pts[d.pts.length - 1]!
        if (Math.hypot((p.u - last[0]) * W, (p.v - last[1]) * H) * k < 2.5) return
        d.pts.push([p.u, p.v])
      }
      update(d.index, penShape(d.pts, false))
      return
    }
    if (d.kind === 'draw') {
      // Un simple clic garde la taille par défaut ; un glissé trace la forme.
      if (Math.hypot(e.clientX - d.sx, e.clientY - d.sy) < 6) return
      update(d.index, { ...shapeBetween(m.type, { u: d.u, v: d.v }, p), auto: false })
      return
    }
    if (d.kind === 'move') {
      update(d.index, {
        x: Math.min(1, Math.max(0, d.start.x + p.u - d.u)),
        y: Math.min(1, Math.max(0, d.start.y + p.v - d.v)),
      })
      return
    }
    // Poignées : on garde le point opposé fixe.
    const s = d.start
    const shape = markShape(s)
    if (shape === 'box') {
      const w = s.w ?? s.r * 2
      const h = s.h ?? s.r * 2
      const hx = (w / 2) // fraction de largeur
      const hy = (h / 2) * (W / H) // fraction de hauteur
      const corners = [
        { u: s.x - hx, v: s.y - hy },
        { u: s.x + hx, v: s.y - hy },
        { u: s.x + hx, v: s.y + hy },
        { u: s.x - hx, v: s.y + hy },
      ]
      const fixed = corners[(d.handle + 2) % 4]!
      update(d.index, shapeBetweenBox(fixed, p))
    } else if (shape === 'line') {
      const a = ((s.angle ?? -35) * Math.PI) / 180
      const half = s.r * W
      const ends = [
        { u: s.x - (Math.cos(a) * half) / W, v: s.y - (Math.sin(a) * half) / H },
        { u: s.x + (Math.cos(a) * half) / W, v: s.y + (Math.sin(a) * half) / H },
      ]
      const fixed = ends[d.handle === 0 ? 1 : 0]!
      const ln = shapeBetween('Rayure', fixed, p)
      update(d.index, { x: ln.x, y: ln.y, r: ln.r, angle: d.handle === 0 ? (ln.angle ?? 0) + 180 : ln.angle })
    } else {
      update(d.index, { r: Math.max(0.004, Math.hypot((p.u - s.x) * W, (p.v - s.y) * H) / W) })
    }
  }

  function shapeBetweenBox(a: { u: number; v: number }, b: { u: number; v: number }): Partial<DefectMark> {
    return {
      x: (a.u + b.u) / 2,
      y: (a.v + b.v) / 2,
      w: Math.max(0.004, Math.abs(b.u - a.u)),
      h: Math.max(0.004, (Math.abs(b.v - a.v) * H) / W),
    }
  }

  function onUp(e: ReactPointerEvent<HTMLDivElement>) {
    const d = dragRef.current
    if (d?.id === e.pointerId && d.kind === 'pen') {
      const a = d.pts[0]!
      const b = d.pts[d.pts.length - 1]!
      // Tracé refermé (fin près du début) : la zone délimitée est remplie.
      const closed = d.pts.length > 8 && Math.hypot((b[0] - a[0]) * W, (b[1] - a[1]) * H) * k < 18
      if (d.pts.length < 2) remove(d.index)
      else update(d.index, penShape(d.pts, closed))
    }
    if (dragRef.current?.id === e.pointerId) dragRef.current = null
  }

  /** Points du stylo → repère (centre = milieu du tracé, points relatifs en fraction de largeur). */
  function penShape(list: Array<[number, number]>, closed: boolean): Partial<DefectMark> {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (const [u, v] of list) {
      x0 = Math.min(x0, u); x1 = Math.max(x1, u); y0 = Math.min(y0, v); y1 = Math.max(y1, v)
    }
    const x = (x0 + x1) / 2
    const y = (y0 + y1) / 2
    const pts: number[] = []
    for (const [u, v] of list) pts.push(u - x, ((v - y) * H) / W)
    return { x, y, pts, closed, r: Math.max(0.004, Math.max(x1 - x0, ((y1 - y0) * H) / W) / 2) }
  }

  function zoomBy(f: number) {
    zoomAt(f)
  }

  const filterCss = filterCssFor(filter, resolveTune(tunes.get(filter), autoSmooth), 'pg-relief')
  const handleR = 7 / k
  const sw = 2 / k

  const counts = useMemo(() => {
    const c = { factory: 0, handling: 0, damage: 0 }
    for (const m of marks) c[defectCategory(m.type)] += 1
    return c
  }, [marks])

  const sel = selected != null ? marks[selected] : undefined

  if (!image) {
    return <p className="pregrade-empty">Importe d’abord la photo {faceLabel.toLowerCase()}.</p>
  }

  return (
    <div className="dfs">
      <ReliefSvg id="pg-relief" tune={resolveTune(tunes.get('relief'), autoSmooth)} />

      <div className="dfs-main">
        <div className="dfs-filters" role="radiogroup" aria-label="Filtre">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              role="radio"
              aria-checked={filter === f.id}
              className={filter === f.id ? 'is-on' : undefined}
              title={f.help}
              onClick={() => setFilter(f.id)}
            >
              {f.label}
            </button>
          ))}
        </div>
        <FilterTuner id={filter} tune={tunes.get(filter)} autoSmooth={autoSmooth} onChange={(t) => tunes.set(filter, t)} className="dfs-tuner" />

        <div
          ref={stageRef}
          className={tool ? 'dfs-stage is-drawing' : 'dfs-stage'}
          onPointerDown={onStageDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
        >
          <div
            className="dfs-world"
            style={{
              width: W * s0,
              height: H * s0,
              transform: `translate(-50%, -50%) translate(${pan.x}px, ${pan.y}px) scale(${zoom})`,
            }}
          >
            <img
              src={image}
              alt=""
              draggable={false}
              style={{ filter: filterCss }}
              onLoad={(e) => setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })}
            />
            <svg ref={svgRef} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="dfs-svg">
              {marks.map((m, i) => {
                const color = defectColor(m.type)
                const cx = m.x * W
                const cy = m.y * H
                const shape = markShape(m)
                const isSel = selected === i
                const common = {
                  onPointerDown: (e: ReactPointerEvent<SVGElement>) => onMarkDown(e, i),
                  style: { cursor: 'move' },
                }
                let body: React.ReactNode
                let handles: Array<{ x: number; y: number }> = []
                let label = { x: cx, y: cy }
                if (shape === 'box') {
                  const w = (m.w ?? m.r * 2) * W
                  const h = (m.h ?? m.r * 2) * W
                  body = (
                    <rect x={cx - w / 2} y={cy - h / 2} width={w} height={h} rx={sw * 2}
                      fill={color} fillOpacity={isSel ? 0.45 : 0.35} {...common} />
                  )
                  handles = [
                    { x: cx - w / 2, y: cy - h / 2 },
                    { x: cx + w / 2, y: cy - h / 2 },
                    { x: cx + w / 2, y: cy + h / 2 },
                    { x: cx - w / 2, y: cy + h / 2 },
                  ]
                  label = { x: cx + w / 2, y: cy - h / 2 }
                } else if (shape === 'pen' && m.pts?.length) {
                  const pts: string[] = []
                  let minX = Infinity, minY = Infinity, maxX = -Infinity
                  for (let j = 0; j + 1 < m.pts.length; j += 2) {
                    const px = cx + m.pts[j]! * W
                    const py = cy + m.pts[j + 1]! * W
                    pts.push(`${px},${py}`)
                    minX = Math.min(minX, px); maxX = Math.max(maxX, px); minY = Math.min(minY, py)
                  }
                  body = m.closed ? (
                    <polygon points={pts.join(' ')} fill={color} fillOpacity={isSel ? 0.45 : 0.35} {...common} />
                  ) : (
                    <polyline points={pts.join(' ')} fill="none" stroke={color} strokeOpacity={isSel ? 0.55 : 0.42}
                      strokeWidth={(m.pw ?? 0.008) * W} strokeLinecap="round" strokeLinejoin="round" {...common} />
                  )
                  label = { x: maxX, y: minY }
                  void minX
                } else if (shape === 'line') {
                  const a = ((m.angle ?? -35) * Math.PI) / 180
                  const half = m.r * W
                  const x1 = cx - Math.cos(a) * half
                  const y1 = cy - Math.sin(a) * half
                  const x2 = cx + Math.cos(a) * half
                  const y2 = cy + Math.sin(a) * half
                  body = (
                    <>
                      <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={color} strokeOpacity={isSel ? 0.55 : 0.42}
                        strokeWidth={Math.max(sw * 5, 7 / k)} strokeLinecap="round" {...common} />
                    </>
                  )
                  handles = [
                    { x: x1, y: y1 },
                    { x: x2, y: y2 },
                  ]
                  label = { x: Math.max(x1, x2), y: Math.min(y1, y2) }
                } else {
                  const r = m.r * W
                  body = (
                    <circle cx={cx} cy={cy} r={r} fill={color} fillOpacity={isSel ? 0.45 : 0.35} {...common} />
                  )
                  handles = [{ x: cx + r, y: cy }]
                  label = { x: cx + r * 0.72, y: cy - r * 0.72 }
                }
                return (
                  <g key={i} className={m.auto ? 'is-auto' : undefined}>
                    {body}
                    <g style={{ pointerEvents: 'none' }}>
                      <circle cx={label.x} cy={label.y} r={9 / k} fill={color} />
                      <text x={label.x} y={label.y} fontSize={11 / k} textAnchor="middle" dominantBaseline="central"
                        fontWeight={800} fill="#0a0e14">
                        {i + 1}
                      </text>
                    </g>
                    {isSel
                      ? handles.map((h, hi) => (
                          <circle
                            key={hi}
                            cx={h.x}
                            cy={h.y}
                            r={handleR}
                            className="dfs-handle"
                            strokeWidth={2 / k}
                            stroke={color}
                            onPointerDown={(e) => onHandleDown(e, i, hi)}
                          />
                        ))
                      : null}
                  </g>
                )
              })}
            </svg>
          </div>

          <div className="dfs-pen" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" className={pen ? 'is-on' : undefined} onClick={() => setPen((v) => !v)} aria-pressed={pen} title="Stylo : trace libre ; referme le tracé pour délimiter une zone">
              <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M4 20l4-1 11-11-3-3L5 16l-1 4zM14 6l3 3" />
              </svg>
              Stylo
            </button>
            {pen ? (
              <>
                <button type="button" className={penStraight ? 'is-on' : undefined} onClick={() => setPenStraight((v) => !v)} aria-pressed={penStraight} title="Traits droits (ou maintiens Maj)">
                  <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
                    <path d="M5 19L19 5" />
                  </svg>
                  Droit
                </button>
                <label className="dfs-pen-w" title="Épaisseur (ou molette quand le stylo est armé)">
                  <i style={{ width: Math.max(4, penW * 700), height: Math.max(2, penW * 700), background: tool ? defectColor(tool) : '#e6e9ee' }} />
                  <input type="range" min={0.002} max={0.05} step={0.001} value={penW} onChange={(e) => setPenW(Number(e.target.value))} aria-label="Épaisseur du stylo" />
                </label>
              </>
            ) : null}
          </div>

          {tool ? (
            <p className="dfs-banner">
              <i style={{ background: defectColor(tool) }} />
              Ajout : {tool} — clique ou trace sur la photo
              <button type="button" onClick={(e) => { e.stopPropagation(); setTool(null) }} onPointerDown={(e) => e.stopPropagation()}>
                Terminé
              </button>
            </p>
          ) : null}

          <div className="dfs-zoom" onPointerDown={(e) => e.stopPropagation()}>
            <button type="button" onClick={() => zoomBy(1 / 1.3)} aria-label="Dézoomer">−</button>
            <span>{zoom.toFixed(1)}×</span>
            <button type="button" onClick={() => zoomBy(1.3)} aria-label="Zoomer">+</button>
            <button type="button" onClick={fitCard} title="Voir la carte entière">⤢</button>
          </div>
        </div>
        <p className="dfs-help">
          {tool && pen
            ? 'Stylo : trace librement (Maj ou « Droit » = trait droit). Referme ton tracé pour délimiter une zone. Molette = épaisseur, Ctrl + molette = zoom.'
            : tool
            ? 'Glisse pour tracer la forme, ou clique pour poser un repère. Échap pour arrêter.'
            : 'Glisse pour te déplacer, molette ou +/− pour zoomer. Clique un repère pour le déplacer ou le redimensionner.'}
        </p>
      </div>

      <aside className="dfs-side">
        <div className="dfs-block">
          <p className="dfs-title">1. Choisis un défaut</p>
          {DEFECT_TYPES.map((g) => (
            <div key={g.group} className="dfs-group" style={{ ['--cat' as string]: DEFECT_CATEGORIES[g.category].color }}>
              <span className="dfs-group-name">
                <i /> {DEFECT_CATEGORIES[g.category].label}
              </span>
              <div className="dfs-types">
                {g.types.map((t) => (
                  <button
                    key={t.name}
                    type="button"
                    className={tool === t.name ? 'is-on' : undefined}
                    onClick={() => {
                      setTool(tool === t.name ? null : t.name)
                      setSelected(null)
                    }}
                  >
                    <b aria-hidden="true">{t.shape === 'box' ? '▢' : t.shape === 'line' ? '╱' : '◯'}</b>
                    {t.name}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>

        <div className="dfs-block">
          <p className="dfs-title">2. Gravité {sel ? `du repère ${selected! + 1}` : ''}</p>
          <div className="dfs-sev">
            {SEVERITIES.map((sv, si) => {
              const cur = sel ? sel.severity : severity
              return (
                <button
                  key={sv.id}
                  type="button"
                  className={cur === sv.id ? 'is-on' : undefined}
                  onClick={() => (sel && selected != null ? update(selected, { severity: sv.id }) : setSeverity(sv.id))}
                >
                  <em aria-hidden="true">{'●'.repeat(si + 1)}</em>
                  {sv.label}
                </button>
              )
            })}
          </div>
        </div>

        <div className="dfs-block">
          <p className="dfs-title">
            Défauts {faceLabel.toLowerCase()} ({marks.length})
            {marks.length ? (
              <span className="dfs-counts">
                {(['factory', 'handling', 'damage'] as const).map((c) =>
                  counts[c] ? (
                    <span key={c} style={{ color: DEFECT_CATEGORIES[c].color }}>
                      ● {counts[c]}
                    </span>
                  ) : null,
                )}
              </span>
            ) : null}
          </p>
          {marks.length ? (
            <ol className="dfs-list">
              {marks.map((m, i) => (
                <li key={i} className={selected === i ? 'is-on' : undefined} style={{ ['--cat' as string]: defectColor(m.type) }}>
                  <button type="button" onClick={() => setSelected(selected === i ? null : i)}>
                    <b>{i + 1}</b>
                    <span>
                      {m.type}
                      <small>
                        {severityInfo(m.severity).label}
                        {m.auto ? ' · détecté auto, à confirmer' : ''}
                      </small>
                    </span>
                  </button>
                  <button type="button" className="dfs-del" onClick={() => remove(i)} aria-label={`Supprimer le défaut ${i + 1}`}>
                    ✕
                  </button>
                </li>
              ))}
            </ol>
          ) : (
            <p className="dfs-empty">Aucun défaut marqué. Si la face est parfaite, valide simplement l’étape.</p>
          )}
        </div>
      </aside>
    </div>
  )
}
