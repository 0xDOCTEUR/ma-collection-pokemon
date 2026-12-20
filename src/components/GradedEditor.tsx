import { useEffect, useState } from 'react'
import { fetchPsaPrices } from '../utils/advicePrice'
import {
  GRADES,
  GRADING_COMPANIES,
  gradedKey,
  gradedLabel,
  setGraded,
  useGraded,
  type GradedInfo,
} from '../utils/graded'

/** Dans la fiche d'une carte possédée : indiquer qu'elle est gradée (société, note, valeur). */
export function GradedEditor({
  setId,
  cardId,
  variant,
}: {
  setId: string
  cardId: string
  variant: 'normal' | 'reverse'
}) {
  const key = gradedKey(setId, cardId, variant)
  const current = useGraded()[key] ?? null
  const [open, setOpen] = useState(false)
  const [psaPrices, setPsaPrices] = useState<Record<string, number>>({})

  useEffect(() => {
    let cancelled = false
    fetchPsaPrices(cardId)
      .then((q) => {
        if (cancelled || !q) return
        const map: Record<string, number> = {}
        for (const row of q.rows) map[row.label.replace('PSA ', '')] = row.eur
        setPsaPrices(map)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [cardId])

  const save = (next: Partial<GradedInfo>) => {
    const base: GradedInfo = current ?? { company: 'PSA', grade: '10', value: null }
    const merged = { ...base, ...next }
    // Valeur reprise du prix PSA quand la société est PSA et qu'aucune valeur n'a été saisie.
    if (
      merged.company === 'PSA' &&
      (next.company !== undefined || next.grade !== undefined) &&
      psaPrices[merged.grade] != null
    ) {
      merged.value = psaPrices[merged.grade]
    }
    setGraded(key, merged)
  }

  if (!open) {
    return current ? (
      <button
        type="button"
        className="slab-badge"
        onClick={() => setOpen(true)}
        title="Modifier la gradation"
      >
        <span className="slab-badge-grade">{gradedLabel(current)}</span>
        {current.value != null ? (
          <span className="slab-badge-value">{current.value.toLocaleString('fr-FR')} €</span>
        ) : null}
      </button>
    ) : (
      <button type="button" className="chip graded-toggle" onClick={() => setOpen(true)}>
        Gradée{variant === 'reverse' ? ' (reverse)' : ''} ?
      </button>
    )
  }

  const info = current ?? { company: 'PSA', grade: '10', value: psaPrices['10'] ?? null }
  return (
    <div className="graded-editor">
      <div className="graded-row">
        <select
          className="graded-company"
          value={info.company}
          onChange={(e) => save({ company: e.target.value })}
          aria-label="Société de gradation"
        >
          {GRADING_COMPANIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
        <label className="graded-value">
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="Valeur"
            value={info.value ?? ''}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value)
              save({ value: Number.isFinite(v) ? v : null })
            }}
          />
          <span>€</span>
        </label>
      </div>
      <div className="graded-pills" role="group" aria-label="Note">
        {GRADES.map((g) => (
          <button
            key={g}
            type="button"
            className={info.grade === g ? 'is-on' : undefined}
            onClick={() => save({ grade: g })}
          >
            {g}
          </button>
        ))}
      </div>
      <div className="graded-actions">
        <button
          type="button"
          className="chip active-owned"
          onClick={() => {
            // Valide la gradation affichée même si rien n'a été changé.
            if (!current) setGraded(key, info)
            setOpen(false)
          }}
        >
          ✓ Valider
        </button>
        <button
          type="button"
          className="chip"
          onClick={() => {
            setGraded(key, null)
            setOpen(false)
          }}
        >
          {current ? 'Retirer' : 'Annuler'}
        </button>
      </div>
    </div>
  )
}
