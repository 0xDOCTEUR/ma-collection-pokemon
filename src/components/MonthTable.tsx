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
  // Le marché monte presque tous les mois : on colore l'écart au mois moyen, pas la hausse.
  const months = year?.months ?? []
  const mean = months.reduce((sum, v) => sum + v, 0) / (months.length || 1)
  const above = Math.max(...months.map((v) => v - mean), 0.0001)
  const below = Math.max(...months.map((v) => mean - v), 0.0001)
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
                        background: shade((v - mean) / (v >= mean ? above : below)),
                      }}
                    >
                      {signed(v, 1)}
                      {unit}
                    </td>
                  ))}
                </tr>
              </tbody>
            </table>
            <div className="mt-scale">
              <span>Plus faible</span>
              <i
                style={{
                  background: `linear-gradient(90deg, ${SCALE.map((c) => `rgb(${c.join(', ')})`).join(', ')})`,
                }}
              />
              <span>Plus fort</span>
            </div>
            <p className="mt-total">
              Mois moyen <b>{signed(mean, 1)} %</b>
            </p>
            <p className="mt-total">
              Année moyenne <b>{signed(year.total, 0)} %</b>
            </p>
          </div>
          <p className="bubbles-sub pepites-foot">
            La couleur compare chaque mois au mois moyen : en rouge, il a moins monté que les
            autres. Chaque mois repose sur 2 ou 3 années seulement, dans un marché en hausse : c’est
            un historique, pas une prévision. Prix américains (TCGplayer), chaque série compte
            autant.
          </p>
        </>
      ) : null}
    </>
  )
}
