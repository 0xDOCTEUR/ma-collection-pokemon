import { jsPDF } from 'jspdf'
import type { CenteringMeasure, CriterionScore, PreGradeDraft, PreGradeLanguage } from './types'
import { computeProfit, formatGrade, riskForGrade, riskLabel } from './scoring'
import { FEE_TIERS } from './fees'
import { ZONE_DEFS } from './zones'

/** Thème aligné sur le dashboard POKEDOC. */
const THEME = {
  bg: [12, 17, 24] as const,
  panel: [20, 28, 39] as const,
  panelSoft: [24, 34, 48] as const,
  line: [255, 255, 255] as const,
  text: [244, 241, 236] as const,
  muted: [180, 190, 203] as const,
  gold: [240, 194, 75] as const,
  red: [230, 57, 70] as const,
  mint: [61, 214, 198] as const,
  blue: [78, 168, 222] as const,
}

const MARGIN = 10
const PAGE_W = 210
const PAGE_H = 297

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
    fr: 'FR',
    en: 'EN',
    ja: 'JA',
    de: 'DE',
    es: 'ES',
    it: 'IT',
    other: '—',
  }
  return map[lang] ?? lang
}

function gradeBand(grade: number): string {
  if (grade >= 10) return 'Gem Mint'
  if (grade >= 9.5) return 'Mint+'
  if (grade >= 9) return 'Mint'
  if (grade >= 8) return 'NM-MT'
  if (grade >= 7) return 'Near Mint'
  return 'Inférieur'
}

function formatExpertiseDate(iso: string): string {
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return new Date().toLocaleDateString('fr-FR')
  return d.toLocaleDateString('fr-FR')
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

function rgb(doc: jsPDF, color: readonly [number, number, number], alpha = 1) {
  if (alpha < 1) {
    // jsPDF n'a pas d'alpha fiable partout : on mélange avec le fond.
    const [r, g, b] = color
    const [br, bg, bb] = THEME.bg
    doc.setTextColor(
      Math.round(r * alpha + br * (1 - alpha)),
      Math.round(g * alpha + bg * (1 - alpha)),
      Math.round(b * alpha + bb * (1 - alpha)),
    )
    return
  }
  doc.setTextColor(color[0], color[1], color[2])
}

function fill(doc: jsPDF, color: readonly [number, number, number]) {
  doc.setFillColor(color[0], color[1], color[2])
}

function stroke(doc: jsPDF, color: readonly [number, number, number], width = 0.25) {
  doc.setDrawColor(color[0], color[1], color[2])
  doc.setLineWidth(width)
}

function panel(
  doc: jsPDF,
  x: number,
  y: number,
  w: number,
  h: number,
  soft = false,
) {
  fill(doc, soft ? THEME.panelSoft : THEME.panel)
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'F')
  doc.setDrawColor(55, 68, 86)
  doc.setLineWidth(0.25)
  doc.roundedRect(x, y, w, h, 2.2, 2.2, 'S')
}

function setFont(doc: jsPDF, family: string, style: 'normal' | 'bold', size: number) {
  doc.setFont(family, style)
  doc.setFontSize(size)
}

function clipText(doc: jsPDF, text: string, maxW: number): string {
  if (doc.getTextWidth(text) <= maxW) return text
  let t = text
  while (t.length > 1 && doc.getTextWidth(`${t}…`) > maxW) t = t.slice(0, -1)
  return `${t}…`
}

function shortObs(
  key: 'centering' | 'corners' | 'edges' | 'surface',
  draft: PreGradeDraft,
  front: CenteringMeasure,
  back: CenteringMeasure,
): string {
  if (key === 'centering') {
    return `R ${front.label} · V ${back.label}`
  }
  const score =
    key === 'corners' ? draft.corners : key === 'edges' ? draft.edges : draft.surface
  if (score.note.trim()) return score.note.trim()
  const group = key === 'corners' ? 'corners' : key === 'edges' ? 'edges' : 'surface'
  const weak = ZONE_DEFS.filter((z) => z.group === group)
    .map((z) => ({ z, s: draft.zones[z.id] }))
    .filter((row) => row.s && row.s.grade < 10)
    .slice(0, 2)
    .map((row) => `${row.z.shortLabel} ${formatGrade(row.s.grade)}`)
  if (weak.length) return weak.join(' · ')
  return score.grade >= 10 ? 'Aucun défaut noté sur les clichés' : `Sous-note ${formatGrade(score.grade)}/10`
}

