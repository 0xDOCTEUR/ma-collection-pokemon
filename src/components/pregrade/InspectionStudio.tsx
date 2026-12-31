import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  DEFAULT_DEFECT_TYPE,
  DEFECT_CATEGORIES,
  DEFECT_TYPES,
  MARK_SHAPES,
  defectColor,
  type MarkShape,
  SEVERITIES,
  severityInfo,
  type DefectMark,
  type DefectSeverity,
} from '../../utils/pregrade/defects'
import { formatGrade, GRADE_STEPS } from '../../utils/pregrade/scoring'
import type { FrameCorners, FramePoint } from '../../utils/pregrade/types'
import {
  ZONE_DEFS,
  focusForZone,
  zonesForGroup,
  type ZoneDef,
  type ZoneFace,
  type ZoneGroup,
  type ZoneId,
  type ZoneScoreMap,
} from '../../utils/pregrade/zones'
import { layoutZoom } from '../../utils/layoutWidth'
import { MarkGlyph, markShape, newMarkSize } from './MarkGlyph'
import { NudgeButton } from './CenteringWorkbench'

interface Props {
  frontImage: string | null
  backImage: string | null
  frontFrame: FrameCorners
  backFrame: FrameCorners
  zones: ZoneScoreMap
  onZonesChange: (next: ZoneScoreMap) => void
  /** Sans en-tête de panneau (parcours étape). */
  embedded?: boolean
  /** Parcours pas à pas : une seule famille de zones sur une seule face, sans onglets. */
  lockGroup?: ZoneGroup
  lockFace?: ZoneFace
}

const GROUPS: Array<{ id: ZoneGroup; label: string }> = [
  { id: 'corners', label: 'Coins' },
  { id: 'edges', label: 'Tranches' },
  { id: 'surface', label: 'Surface' },
]

const FACES: Array<{ id: ZoneFace; label: string }> = [
  { id: 'front', label: 'Recto' },
  { id: 'back', label: 'Verso' },
]

/** Boutons de note rapide : un clic note la zone et passe à la suivante. */
const QUICK_GRADES = [
  { grade: 10, label: 'Parfait', tone: 'ok' },
  { grade: 9, label: 'Léger', tone: 'warn' },
  { grade: 8, label: 'Visible', tone: 'warn' },
  { grade: 7, label: 'Net', tone: 'bad' },
] as const

const ZOOM_MIN = 1.2
const ZOOM_MAX = 10

type ViewState = { zoom: number; focus: FramePoint }

function clampZoom(z: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Math.round(z * 100) / 100))
}

/** Vue : on peut aller un peu au-delà du bord de la photo (pour voir un coin en entier). */
function clampView(p: FramePoint): FramePoint {
  return {
    x: Math.min(1.25, Math.max(-0.25, p.x)),
    y: Math.min(1.25, Math.max(-0.25, p.y)),
  }
}

function clampFocus(p: FramePoint): FramePoint {
  return {
    x: Math.min(1, Math.max(0, p.x)),
    y: Math.min(1, Math.max(0, p.y)),
  }
}

