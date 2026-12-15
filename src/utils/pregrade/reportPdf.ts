import { jsPDF } from 'jspdf'
import type { CenteringMeasure, CriterionScore, PreGradeDraft, PreGradeLanguage } from './types'
import {
  buildVerdictText,
  computeProfit,
  formatGrade,
  riskForGrade,
  riskLabel,
} from './scoring'
import { FEE_TIERS } from './fees'
import { ZONE_DEFS } from './zones'

const MARGIN = 14
const PAGE_BOTTOM = 278
const FOOTER_Y = 287

function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: 0,
  }).format(n)
}

function moneyRange(n: number | null | undefined, spread = 0.12): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '—'
  const low = Math.max(1, Math.round(n * (1 - spread)))
  const high = Math.round(n * (1 + spread))
  if (low === high) return money(low)
  return `${money(low)} – ${money(high)}`
}

function projectRange(n: number | null | undefined, factorLow: number, factorHigh: number): string {
  if (n == null || !Number.isFinite(n) || n <= 0) return '—'
  return `${money(Math.round(n * factorLow))} – ${money(Math.round(n * factorHigh))}`
}

function safeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}

function languageLabel(lang: PreGradeLanguage): string {
  const map: Record<PreGradeLanguage, string> = {
    fr: 'Français',
    en: 'Anglais',
    ja: 'Japonais',
    de: 'Allemand',
    es: 'Espagnol',
    it: 'Italien',
    other: 'Autre',
  }
  return map[lang] ?? lang
}

function gradeBand(grade: number): string {
  if (grade >= 10) return 'Gem Mint'
  if (grade >= 9.5) return 'Mint+'
  if (grade >= 9) return 'Mint'
  if (grade >= 8) return 'Near Mint-Mint'
  if (grade >= 7) return 'Near Mint'
  return 'Excellent / inférieur'
}

function criterionBand(grade: number): string {
  if (grade >= 10) return 'Conforme PSA 10'
  if (grade >= 9.5) return 'Quasi parfait'
  if (grade >= 9) return 'Très propre'
  if (grade >= 8.5) return 'Léger frein'
  if (grade >= 8) return 'Correct'
  return 'Limite'
}

function formatExpertiseDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('fr-FR')
  return d.toLocaleDateString('fr-FR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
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

async function arrayBufferToBase64(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return btoa(binary)
}

let cachedFonts: { regular: string; bold: string } | null = null

async function ensureFonts(doc: jsPDF): Promise<boolean> {
  try {
    if (!cachedFonts) {
      const [regularRes, boldRes] = await Promise.all([
        fetch('/fonts/NotoSans-Regular.ttf'),
        fetch('/fonts/NotoSans-Bold.ttf'),
      ])
      if (!regularRes.ok || !boldRes.ok) return false
      const [regular, bold] = await Promise.all([
        arrayBufferToBase64(await regularRes.arrayBuffer()),
        arrayBufferToBase64(await boldRes.arrayBuffer()),
      ])
      cachedFonts = { regular, bold }
    }
    doc.addFileToVFS('NotoSans-Regular.ttf', cachedFonts.regular)
    doc.addFileToVFS('NotoSans-Bold.ttf', cachedFonts.bold)
    doc.addFont('NotoSans-Regular.ttf', 'NotoSans', 'normal')
    doc.addFont('NotoSans-Bold.ttf', 'NotoSans', 'bold')
    return true
  } catch {
    return false
  }
}

function setFont(doc: jsPDF, style: 'normal' | 'bold', family: string) {
  doc.setFont(family, style)
}

function buildNarrativeIntro(input: {
  name: string
  estimated: number
  potential: number | null
  front: CenteringMeasure
  back: CenteringMeasure
  corners: CriterionScore
  edges: CriterionScore
  surface: CriterionScore
}): string {
  const name = input.name.trim() || 'Cet exemplaire'
  const pot = input.potential
    ? `, avec une opportunité réelle de décrocher le PSA ${formatGrade(input.potential)} selon la tolérance du gradeur`
    : ''
  const centeringOk = Math.min(input.front.suggestedGrade, input.back.suggestedGrade) >= 9.5
  const surfaceReserve = input.surface.grade < 10
  const parts = [
    `${name} présente un centrage ${centeringOk ? 'très équilibré' : 'à surveiller'} (recto ${input.front.label} ; verso ${input.back.label}).`,
    `La note de PSA ${formatGrade(input.estimated)} (${gradeBand(input.estimated)}) est solidement acquise${
      surfaceReserve
        ? ' (sous réserve d’un contrôle surface en lumière rasante)'
        : ''
    }${pot}.`,
    `Sous-notes : coins ${formatGrade(input.corners.grade)}/10 · bords ${formatGrade(input.edges.grade)}/10 · surface ${formatGrade(input.surface.grade)}/10.`,
  ]
  return parts.join(' ')
}

function observationsFor(
  key: 'centering' | 'corners' | 'edges' | 'surface',
  draft: PreGradeDraft,
  front: CenteringMeasure,
  back: CenteringMeasure,
): string {
  if (key === 'centering') {
    return [
      `Recto : équilibre gauche/droite ${front.lr.major}/${front.lr.minor}, haut/bas ${front.tb.major}/${front.tb.minor} (sous-note ${formatGrade(front.suggestedGrade)}).`,
      `Verso : G/D ${back.lr.major}/${back.lr.minor}, H/B ${back.tb.major}/${back.tb.minor} (sous-note ${formatGrade(back.suggestedGrade)}).`,
      'Référence PSA : jusqu’à 55/45 au recto pour un 10, et jusqu’à 75/25 au verso.',
    ].join(' ')
  }

  const score = key === 'corners' ? draft.corners : key === 'edges' ? draft.edges : draft.surface
  if (score.note.trim()) return score.note.trim()

  const group = key === 'corners' ? 'corners' : key === 'edges' ? 'edges' : 'surface'
  const weak = ZONE_DEFS.filter((z) => z.group === group)
    .map((z) => ({ zone: z, score: draft.zones[z.id] }))
    .filter((row) => row.score && (row.score.grade < 10 || row.score.note.trim()))
    .map((row) => {
      const note = row.score.note.trim()
      return note
        ? `${row.zone.label} (${formatGrade(row.score.grade)}) : ${note}`
        : `${row.zone.label} : ${formatGrade(row.score.grade)}/10`
    })

  if (weak.length) return weak.join(' · ')

  if (key === 'corners') {
    return score.grade >= 10
      ? 'Recto et verso : les 4 coins sont nets, réguliers et exempts d’accroc visible sur les clichés.'
      : `Coins notés ${formatGrade(score.grade)}/10. Vérifie encore les arrondis sous loupe / bonne lumière.`
  }
  if (key === 'edges') {
    return score.grade >= 10
      ? 'Tranches propres, sans blanchiment continu ni peluchage visible sur les photos.'
      : `Bords notés ${formatGrade(score.grade)}/10. Contrôle les micro-aspérités de lame avant envoi.`
  }
  return score.grade >= 10
    ? 'Surface homogène sur les photos : pas de rayure ni print line évidente. Confirme en lumière rasante.'
    : `Surface notée ${formatGrade(score.grade)}/10. Une lumière rasante reste indispensable avant l’envoi.`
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
  const shortId = `${draft.identity.name || 'Carte'} ${draft.identity.number || ''}`.trim()

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const pageW = doc.internal.pageSize.getWidth()
  const contentW = pageW - MARGIN * 2
  const fontsOk = await ensureFonts(doc)
  const family = fontsOk ? 'NotoSans' : 'helvetica'

  let page = 1
  let y = 16

  const drawFooter = () => {
    doc.setDrawColor(200)
    doc.setLineWidth(0.2)
    doc.line(MARGIN, FOOTER_Y - 4, pageW - MARGIN, FOOTER_Y - 4)
    setFont(doc, 'normal', family)
    doc.setFontSize(7.5)
    doc.setTextColor(110)
    doc.text(
      `Compte rendu d’expertise — ${shortId}${draft.identity.setName ? ` (${draft.identity.setName})` : ''}`,
      MARGIN,
      FOOTER_Y,
    )
    doc.text(`Page ${page}`, pageW - MARGIN, FOOTER_Y, { align: 'right' })
    doc.setTextColor(0)
  }

  const newPage = () => {
    drawFooter()
    doc.addPage()
    page += 1
    y = 16
  }

  const ensureSpace = (need: number) => {
    if (y + need > PAGE_BOTTOM) newPage()
  }

  const writeWrapped = (
    text: string,
    opts: { size?: number; style?: 'normal' | 'bold'; color?: number; indent?: number } = {},
  ) => {
    const size = opts.size ?? 9.5
    const style = opts.style ?? 'normal'
    const indent = opts.indent ?? 0
    setFont(doc, style, family)
    doc.setFontSize(size)
    doc.setTextColor(opts.color ?? 0)
    const lines = doc.splitTextToSize(text, contentW - indent) as string[]
    for (const line of lines) {
      ensureSpace(5)
      doc.text(line, MARGIN + indent, y)
      y += size * 0.42 + 1.1
    }
    doc.setTextColor(0)
  }

  const sectionTitle = (title: string) => {
    ensureSpace(12)
    y += 2
    setFont(doc, 'bold', family)
    doc.setFontSize(11)
    doc.setTextColor(20)
    doc.text(title, MARGIN, y)
    y += 2
    doc.setDrawColor(40)
    doc.setLineWidth(0.35)
    doc.line(MARGIN, y, pageW - MARGIN, y)
    y += 6
    doc.setTextColor(0)
  }

  // ——— En-tête ———
  setFont(doc, 'bold', family)
  doc.setFontSize(13)
  doc.text('RAPPORT DE PRÉ-GRADATION • STANDARD PSA', MARGIN, y)
  y += 7

  setFont(doc, 'bold', family)
  doc.setFontSize(15)
  const headline = `${draft.identity.name || 'Carte sans nom'} — ${draft.identity.number || '—'}`
  writeWrapped(headline, { size: 15, style: 'bold' })
  y += 0.5

  setFont(doc, 'normal', family)
  doc.setFontSize(10)
  doc.setTextColor(70)
  doc.text(
    `${draft.identity.setName || 'Extension non renseignée'}${
      draft.identity.rarity ? ` · ${draft.identity.rarity}` : ''
    } · ${languageLabel(draft.identity.language)}`,
    MARGIN,
    y,
  )
  y += 5
  doc.text(`Date d’expertise : ${formatExpertiseDate(draft.updatedAt)}`, MARGIN, y)
  y += 7

  doc.setTextColor(0)
  setFont(doc, 'bold', family)
  doc.setFontSize(11.5)
  const verdictLine = potentialGrade
    ? `Verdict estimé : PSA ${formatGrade(grade)} (${gradeBand(grade)}) — Potentiel PSA ${formatGrade(potentialGrade)} (${gradeBand(potentialGrade)})`
    : `Verdict estimé : PSA ${formatGrade(grade)} (${gradeBand(grade)})`
  writeWrapped(verdictLine, { size: 11.5, style: 'bold' })
  y += 1

  writeWrapped(
    buildNarrativeIntro({
      name: draft.identity.name,
      estimated: grade,
      potential: potentialGrade,
      front: frontMeasure,
      back: backMeasure,
      corners: draft.corners,
      edges: draft.edges,
      surface: draft.surface,
    }),
    { size: 9.5, color: 35 },
  )
  y += 2

  // ——— 1. Identification ———
  sectionTitle('1. FICHE D’IDENTIFICATION & SYNTHÈSE TECHNIQUE')

  const idRows: Array<[string, string]> = [
    ['Nom & numéro', `${draft.identity.name || '—'} — ${draft.identity.number || '—'}`],
    [
      'Extension & langue',
      `${draft.identity.setName || '—'} — ${languageLabel(draft.identity.language)}`,
    ],
    ['Rareté & finition', draft.identity.rarity?.trim() || 'Non renseignée'],
    [
      'Centrage mesuré',
      `Recto : ${frontMeasure.label} · Verso : ${backMeasure.label}`,
    ],
    [
      'État général',
      `${gradeBand(grade)} — risque ${riskLabel(riskForGrade(grade)).toLowerCase()}`,
    ],
  ]

  const col1 = 46
  for (const [label, value] of idRows) {
    ensureSpace(9)
    const valueLines = doc.splitTextToSize(value, contentW - col1 - 2) as string[]
    const rowH = Math.max(7, valueLines.length * 4.2 + 2)
    doc.setFillColor(248, 248, 248)
    doc.rect(MARGIN, y - 3.5, contentW, rowH, 'F')
    doc.setDrawColor(220)
    doc.rect(MARGIN, y - 3.5, contentW, rowH, 'S')
    setFont(doc, 'bold', family)
    doc.setFontSize(8.5)
    doc.text(label, MARGIN + 2, y)
    setFont(doc, 'normal', family)
    doc.text(valueLines, MARGIN + col1, y)
    y += rowH
  }
  y += 3

  // ——— 2. Photos ———
  sectionTitle('2. DOCUMENTATION VISUELLE (RECTO & VERSO)')

  const [frontData, backData] = await Promise.all([
    loadImageDataUrl(draft.frontImage),
    loadImageDataUrl(draft.backImage),
  ])

  const imgH = 62
  const imgW = 44
  ensureSpace(imgH + 16)
  const imgY = y
  if (frontData) {
    try {
      doc.addImage(frontData, 'JPEG', MARGIN, imgY, imgW, imgH)
    } catch {
      /* ignore */
    }
  } else {
    doc.setDrawColor(180)
    doc.rect(MARGIN, imgY, imgW, imgH)
    setFont(doc, 'normal', family)
    doc.setFontSize(8)
    doc.setTextColor(120)
    doc.text('Recto manquant', MARGIN + 8, imgY + imgH / 2)
    doc.setTextColor(0)
  }
  if (backData) {
    try {
      doc.addImage(backData, 'JPEG', MARGIN + imgW + 10, imgY, imgW, imgH)
    } catch {
      /* ignore */
    }
  } else {
    doc.setDrawColor(180)
    doc.rect(MARGIN + imgW + 10, imgY, imgW, imgH)
    setFont(doc, 'normal', family)
    doc.setFontSize(8)
    doc.setTextColor(120)
    doc.text('Verso manquant', MARGIN + imgW + 18, imgY + imgH / 2)
    doc.setTextColor(0)
  }
  y = imgY + imgH + 4
  setFont(doc, 'normal', family)
  doc.setFontSize(8)
  doc.setTextColor(90)
  doc.text('Figure 1 — Vue recto (centrage & surface)', MARGIN, y)
  doc.text('Figure 2 — Vue verso', MARGIN + imgW + 10, y)
  doc.setTextColor(0)
  y += 7

  // ——— 3. Critères PSA ———
  sectionTitle('3. ANALYSE DÉTAILLÉE SELON LES 4 CRITÈRES PSA')

  const criteria: Array<{
    title: string
    grade: number
    obs: string
  }> = [
    {
      title: 'Centrage (Centering)',
      grade: Math.min(draft.centeringFront, draft.centeringBack, frontMeasure.suggestedGrade, backMeasure.suggestedGrade),
      obs: observationsFor('centering', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Coins (Corners)',
      grade: draft.corners.grade,
      obs: observationsFor('corners', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Bords (Edges)',
      grade: draft.edges.grade,
      obs: observationsFor('edges', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Surface (Surface)',
      grade: draft.surface.grade,
      obs: observationsFor('surface', draft, frontMeasure, backMeasure),
    },
  ]

  for (const row of criteria) {
    const obsLines = doc.splitTextToSize(row.obs, contentW - 52) as string[]
    const blockH = Math.max(14, obsLines.length * 4.1 + 8)
    ensureSpace(blockH + 2)

    doc.setDrawColor(210)
    doc.setLineWidth(0.2)
    doc.rect(MARGIN, y - 3, contentW, blockH, 'S')

    setFont(doc, 'bold', family)
    doc.setFontSize(9)
    doc.text(row.title, MARGIN + 2, y + 1)

    setFont(doc, 'bold', family)
    doc.setFontSize(9.5)
    doc.text(`${formatGrade(row.grade)}/10`, MARGIN + 52, y + 1)
    setFont(doc, 'normal', family)
    doc.setFontSize(8)
    doc.setTextColor(80)
    doc.text(criterionBand(row.grade), MARGIN + 52, y + 5)
    doc.setTextColor(0)

    setFont(doc, 'normal', family)
    doc.setFontSize(8.5)
    doc.text(obsLines, MARGIN + 78, y + 1)
    y += blockH + 3
  }

  // ——— 4. Valorisation ———
  sectionTitle('4. VALORISATION MARCHÉ & RECOMMANDATIONS D’ENVOI')

  const year = new Date().getFullYear() + 5
  const tableHeader = ['Scénario', 'Note estimée', 'Valeur actuelle', `Projection ${year}`]
  const colWidths = [52, 40, 42, 42]
  ensureSpace(12)
  let x = MARGIN
  doc.setFillColor(30, 36, 48)
  doc.rect(MARGIN, y - 4, contentW, 7, 'F')
  setFont(doc, 'bold', family)
  doc.setFontSize(8)
  doc.setTextColor(255)
  tableHeader.forEach((h, i) => {
    doc.text(h, x + 1.5, y)
    x += colWidths[i]!
  })
  doc.setTextColor(0)
  y += 5

  const marketRows: Array<[string, string, string, string]> = [
    [
      'Carte non gradée (Raw)',
      gradeBand(Math.min(grade, 9)),
      moneyRange(draft.market.rawEur),
      projectRange(draft.market.rawEur, 1.6, 2.2),
    ],
    [
      'PSA — scénario central',
      `PSA ${formatGrade(grade)} (${gradeBand(grade)})`,
      moneyRange(profit.resaleAtGrade),
      projectRange(profit.resaleAtGrade, 1.7, 2.3),
    ],
    [
      'PSA — scénario optimiste',
      potentialGrade
        ? `PSA ${formatGrade(potentialGrade)} (${gradeBand(potentialGrade)})`
        : `PSA ${formatGrade(grade)}`,
      moneyRange(potentialGrade && potentialGrade >= 10 ? draft.market.psa10Eur : profit.resaleAtGrade),
      projectRange(
        potentialGrade && potentialGrade >= 10 ? draft.market.psa10Eur : profit.resaleAtGrade,
        1.8,
        2.5,
      ),
    ],
  ]

  setFont(doc, 'normal', family)
  doc.setFontSize(8)
  marketRows.forEach((cells, idx) => {
    ensureSpace(8)
    if (idx % 2 === 0) {
      doc.setFillColor(246, 248, 250)
      doc.rect(MARGIN, y - 3.5, contentW, 7, 'F')
    }
    let cx = MARGIN
    cells.forEach((cell, i) => {
      const lines = doc.splitTextToSize(cell, colWidths[i]! - 2) as string[]
      doc.text(lines[0] ?? cell, cx + 1.5, y)
      cx += colWidths[i]!
    })
    y += 7
  })
  y += 3

  writeWrapped(
    `Service retenu : ${tierLabel} · Frais de gradation ${money(draft.fees.gradingFee)} · Envoi ${money(draft.fees.shippingFee)} · Coût total (achat + frais) ${money(profit.totalCost)}.`,
    { size: 8.5, color: 45 },
  )
  y += 1
  writeWrapped(`Recommandation : ${profit.recommendation}`, { size: 9.5, style: 'bold' })
  y += 2

  // ——— Protocole ———
  sectionTitle('PROTOCOLE DE VÉRIFICATION AVANT EXPÉDITION')
  writeWrapped(
    'Contrôle en lumière rasante : incline la carte sous une lampe LED avant la mise sous pochette pour vérifier l’absence de micro-rayures, print lines ou léger enfoncement (dent) au dos, qui abaisserait fortement la note.',
    { size: 9 },
  )
  writeWrapped(
    'Conditionnement recommandé : penny sleeve neuf, puis protège-carte semi-rigide (type Card Saver I) avec languette de retrait. Évite les toploaders trop justes qui peuvent blanchir les coins.',
    { size: 9 },
  )
  writeWrapped(
    'Rappel : ce document POKEDOC est une estimation personnelle. Ce n’est pas un avis officiel PSA, PCA ou CGC.',
    { size: 8.5, color: 90 },
  )

  // Synthèse technique compacte (équivalent du verdict détaillé)
  y += 2
  writeWrapped(
    buildVerdictText({
      identityName: draft.identity.name,
      estimated: grade,
      potential: potentialGrade,
      front: frontMeasure,
      back: backMeasure,
      corners: draft.corners,
      edges: draft.edges,
      surface: draft.surface,
    }),
    { size: 8, color: 100 },
  )

  drawFooter()

  const file = `pregrade-${safeName(draft.identity.name) || 'carte'}-${safeName(draft.identity.number) || 'x'}.pdf`
  doc.save(file)
}