function buildIntro(
  name: string,
  grade: number,
  potential: number | null,
  front: CenteringMeasure,
  back: CenteringMeasure,
  corners: CriterionScore,
  edges: CriterionScore,
  surface: CriterionScore,
): string {
  const pot = potential ? ` · potentiel PSA ${formatGrade(potential)}` : ''
  return `${name || 'Carte'} — PSA ${formatGrade(grade)} (${gradeBand(grade)})${pot}. Centrage R ${front.label} / V ${back.label}. Coins ${formatGrade(corners.grade)} · Bords ${formatGrade(edges.grade)} · Surface ${formatGrade(surface.grade)}.`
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

  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const fontsOk = await ensureFonts(doc)
  const family = fontsOk ? 'NotoSans' : 'helvetica'
  const contentW = PAGE_W - MARGIN * 2

  // Fond dashboard plein page
  fill(doc, THEME.bg)
  doc.rect(0, 0, PAGE_W, PAGE_H, 'F')
  // Halo discret type dashboard
  fill(doc, [18, 28, 42])
  doc.circle(PAGE_W * 0.85, 18, 48, 'F')
  fill(doc, THEME.bg)
  doc.circle(PAGE_W * 0.12, PAGE_H - 10, 55, 'F')

  let y = MARGIN

  // ——— Header ———
  setFont(doc, family, 'bold', 8)
  rgb(doc, THEME.gold)
  doc.text('POKEDOC · RAPPORT DE PRÉ-GRADATION · STANDARD PSA', MARGIN, y + 3)
  rgb(doc, THEME.muted)
  setFont(doc, family, 'normal', 7.5)
  doc.text(formatExpertiseDate(draft.updatedAt), PAGE_W - MARGIN, y + 3, { align: 'right' })
  y += 7

  stroke(doc, THEME.gold, 0.35)
  doc.setDrawColor(THEME.gold[0], THEME.gold[1], THEME.gold[2])
  doc.line(MARGIN, y, MARGIN + 28, y)
  y += 5

  setFont(doc, family, 'bold', 16)
  rgb(doc, THEME.text)
  const title = clipText(
    doc,
    `${draft.identity.name || 'Carte'} — ${draft.identity.number || '—'}`,
    contentW - 58,
  )
  doc.text(title, MARGIN, y)

  // Badge verdict
  const badgeW = 52
  const badgeH = 14
  const badgeX = PAGE_W - MARGIN - badgeW
  const badgeY = y - 8
  fill(doc, THEME.panelSoft)
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, 'F')
  stroke(doc, THEME.mint, 0.4)
  doc.setDrawColor(THEME.mint[0], THEME.mint[1], THEME.mint[2])
  doc.roundedRect(badgeX, badgeY, badgeW, badgeH, 2, 2, 'S')
  setFont(doc, family, 'bold', 11)
  rgb(doc, THEME.mint)
  doc.text(`PSA ${formatGrade(grade)}`, badgeX + badgeW / 2, badgeY + 6, { align: 'center' })
  setFont(doc, family, 'normal', 6.5)
  rgb(doc, THEME.muted)
  doc.text(
    potentialGrade ? `pot. ${formatGrade(potentialGrade)} · ${riskLabel(riskForGrade(grade))}` : riskLabel(riskForGrade(grade)),
    badgeX + badgeW / 2,
    badgeY + 11,
    { align: 'center' },
  )
  y += 5

  setFont(doc, family, 'normal', 8)
  rgb(doc, THEME.muted)
  doc.text(
    clipText(
      doc,
      `${draft.identity.setName || 'Extension —'} · ${draft.identity.rarity || 'Rareté —'} · ${languageLabel(draft.identity.language)}`,
      contentW - 56,
    ),
    MARGIN,
    y,
  )
  y += 5

  // Intro compacte
  panel(doc, MARGIN, y, contentW, 14)
  setFont(doc, family, 'normal', 7.5)
  rgb(doc, THEME.text)
  const intro = buildIntro(
    draft.identity.name,
    grade,
    potentialGrade,
    frontMeasure,
    backMeasure,
    draft.corners,
    draft.edges,
    draft.surface,
  )
  const introLines = doc.splitTextToSize(intro, contentW - 6) as string[]
  doc.text(introLines.slice(0, 3), MARGIN + 3, y + 4.5)
  y += 17

  // ——— Photos + fiche ———
  const leftW = 78
  const rightX = MARGIN + leftW + 4
  const rightW = contentW - leftW - 4
  const midH = 58

  panel(doc, MARGIN, y, leftW, midH)
  panel(doc, rightX, y, rightW, midH)

  const [frontData, backData] = await Promise.all([
    loadImageDataUrl(draft.frontImage),
    loadImageDataUrl(draft.backImage),
  ])
  const imgW = 32
  const imgH = 45
  const imgY = y + 6
  if (frontData) {
    try {
      doc.addImage(frontData, 'JPEG', MARGIN + 5, imgY, imgW, imgH)
    } catch {
      /* ignore */
    }
  } else {
    setFont(doc, family, 'normal', 7)
    rgb(doc, THEME.muted)
    doc.text('Recto —', MARGIN + 10, imgY + 22)
  }
  if (backData) {
    try {
      doc.addImage(backData, 'JPEG', MARGIN + 10 + imgW, imgY, imgW, imgH)
    } catch {
      /* ignore */
    }
  } else {
    setFont(doc, family, 'normal', 7)
    rgb(doc, THEME.muted)
    doc.text('Verso —', MARGIN + 14 + imgW, imgY + 22)
  }
  setFont(doc, family, 'normal', 6)
  rgb(doc, THEME.muted)
  doc.text('Recto', MARGIN + 5 + imgW / 2, y + midH - 3, { align: 'center' })
  doc.text('Verso', MARGIN + 10 + imgW + imgW / 2, y + midH - 3, { align: 'center' })

  // Fiche ID
  const idRows: Array<[string, string]> = [
    ['Nom', draft.identity.name || '—'],
    ['N°', draft.identity.number || '—'],
    ['Série', draft.identity.setName || '—'],
    ['Rareté', draft.identity.rarity || '—'],
    ['Langue', languageLabel(draft.identity.language)],
    ['Centrage R', frontMeasure.label],
    ['Centrage V', backMeasure.label],
    ['État', `${gradeBand(grade)} · ${riskLabel(riskForGrade(grade))}`],
  ]
  let iy = y + 5
  for (const [label, value] of idRows) {
    setFont(doc, family, 'bold', 6.5)
    rgb(doc, THEME.gold)
    doc.text(label, rightX + 3, iy)
    setFont(doc, family, 'normal', 7)
    rgb(doc, THEME.text)
    doc.text(clipText(doc, value, rightW - 28), rightX + 24, iy)
    iy += 5.8
  }
  y += midH + 4

  // ——— 4 critères ———
  setFont(doc, family, 'bold', 9)
  rgb(doc, THEME.gold)
  doc.text('ANALYSE PSA — 4 CRITÈRES', MARGIN, y)
  y += 3

  const criteria: Array<{ title: string; grade: number; obs: string }> = [
    {
      title: 'Centrage',
      grade: Math.min(
        draft.centeringFront,
        draft.centeringBack,
        frontMeasure.suggestedGrade,
        backMeasure.suggestedGrade,
      ),
      obs: shortObs('centering', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Coins',
      grade: draft.corners.grade,
      obs: shortObs('corners', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Bords',
      grade: draft.edges.grade,
      obs: shortObs('edges', draft, frontMeasure, backMeasure),
    },
    {
      title: 'Surface',
      grade: draft.surface.grade,
      obs: shortObs('surface', draft, frontMeasure, backMeasure),
    },
  ]

  const gap = 2.5
  const cardW = (contentW - gap * 3) / 4
  const cardH = 28
  criteria.forEach((c, i) => {
    const x = MARGIN + i * (cardW + gap)
    panel(doc, x, y, cardW, cardH, true)
    setFont(doc, family, 'bold', 7)
    rgb(doc, THEME.muted)
    doc.text(c.title.toUpperCase(), x + 2.5, y + 5)
    setFont(doc, family, 'bold', 12)
    rgb(doc, THEME.mint)
    doc.text(`${formatGrade(c.grade)}`, x + 2.5, y + 12)
    setFont(doc, family, 'normal', 6.5)
    rgb(doc, THEME.text)
    const lines = doc.splitTextToSize(c.obs, cardW - 5) as string[]
    doc.text(lines.slice(0, 3), x + 2.5, y + 17)
  })
  y += cardH + 5

  // ——— Valorisation ———
  setFont(doc, family, 'bold', 9)
  rgb(doc, THEME.gold)
  doc.text('VALORISATION & ENVOI', MARGIN, y)
  y += 3

  const valH = 32
  panel(doc, MARGIN, y, contentW, valH)

  const headers = ['Scénario', 'Note', 'Valeur', 'Frais / net']
  const colW = [55, 40, 48, 47]
  let hx = MARGIN + 3
  setFont(doc, family, 'bold', 6.5)
  rgb(doc, THEME.muted)
  headers.forEach((h, i) => {
    doc.text(h, hx, y + 5)
    hx += colW[i]!
  })
  stroke(doc, [55, 68, 86], 0.2)
  doc.line(MARGIN + 2, y + 7, PAGE_W - MARGIN - 2, y + 7)

  const rows: Array<[string, string, string, string]> = [
    [
      'Raw (non gradée)',
      gradeBand(Math.min(grade, 9)),
      moneyRange(draft.market.rawEur),
      '—',
    ],
    [
      'PSA central',
      `PSA ${formatGrade(grade)}`,
      moneyRange(profit.resaleAtGrade),
      money(profit.netAtGrade),
    ],
    [
      'PSA optimiste',
      potentialGrade ? `PSA ${formatGrade(potentialGrade)}` : `PSA ${formatGrade(grade)}`,
      moneyRange(
        potentialGrade && potentialGrade >= 10 ? draft.market.psa10Eur : profit.resaleAtGrade,
      ),
      money(
        potentialGrade && potentialGrade >= 10 && draft.market.psa10Eur != null
          ? draft.market.psa10Eur - profit.totalCost
          : profit.netAtGrade,
      ),
    ],
  ]

  let ry = y + 12
  rows.forEach((cells) => {
    let cx = MARGIN + 3
    cells.forEach((cell, i) => {
      setFont(doc, family, i === 0 ? 'bold' : 'normal', 7)
      rgb(doc, i === 0 ? THEME.text : THEME.muted)
      if (i === 3 && cell !== '—' && !cell.startsWith('—')) {
        const n = profit.netAtGrade
        rgb(doc, n != null && n > 0 ? THEME.mint : n != null && n < 0 ? THEME.red : THEME.muted)
      }
      doc.text(clipText(doc, cell, colW[i]! - 2), cx, ry)
      cx += colW[i]!
    })
    ry += 6
  })
  y += valH + 4

  // Recommandation + protocole
  const bottomH = 36
  panel(doc, MARGIN, y, contentW, bottomH)
  setFont(doc, family, 'bold', 7.5)
  rgb(doc, THEME.gold)
  doc.text('RECOMMANDATION', MARGIN + 3, y + 5)
  setFont(doc, family, 'normal', 7.5)
  rgb(doc, THEME.text)
  const recoLines = doc.splitTextToSize(profit.recommendation, contentW - 6) as string[]
  doc.text(recoLines.slice(0, 2), MARGIN + 3, y + 10)

  setFont(doc, family, 'normal', 6.5)
  rgb(doc, THEME.muted)
  doc.text(
    clipText(
      doc,
      `Service ${tierLabel} · Gradation ${money(draft.fees.gradingFee)} · Envoi ${money(draft.fees.shippingFee)} · Coût total ${money(profit.totalCost)} · Penny sleeve + Card Saver avant envoi · Contrôle LED rasante obligatoire`,
      contentW - 6,
    ),
    MARGIN + 3,
    y + 22,
  )
  doc.text(
    'Estimation personnelle POKEDOC — pas un avis officiel PSA / PCA / CGC.',
    MARGIN + 3,
    y + 28,
  )

  // Pied
  setFont(doc, family, 'normal', 6.5)
  rgb(doc, THEME.muted)
  doc.text('POKEDOC', MARGIN, PAGE_H - 6)
  doc.text('1 / 1', PAGE_W - MARGIN, PAGE_H - 6, { align: 'right' })

  const file = `pregrade-${safeName(draft.identity.name) || 'carte'}-${safeName(draft.identity.number) || 'x'}.pdf`
  doc.save(file)
}
