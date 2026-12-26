import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNarrow } from '../hooks/useNarrow'
import { averageYear, marketIndex, releasePath, type SeriesIndexFile } from '../utils/seriesIndex'
import { loadIndex } from '../utils/seriesItems'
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

const signed = (v: number, digits: number) => {
  const n = Math.round(v * 100 * 10 ** digits) / 10 ** digits
  const text = Math.abs(n).toLocaleString('fr-FR', {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })
  return `${n > 0 ? '+' : n < 0 ? '−' : ''}${text}`
}

/** Du mois le plus faible au plus fort ; le jaune du milieu correspond au mois moyen. */
const SCALE = [
  [255, 107, 107],
  [245, 146, 66],
  [240, 194, 75],
  [163, 214, 92],
  [61, 220, 132],
]
/** Couleur pour une place entre −1 (le plus faible) et 1 (le plus fort). */
function shade(place: number): string {
  const x = ((Math.min(1, Math.max(-1, place)) + 1) / 2) * (SCALE.length - 1)
  const i = Math.min(Math.floor(x), SCALE.length - 2)
  return `rgb(${SCALE[i].map((c, k) => Math.round(c + (SCALE[i + 1][k] - c) * (x - i))).join(', ')})`
}

interface Cell {
  /** Libellé complet, et version courte pour le téléphone. */
  label: string
  short: string
  value: number
  color: string | undefined
}

function YearRow({ cells, narrow }: { cells: Cell[]; narrow: boolean }) {
  return (
    <>
      <thead>
        <tr>
          {cells.map((c) => (
            <th key={c.label} scope="col" abbr={c.label}>
              {narrow ? c.short : c.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        <tr>
          {cells.map((c) => (
            <td key={c.label} style={{ background: c.color }} className={c.color ? '' : 'mt-none'}>
              {c.color ? signed(c.value, Math.abs(c.value) >= 0.0995 ? 0 : 1) : '·'}
              {c.color && !narrow ? ' %' : ''}
            </td>
          ))}
        </tr>
      </tbody>
    </>
  )
}

function Scale({ from, to }: { from: string; to: string }) {
  return (
    <div className="mt-scale">
      <span>{from}</span>
      <i
        style={{
          background: `linear-gradient(90deg, ${SCALE.map((c) => `rgb(${c.join(', ')})`).join(', ')})`,
        }}
      />
      <span>{to}</span>
    </div>
  )
}

/** Deux lignes de douze mois : après la sortie d'une série, puis de janvier à décembre. */
export function MonthTable({ viewControl }: { viewControl: ReactNode }) {
  const [file, setFile] = useState<SeriesIndexFile | null | undefined>()
  const narrow = useNarrow()
  const [japanese, setJapanese] = useState(false)

  useEffect(() => {
    let cancelled = false
    void loadIndex().then((d) => {
      if (!cancelled) setFile(d)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const release = useMemo(() => (file ? releasePath(file, japanese) : null), [file, japanese])
  const year = useMemo(() => (file ? averageYear(marketIndex(file), file.end) : null), [file])

  // Après la sortie, rouge veut dire que ça baisse : pleine couleur à −6 % et à +4 % par mois.
  const releaseCells = (release?.months ?? []).map((v, i) => ({
    label: `${i + 1}`,
    short: `${i + 1}`,
    value: v,
    color: Number.isNaN(v) ? undefined : shade(v / (v < 0 ? 0.06 : 0.04)),
  }))
  const known = (release?.months ?? []).filter((v) => !Number.isNaN(v))
  const falling = known.findIndex((v) => v >= 0)
  const lastFall = release
    ? release.months.length - known.length + (falling < 0 ? known.length : falling)
    : 0

  // Le marché monte presque tous les mois : on colore l'écart au mois moyen, pas la hausse.
  const months = year?.months ?? []
  const mean = months.reduce((sum, v) => sum + v, 0) / (months.length || 1)
  const above = Math.max(...months.map((v) => v - mean), 0.0001)
  const below = Math.max(...months.map((v) => mean - v), 0.0001)
  const yearCells = months.map((v, i) => ({
    label: MONTHS[i],
    short: MONTHS[i][0],
    value: v,
    color: shade((v - mean) / (v >= mean ? above : below)),
  }))
  const unit = narrow ? ', en\u00a0%' : ''

  return (
    <>
      <div className="bubbles-controls">
        {viewControl}
        <div className="bubbles-seg" role="group" aria-label="Séries après la sortie">
          {[false, true].map((ja) => (
            <button
              key={String(ja)}
              type="button"
              className={japanese === ja ? 'is-on' : undefined}
              aria-pressed={japanese === ja}
              onClick={() => setJapanese(ja)}
            >
              {ja ? 'Japon' : 'Occident'}
            </button>
          ))}
        </div>
      </div>
      {file === undefined ? <p className="state-msg">Chargement…</p> : null}
      {file === null ? (
        <p className="state-msg">Les chiffres ne sont pas encore disponibles.</p>
      ) : null}
      {file && year && release ? (
        <>
          {known.length ? (
            <div className="mt-box">
              <table className="mt-table">
                <caption>
                  Après la sortie d’une série
                  <small>
                    Mois 1 à 12, {release.sets} séries {japanese ? 'japonaises' : 'occidentales'}
                    {unit}
                  </small>
                </caption>
                <YearRow cells={releaseCells} narrow={narrow} />
              </table>
              <Scale from="Baisse" to="Hausse" />
              {lastFall > 0 ? (
                <p className="mt-total">
                  Baisse en général{' '}
                  <b>{lastFall === 12 ? '12 mois ou plus' : `${lastFall} mois`}</b>
                </p>
              ) : null}
            </div>
          ) : null}
          <div className="mt-box">
            <table className="mt-table">
              <caption>
                De janvier à décembre
                <small>
                  {file.sets.length} séries, moyenne depuis 2024{unit}
                </small>
              </caption>
              <YearRow cells={yearCells} narrow={narrow} />
            </table>
            <Scale from="Plus faible" to="Plus fort" />
            <p className="mt-total">
              Mois moyen <b>{signed(mean, 1)} %</b>
            </p>
            <p className="mt-total">
              Année moyenne <b>{signed(year.total, 0)} %</b>
            </p>
          </div>
          <p className="bubbles-sub pepites-foot">
            De janvier à décembre, il n’y a que 2 ou 3 années par mois : les écarts peuvent être dus
            au hasard. Prix américains (TCGplayer), chaque série compte autant.
          </p>
        </>
      ) : null}
    </>
  )
}
