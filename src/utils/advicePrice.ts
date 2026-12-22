import { USD_TO_EUR } from './psaHunt'

/** États Cardmarket (en anglais, comme partout). Part du prix Near Mint. Conseil, pas une vente relevée. */
export const LOOSE_CONDITIONS = [
  { id: 'mint', abbr: 'MT', label: 'Mint', hint: 'Aucun défaut visible.', ratio: 1.08 },
  {
    id: 'nm',
    abbr: 'NM',
    label: 'Near Mint',
    hint: 'Le prix de référence, celui de Cardmarket.',
    ratio: 1,
  },
  {
    id: 'ex',
    abbr: 'EX',
    label: 'Excellent',
    hint: 'Petites traces, coins encore propres.',
    ratio: 0.8,
  },
  {
    id: 'gd',
    abbr: 'GD',
    label: 'Good',
    hint: 'Usure visible, carte encore présentable.',
    ratio: 0.65,
  },
  {
    id: 'lp',
    abbr: 'LP',
    label: 'Light Played',
    hint: 'Rayures légères ou bords un peu blancs.',
    ratio: 0.5,
  },
  { id: 'pl', abbr: 'PL', label: 'Played', hint: 'Usure nette, petit pli possible.', ratio: 0.35 },
  { id: 'po', abbr: 'PO', label: 'Poor', hint: 'Plis, coins cassés ou taches.', ratio: 0.2 },
] as const

export interface PsaPriceRow {
  label: string
  eur: number
}

export interface PsaPriceQuote {
  date: string | null
  rows: PsaPriceRow[]
}

export function cardpriceId(cardId: string): string {
  return cardId.replace(/^me06-/, 'me6-')
}

export function loosePrices(
  nearMintEur: number,
): { id: string; label: string; hint: string; eur: number; reference: boolean }[] {
  return LOOSE_CONDITIONS.map((condition) => ({
    id: condition.id,
    label: condition.label,
    hint: condition.hint,
    eur: Math.round(nearMintEur * condition.ratio * 100) / 100,
    reference: condition.id === 'nm',
  }))
}

function positive(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

/** Prix des cartes déjà notées, en dollars chez la source, convertis en euros. */
export async function fetchPsaPrices(cardId: string): Promise<PsaPriceQuote | null> {
  const response = await fetch(
    `https://api.cardprice.com/api/card/${encodeURIComponent(cardpriceId(cardId))}`,
    { cache: 'no-cache' },
  )
  if (!response.ok) return null
  const data = (await response.json()) as { graded?: Record<string, unknown> }
  const graded = data.graded
  if (!graded) return null

  const fields: { key: string; label: string }[] = [
    { key: 'psa10', label: 'PSA 10' },
    { key: 'grade9', label: 'PSA 9' },
    { key: 'grade8', label: 'PSA 8' },
    { key: 'grade7', label: 'PSA 7' },
  ]
  const rows = fields.flatMap((field) => {
    const usd = positive(graded[field.key])
    if (usd == null) return []
    return [{ label: field.label, eur: Math.round(usd * USD_TO_EUR * 100) / 100 }]
  })
  if (rows.length === 0) return null
  return {
    date: typeof graded.date === 'string' ? graded.date : null,
    rows,
  }
}

export interface GradeAdvice {
  /** Note conseillée, ex. « PSA 9 ». */
  best: string
  text: string
}

/**
 * Quel grade acheter, d'après l'écart de prix entre les notes. Indicateur seulement :
 * les prix PSA bougent et reposent parfois sur peu de ventes.
 */
export function gradeAdvice(rows: PsaPriceRow[]): GradeAdvice | null {
  const price = (label: string) => rows.find((r) => r.label === label)?.eur ?? null
  const p10 = price('PSA 10')
  const p9 = price('PSA 9')
  const p8 = price('PSA 8')
  const p7 = price('PSA 7')
  const times = (n: number) => `×${n.toFixed(1).replace('.', ',').replace(',0', '')}`
  if (p10 && p9) {
    const r = p10 / p9
    if (r <= 1.6)
      return {
        best: 'PSA 10',
        text: `Le 10 ne coûte que ${times(r)} le 9 : autant prendre le 10, plus facile à revendre.`,
      }
    if (r >= 2.5)
      return {
        best: 'PSA 9',
        text: `Le 10 coûte ${times(r)} le 9 : le 9 est le meilleur rapport qualité-prix.`,
      }
    return {
      best: 'PSA 10',
      text: `Le 10 coûte ${times(r)} le 9 : le 10 pour investir, le 9 pour collectionner.`,
    }
  }
  if (p8 && p7) {
    const r = p8 / p7
    return r <= 1.4
      ? { best: 'PSA 8', text: `Le 8 ne coûte que ${times(r)} le 7 : prends le 8.` }
      : { best: 'PSA 7', text: `Le 8 coûte ${times(r)} le 7 : le 7 suffit pour collectionner.` }
  }
  return null
}
