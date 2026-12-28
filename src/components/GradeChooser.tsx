import { closestGrade, GRADING_COMPANIES, ORIGIN_LABEL, scaleFor, type GraderOrigin } from '../utils/graded'

const ORIGINS: GraderOrigin[] = ['us', 'fr', 'other']

/**
 * Choix d'une gradation en deux temps : la société d'abord, puis une note de SON échelle
 * (demi-notes, Pristine, Black Label, 10+… seulement là où elles existent).
 */
export function GradeChooser({
  company,
  grade,
  onChange,
}: {
  company: string
  grade: string
  onChange: (company: string, grade: string) => void
}) {
  const scale = scaleFor(company)
  return (
    <div className="grade-chooser">
      <div className="grade-step">
        <span className="grade-step-title">1. Société</span>
        {ORIGINS.map((origin) => (
          <div key={origin} className="grade-companies" role="group" aria-label={`Sociétés ${ORIGIN_LABEL[origin].toLowerCase()}`}>
            <small>{ORIGIN_LABEL[origin]}</small>
            <div className="grade-company-list">
              {GRADING_COMPANIES.filter((c) => c.origin === origin).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={c.id === company ? 'is-on' : undefined}
                  title={c.label}
                  onClick={() => onChange(c.id, closestGrade(c.id, grade))}
                >
                  {c.short}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      <div className="grade-step">
        <span className="grade-step-title">2. Note</span>
        <div className="graded-pills grade-notes" role="group" aria-label="Note">
          {scale.map((s) => (
            <button
              key={s.code}
              type="button"
              className={s.code === grade ? 'is-on' : undefined}
              onClick={() => onChange(company, s.code)}
            >
              <b>{s.code === '10+' ? '10+' : /^10[A-Z]+$/.test(s.code) ? '10' : s.code.replace('.', ',')}</b>
              {s.name ? <small>{s.name}</small> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
