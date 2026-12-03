import { FEE_TIERS, feesForTier } from '../../utils/pregrade/fees'
import { computeProfit, finalGrade, riskForGrade, riskLabel } from '../../utils/pregrade/scoring'
import type { FeeConfig, MarketPrices, PreGradeDraft } from '../../utils/pregrade/types'

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n)
}

interface Props {
  draft: PreGradeDraft
  onMarketChange: (market: MarketPrices) => void
  onFeesChange: (fees: FeeConfig) => void
}

export function ProfitPanel({ draft, onMarketChange, onFeesChange }: Props) {
  const grade = finalGrade(
    draft.centeringFront,
    draft.corners.grade,
    draft.edges.grade,
    draft.surface.grade,
  )
  // Le verso compte pour l’info, mais la note finale suit le min des 4 critères « officiels »
  // (centrage = min recto/verso déjà appliqué côté page si besoin). Ici centeringFront est
  // déjà le min recto/verso passé par la page.
  const profit = computeProfit({
    purchasePrice: draft.identity.purchasePrice,
    fees: draft.fees,
    market: draft.market,
    estimatedGrade: grade,
  })
  const risk = riskForGrade(grade)

  function setMarket(key: keyof MarketPrices, raw: string) {
    const n = raw.trim() === '' ? null : Number(raw)
    onMarketChange({
      ...draft.market,
      [key]: n != null && Number.isFinite(n) ? n : null,
    })
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>5. Rentabilité et recommandation</h2>
        <p>Achat + frais de gradation + envoi, face aux côtes brute et notées.</p>
      </header>

      <div className={`pregrade-summary risk-${risk}`}>
        <div>
          <span className="stat-label">Note estimée</span>
          <strong>{grade}/10</strong>
          <small>{riskLabel(risk)}</small>
        </div>
        <div>
          <span className="stat-label">Résultat net</span>
          <strong>{money(profit.netAtGrade)}</strong>
          <small>Revente grade − (achat + frais)</small>
        </div>
      </div>

      <div className="pregrade-form-grid">
        <label className="pregrade-field">
          Côte brute (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.market.rawEur ?? ''}
            onChange={(e) => setMarket('rawEur', e.target.value)}
          />
        </label>
        <label className="pregrade-field">
          Côte PSA 8 (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.market.psa8Eur ?? ''}
            onChange={(e) => setMarket('psa8Eur', e.target.value)}
          />
        </label>
        <label className="pregrade-field">
          Côte PSA 9 (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.market.psa9Eur ?? ''}
            onChange={(e) => setMarket('psa9Eur', e.target.value)}
          />
        </label>
        <label className="pregrade-field">
          Côte PSA 10 (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.market.psa10Eur ?? ''}
            onChange={(e) => setMarket('psa10Eur', e.target.value)}
          />
        </label>

        <label className="pregrade-field">
          Service PSA
          <select
            value={draft.fees.tierId}
            onChange={(e) =>
              onFeesChange(feesForTier(e.target.value as FeeConfig['tierId'], draft.fees))
            }
          >
            {FEE_TIERS.map((tier) => (
              <option key={tier.id} value={tier.id}>
                {tier.label} — {tier.hint}
              </option>
            ))}
          </select>
        </label>
        <label className="pregrade-field">
          Frais de gradation (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.fees.gradingFee}
            onChange={(e) =>
              onFeesChange({
                ...draft.fees,
                tierId: 'custom',
                gradingFee: Number(e.target.value) || 0,
              })
            }
          />
        </label>
        <label className="pregrade-field">
          Frais d’envoi (€)
          <input
            type="number"
            min={0}
            step={0.01}
            value={draft.fees.shippingFee}
            onChange={(e) =>
              onFeesChange({
                ...draft.fees,
                shippingFee: Number(e.target.value) || 0,
              })
            }
          />
        </label>
      </div>

      <div className="pregrade-profit-lines">
        <p>
          Coût total : <strong>{money(profit.totalCost)}</strong>
        </p>
        <p>
          Revente au grade estimé : <strong>{money(profit.resaleAtGrade)}</strong>
        </p>
        <p>
          Gain vs vente brute (après frais) : <strong>{money(profit.netVsRaw)}</strong>
        </p>
      </div>

      <div className={`pregrade-reco risk-${profit.recommendationTone}`}>
        <span className="stat-label">Recommandation</span>
        <p>{profit.recommendation}</p>
      </div>
    </section>
  )
}
