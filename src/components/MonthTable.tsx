import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useNarrow } from '../hooks/useNarrow'
import { averageYear, marketIndex, type SeriesIndexFile } from '../utils/seriesIndex'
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

/** Une année type du marché entier, sur une seule ligne : toutes les séries, toutes les années. */
export function MonthTable({ viewControl }: { viewControl: ReactNode }) {
  const [file, setFile] = useState<SeriesIndexFile | null | undefined>()
  const narrow = useNarrow()

  useEffect(() => {
    let cancelled = false
    void loadIndex().then((d) => {
      if (!cancelled) setFile(d)
    })
    return () => {
      cancelled = true
    }
  }, [])

  const year = useMemo(() => (file ? averageYear(marketIndex(file), file.end) : null), [file])
  const top = year ? Math.max(...year.months.map(Math.abs), 0.001) : 1
  const unit = narrow ? '' : ' %'

  return (
    <>
      <div className="bubbles-controls">{viewControl}</div>
      {file === undefined ? <p className="state-msg">Chargement…</p> : null}
      {file === null ? (
        <p className="state-msg">Les chiffres ne sont pas encore disponibles.</p>
      ) : null}
      {file && year ? (
        <>
          <div className="mt-box">
            <table className="mt-table">
              <caption>
                Tout le marché, mois par mois
                <small>
                  {file.sets.length} séries, moyenne depuis 2024{narrow ? ', en %' : ''}
                </small>
              </caption>
              <thead>
                <tr>
                  {MONTHS.map((m) => (
                    <th key={m} scope="col" abbr={m}>
                      {narrow ? m[0] : m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr>
                  {year.months.map((v, i) => (
                    <td
                      key={MONTHS[i]}
                      style={{
                        // Plus la couleur est vive, plus le mois se détache des autres.
                        background: `rgba(${v >= 0 ? '61, 220, 132' : '255, 107, 107'}, ${(
                          0.08 +
                          0.55 * (Math.abs(v) / top) ** 1.5
                        ).toFixed(2)})`,
                      }}
                    >
                      {signed(v, 1)}
                      {unit}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <p className="mt-total">
              Sur une année moyenne <b>{signed(year.total, 0)} %</b>
            </p>
          </div>
          <p className="bubbles-sub pepites-foot">
            Chaque mois repose sur 2 ou 3 années seulement, dans un marché en hausse : c’est un
            historique, pas une prévision. Prix américains (TCGplayer), chaque série compte autant.
          </p>
        </>
      ) : null}
    </>
  )
}
