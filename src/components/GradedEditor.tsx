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
        className="chip graded-open is-set"
        onClick={() => setOpen(true)}
        title="Modifier la gradation"
      >
        {gradedLabel(current)}
        {current.value != null ? ` · ${current.value.toLocaleString('fr-FR')} €` : ''} · Modifier
      </button>
    ) : (
      <button type="button" className="chip graded-open" onClick={() => setOpen(true)}>
        + Carte gradée{variant === 'reverse' ? ' (reverse)' : ''}
      </button>
    )
  }

  const info = current ?? { company: 'PSA', grade: '10', value: psaPrices['10'] ?? null }
  return (
    <div className="graded-editor">
      <span className="stat-label">Carte gradée{variant === 'reverse' ? ' (reverse)' : ''}</span>
      <div className="graded-fields">
        <select
          value={info.company}
          onChange={(e) => save({ company: e.target.value })}
          aria-label="Société de gradation"
        >
          {GRADING_COMPANIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
              {c.origin ? ` · ${c.origin}` : ''}
            </option>
          ))}
        </select>
        <select
          value={info.grade}
          onChange={(e) => save({ grade: e.target.value })}
          aria-label="Note"
        >
          {GRADES.map((g) => (
            <option key={g} value={g}>
              Note {g}
            </option>
          ))}
        </select>
        <label className="graded-value">
          <input
            type="number"
            min="0"
            step="0.01"
            inputMode="decimal"
            placeholder="Valeur €"
            value={info.value ?? ''}
            onChange={(e) => {
              const v = Number.parseFloat(e.target.value)
              save({ value: Number.isFinite(v) ? v : null })
            }}
          />
          <span>€</span>
        </label>
        <button
          type="button"
          className="chip"
          onClick={() => {
            // Valide la gradation affichée même si rien n'a été changé.
            if (!current) setGraded(key, info)
            setOpen(false)
          }}
        >
          ✓ OK
        </button>
        <button
          type="button"
          className="chip"
          onClick={() => {
            setGraded(key, null)
            setOpen(false)
          }}
        >
          Pas gradée
        </button>
      </div>
      <small className="muted">
        {info.company === 'PSA' && psaPrices[info.grade] != null
          ? 'Valeur reprise du prix PSA de cette note (modifiable).'
          : 'Indique la valeur estimée : elle remplace le prix sans note dans ton classeur.'}
      </small>
    </div>
  )
}
