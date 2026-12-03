import type { FeeConfig, FeeTierId } from './types'

/** Barèmes PSA simplifiés en euros (indicatif, modifiables dans l’UI). */
export const FEE_TIERS: Array<{
  id: FeeTierId
  label: string
  hint: string
  gradingFee: number
}> = [
  {
    id: 'value',
    label: 'Value',
    hint: 'Service économique, délai long.',
    gradingFee: 25,
  },
  {
    id: 'regular',
    label: 'Regular',
    hint: 'Service courant.',
    gradingFee: 55,
  },
  {
    id: 'express',
    label: 'Express',
    hint: 'Plus rapide, plus cher.',
    gradingFee: 120,
  },
  {
    id: 'custom',
    label: 'Perso',
    hint: 'Tu saisis le montant.',
    gradingFee: 55,
  },
]

export const DEFAULT_FEES: FeeConfig = {
  tierId: 'regular',
  gradingFee: 55,
  shippingFee: 15,
}

export function feesForTier(tierId: FeeTierId, current?: FeeConfig): FeeConfig {
  const tier = FEE_TIERS.find((row) => row.id === tierId) ?? FEE_TIERS[1]
  return {
    tierId,
    gradingFee: tierId === 'custom' ? (current?.gradingFee ?? tier.gradingFee) : tier.gradingFee,
    shippingFee: current?.shippingFee ?? DEFAULT_FEES.shippingFee,
  }
}
