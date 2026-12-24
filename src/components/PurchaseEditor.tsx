import { useEffect, useState } from 'react'
import { purchaseGain, purchaseKey, setPurchase, usePurchases } from '../utils/purchases'

function eur(n: number) {
  return n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
}

function parse(v: string): number {
  const n = Number.parseFloat(v.replace(',', '.').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : 0
}

function show(n: number): string {
  return n > 0 ? String(n).replace('.', ',') : ''
}

type Row = { price: string; fees: string }

/** « Mon prix d'achat » : un prix par exemplaire, comparé à la cote du jour. */
export function PurchaseEditor({
  setId,
  cardId,
  hasReverse,
  defaultVariant = 'normal',
  valueOf,
}: {
  setId: string
  cardId: string
  /** Afficher le choix Normale / Reverse (les deux versions possédées). */
  hasReverse: boolean
  /** Version possédée quand une seule l'est. */
  defaultVariant?: 'normal' | 'reverse'
  valueOf: (variant: 'normal' | 'reverse') => number
}) {
  const map = usePurchases()
  const [variant, setVariant] = useState<'normal' | 'reverse'>(defaultVariant)
  useEffect(() => setVariant(defaultVariant), [defaultVariant, cardId])
  const key = purchaseKey(setId, cardId, variant)
  const [rows, setRows] = useState<Row[]>([{ price: '', fees: '' }])

  useEffect(() => {
    const s = map[key]
    setRows(
      s && s.copies.length
        ? s.copies.map((c) => ({ price: show(c.price), fees: show(c.fees) }))
        : [{ price: '', fees: '' }],
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const save = (next: Row[]) =>
    setPurchase(
      key,
      next.map((r) => ({ price: parse(r.price), fees: parse(r.fees) })),
    )

  const update = (i: number, field: keyof Row, v: string) =>
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, [field]: v } : r)))

  const value = valueOf(variant)
  const info = map[key]
  const result = info && value > 0 ? purchaseGain(info, value) : null

  return (
    <section className="purchase-block">
      <div className="purchase-head">
        <h3>Mon prix d’achat</h3>
        {hasReverse ? (
          <div className="purchase-variant" role="group" aria-label="Version">
            {(['normal', 'reverse'] as const).map((v) => (
              <button
                key={v}
                type="button"
                className={variant === v ? 'is-on' : undefined}
                onClick={() => setVariant(v)}
              >
                {v === 'normal' ? 'Normale' : 'Reverse'}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {rows.map((r, i) => (
        <div className="purchase-fields" key={i}>
          <label>
            <span>{rows.length > 1 ? `Exemplaire ${i + 1} · prix payé` : 'Prix payé'}</span>
            <input
              inputMode="decimal"
              placeholder="0,00 €"
              value={r.price}
              onChange={(e) => update(i, 'price', e.target.value)}
              onBlur={() => save(rows)}
            />
          </label>
          <label>
            <span>Frais (port, gradation…)</span>
            <input
              inputMode="decimal"
              placeholder="0,00 €"
              value={r.fees}
              onChange={(e) => update(i, 'fees', e.target.value)}
              onBlur={() => save(rows)}
            />
          </label>
          {rows.length > 1 ? (
            <button
              type="button"
              className="purchase-remove"
              aria-label={`Retirer l’exemplaire ${i + 1}`}
              title="Retirer cet exemplaire"
              onClick={() => {
                const next = rows.filter((_, j) => j !== i)
                setRows(next)
                save(next)
              }}
            >
              ×
            </button>
          ) : null}
        </div>
      ))}
      <button
        type="button"
        className="purchase-add"
        onClick={() => setRows((prev) => [...prev, { price: '', fees: '' }])}
      >
        + un autre exemplaire
      </button>
      {result ? (
        <p className={result.gain >= 0 ? 'purchase-result is-up' : 'purchase-result is-down'}>
          {result.n > 1
            ? `${result.n} exemplaires · coût total ${eur(result.cost)} (moyenne ${eur(result.average)}) · cote ${eur(value)} chacun → `
            : `Coût total ${eur(result.cost)} · cote ${eur(value)} → `}
          <strong>
            {result.gain >= 0 ? '+' : '−'}
            {eur(Math.abs(result.gain))} ({result.gain >= 0 ? '+' : '−'}
            {Math.abs(result.pct).toFixed(0)} %)
          </strong>
        </p>
      ) : info ? (
        <p className="purchase-result">Pas de cote disponible pour comparer.</p>
      ) : null}
    </section>
  )
}
