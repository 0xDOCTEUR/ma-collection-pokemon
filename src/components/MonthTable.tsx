import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { matchesLangPref, useLangPref } from './LangPref'
import { FRENCH_SETS } from '../utils/frenchSets'
import { SERIES_ORDER, seriesLabel, type PsaHuntData } from '../utils/psaHunt'
import { monthlyChanges, type SeriesIndexFile } from '../utils/seriesIndex'
import { indexItems, KINDS, loadIndex, type Kind } from '../utils/seriesItems'
import './MonthTable.css'

const MONTHS = [
  'Janv.',
  'Févr.',
  'Mars',
  'Avr.',
  'Mai',
  'Juin',
  'Juil.',
  'Août',
  'Sept.',
  'Oct.',
  'Nov.',
  'Déc.',
]
/** Premier mois de l'historique de prix. */
const FIRST_YEAR = 2024

function Cell({ value, total }: { value: number | null; total?: boolean }) {
  if (value == null) return <td className="mt-none">·</td>
  const n = Math.round(value * 100)
  // Couleur pleine à 15 % sur un mois, à 60 % sur l'année.
  const strength = n === 0 ? 0 : 0.1 + 0.5 * Math.min(1, Math.abs(value) / (total ? 0.6 : 0.15))
  const rgb = n > 0 ? '61, 220, 132' : '255, 107, 107'
  return (
    <td style={{ background: `rgba(${rgb}, ${strength.toFixed(2)})` }}>
      {n > 0 ? '+' : n < 0 ? '−' : ''}
      {Math.abs(n).toLocaleString('fr-FR')} %
    </td>
  )
}

interface Props {
  hunt: PsaHuntData | null
  viewControl: ReactNode
}

/** Hausses et baisses de chaque mois : une colonne par époque, bloc ou série, et par année. */
export function MonthTable({ hunt, viewControl }: Props) {
  const [file, setFile] = useState<SeriesIndexFile | null | undefined>()
  const [kind, setKind] = useState<Kind>('eras')
  const [year, setYear] = useState<number | 'all'>('all')
  const [bloc, setBloc] = useState('Scarlet & Violet')
  const lang = useLangPref()

  useEffect(() => {
    let cancelled = false
    void loadIndex().then((d) => {
      if (!cancelled) setFile(d)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const years = useMemo(() => {
    const last = file ? new Date(file.end * 86400000).getUTCFullYear() : FIRST_YEAR
    return Array.from({ length: last - FIRST_YEAR + 1 }, (_, i) => last - i)
  }, [file])

  const sets = useMemo(
    () =>
      indexItems(file, 'sets', hunt)
        .filter((it) =>
          matchesLangPref(lang, { id: it.id, language: it.language ?? 'en' }, (id) =>
            Boolean(FRENCH_SETS[id]),
          ),
        )
        .sort((a, b) => (b.release ?? '').localeCompare(a.release ?? '')),
    [file, hunt, lang],
  )
  const blocs = useMemo(
    () =>
      [...new Set(sets.map((s) => s.bloc!))].sort(
        (a, b) => SERIES_ORDER.indexOf(a) - SERIES_ORDER.indexOf(b),
      ),
    [sets],
  )
  const activeBloc = blocs.includes(bloc) ? bloc : ''

  const columns = useMemo(() => {
    if (!file) return []
    const items =
      kind === 'sets'
        ? sets.filter((s) => !activeBloc || s.bloc === activeBloc)
        : indexItems(file, kind, hunt)
    return items.flatMap((item) => {
      const cols = (year === 'all' ? years : [year])
        .map((y) => ({ year: y, ...monthlyChanges(item.points, file.end, y) }))
        .filter((c) => c.total != null)
      return cols.length ? [{ item, cols }] : []
    })
  }, [file, kind, hunt, sets, activeBloc, year, years])

  return (
    <>
      <div className="bubbles-controls">
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Que comparer">
          {KINDS.map((k) => (
            <button
              key={k.id}
              type="button"
              className={kind === k.id ? 'is-on' : undefined}
              aria-pressed={kind === k.id}
              onClick={() => setKind(k.id)}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="bubbles-seg" role="group" aria-label="Année">
          {(['all', ...years] as const).map((y) => (
            <button
              key={y}
              type="button"
              className={year === y ? 'is-on' : undefined}
              aria-pressed={year === y}
              onClick={() => setYear(y)}
            >
              {y === 'all' ? 'Toutes' : y}
            </button>
          ))}
        </div>
        {kind === 'sets' ? (
          <label className="bubbles-select">
            Bloc
            <select value={activeBloc} onChange={(e) => setBloc(e.target.value)}>
              <option value="">Tous les blocs</option>
              {blocs.map((b) => (
                <option key={b} value={b}>
                  {seriesLabel(b)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      {file === undefined ? <p className="state-msg">Chargement…</p> : null}
      {file === null ? (
        <p className="state-msg">Les chiffres ne sont pas encore disponibles.</p>
      ) : null}
      {file && columns.length === 0 ? (
        <p className="state-msg">Aucune donnée pour ce choix.</p>
      ) : null}
      {columns.length ? (
        <>
          <div
            className="mt-scroll"
            tabIndex={0}
            role="region"
            aria-label="Variation mois par mois"
            key={`${kind}-${year}-${activeBloc}`}
          >
            <table className="mt-table">
              <thead>
                <tr>
                  <th scope="col" rowSpan={year === 'all' ? 2 : 1}>
                    Mois
                  </th>
                  {columns.map(({ item, cols }) => (
                    <th
                      key={item.id}
                      scope="colgroup"
                      colSpan={cols.length}
                      className="mt-start"
                      title={item.sub}
                    >
                      <span>{item.name}</span>
                    </th>
                  ))}
                </tr>
                {year === 'all' ? (
                  <tr>
                    {columns.flatMap(({ item, cols }) =>
                      cols.map((c, i) => (
                        <th
                          key={`${item.id}-${c.year}`}
                          scope="col"
                          className={i === 0 ? 'mt-year mt-start' : 'mt-year'}
                        >
                          {c.year}
                        </th>
                      )),
                    )}
                  </tr>
                ) : null}
              </thead>
              <tbody>
                {MONTHS.map((label, m) => (
                  <tr key={label}>
                    <th scope="row">{label}</th>
                    {columns.flatMap(({ item, cols }) =>
                      cols.map((c) => <Cell key={`${item.id}-${c.year}`} value={c.months[m]} />),
                    )}
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr>
                  <th scope="row">Année</th>
                  {columns.flatMap(({ item, cols }) =>
                    cols.map((c) => <Cell key={`${item.id}-${c.year}`} value={c.total} total />),
                  )}
                </tr>
              </tfoot>
            </table>
          </div>
          <p className="bubbles-sub pepites-foot">
            À lire comme un historique, pas comme une prévision : en trois ans, aucun mois ne se
            répète de façon fiable. Prix américains (TCGplayer) lissés sur 4 semaines, depuis mars
            2024. Novembre et décembre 2026 sont en partie estimés, faute de relevés.
          </p>
        </>
      ) : null}
    </>
  )
}
