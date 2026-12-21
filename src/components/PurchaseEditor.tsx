import { useEffect, useState } from 'react'
import { purchaseGain, purchaseKey, setPurchase, usePurchases } from '../utils/purchases'

function eur(n: number) {
  return n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
}

function parse(v: string): number {
  const n = Number.parseFloat(v.replace(',', '.').replace(/[^\d.]/g, ''))
  return Number.isFinite(n) && n > 0 ? n : 0
}

/** « Mon prix d'achat » sur la fiche : prix payé + frais, comparés à la cote du jour. */
export function PurchaseEditor({
  setId,
  cardId,
  hasReverse,
  valueOf,
}: {
  setId: string
  cardId: string
  hasReverse: boolean
  valueOf: (variant: 'normal' | 'reverse') => number
}) {
  const map = usePurchases()
  const [variant, setVariant] = useState<'normal' | 'reverse'>('normal')
  const key = purchaseKey(setId, cardId, variant)
  const saved = map[key]
  const [price, setPrice] = useState(saved ? String(saved.price) : '')
  const [fees, setFees] = useState(saved && saved.fees ? String(saved.fees) : '')

  useEffect(() => {
    const s = map[key]
    setPrice(s ? String(s.price).replace('.', ',') : '')
    setFees(s && s.fees ? String(s.fees).replace('.', ',') : '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  const save = (p: string, f: string) => setPurchase(key, { price: parse(p), fees: parse(f) })

  const value = valueOf(variant)
  const info = map[key]
  const result = info && value > 0 ? purchaseGain(info, value) : null

  return (
    <section className="purchase-block">
      <div className="purchase-head">
        <h3>Mon prix d’achat</h3>
        {hasReverse ? (
          <div className="purchase-variant" role="group" aria-label="Version">
            <button
              type="button"
              className={variant === 'normal' ? 'is-on' : undefined}
              onClick={() => setVariant('normal')}
            >
              Normale
            </button>
            <button
              type="button"
              className={variant === 'reverse' ? 'is-on' : undefined}
              onClick={() => setVariant('reverse')}
            >
              Reverse
            </button>
          </div>
        ) : null}
      </div>
      <div className="purchase-fields">
        <label>
          <span>Prix payé</span>
          <input
            inputMode="decimal"
            placeholder="0,00 €"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            onBlur={() => save(price, fees)}
          />
        </label>
        <label>
          <span>Frais (port, gradation…)</span>
          <input
            inputMode="decimal"
            placeholder="0,00 €"
            value={fees}
            onChange={(e) => setFees(e.target.value)}
            onBlur={() => save(price, fees)}
          />
        </label>
      </div>
      {result ? (
        <p className={result.gain >= 0 ? 'purchase-result is-up' : 'purchase-result is-down'}>
          Coût total {eur(result.cost)} · cote {eur(value)} →{' '}
          <strong>
            {result.gain >= 0 ? '+' : '−'}
            {eur(Math.abs(result.gain))} ({result.gain >= 0 ? '+' : '−'}
            {Math.abs(result.pct).toFixed(0)} %)
          </strong>
          {result.gain > 0 ? ' · la cote dépasse ton prix d’achat' : ''}
        </p>
      ) : info ? (
        <p className="purchase-result">Pas de cote disponible pour comparer.</p>
      ) : null}
    </section>
  )
}
