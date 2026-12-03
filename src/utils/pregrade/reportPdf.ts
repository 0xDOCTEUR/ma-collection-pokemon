import { jsPDF } from 'jspdf'
import type { CenteringMeasure, PreGradeDraft } from './types'
import {
  buildVerdictText,
  computeProfit,
  formatGrade,
  riskForGrade,
  riskLabel,
} from './scoring'
import { FEE_TIERS } from './fees'
import { ZONE_DEFS } from './zones'

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 2,
  }).format(n)
}

function safeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}

async function loadImageDataUrl(url: string | null): Promise<string | null> {
  if (!url) return null
  if (url.startsWith('data:')) return url
  try {
    const res = await fetch(url)
    const blob = await res.blob()
    return await new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  } catch {
    return null
  }
}

export async function downloadPreGradePdf(input: {
  draft: PreGradeDraft
  frontMeasure: CenteringMeasure
  backMeasure: CenteringMeasure
  estimatedGrade: number
  potentialGrade: number | null
}): Promise<void> {
  const { draft, frontMeasure, backMeasure, estimatedGrade, potentialGrade } = input
  const grade = estimatedGrade
  const profit = computeProfit({
    purchasePrice: draft.identity.purchasePrice,
    fees: draft.fees,
    market: draft.market,
    estimatedGrade: grade,
  })
  const tierLabel = FEE_TIERS.find((t) => t.id === draft.fees.tierId)?.label ?? 'Perso'
  const verdict = buildVerdictText({
    identityName: draft.identity.name,
    estimated: grade,
    potential: potentialGrade,
    front: frontMeasure,
    back: backMeasure,
    corners: draft.corners,
    edges: draft.edges,
    surface: draft.surface,
  })

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  let y = 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(16)
  doc.text('RAPPORT DE PRE-GRADATION · STANDARD PSA', 14, y)
  y += 7
  doc.setFontSize(13)
  const title = `${draft.identity.name || 'Carte'} — ${draft.identity.number || '—'}`
  doc.text(title, 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(80)
  doc.text(
    `${draft.identity.setName || '—'} · ${draft.identity.rarity || '—'} · ${draft.identity.language}`,
    14,
    y,
  )
  y += 5
  doc.text(`Date d'expertise : ${new Date(draft.updatedAt).toLocaleDateString('fr-FR')}`, 14, y)
  y += 7
  doc.setTextColor(0)
  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  const verdictLine = potentialGrade
    ? `Verdict estime : PSA ${formatGrade(grade)} — Potentiel PSA ${formatGrade(potentialGrade)}`
    : `Verdict estime : PSA ${formatGrade(grade)}`
  doc.text(verdictLine, 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const verdictSplit = doc.splitTextToSize(verdict, pageW - 28)
  doc.text(verdictSplit, 14, y)
  y += verdictSplit.length * 4.2 + 6

  const [frontData, backData] = await Promise.all([
    loadImageDataUrl(draft.frontImage),
    loadImageDataUrl(draft.backImage),
  ])
  const thumbH = 40
  const thumbW = 28
  if (frontData) {
    try {
      doc.addImage(frontData, 'JPEG', 14, y, thumbW, thumbH)
    } catch {
      /* ignore */
    }
  }
  if (backData) {
    try {
      doc.addImage(backData, 'JPEG', 14 + thumbW + 6, y, thumbW, thumbH)
    } catch {
      /* ignore */
    }
  }
  if (frontData || backData) y += thumbH + 8

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Analyse detaillee — 4 criteres PSA', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)

  const rows: Array<[string, string]> = [
    [
      'Centrage',
      `${formatGrade(draft.centeringFront)}/10 · Recto ${frontMeasure.label} · Verso ${backMeasure.label}`,
    ],
    [
      'Coins',
      `${formatGrade(draft.corners.grade)}/10${draft.corners.note ? ` — ${draft.corners.note}` : ''}`,
    ],
    [
      'Tranches',
      `${formatGrade(draft.edges.grade)}/10${draft.edges.note ? ` — ${draft.edges.note}` : ''}`,
    ],
    [
      'Surface',
      `${formatGrade(draft.surface.grade)}/10${draft.surface.note ? ` — ${draft.surface.note}` : ''}`,
    ],
    [
      'Note finale',
      `PSA ${formatGrade(grade)} · ${riskLabel(riskForGrade(grade))}`,
    ],
  ]
  for (const [label, value] of rows) {
    if (y > 270) {
      doc.addPage()
      y = 16
    }
    doc.setFont('helvetica', 'bold')
    doc.text(label, 14, y)
    doc.setFont('helvetica', 'normal')
    const split = doc.splitTextToSize(value, pageW - 52)
    doc.text(split, 42, y)
    y += Math.max(5, split.length * 4.2)
  }
  y += 4

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Detail des zones inspectees', 14, y)
  y += 5
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(8)
  for (const zone of ZONE_DEFS) {
    const score = draft.zones[zone.id]
    if (!score) continue
    if (y > 275) {
      doc.addPage()
      y = 16
    }
    const line = `${zone.label} : ${formatGrade(score.grade)}/10${score.note ? ` — ${score.note}` : ''}`
    doc.text(doc.splitTextToSize(line, pageW - 28), 14, y)
    y += score.note ? 8 : 4.5
  }
  y += 4

  if (y > 230) {
    doc.addPage()
    y = 16
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(11)
  doc.text('Valorisation & recommandation', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(9)
  const moneyLines = [
    `Service : ${tierLabel} · Gradation ${money(draft.fees.gradingFee)} · Envoi ${money(draft.fees.shippingFee)}`,
    `Cout total (achat + frais) : ${money(profit.totalCost)}`,
    `Cote brute : ${money(draft.market.rawEur)}`,
    `Cote PSA 8 / 9 / 10 : ${money(draft.market.psa8Eur)} / ${money(draft.market.psa9Eur)} / ${money(draft.market.psa10Eur)}`,
    `Revente au grade estime : ${money(profit.resaleAtGrade)}`,
    `Resultat net : ${money(profit.netAtGrade)}`,
  ]
  for (const line of moneyLines) {
    doc.text(line, 14, y)
    y += 4.5
  }
  y += 3
  doc.setFont('helvetica', 'bold')
  doc.text('Recommandation', 14, y)
  y += 5
  doc.setFont('helvetica', 'normal')
  const reco = doc.splitTextToSize(profit.recommendation, pageW - 28)
  doc.text(reco, 14, y)
  y += reco.length * 4.2 + 8

  doc.setFontSize(7)
  doc.setTextColor(120)
  doc.text(
    'Document POKEDOC. Notes et prix = estimations personnelles, pas un avis PSA / PCA / CGC officiel.',
    14,
    Math.min(y, 285),
  )

  const file = `pregrade-${safeName(draft.identity.name) || 'carte'}-${safeName(draft.identity.number) || 'x'}.pdf`
  doc.save(file)
}
