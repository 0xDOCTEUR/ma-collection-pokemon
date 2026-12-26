import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { useNarrow } from '../hooks/useNarrow'
import { SETS } from '../sets'
import { FRENCH_SETS } from '../utils/frenchSets'
import { matchesSearchText } from '../utils/frenchNames'
import { catalogSetName, SERIES_ORDER, seriesLabel, type PsaHuntData } from '../utils/psaHunt'
import { buildCurve, ERAS, type Curve, type SeriesIndexFile } from '../utils/seriesIndex'
import './SeriesCompare.css'

type Kind = 'eras' | 'blocs' | 'sets'
const KINDS: Array<{ id: Kind; label: string; all: string }> = [
  { id: 'eras', label: 'Époques', all: 'Toutes les époques' },
  { id: 'blocs', label: 'Blocs', all: 'Tous les blocs' },
  { id: 'sets', label: 'Séries', all: 'Toutes les séries' },
]
type Period = '13' | '26' | '52' | 'all' | 'release'
const PERIODS: Array<{ id: Period; label: string }> = [
  { id: '13', label: '3 mois' },
  { id: '26', label: '6 mois' },
  { id: '52', label: '1 an' },
  { id: 'all', label: 'Tout' },
]
/** Ordre validé pour le daltonisme sur le fond du site ; pas de vert ni de rouge (hausse/baisse). */
const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#9887ef']
const DEFAULTS: Record<Kind, string[]> = {
  eras: ['vintage', 'middle', 'modern'],
  blocs: ['Scarlet & Violet', 'Sword & Shield', 'Sun & Moon', 'XY'],
  sets: ['sv3pt5', 'swsh7', 'sv8pt5'],
}
const STORE = 'pokedoc-compare'

interface Item {
  id: string
  name: string
  sub: string
  points: number[]
  release: string | null
}

/** Emplacement → identifiant : la couleur suit la courbe, même quand on en retire une autre. */
type Slots = Array<string | null>

let pending: Promise<SeriesIndexFile | null> | null = null
function loadIndex() {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/series-index.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<SeriesIndexFile>) : null))
    .catch(() => null)
    .then((d) => {
      if (!d) pending = null
      return d
    })
  return pending
}

function toSlots(ids: string[]): Slots {
  return COLORS.map((_, i) => ids[i] ?? null)
}

function readStore(): Record<Kind, Slots> {
  try {
    const raw = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Record<Kind, Slots> | null
    if (raw && Array.isArray(raw.blocs) && Array.isArray(raw.sets))
      return {
        eras: Array.isArray(raw.eras)
          ? COLORS.map((_, i) => raw.eras[i] ?? null)
          : toSlots(DEFAULTS.eras),
        blocs: COLORS.map((_, i) => raw.blocs[i] ?? null),
        sets: COLORS.map((_, i) => raw.sets[i] ?? null),
      }
  } catch {
    /* stockage indisponible */
  }
  return {
    eras: toSlots(DEFAULTS.eras),
    blocs: toSlots(DEFAULTS.blocs),
    sets: toSlots(DEFAULTS.sets),
  }
}

const pct = (v: number) =>
  `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100)).toLocaleString('fr-FR')} %`
const tone = (v: number) => (Math.round(v * 100) >= 0 ? 'up' : 'down')
const dayLabel = (day: number) =>
  new Date(day * 86400000).toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })

interface Props {
  hunt: PsaHuntData | null
  viewControl: ReactNode
}

