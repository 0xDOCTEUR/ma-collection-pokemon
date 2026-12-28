import { closestGrade, GRADING_COMPANIES, ORIGIN_LABEL, scaleFor, type GradeStep, type GraderOrigin } from '../utils/graded'
import { gradeText, parseGrade } from '../utils/inventory'
import { FilterSelect } from './FilterSelect'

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
              <b>{stepLabel({ code: s.code })}</b>
              {s.name ? <small>{s.name}</small> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}

/** Version compacte (deux menus) : société, puis note de son échelle. Valeur : « BGS 10 Black Label ». */
export function CompactGradeSelect({ value, onChange }: { value: string; onChange: (grade: string) => void }) {
  const g = parseGrade(value) ?? { company: 'PSA', note: '9' }
  return (
    <span className="compact-grade">
      <FilterSelect
        value={g.company}
        onChange={(e) => onChange(gradeText(e.target.value, closestGrade(e.target.value, g.note)))}
        aria-label="Société de gradation"
      >
        {ORIGINS.map((origin) => (
          <optgroup key={origin} label={ORIGIN_LABEL[origin]}>
            {GRADING_COMPANIES.filter((c) => c.origin === origin).map((c) => (
              <option key={c.id} value={c.id}>
                {c.short}
              </option>
            ))}
          </optgroup>
        ))}
      </FilterSelect>
      <FilterSelect value={g.note} onChange={(e) => onChange(gradeText(g.company, e.target.value))} aria-label="Note">
        {scaleFor(g.company).map((s) => (
          <option key={s.code} value={s.code}>
            {stepLabel(s)}
          </option>
        ))}
      </FilterSelect>
    </span>
  )
}

/** « 10 Black Label », « 9,5 Mint+ », « 8,5 ». */
export function stepLabel(s: GradeStep): string {
  const num = s.code === '10+' ? '10+' : /^10[A-Z]+$/.test(s.code) ? '10' : s.code.replace('.', ',')
  return s.name ? `${num} ${s.name}` : num
}
