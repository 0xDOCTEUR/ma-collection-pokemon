import { jsPDF } from 'jspdf'
import type { CenteringMeasure, PreGradeDraft } from './types'
import { finalGrade, riskLabel, riskForGrade } from './scoring'
import { computeProfit } from './scoring'
import { FEE_TIERS } from './fees'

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
}): Promise<void> {
  const { draft, frontMeasure, backMeasure } = input
  const grade = finalGrade(
    draft.centeringFront,
    draft.corners.grade,
    draft.edges.grade,
    draft.surface.grade,
  )
  const profit = computeProfit({
    purchasePrice: draft.identity.purchasePrice,
    fees: draft.fees,
    market: draft.market,
    estimatedGrade: grade,
  })
  const tierLabel = FEE_TIERS.find((t) => t.id === draft.fees.tierId)?.label ?? 'Perso'

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  let y = 16

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(18)
  doc.text('POKEDOC — Rapport de pré-gradation', 14, y)
  y += 8
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  doc.setTextColor(80)
  doc.text(
    `Émis le ${new Date(draft.updatedAt).toLocaleString('fr-FR')} · Estimation indicative (pas une note PSA officielle)`,
    14,
    y,
  )
  doc.setTextColor(0)
  y += 10

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Identité de la carte', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const idLines = [
    `Nom : ${draft.identity.name || '—'}`,
    `Numéro : ${draft.identity.number || '—'}`,
    `Extension : ${draft.identity.setName || '—'}`,
    `Rareté : ${draft.identity.rarity || '—'}`,
    `Langue : ${draft.identity.language}`,
    `Prix d’achat : ${money(draft.identity.purchasePrice)}`,
  ]
  for (const line of idLines) {
    doc.text(line, 14, y)
    y += 5
  }
  y += 4

  const [frontData, backData] = await Promise.all([
    loadImageDataUrl(draft.frontImage),
    loadImageDataUrl(draft.backImage),
  ])
  const thumbH = 42
  const thumbW = 30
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
  doc.setFontSize(12)
  doc.text('Sous-notes PSA (estimation)', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const rows: Array<[string, string]> = [
    ['Centrage recto', `${draft.centeringFront}/10 · ${frontMeasure.label}`],
    ['Centrage verso', `${draft.centeringBack}/10 · ${backMeasure.label}`],
    ['Coins', `${draft.corners.grade}/10${draft.corners.note ? ` — ${draft.corners.note}` : ''}`],
    ['Tranches', `${draft.edges.grade}/10${draft.edges.note ? ` — ${draft.edges.note}` : ''}`],
    ['Surface', `${draft.surface.grade}/10${draft.surface.note ? ` — ${draft.surface.note}` : ''}`],
    ['Note finale estimée', `${grade}/10 · ${riskLabel(riskForGrade(grade))}`],
  ]
  for (const [label, value] of rows) {
    doc.setFont('helvetica', 'bold')
    doc.text(label, 14, y)
    doc.setFont('helvetica', 'normal')
    const split = doc.splitTextToSize(value, pageW - 70)
    doc.text(split, 60, y)
    y += Math.max(5, split.length * 5)
  }
  y += 4

  if (y > 240) {
    doc.addPage()
    y = 16
  }

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Rentabilité', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const moneyLines = [
    `Service : ${tierLabel} · Gradation ${money(draft.fees.gradingFee)} · Envoi ${money(draft.fees.shippingFee)}`,
    `Coût total (achat + frais) : ${money(profit.totalCost)}`,
    `Côte brute estimée : ${money(draft.market.rawEur)}`,
    `Côte PSA 8 / 9 / 10 : ${money(draft.market.psa8Eur)} / ${money(draft.market.psa9Eur)} / ${money(draft.market.psa10Eur)}`,
    `Revente au grade estimé : ${money(profit.resaleAtGrade)}`,
    `Résultat net : ${money(profit.netAtGrade)}`,
  ]
  for (const line of moneyLines) {
    doc.text(line, 14, y)
    y += 5
  }
  y += 4

  doc.setFont('helvetica', 'bold')
  doc.setFontSize(12)
  doc.text('Recommandation', 14, y)
  y += 6
  doc.setFont('helvetica', 'normal')
  doc.setFontSize(10)
  const reco = doc.splitTextToSize(profit.recommendation, pageW - 28)
  doc.text(reco, 14, y)
  y += reco.length * 5 + 8

  doc.setFontSize(8)
  doc.setTextColor(120)
  doc.text(
    'Document généré par POKEDOC. Les notes et prix sont des estimations personnelles, pas un avis PSA officiel.',
    14,
    Math.min(y, 285),
  )

  const file = `pregrade-${safeName(draft.identity.name) || 'carte'}-${safeName(draft.identity.number) || 'x'}.pdf`
  doc.save(file)
}
