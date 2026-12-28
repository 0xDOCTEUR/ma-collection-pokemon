import type { ProgressRow } from '../utils/collectionGoal'
import { RarityIcon } from './RaritySelect'

const money = (n: number) =>
  n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: n >= 100 ? 0 : 2 })

interface Props {
  rows: ProgressRow[]
  /** Clic sur une ligne : afficher les cartes manquantes de cette rareté (ou les reverses). */
  onPick: (key: string) => void
  onClose: () => void
}

/** « Ma progression » : pourcentage, compte et reste à payer pour chaque rareté. */
export function RarityProgress({ rows, onPick, onClose }: Props) {
  const cards = rows.filter((r) => r.key !== 'reverse')
  const owned = cards.reduce((s, r) => s + r.owned, 0)
  const total = cards.reduce((s, r) => s + r.total, 0)
  const left = cards.reduce((s, r) => s + r.left, 0)
  const pct = (r: { owned: number; total: number }) =>
    r.total ? Math.round((r.owned / r.total) * 100) : 0

  return (
    <section className="rarity-progress" aria-label="Ma progression par rareté">
      <header className="rarity-progress-head">
        <div>
          <h3>Ma progression</h3>
          <p>
            Full set : <b>{pct({ owned, total })} %</b> ({owned}/{total}) · reste{' '}
            <b>{money(left)}</b>
          </p>
        </div>
        <button type="button" className="rarity-progress-close" onClick={onClose} aria-label="Fermer">
          ×
        </button>
      </header>
      <ul>
        {rows.map((r) => {
          const p = pct(r)
          const done = r.owned >= r.total
          return (
            <li key={r.key}>
              <button
                type="button"
                className={done ? 'is-done' : undefined}
                onClick={() => onPick(r.key)}
                disabled={done}
                title={done ? 'Complet' : 'Voir les cartes manquantes'}
              >
                <span className="rp-name">
                  {r.key === 'reverse' ? (
                    <span className="rarity-icon rp-reverse" aria-hidden="true">
                      ↺
                    </span>
                  ) : (
                    <RarityIcon rarity={r.key} />
                  )}
                  {r.key === 'reverse' ? 'Reverses' : r.key}
                </span>
                <span className="rp-bar" aria-hidden="true">
                  <span style={{ width: `${p}%` }} />
                </span>
                <span className="rp-pct">{p} %</span>
                <span className="rp-count">
                  {r.owned}/{r.total}
                </span>
                <span className="rp-left">{done ? '✓' : money(r.left)}</span>
              </button>
            </li>
          )
        })}
      </ul>
      <p className="rarity-progress-hint">Touche une ligne pour voir ce qu'il te manque.</p>
    </section>
  )
}