/** Courbes de plusieurs séries ou blocs, ramenées au même point de départ. */
export function SeriesCompare({ hunt, viewControl }: Props) {
  const [file, setFile] = useState<SeriesIndexFile | null | undefined>()
  const [kind, setKind] = useState<Kind>('eras')
  const [period, setPeriod] = useState<Period>('52')
  const [store, setStore] = useState(readStore)
  const [query, setQuery] = useState('')
  const [focus, setFocus] = useState<string | null>(null)
  const lang = useLangPref()
  const narrowScreen = useNarrow()

  useEffect(() => {
    let cancelled = false
    void loadIndex().then((d) => {
      if (!cancelled) setFile(d)
    })
    return () => {
      cancelled = true
    }
  }, [])
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(store))
    } catch {
      /* stockage indisponible */
    }
  }, [store])

  const items = useMemo<Item[]>(() => {
    if (!file) return []
    if (kind === 'eras')
      return ERAS.flatMap((e) => {
        const era = file.eras?.find((x) => x.id === e.id)
        return era
          ? [
              {
                id: e.id,
                name: e.name,
                sub: `${e.years} · ${era.sets} séries`,
                points: era.points,
                release: null,
              },
            ]
          : []
      })
    if (kind === 'blocs')
      return [...file.blocs]
        .sort((a, b) => SERIES_ORDER.indexOf(a.id) - SERIES_ORDER.indexOf(b.id))
        .map((b) => ({
          id: b.id,
          name: seriesLabel(b.id),
          sub: `${b.sets} séries`,
          points: b.points,
          release: null,
        }))
    const names = new Map((hunt?.sets ?? []).map((s) => [s.id, s.name]))
    return file.sets.map((s) => ({
      id: s.id,
      name:
        SETS.find((x) => x.id === s.id)?.name ??
        catalogSetName({ id: s.id, name: names.get(s.id) ?? s.id }),
      sub: [s.language === 'ja' ? 'Japon' : seriesLabel(s.bloc), s.release?.slice(0, 4)]
        .filter(Boolean)
        .join(' · '),
      points: s.points,
      release: s.release,
    }))
  }, [file, kind, hunt])

  const mode: Period = kind !== 'sets' && period === 'release' ? '52' : period
  const curves = useMemo(() => {
    const map = new Map<string, Curve>()
    for (const it of items) {
      const c =
        mode === 'release'
          ? it.release
            ? buildCurve(it.id, it.points, file!.end, { release: it.release })
            : null
          : buildCurve(it.id, it.points, file!.end, {
              weeks: mode === 'all' ? Infinity : Number(mode),
            })
      if (c) map.set(it.id, mode === 'all' ? { ...c, partial: it.points.length < 140 } : c)
    }
    return map
  }, [items, mode, file])

  const slots = store[kind]
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const shown = slots.flatMap((id, i) => {
    const item = id ? byId.get(id) : undefined
    return item ? [{ item, color: COLORS[i], curve: curves.get(item.id) ?? null }] : []
  })
  // Les époques gardent l'ordre du temps, la plus récente en haut.
  const eraRank = (id: string) => ERAS.findIndex((e) => e.id === id)
  if (kind === 'eras') shown.sort((a, b) => eraRank(a.item.id) - eraRank(b.item.id))
  const drawn = shown.flatMap((s) => (s.curve ? [{ ...s, curve: s.curve }] : []))
  const full = slots.every(Boolean)

  function toggle(id: string) {
    setStore((prev) => {
      const next = [...prev[kind]]
      const at = next.indexOf(id)
      if (at >= 0) next[at] = null
      else {
        // Une série enregistrée qui n'existe plus ne doit pas bloquer une place.
        const free = next.findIndex((x) => !x || !byId.has(x))
        if (free < 0) return prev
        next[free] = id
      }
      return { ...prev, [kind]: next }
    })
  }

  const list = useMemo(() => {
    const q = query.trim()
    const language = new Map((file?.sets ?? []).map((s) => [s.id, s.language]))
    return items
      .filter((it) => {
        if (!curves.has(it.id)) return false
        if (q) return matchesSearchText(`${it.name} ${it.sub} ${it.id}`, q)
        if (kind !== 'sets') return true
        const set = { id: it.id, language: language.get(it.id) ?? 'en' }
        return matchesLangPref(lang, set, (id) => Boolean(FRENCH_SETS[id]))
      })
      .map((it) => {
        const c = curves.get(it.id)!
        // Alignées sur la sortie, les séries n'ont pas toutes le même âge : on l'indique.
        const months = Math.round(c.points.at(-1)![0] / 30.44)
        return { it, change: c.points.at(-1)![1], partial: c.partial, months }
      })
      .sort((a, b) => (kind === 'eras' ? 0 : b.change - a.change))
  }, [items, curves, query, kind, lang, file])

  return (
    <>
      <div className="bubbles-controls">
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Que comparer">
          {KINDS.map(({ id: k, label }) => (
            <button
              key={k}
              type="button"
              className={kind === k ? 'is-on' : undefined}
              aria-pressed={kind === k}
              onClick={() => {
                setKind(k)
                setQuery('')
                setFocus(null)
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="bubbles-seg" role="group" aria-label="Période">
          {PERIODS.map((p) => (
            <button
              key={p.id}
              type="button"
              className={mode === p.id ? 'is-on' : undefined}
              aria-pressed={mode === p.id}
              onClick={() => setPeriod(p.id)}
            >
              {p.label}
            </button>
          ))}
          {kind === 'sets' ? (
            <button
              type="button"
              className={mode === 'release' ? 'is-on' : undefined}
              aria-pressed={mode === 'release'}
              title="Séries sorties depuis 2024, alignées sur leur date de sortie"
              onClick={() => setPeriod('release')}
            >
              {narrowScreen ? 'Sortie' : 'Depuis la sortie'}
            </button>
          ) : null}
        </div>
      </div>

      {file === undefined ? <p className="state-msg">Chargement…</p> : null}
      {file === null ? (
        <p className="state-msg">Les courbes ne sont pas encore disponibles.</p>
      ) : null}
      {file ? (
        <>
          <section className="cmp-panel">
            <ul className="cmp-legend">
              {shown.map(({ item, color, curve }) => {
                const last = curve?.points.at(-1)![1]
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      className={focus && focus !== item.id ? 'is-dim' : undefined}
                      onMouseEnter={() => setFocus(item.id)}
                      onMouseLeave={() => setFocus(null)}
                      onClick={() => {
                        toggle(item.id)
                        setFocus(null)
                      }}
                      aria-label={`Retirer ${item.name}`}
                    >
                      <i style={{ background: color }} />
                      <span>{item.name}</span>
                      {last != null ? <b className={tone(last)}>{pct(last)}</b> : <b>—</b>}
                      <em aria-hidden="true">×</em>
                    </button>
                  </li>
                )
              })}
            </ul>
            {drawn.length ? (
              <CompareChart
                key={`${kind}-${mode}`}
                series={drawn.map((d) => ({
                  id: d.item.id,
                  name: d.item.name,
                  color: d.color,
                  points: d.curve.points,
                }))}
                aligned={mode === 'release'}
                keepOrder={kind === 'eras'}
                focus={focus}
              />
            ) : (
              <p className="state-msg">
                {shown.length && mode === 'release'
                  ? 'Il faut une série sortie depuis 2024 : choisis-en une dans la liste.'
                  : 'Choisis des courbes dans la liste.'}
              </p>
            )}
            {mode === 'release' && drawn.length && drawn.length < shown.length ? (
              <p className="cmp-note">
                Sans courbe ici, car sorties avant 2024 :{' '}
                {shown
                  .filter((s) => !s.curve)
                  .map((s) => s.item.name)
                  .join(', ')}
              </p>
            ) : null}
          </section>

          <section className="cmp-panel">
            <div className="cmp-list-head">
              <strong>{KINDS.find((k) => k.id === kind)!.all}</strong>
              {kind === 'sets' ? (
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Chercher une série"
                  aria-label="Chercher une série"
                />
              ) : null}
              <span>{full ? '6 courbes maximum' : 'Touche pour ajouter ou retirer'}</span>
            </div>
            <ul className="cmp-list">
              {list.map(({ it, change, partial, months }) => {
                const at = slots.indexOf(it.id)
                return (
                  <li key={it.id}>
                    <button
                      type="button"
                      aria-pressed={at >= 0}
                      disabled={at < 0 && full}
                      onClick={() => toggle(it.id)}
                    >
                      <i style={at >= 0 ? { background: COLORS[at] } : undefined} />
                      <span>
                        {it.name}
                        <small>
                          {it.sub}
                          {mode === 'release'
                            ? ` · après ${months} mois`
                            : partial
                              ? ' · période incomplète'
                              : ''}
                        </small>
                      </span>
                      <b className={tone(change)}>{pct(change)}</b>
                    </button>
                  </li>
                )
              })}
            </ul>
            {list.length === 0 ? <p className="state-msg">Aucune série trouvée.</p> : null}
          </section>
          <p className="bubbles-sub pepites-foot">
            Prix américains (TCGplayer) depuis février 2024, cartes normales et reverse.
            {kind === 'sets' ? '' : ' Chaque série compte autant et entre 3 mois après sa sortie.'}
            {kind === 'eras'
              ? ' Cartes occidentales. Ces courbes montrent les prix, pas le nombre de ventes.'
              : ''}
          </p>
        </>
      ) : null}
    </>
  )
}

interface ChartSeries {
  id: string
  name: string
  color: string
  points: Array<[number, number]>
}

function niceStep(span: number, gaps: number): number {
  const raw = Math.max(span, 0.01) / gaps
  const pow = 10 ** Math.floor(Math.log10(raw))
  const n = raw / pow
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * pow
}

/** Valeur de la courbe la plus proche d'une abscisse, à une demi-semaine près. */
function valueNear(points: Array<[number, number]>, x: number): number | null {
  let best: [number, number] | null = null
  for (const p of points) if (!best || Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p
  return best && Math.abs(best[0] - x) <= 4 ? best[1] : null
}

function CompareChart({
  series,
  aligned,
  keepOrder,
  focus,
}: {
  series: ChartSeries[]
  aligned: boolean
  /** Garder l'ordre reçu dans la bulle, au lieu de trier par valeur. */
  keepOrder: boolean
  focus: string | null
}) {
  const box = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(0)
  const [hover, setHover] = useState<number | null>(null)
  useEffect(() => {
    const el = box.current
    if (!el) return
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)))
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const narrow = width < 560
  const H = narrow ? 280 : 380
  const pad = { l: 52, r: 12, t: 14, b: 30 }
  const xs = series.flatMap((s) => s.points.map((p) => p[0]))
  const ys = series.flatMap((s) => s.points.map((p) => p[1]))
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const lo = Math.min(0, ...ys)
  const hi = Math.max(0, ...ys)
  const step = niceStep(hi - lo, narrow ? 4 : 6)
  const y0 = Math.floor(lo / step + 1e-9) * step
  const y1 = Math.max(Math.ceil(hi / step - 1e-9) * step, y0 + step)
  const X = (v: number) => pad.l + ((v - x0) / Math.max(1, x1 - x0)) * (width - pad.l - pad.r)
  const Y = (v: number) => pad.t + ((y1 - v) / (y1 - y0)) * (H - pad.t - pad.b)

  const yTicks: number[] = []
  for (let k = Math.round(y0 / step); k <= Math.round(y1 / step); k++) yTicks.push(k * step)
  const xTicks = useMemo(() => {
    const span = x1 - x0
    const max = Math.max(2, Math.floor((width - 60) / 64))
    if (aligned) {
      const months = Math.max(1, Math.ceil(span / 30.44 / max))
      const out: Array<{ x: number; label: string }> = []
      for (let m = 0; m * 30.44 <= x1; m += months)
        if (m * 30.44 >= x0) out.push({ x: m * 30.44, label: m === 0 ? 'Sortie' : `${m} mois` })
      return out
    }
    const every = [1, 2, 3, 6, 12].find((n) => span / 30.44 / n <= max) ?? 12
    const out: Array<{ x: number; label: string }> = []
    const d = new Date(x0 * 86400000)
    d.setUTCDate(1)
    for (; d.getTime() / 86400000 <= x1; d.setUTCMonth(d.getUTCMonth() + 1)) {
      const day = d.getTime() / 86400000
      if (day < x0 || d.getUTCMonth() % every !== 0) continue
      out.push({
        x: day,
        label: d.toLocaleDateString('fr-FR', {
          month: 'short',
          year: d.getUTCMonth() === 0 || span > 400 ? '2-digit' : undefined,
          timeZone: 'UTC',
        }),
      })
    }
    return out
  }, [x0, x1, width, aligned])

  const grid = [...new Set(xs)].sort((a, b) => a - b)
  const snap = (v: number) => grid.reduce((b, g) => (Math.abs(g - v) < Math.abs(b - v) ? g : b))
  const rows =
    hover == null
      ? []
      : series
          .flatMap((s) => {
            const v = valueNear(s.points, hover)
            return v == null ? [] : [{ ...s, v }]
          })
          .sort((a, b) => (keepOrder ? 0 : b.v - a.v))
  const tipLeft = hover != null && X(hover) > width / 2

  return (
    <div className="cmp-chart" ref={box}>
      {width > 0 ? (
        <svg
          width={width}
          height={H}
          tabIndex={0}
          role="img"
          aria-label={`Évolution comparée : ${series
            .map((s) => `${s.name} ${pct(s.points.at(-1)![1])}`)
            .join(', ')}`}
          onPointerMove={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            const v =
              x0 + ((e.clientX - r.left - pad.l) / (width - pad.l - pad.r)) * Math.max(1, x1 - x0)
            setHover(snap(v))
          }}
          onPointerDown={(e) => {
            const r = e.currentTarget.getBoundingClientRect()
            setHover(
              snap(x0 + ((e.clientX - r.left - pad.l) / (width - pad.l - pad.r)) * (x1 - x0)),
            )
          }}
          onPointerLeave={(e) => {
            // Au doigt, la bulle reste lisible après avoir levé le doigt.
            if (e.pointerType === 'mouse') setHover(null)
          }}
          onBlur={() => setHover(null)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') return setHover(null)
            if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
            e.preventDefault()
            const at = hover == null ? grid.length - 1 : grid.indexOf(hover)
            const next = at + (hover == null ? 0 : e.key === 'ArrowLeft' ? -1 : 1)
            setHover(grid[Math.min(grid.length - 1, Math.max(0, next))])
          }}
        >
          {yTicks.map((t) => (
            <g key={t}>
              <line
                x1={pad.l}
                x2={width - pad.r}
                y1={Y(t)}
                y2={Y(t)}
                className={Math.abs(t) < 1e-9 ? 'cmp-zero' : 'cmp-grid'}
              />
              <text x={pad.l - 8} y={Y(t) + 4} textAnchor="end">
                {pct(t)}
              </text>
            </g>
          ))}
          {xTicks.map((t) => (
            <text
              key={t.x}
              x={Math.min(Math.max(X(t.x), pad.l + 14), width - 26)}
              y={H - 8}
              textAnchor="middle"
            >
              {t.label}
            </text>
          ))}
          {hover != null ? (
            <line x1={X(hover)} x2={X(hover)} y1={pad.t} y2={H - pad.b} className="cmp-cross" />
          ) : null}
          {series.map((s) => (
            <path
              key={s.id}
              d={s.points
                .map((p, i) => `${i ? 'L' : 'M'}${X(p[0]).toFixed(1)},${Y(p[1]).toFixed(1)}`)
                .join('')}
              fill="none"
              stroke={s.color}
              strokeWidth={focus === s.id ? 3 : 2}
              strokeLinejoin="round"
              strokeLinecap="round"
              opacity={focus && focus !== s.id ? 0.25 : 1}
            />
          ))}
          {rows.map((r) => (
            <circle
              key={r.id}
              cx={X(hover!)}
              cy={Y(r.v)}
              r={4.5}
              fill={r.color}
              className="cmp-dot"
            />
          ))}
        </svg>
      ) : (
        <div style={{ height: H }} />
      )}
      {hover != null && rows.length ? (
        <div
          className={narrow ? 'cmp-tip is-below' : 'cmp-tip'}
          style={
            narrow
              ? undefined
              : tipLeft
                ? { right: width - X(hover) + 12 }
                : { left: X(hover) + 12 }
          }
        >
          <strong>
            {aligned ? `${Math.max(0, Math.round(hover / 7))} semaines après` : dayLabel(hover)}
          </strong>
          {rows.map((r) => (
            <div key={r.id}>
              <i style={{ background: r.color }} />
              <span>{r.name}</span>
              <b>{pct(r.v)}</b>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  )
}
