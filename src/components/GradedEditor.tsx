import { useEffect, useState } from 'react'
import { fetchPsaPrices } from '../utils/advicePrice'
import {
  gradesFor,
  gradeDisplay,
  GRADING_COMPANIES,
  gradedKey,
  gradedLabel,
  setGraded,
  useGraded,
  type GradedInfo,
} from '../utils/graded'

/** Dans la fiche d'une carte : indiquer qu'elle est gradée (société, note, valeur). */
export function GradedEditor({
  setId,
  cardId,
  variant,
  startOpen = false,
  hideIdlePrompt = false,
  onClose,
}: {
  setId: string
  cardId: string
  variant: 'normal' | 'reverse'
  /** Ouvre tout de suite le réglage (clic sur le symbole de gradation). */
  startOpen?: boolean
  /** Le symbole de la fiche remplace le bouton « Gradée ? ». */
  hideIdlePrompt?: boolean
  onClose?: () => void
}) {
  const key = gradedKey(setId, cardId, variant)
  const current = useGraded()[key] ?? null
  const [open, setOpen] = useState(startOpen)

  useEffect(() => {
    if (startOpen) setOpen(true)
  }, [startOpen])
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
    // Changement de société : la note doit exister dans sa nouvelle échelle (pas de Pristine chez PSA…).
    if (next.company !== undefined && !gradesFor(merged.company).includes(merged.grade)) {
      const n = Number.parseFloat(merged.grade)
      merged.grade = gradesFor(merged.company).find((g) => Number.parseFloat(g) <= n) ?? '10'
    }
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
    if (current) {
      return (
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
      )
    }
    if (hideIdlePrompt) return null
    return (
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
        {gradesFor(info.company).map((g) => (
          <button
            key={g}
            type="button"
            className={info.grade === g ? 'is-on' : undefined}
            onClick={() => save({ grade: g })}
          >
            {gradeDisplay(g)}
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
            onClose?.()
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
            onClose?.()
          }}
        >
          {current ? 'Retirer' : 'Annuler'}
        </button>
      </div>
    </div>
  )
}
