import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react'
import {
  DEFAULT_DEFECT_TYPE,
  DEFECT_TYPES,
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
    /** Décalage entre le point saisi et le centre du cercle (image 0..1). */
    grab?: FramePoint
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

  function onMarkDown(e: ReactPointerEvent<SVGCircleElement>, index: number) {
    if (!interactive || e.button !== 0) return
    e.preventDefault()
    e.stopPropagation()
    onSelectMark?.(index)
    const m = marks?.[index]
    let grab: FramePoint = { x: 0, y: 0 }
    if (geo && m) {
      const p = localPoint(e)
      const at = geo.toImage(p.x, p.y)
      grab = { x: at.x - m.x, y: at.y - m.y }
    }
    dragRef.current = {
      id: e.pointerId,
      x: e.clientX,
      y: e.clientY,
      focus: { ...focus },
      mark: index,
      grab,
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
      onMoveMark?.(
        drag.mark,
        clampFocus({ x: at.x - (drag.grab?.x ?? 0), y: at.y - (drag.grab?.y ?? 0) }),
      )
      return
    }
    const rect = rootRef.current.getBoundingClientRect()
    // Déplacer le focus dans le sens inverse du doigt (effet « loupe »).
    const dx = (e.clientX - drag.x) / rect.width / zoom
    const dy = (e.clientY - drag.y) / rect.height / zoom
    onFocusChange?.(
      clampFocus({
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
            const r = Math.max(6, geo.radius(m.r))
            const color = severityInfo(m.severity).color
            const sel = selectedMark === i
            return (
              <g key={i}>
                <circle cx={c.x} cy={c.y} r={r} className="pregrade-mark-halo" />
                <circle
                  cx={c.x}
                  cy={c.y}
                  r={r}
                  stroke={color}
                  strokeWidth={sel ? 3 : 2}
                  strokeDasharray={sel ? '6 3' : undefined}
                  className="pregrade-mark"
                  style={{ pointerEvents: interactive ? 'stroke' : 'none' }}
                  onPointerDown={(e) => onMarkDown(e, i)}
                />
                <text
                  x={c.x + r * 0.72}
                  y={c.y - r * 0.72}
                  className="pregrade-mark-num"
                  fill={color}
                >
                  {i + 1}
                </text>
              </g>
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
    const mark: DefectMark = { x: p.x, y: p.y, r: 0.025, type: markType, severity: markSeverity }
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
                    <summary>Entourer un défaut sur la photo{activeMarks.length ? ` (${activeMarks.length})` : ''}</summary>
                  <div className="pregrade-marks-panel">
                    <div className="pregrade-marks-head">
                      <span>Choisis le type et la gravité, puis clique sur le défaut</span>
                      <button
                        type="button"
                        className={markMode ? 'btn primary' : 'btn ghost'}
                        onClick={() => setMarkMode((v) => !v)}
                      >
                        {markMode ? 'Annuler' : '◯ Entourer'}
                      </button>
                    </div>
                    <div className="pregrade-marks-new">
                      <select
                        value={selectedMark != null ? activeMarks[selectedMark]?.type : markType}
                        onChange={(e) =>
                          selectedMark != null
                            ? updateMark(selectedMark, { type: e.target.value })
                            : setMarkType(e.target.value)
                        }
                        aria-label="Type de défaut"
                      >
                        {DEFECT_TYPES.map((g) => (
                          <optgroup key={g.group} label={g.group}>
                            {g.types.map((t) => (
                              <option key={t} value={t}>
                                {t}
                              </option>
                            ))}
                          </optgroup>
                        ))}
                      </select>
                      <div className="pregrade-sev" role="group" aria-label="Gravité">
                        {SEVERITIES.map((sv) => {
                          const current =
                            selectedMark != null
                              ? activeMarks[selectedMark]?.severity
                              : markSeverity
                          return (
                            <button
                              key={sv.id}
                              type="button"
                              className={current === sv.id ? 'is-on' : undefined}
                              style={{ ['--sev' as string]: sv.color }}
                              onClick={() =>
                                selectedMark != null
                                  ? updateMark(selectedMark, { severity: sv.id })
                                  : setMarkSeverity(sv.id)
                              }
                            >
                              {sv.label}
                            </button>
                          )
                        })}
                      </div>
                    </div>
                    {activeMarks.length ? (
                      <ol className="pregrade-marks-list">
                        {activeMarks.map((m, i) => (
                          <li
                            key={i}
                            className={selectedMark === i ? 'is-on' : undefined}
                            style={{ ['--sev' as string]: severityInfo(m.severity).color }}
                          >
                            <button
                              type="button"
                              className="pregrade-marks-pick"
                              onClick={() => setSelectedMark(selectedMark === i ? null : i)}
                            >
                              <b>{i + 1}</b> {m.type} · {severityInfo(m.severity).label}
                            </button>
                            <input
                              type="range"
                              min={0.008}
                              max={0.12}
                              step={0.002}
                              value={m.r}
                              onChange={(e) => updateMark(i, { r: Number(e.target.value) })}
                              aria-label={`Taille du cercle ${i + 1}`}
                            />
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
                        Aucun défaut entouré. Facultatif : ça les numérote sur le rapport.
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
