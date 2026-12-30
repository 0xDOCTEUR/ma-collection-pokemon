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
  /** Prix saisi à la main (trouvé sur le marché). */
  found?: boolean
  /** Prix des ventes en France (sinon : cote américaine). */
  fr?: boolean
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

const psaQuoteCache = new Map<string, Promise<PsaPriceQuote | null>>()

/** Prix des cartes déjà notées (mis en cache : le résumé et l'onglet Gradation les partagent). */
export function fetchPsaPrices(cardId: string): Promise<PsaPriceQuote | null> {
  let req = psaQuoteCache.get(cardId)
  if (!req) {
    req = fetchPsaPricesUncached(cardId).catch((err) => {
      psaQuoteCache.delete(cardId)
      throw err
    })
    psaQuoteCache.set(cardId, req)
  }
  return req
}

/** Prix des cartes déjà notées, en dollars chez la source, convertis en euros. */
async function fetchPsaPricesUncached(cardId: string): Promise<PsaPriceQuote | null> {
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

/** Sous ce prix, un PSA 10 vaut toujours le coup : l'écart en euros reste faible. */
export const CHEAP_PSA10_EUR = 50
/** Écart en euros en dessous duquel on ne descend pas d'un grade. */
const MIN_SAVING_EUR = 30

/**
 * Quel grade acheter, en comparant tous les grades connus (10, 9, 8, 7) : on part du 10
 * et on descend tant que le grade du dessous coûte nettement moins cher.
 * Indicateur seulement : les prix PSA bougent et reposent parfois sur peu de ventes.
 */
export function gradeAdvice(rows: PsaPriceRow[]): GradeAdvice | null {
  const order = ['PSA 10', 'PSA 9', 'PSA 8', 'PSA 7']
  const known = order
    .map((label) => ({ label, eur: rows.find((r) => r.label === label)?.eur ?? null }))
    .filter((g): g is { label: string; eur: number } => g.eur != null && g.eur > 0)
  if (known.length < 2) return null
  const times = (n: number) => `×${n.toFixed(1).replace('.', ',').replace(',0', '')}`
  const top = known[0]
  if (top.label === 'PSA 10' && top.eur <= CHEAP_PSA10_EUR) {
    return {
      best: 'PSA 10',
      text: `Le 10 est à moins de ${CHEAP_PSA10_EUR} € : à ce prix, autant prendre le 10.`,
    }
  }
  let best = top
  const steps: string[] = []
  for (let i = 1; i < known.length; i++) {
    const lower = known[i]
    const ratio = best.eur / lower.eur
    const need = best.label === 'PSA 10' ? 2.5 : 2
    if (ratio >= need && best.eur - lower.eur >= MIN_SAVING_EUR) {
      steps.push(`le ${best.label.slice(4)} coûte ${times(ratio)} le ${lower.label.slice(4)}`)
      best = lower
    } else {
      steps.push(
        `le ${best.label.slice(4)} ne coûte que ${times(ratio)} le ${lower.label.slice(4)}`,
      )
      break
    }
  }
  const why = steps.join(', ')
  const text =
    best.label === 'PSA 10'
      ? `${why[0].toUpperCase()}${why.slice(1)} : autant prendre le 10, plus facile à revendre.`
      : `${why[0].toUpperCase()}${why.slice(1)} : le ${best.label.slice(4)} est le meilleur rapport qualité-prix.`
  return { best: best.label, text }
}
