import { SETS } from '../sets'
import { catalogSetName, SERIES_ORDER, seriesLabel, type PsaHuntData } from './psaHunt'
import { ERAS, type SeriesIndexFile } from './seriesIndex'

export type Kind = 'eras' | 'blocs' | 'sets'
export const KINDS: Array<{ id: Kind; label: string; all: string }> = [
  { id: 'eras', label: 'Époques', all: 'Toutes les époques' },
  { id: 'blocs', label: 'Blocs', all: 'Tous les blocs' },
  { id: 'sets', label: 'Séries', all: 'Toutes les séries' },
]

export interface Item {
  id: string
  name: string
  sub: string
  points: number[]
  release: string | null
  /** Pour une série : son bloc et sa langue. */
  bloc?: string
  language?: string
}

let pending: Promise<SeriesIndexFile | null> | null = null
export function loadIndex() {
  pending ??= fetch(`${import.meta.env.BASE_URL}data/series-index.json`, { cache: 'no-cache' })
    .then((r) => (r.ok ? (r.json() as Promise<SeriesIndexFile>) : null))
    .catch(() => null)
    .then((d) => {
      if (!d) pending = null
      return d
    })
  return pending
}

/** Époques, blocs ou séries, avec leur nom d'affichage. */
export function indexItems(
  file: SeriesIndexFile | null | undefined,
  kind: Kind,
  hunt: PsaHuntData | null,
): Item[] {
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
    bloc: s.bloc,
    language: s.language,
  }))
}