/** Gros plan fiable via <img> (data URL OK) + object-position/origin. */
function ZoneCrop({
  image,
  focus,
  zoom,
  label,
  interactive,
  onFocusChange,
  onZoomChange,
  marks,
  markMode,
  selectedMark,
  onAddMark,
  onMoveMark,
  onSelectMark,
  stabilize = false,
}: {
  image: string
  focus: FramePoint
  zoom: number
  label: string
  interactive?: boolean
  onFocusChange?: (next: FramePoint) => void
  onZoomChange?: (next: number) => void
  marks?: DefectMark[]
  markMode?: boolean
  selectedMark?: number | null
  onAddMark?: (p: FramePoint) => void
  onMoveMark?: (index: number, p: FramePoint) => void
  onSelectMark?: (index: number) => void
  /** Stabilisateur : le repère suit le doigt 3 fois moins vite, pour le placer au pixel près. */
  stabilize?: boolean
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const [box, setBox] = useState<{ w: number; h: number } | null>(null)
  const [natural, setNatural] = useState<{ w: number; h: number } | null>(null)
  const dragRef = useRef<{
    id: number
    x: number
    y: number
    focus: FramePoint
    mark?: number
    /** Point saisi (image 0..1) et position du repère au départ. */
    grab?: FramePoint
    start?: FramePoint
  } | null>(null)

  const pos = `${focus.x * 100}% ${focus.y * 100}%`

  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    const update = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  useEffect(() => {
    if (!interactive) return
    const el = rootRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      e.stopPropagation()
      const step = e.shiftKey ? 0.35 : 0.18
      onZoomChange?.(clampZoom(zoom + (e.deltaY > 0 ? -step : step)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [interactive, zoom, onZoomChange])

  /** Passage image (0..1) ⇄ écran (px dans la vignette), comme le rendu CSS. */
  const geo = useMemo(() => {
    if (!box || !natural || !box.w || !box.h) return null
    const s0 = Math.max(box.w / natural.w, box.h / natural.h)
    const offX = (box.w - natural.w * s0) * focus.x
    const offY = (box.h - natural.h * s0) * focus.y
    const ox = focus.x * box.w
    const oy = focus.y * box.h
    return {
      toScreen: (u: number, v: number) => ({
        x: ox + (offX + u * natural.w * s0 - ox) * zoom,
        y: oy + (offY + v * natural.h * s0 - oy) * zoom,
      }),
      toImage: (sx: number, sy: number): FramePoint => ({
        x: (ox + (sx - ox) / zoom - offX) / (natural.w * s0),
        y: (oy + (sy - oy) / zoom - offY) / (natural.h * s0),
      }),
      radius: (r: number) => r * natural.w * s0 * zoom,
    }
  }, [box, natural, focus.x, focus.y, zoom])

  function localPoint(e: ReactPointerEvent) {
    const rect = rootRef.current!.getBoundingClientRect()
    // Mode ordinateur réduit : mesures de l'écran ramenées dans les unités de la page.
    const z = layoutZoom()
    return { x: (e.clientX - rect.left) / z, y: (e.clientY - rect.top) / z }
  }

  function onPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (!interactive || e.button !== 0) return
    e.preventDefault()
    if (markMode && geo) {
      const p = localPoint(e)
      onAddMark?.(clampFocus(geo.toImage(p.x, p.y)))
      return
    }
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      focus: { ...focus },
    }
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  function onMarkDown(e: ReactPointerEvent<SVGElement>, index: number) {
    if (!interactive || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onSelectMark?.(index)
    const m = marks?.[index]
    let grab: FramePoint = { x: 0, y: 0 }
    if (geo && m) {
      const p = localPoint(e)
      grab = geo.toImage(p.x, p.y)
    }
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      focus: { ...focus },
      mark: index,
      grab,
      start: m ? { x: m.x, y: m.y } : undefined,
    }
    rootRef.current?.setPointerCapture(e.pointerId)
  }

  function onPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    const drag = dragRef.current
    if (!drag || drag.id !== e.pointerId || !rootRef.current) return
    if (drag.mark != null) {
      if (!geo) return
      const p = localPoint(e)
      const at = geo.toImage(p.x, p.y)
      const f = stabilize ? 0.3 : 1
      const start = drag.start ?? at
      const grab = drag.grab ?? at
      onMoveMark?.(
        drag.mark,
        clampFocus({ x: start.x + (at.x - grab.x) * f, y: start.y + (at.y - grab.y) * f }),
      )
      return
    }
    const rect = rootRef.current.getBoundingClientRect()
    // La photo suit le doigt 1:1 : un point de focus vaut (taille de l'image zoomée - vignette) px.
    const z = layoutZoom()
    const sw = geo && natural && box ? natural.w * Math.max(box.w / natural.w, box.h / natural.h) * zoom - box.w : 0
    const sh = geo && natural && box ? natural.h * Math.max(box.w / natural.w, box.h / natural.h) * zoom - box.h : 0
    const dx = sw > 1 ? (e.clientX - drag.x) / z / sw : (e.clientX - drag.x) / rect.width / zoom
    const dy = sh > 1 ? (e.clientY - drag.y) / z / sh : (e.clientY - drag.y) / rect.height / zoom
    onFocusChange?.(
      clampView({
        x: drag.focus.x - dx,
        y: drag.focus.y - dy,
      }),
    )
  }

  function onPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (dragRef.current?.id === e.pointerId) dragRef.current = null
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      /* ignore */
    }
  }

  return (
    <div
      ref={rootRef}
      className={
        interactive
          ? `pregrade-zone-crop is-interactive${markMode ? ' is-marking' : ''}`
          : 'pregrade-zone-crop'
      }
      title={label}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
    >
      <img
        src={image}
        alt={label}
        draggable={false}
        onLoad={(e) =>
          setNatural({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
        }
        style={{
          objectPosition: pos,
          transform: `scale(${zoom})`,
          transformOrigin: pos,
        }}
      />
      {geo && box && marks && marks.length > 0 ? (
        <svg
          className="pregrade-marks"
          viewBox={`0 0 ${box.w} ${box.h}`}
          width={box.w}
          height={box.h}
          aria-hidden="true"
        >
          {marks.map((m, i) => {
            const c = geo.toScreen(m.x, m.y)
            return (
              <MarkGlyph
                key={i}
                mark={m}
                cx={c.x}
                cy={c.y}
                k={geo.radius(1)}
                n={i + 1}
                selected={selectedMark === i}
                interactive={interactive}
                onPointerDown={(e) => onMarkDown(e, i)}
              />
            )
          })}
        </svg>
      ) : null}
    </div>
  )
}

function defaultView(zone: ZoneDef, frame: FrameCorners): ViewState {
  return {
    zoom: zone.zoom,
    focus: focusForZone(zone, frame),
  }
}

export function InspectionStudio({
  frontImage,
  backImage,
  frontFrame,
  backFrame,
  zones,
  onZonesChange,
  embedded = false,
  lockGroup,
  lockFace,
}: Props) {
  const locked = lockGroup != null && lockFace != null
  /** Parcours guidé : toutes les zones dans l'ordre (recto puis verso), ou celles de l'étape. */
  const sequence = useMemo(() => {
    if (lockGroup && lockFace) return zonesForGroup(lockGroup, lockFace)
    const withPhoto = ZONE_DEFS.filter((z) => (z.face === 'front' ? frontImage : backImage))
    return withPhoto.length ? withPhoto : ZONE_DEFS
  }, [frontImage, backImage, lockGroup, lockFace])
  const firstTodo = sequence.find((z) => !zones[z.id].inspected) ?? sequence[0]!
  const [group, setGroup] = useState<ZoneGroup>(firstTodo.group)
  const [face, setFace] = useState<ZoneFace>(firstTodo.face)
  const [activeId, setActiveId] = useState<ZoneId>(firstTodo.id)
  // Changement d'étape : on repart sur la première zone de la nouvelle étape.
  useEffect(() => {
    if (!lockGroup || !lockFace) return
    const list = zonesForGroup(lockGroup, lockFace)
    setGroup(lockGroup)
    setFace(lockFace)
    if (list[0]) setActiveId(list[0].id)
  }, [lockGroup, lockFace])
  const [views, setViews] = useState<Partial<Record<ZoneId, ViewState>>>({})
  const [markMode, setMarkMode] = useState(false)
  const [markType, setMarkType] = useState(DEFAULT_DEFECT_TYPE)
  const [markSeverity, setMarkSeverity] = useState<DefectSeverity>('light')
  const [selectedMark, setSelectedMark] = useState<number | null>(null)
  /** Forme choisie à la main pour le prochain repère (sinon celle conseillée pour le type). */
  const [markShapePick, setMarkShapePick] = useState<MarkShape | null>(null)
  const [stabilize, setStabilize] = useState(true)

  useEffect(() => {
    setMarkMode(false)
    setSelectedMark(null)
  }, [activeId])

  const groupZones = useMemo(() => zonesForGroup(group, face), [group, face])
  const active =
    (locked ? sequence.find((z) => z.id === activeId) ?? sequence[0] : undefined) ??
    ZONE_DEFS.find((z) => z.id === activeId) ??
    groupZones[0]
  const activeScore = zones[active.id]
  const faceImage = face === 'back' ? backImage : frontImage
  const faceFrame = face === 'back' ? backFrame : frontFrame

  function viewFor(zone: ZoneDef): ViewState {
    return views[zone.id] ?? defaultView(zone, faceFrame)
  }

  function patchView(id: ZoneId, partial: Partial<ViewState>) {
    setViews((prev) => {
      const base = prev[id] ?? defaultView(ZONE_DEFS.find((z) => z.id === id)!, faceFrame)
      return { ...prev, [id]: { ...base, ...partial } }
    })
  }

  function patchZone(id: ZoneId, partial: Partial<ZoneScoreMap[ZoneId]>) {
    onZonesChange({
      ...zones,
      [id]: {
        ...zones[id],
        ...partial,
        inspected: partial.inspected ?? true,
      },
    })
  }

  function selectGroup(next: ZoneGroup) {
    setGroup(next)
    const first = zonesForGroup(next, face)[0]
    if (first) setActiveId(first.id)
  }

  function selectFace(next: ZoneFace) {
    setFace(next)
    const first = zonesForGroup(group, next)[0]
    if (first) setActiveId(first.id)
  }

  const focusRef = useRef<HTMLDivElement>(null)

  const activeMarks: DefectMark[] = zones[activeId]?.marks ?? []

  /** Note conseillée : la plus basse entre la note actuelle et les défauts entourés. */
  function cappedGrade(marks: DefectMark[], current: number, inspected: boolean): number {
    const caps = marks.map((m) => severityInfo(m.severity).cap)
    return Math.min(inspected ? current : 10, ...caps)
  }

  function setMarks(next: DefectMark[], regrade = false) {
    const score = zones[activeId]
    patchZone(activeId, {
      marks: next,
      ...(regrade ? { grade: cappedGrade(next, score.grade, score.inspected) } : {}),
    })
  }

  function addMark(p: FramePoint) {
    const size = newMarkSize(markType)
    const shape = markShapePick ?? size.shape
    const mark: DefectMark = {
      x: p.x,
      y: p.y,
      type: markType,
      severity: markSeverity,
      r: shape === 'line' ? 0.05 : shape === 'box' ? 0.03 : 0.025,
      shape,
      ...(shape === 'box' ? { w: 0.06, h: 0.06 } : {}),
      ...(shape === 'line' ? { angle: -35 } : {}),
    }
    const next = [...activeMarks, mark]
    setMarks(next, true)
    setSelectedMark(next.length - 1)
    setMarkMode(false)
  }

  function updateMark(index: number, partial: Partial<DefectMark>) {
    const next = activeMarks.map((m, i) => (i === index ? { ...m, ...partial } : m))
    setMarks(next, partial.severity != null)
  }

  function removeMark(index: number) {
    setMarks(activeMarks.filter((_, i) => i !== index))
    setSelectedMark(null)
  }

  function goTo(zone: ZoneDef) {
    requestAnimationFrame(() =>
      focusRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }),
    )
    setGroup(zone.group)
    setFace(zone.face)
    setActiveId(zone.id)
  }

  const seqIndex = Math.max(0, sequence.findIndex((z) => z.id === activeId))
  const doneCount = sequence.filter((z) => zones[z.id].inspected).length

  function step(delta: number) {
    const next = sequence[seqIndex + delta]
    if (next) goTo(next)
  }

  /** Note la zone puis passe directement à la suivante. */
  function gradeAndNext(grade: number) {
    patchZone(active.id, { grade })
    const next = sequence[seqIndex + 1]
    if (next) goTo(next)
  }

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) return
      if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  function resetActiveView() {
    const fresh = defaultView(active, faceFrame)
    setViews((prev) => ({ ...prev, [active.id]: fresh }))
  }

  const activeView = viewFor(active)

  const content = (
      <div className={embedded ? 'pregrade-inspect is-embedded' : 'pregrade-inspect'}>
        <div className="pregrade-inspect-left">
          {!locked ? (
          <div className="pregrade-inspect-bar">
          <div className="pregrade-inspect-tabs" role="tablist" aria-label="Zones">
            {GROUPS.map((row) => (
              <button
                key={row.id}
                type="button"
                role="tab"
                aria-selected={group === row.id}
                className={group === row.id ? 'is-on' : undefined}
                onClick={() => selectGroup(row.id)}
              >
                {row.label}
              </button>
            ))}
          </div>

          <div className="pregrade-inspect-faces" role="tablist" aria-label="Face">
            {FACES.map((row) => (
              <button
                key={row.id}
                type="button"
                role="tab"
                aria-selected={face === row.id}
                className={face === row.id ? 'is-on' : undefined}
                onClick={() => selectFace(row.id)}
              >
                {row.label}
                {!(row.id === 'front' ? frontImage : backImage) ? <em>manquant</em> : null}
              </button>
            ))}
          </div>
          </div>
          ) : null}

          {!faceImage ? (
            <p className="pregrade-empty">
              Importe d’abord la photo {face === 'front' ? 'recto' : 'verso'}.
            </p>
          ) : (
            <>
              <div
                className={
                  group === 'surface' ? 'pregrade-zone-grid is-surface' : 'pregrade-zone-grid'
                }
              >
                {groupZones.map((zone) => {
                  const view = viewFor(zone)
                  return (
                    <button
                      key={zone.id}
                      type="button"
                      className={
                        activeId === zone.id ? 'pregrade-zone-thumb is-on' : 'pregrade-zone-thumb'
                      }
                      onClick={() => setActiveId(zone.id)}
                    >
                      <ZoneCrop
                        image={faceImage}
                        focus={view.focus}
                        zoom={Math.min(view.zoom, 5)}
                        label={zone.label}
                      />
                      <span>
                        {zone.shortLabel}
                        <em>
                          {zones[zone.id].inspected
                            ? formatGrade(zones[zone.id].grade)
                            : '—'}
                        </em>
                      </span>
                    </button>
                  )
                })}
              </div>

              <div className="pregrade-zone-focus" ref={focusRef}>
                <div className="pregrade-zone-focus-crop">
                  <ZoneCrop
                    image={faceImage}
                    focus={activeView.focus}
                    zoom={activeView.zoom}
                    label={active.label}
                    interactive
                    onFocusChange={(focus) => patchView(active.id, { focus })}
                    onZoomChange={(zoom) => patchView(active.id, { zoom })}
                    marks={activeMarks}
                    markMode={markMode}
                    selectedMark={selectedMark}
                    onAddMark={addMark}
                    onMoveMark={(i, p) => updateMark(i, { x: p.x, y: p.y })}
                    onSelectMark={setSelectedMark}
                    stabilize={stabilize}
                  />
                  <p className="pregrade-zone-focus-hint">
                    {markMode
                      ? 'Clique sur le défaut pour l’entourer'
                      : 'Glisser = déplacer · molette = zoom'}
                  </p>
                </div>
                <div className="pregrade-zone-meta">
                  <div className="pregrade-seq">
                    <span>
                      Zone {seqIndex + 1}/{sequence.length} · {doneCount} notée
                      {doneCount > 1 ? 's' : ''}
                    </span>
                    <div className="pregrade-seq-bar">
                      <i style={{ width: `${(doneCount / sequence.length) * 100}%` }} />
                    </div>
                  </div>
                  <strong>{active.label}</strong>

                  <div className="pregrade-quick" role="group" aria-label="Note rapide">
                    <span>
                      {locked && seqIndex === sequence.length - 1
                        ? 'Note cette zone, puis valide l’étape'
                        : 'Note cette zone (passe ensuite à la suivante)'}
                    </span>
                    <div>
                      {QUICK_GRADES.map((q) => (
                        <button
                          key={q.grade}
                          type="button"
                          className={
                            activeScore.inspected && activeScore.grade === q.grade
                              ? `pregrade-quick-b is-${q.tone} is-on`
                              : `pregrade-quick-b is-${q.tone}`
                          }
                          onClick={() => gradeAndNext(q.grade)}
                        >
                          <b>{formatGrade(q.grade)}</b>
                          <small>{q.label}</small>
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="pregrade-seq-nav">
                    <button type="button" className="btn ghost" disabled={seqIndex === 0} onClick={() => step(-1)}>
                      ← Précédente
                    </button>
                    <button type="button" className="btn ghost" disabled={seqIndex >= sequence.length - 1} onClick={() => step(1)}>
                      Suivante →
                    </button>
                  </div>

                  <details className="pregrade-more" open={activeMarks.length > 0 || markMode}>
                    <summary>Marquer un défaut sur la photo{activeMarks.length ? ` (${activeMarks.length})` : ''}</summary>
                  <div className="pregrade-marks-panel">
                    <div className="pregrade-cat-legend" aria-label="Couleurs">
                      {(Object.keys(DEFECT_CATEGORIES) as Array<keyof typeof DEFECT_CATEGORIES>).map((c) => (
                        <span key={c} style={{ ['--cat' as string]: DEFECT_CATEGORIES[c].color }}>
                          <i />
                          {DEFECT_CATEGORIES[c].label}
                        </span>
                      ))}
                    </div>
                    {(() => {
                      const sel = selectedMark != null ? activeMarks[selectedMark] : undefined
                      const curType = sel?.type ?? markType
                      const curShape: MarkShape = sel ? markShape(sel) : markShapePick ?? newMarkSize(markType).shape
                      const curSev = sel?.severity ?? markSeverity
                      return (
                        <div className="pregrade-marks-new">
                          <label className="pregrade-marks-field">
                            <span>Type</span>
                            <select
                              value={curType}
                              style={{ ['--cat' as string]: defectColor(curType) }}
                              onChange={(e) => {
                                const t = e.target.value
                                if (sel && selectedMark != null) updateMark(selectedMark, { type: t })
                                else {
                                  setMarkType(t)
                                  setMarkShapePick(null)
                                }
                              }}
                              aria-label="Type de défaut"
                            >
                              {DEFECT_TYPES.map((g) => (
                                <optgroup key={g.group} label={`${g.category === 'factory' ? '🟢' : g.category === 'handling' ? '🟠' : '🔴'} ${g.group}`}>
                                  {g.types.map((t) => (
                                    <option key={t.name} value={t.name}>
                                      {t.name}
                                    </option>
                                  ))}
                                </optgroup>
                              ))}
                            </select>
                          </label>
                          <div className="pregrade-marks-field">
                            <span>Forme</span>
                            <div className="pregrade-shape-pick" role="radiogroup" aria-label="Forme">
                              {MARK_SHAPES.map((sh) => (
                                <button
                                  key={sh.id}
                                  type="button"
                                  role="radio"
                                  aria-checked={curShape === sh.id}
                                  className={curShape === sh.id ? 'is-on' : undefined}
                                  onClick={() => {
                                    if (sel && selectedMark != null) {
                                      updateMark(selectedMark, {
                                        shape: sh.id,
                                        ...(sh.id === 'box' && !sel.w ? { w: Math.max(0.03, sel.r * 2), h: Math.max(0.03, sel.r * 2) } : {}),
                                        ...(sh.id === 'line' && sel.angle == null ? { angle: -35 } : {}),
                                      })
                                    } else setMarkShapePick(sh.id)
                                  }}
                                >
                                  <b aria-hidden="true">{sh.icon}</b>
                                  {sh.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          <div className="pregrade-marks-field">
                            <span>Gravité</span>
                            <div className="pregrade-sev" role="group" aria-label="Gravité">
                              {SEVERITIES.map((sv, si) => (
                                <button
                                  key={sv.id}
                                  type="button"
                                  className={curSev === sv.id ? 'is-on' : undefined}
                                  onClick={() =>
                                    sel && selectedMark != null
                                      ? updateMark(selectedMark, { severity: sv.id })
                                      : setMarkSeverity(sv.id)
                                  }
                                >
                                  <em aria-hidden="true">{'●'.repeat(si + 1)}</em>
                                  {sv.label}
                                </button>
                              ))}
                            </div>
                          </div>
                          {!sel ? (
                            <button
                              type="button"
                              className={markMode ? 'btn primary pregrade-mark-go' : 'btn ghost pregrade-mark-go'}
                              onClick={() => setMarkMode((v) => !v)}
                            >
                              {markMode ? 'Annuler' : '+ Placer sur la photo'}
                            </button>
                          ) : null}
                          {markMode ? <p className="pregrade-marks-hint">Touche le défaut sur la photo.</p> : null}
                        </div>
                      )
                    })()}

                    {selectedMark != null && activeMarks[selectedMark] ? (() => {
                      const m = activeMarks[selectedMark]!
                      const i = selectedMark
                      const shape = markShape(m)
                      const STEP = 0.002
                      const move = (dx: number, dy: number) => {
                        const cur = (zones[activeId]?.marks ?? [])[i]
                        if (!cur) return
                        updateMark(i, {
                          x: Math.min(1, Math.max(0, cur.x + dx)),
                          y: Math.min(1, Math.max(0, cur.y + dy)),
                        })
                      }
                      return (
                        <div className="pregrade-mark-edit" style={{ ['--cat' as string]: defectColor(m.type) }}>
                          <div className="pregrade-mark-edit-head">
                            <strong>
                              {i + 1}. {m.type}
                            </strong>
                            <button type="button" className="btn ghost" onClick={() => setSelectedMark(null)}>
                              Terminé
                            </button>
                          </div>
                          <div className="pregrade-mark-edit-body">
                            <div className="pregrade-mark-pad" aria-label="Déplacer au pixel près">
                              <span />
                              <NudgeButton arrow="↑" label="Monter" onNudge={() => move(0, -STEP)} />
                              <span />
                              <NudgeButton arrow="←" label="Gauche" onNudge={() => move(-STEP, 0)} />
                              <span className="pregrade-mark-pad-dot" style={{ background: defectColor(m.type) }} />
                              <NudgeButton arrow="→" label="Droite" onNudge={() => move(STEP, 0)} />
                              <span />
                              <NudgeButton arrow="↓" label="Descendre" onNudge={() => move(0, STEP)} />
                              <span />
                            </div>
                            <div className="pregrade-mark-sizes">
                              {shape === 'box' ? (
                                <>
                                  <label>
                                    <span>Largeur</span>
                                    <input type="range" min={0.01} max={0.6} step={0.002} value={m.w ?? m.r * 2}
                                      onChange={(e) => updateMark(i, { w: Number(e.target.value) })} />
                                  </label>
                                  <label>
                                    <span>Hauteur</span>
                                    <input type="range" min={0.01} max={0.8} step={0.002} value={m.h ?? m.r * 2}
                                      onChange={(e) => updateMark(i, { h: Number(e.target.value) })} />
                                  </label>
                                </>
                              ) : shape === 'line' ? (
                                <>
                                  <label>
                                    <span>Longueur</span>
                                    <input type="range" min={0.01} max={0.5} step={0.002} value={m.r}
                                      onChange={(e) => updateMark(i, { r: Number(e.target.value) })} />
                                  </label>
                                  <label>
                                    <span>Angle</span>
                                    <input type="range" min={-90} max={90} step={1} value={m.angle ?? -35}
                                      onChange={(e) => updateMark(i, { angle: Number(e.target.value) })} />
                                  </label>
                                </>
                              ) : (
                                <label>
                                  <span>Taille</span>
                                  <input type="range" min={0.008} max={0.15} step={0.002} value={m.r}
                                    onChange={(e) => updateMark(i, { r: Number(e.target.value) })} />
                                </label>
                              )}
                            </div>
                          </div>
                          <label className="pregrade-stab">
                            <input type="checkbox" checked={stabilize} onChange={(e) => setStabilize(e.target.checked)} />
                            Stabilisateur : le repère glisse 3× plus lentement, pour le placer au pixel près
                          </label>
                        </div>
                      )
                    })() : null}

                    {activeMarks.length ? (
                      <ol className="pregrade-marks-list">
                        {activeMarks.map((m, i) => (
                          <li
                            key={i}
                            className={selectedMark === i ? 'is-on' : undefined}
                            style={{ ['--sev' as string]: defectColor(m.type) }}
                          >
                            <button
                              type="button"
                              className="pregrade-marks-pick"
                              onClick={() => setSelectedMark(selectedMark === i ? null : i)}
                            >
                              <b>{i + 1}</b> {m.type} · {severityInfo(m.severity).label}
                            </button>
                            <button
                              type="button"
                              className="pregrade-marks-del"
                              onClick={() => removeMark(i)}
                              aria-label={`Supprimer le défaut ${i + 1}`}
                            >
                              ✕
                            </button>
                          </li>
                        ))}
                      </ol>
                    ) : (
                      <p className="pregrade-marks-empty">
                        Aucun défaut marqué. Facultatif : ils sont numérotés sur le rapport.
                      </p>
                    )}
                  </div>

                  </details>

                  <details className="pregrade-more">
                    <summary>Plus d’options (zoom, note fine, commentaire)</summary>
                  <label className="pregrade-slider">
                    <span>
                      Zoom
                      <em>{activeView.zoom.toFixed(2)}×</em>
                    </span>
                    <input
                      type="range"
                      min={ZOOM_MIN}
                      max={ZOOM_MAX}
                      step={0.05}
                      value={activeView.zoom}
                      onChange={(e) =>
                        patchView(active.id, { zoom: clampZoom(Number(e.target.value)) })
                      }
                    />
                  </label>

                  <div className="pregrade-inline-actions">
                    <button type="button" className="btn ghost" onClick={resetActiveView}>
                      Recadrer
                    </button>
                  </div>

                  <label className="pregrade-field">
                    Note précise
                    <select
                      value={activeScore.grade}
                      onChange={(e) => patchZone(active.id, { grade: Number(e.target.value) })}
                    >
                      {GRADE_STEPS.map((n) => (
                        <option key={n} value={n}>
                          {formatGrade(n)}/10
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="pregrade-field">
                    Observation
                    <textarea
                      rows={3}
                      value={activeScore.note}
                      onChange={(e) => patchZone(active.id, { note: e.target.value })}
                      placeholder="Ex. micro-blanchiment sur la pointe…"
                    />
                  </label>
                  </details>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
  )

  if (embedded) return content

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>Inspection coins / tranches / surface</h2>
          <p>
            Clique un coin, puis zoome (molette ou curseur) et glisse pour cadrer. Tu dois clairement
            voir le coin de la carte.
          </p>
        </div>
      </header>
      {content}
    </section>
  )
}
