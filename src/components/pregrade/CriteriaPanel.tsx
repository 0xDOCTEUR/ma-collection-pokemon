import { criterionHelp, riskForGrade } from '../../utils/pregrade/scoring'
import type { CriterionScore } from '../../utils/pregrade/types'

interface Props {
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
  onChange: (key: 'corners' | 'edges' | 'surface', value: CriterionScore) => void
}

function CriterionBlock({
  title,
  helpKey,
  value,
  onChange,
}: {
  title: string
  helpKey: 'corners' | 'edges' | 'surface'
  value: CriterionScore
  onChange: (next: CriterionScore) => void
}) {
  const help = criterionHelp(helpKey)
  const risk = riskForGrade(value.grade)

  return (
    <div className={`pregrade-criterion risk-${risk}`}>
      <div className="pregrade-criterion-top">
        <h3>{title}</h3>
        <label>
          Note
          <select
            value={value.grade}
            onChange={(e) => onChange({ ...value, grade: Number(e.target.value) })}
          >
            {Array.from({ length: 10 }, (_, i) => 10 - i).map((n) => (
              <option key={n} value={n}>
                {n}/10
              </option>
            ))}
          </select>
        </label>
      </div>
      <ul className="pregrade-help-list">
        {help.map((row) => (
          <li key={row.grade}>
            <button
              type="button"
              className={value.grade === row.grade ? 'is-on' : undefined}
              onClick={() => onChange({ ...value, grade: row.grade })}
            >
              <strong>{row.label}</strong>
              <span>{row.hint}</span>
            </button>
          </li>
        ))}
      </ul>
      <label className="pregrade-field">
        Commentaire (optionnel)
        <textarea
          rows={2}
          value={value.note}
          onChange={(e) => onChange({ ...value, note: e.target.value })}
          placeholder="Ex. micro-blanchiment coin bas droit…"
        />
      </label>
    </div>
  )
}

export function CriteriaPanel({ corners, edges, surface, onChange }: Props) {
  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>4. Coins, tranches et surface</h2>
        <p>Choisis une aide, puis ajuste la note. Le code couleur indique le risque.</p>
      </header>
      <div className="pregrade-criteria-grid">
        <CriterionBlock
          title="Coins"
          helpKey="corners"
          value={corners}
          onChange={(next) => onChange('corners', next)}
        />
        <CriterionBlock
          title="Tranches"
          helpKey="edges"
          value={edges}
          onChange={(next) => onChange('edges', next)}
        />
        <CriterionBlock
          title="Surface"
          helpKey="surface"
          value={surface}
          onChange={(next) => onChange('surface', next)}
        />
      </div>
    </section>
  )
}
