import { closestGrade, findCompany, gradeDisplay, gradesFor, GRADING_COMPANIES } from './graded'
import { useEffect, useState } from 'react'
import type { FrCatalogEntry } from './frPrices'
import { LOOSE_CONDITIONS } from './advicePrice'

/**
 * Inventaire : achats (lots ou cartes seules) avec prix, port et frais de plateforme,
 * répartis carte par carte, puis comparés à la cote du jour.
 * Tout reste dans le navigateur (et dans la synchro cloud si elle est activée).
 */

export type Variant = 'normal' | 'reverse'

/** Carte du catalogue français reliée à une ligne d'achat. */
export interface InvCardRef {
  /** Série TCGdex (ex. sv03.5). */
  set: string
  num: string
  variant: Variant
  name?: string
  setName?: string
  image?: string | null
}

export interface InvSale {
  date: string
  /** Prix de vente total de la ligne. */
  price: number
  /** Frais de vente (port non remboursé, commission…). */
  fees: number
}

export interface InvItem {
  id: string
  /** Texte libre (repris de la description quand la carte n'est pas reliée). */
  label: string
  qty: number
  ref?: InvCardRef | null
  /** État Cardmarket (nm, ex, gd…) : « nm » par défaut. La cote du jour est ajustée. */
  condition?: string
  /** Note de gradation (ex. « PSA 10 ») : pas de cote automatique. */
  grade?: string
  /** Cote unitaire saisie à la main : prioritaire sur la cote du site. */
  manualValue?: number | null
  /** Cote unitaire au moment de l'achat (relevée à la saisie). */
  valueAtPurchase?: number | null
  /** Part du coût total imposée pour la ligne (sinon répartie au prorata). */
  costOverride?: number | null
  sold?: InvSale | null
}

/** Nature de l'achat : détermine le nom affiché. */
export type PurchaseKind = 'carte' | 'lot' | 'bundle' | 'etb' | 'display' | 'coffret' | 'booster' | 'autre'

export const PURCHASE_KINDS: Array<{ id: PurchaseKind; label: string; short: string }> = [
  { id: 'carte', label: 'Carte à l’unité', short: 'Carte' },
  { id: 'lot', label: 'Lot de cartes', short: 'Lot' },
  { id: 'bundle', label: 'Bundle', short: 'Bundle' },
  { id: 'etb', label: 'ETB (Coffret Dresseur d’Élite)', short: 'ETB' },
  { id: 'display', label: 'Display', short: 'Display' },
  { id: 'coffret', label: 'Coffret', short: 'Coffret' },
  { id: 'booster', label: 'Booster(s)', short: 'Booster' },
  { id: 'autre', label: 'Autre', short: 'Achat' },
]

/** Type reconnu dans un texte (colonne « Type » ou description). */
export function guessKind(type: string, description = '', qty = 1): PurchaseKind {
  const t = `${type} ${description}`.toLowerCase()
  if (/\betb\b|dresseur d.?[eé]lite|elite trainer/.test(t)) return 'etb'
  if (/\bbundle\b/.test(t)) return 'bundle'
  if (/\bdisplay\b/.test(t)) return 'display'
  if (/\bcoffret\b|\bupc\b|\bcollection box\b/.test(t)) return 'coffret'
  if (/\bboosters?\b/.test(t)) return 'booster'
  if (/\blot\b/.test(type.toLowerCase())) return 'lot'
  if (/seul|unit|single/.test(type.toLowerCase())) return 'carte'
  return qty > 1 ? 'lot' : 'carte'
}

export interface InvPurchase {
  id: string
  kind?: PurchaseKind
  /** Nom choisi par l'utilisateur ; sinon il est déduit du type et des cartes. */
  title?: string
  /** YYYY-MM-DD */
  date: string
  /** Étiquette libre : 151, XY, Autre… */
  series: string
  platform: string
  seller: string
  price: number
  shipping: number
  /** Frais de plateforme (protection acheteur, transaction sécurisée…). */
  fees: number
  received?: boolean
  link?: string
  notes?: string
  items: InvItem[]
}

export interface InventoryData {
  version: 1
  purchases: InvPurchase[]
  /** Achats supprimés : pour qu'un autre appareil ne les fasse pas revenir à la synchro. */
  deleted?: string[]
}

/** Part de la cote qu'on touche en vendant vite entre particuliers. */
export const RESALE_RATIO = 0.85

export const PLATFORMS = ['Vinted', 'Leboncoin', 'Cardmarket', 'eBay', 'Amazon', 'Boutique', 'Autre']

export const INVENTORY_KEY = 'bubbledex-inventory-v1'
const EVENT = 'bubbledex-inventory-change'

export function uid(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4)
}

const num = (v: unknown, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

function cleanItem(raw: Partial<InvItem>): InvItem {
  return {
    id: raw.id || uid(),
    label: String(raw.label ?? ''),
    qty: Math.max(1, Math.round(num(raw.qty, 1))),
    ref: raw.ref && raw.ref.set && raw.ref.num ? { ...raw.ref } : null,
    condition: raw.condition && raw.condition !== 'nm' ? raw.condition : undefined,
    grade: raw.grade || undefined,
    manualValue: raw.manualValue != null && raw.manualValue > 0 ? raw.manualValue : null,
    valueAtPurchase:
      raw.valueAtPurchase != null && raw.valueAtPurchase > 0 ? raw.valueAtPurchase : null,
    costOverride: raw.costOverride != null && raw.costOverride >= 0 ? raw.costOverride : null,
    sold: raw.sold ? { date: raw.sold.date ?? '', price: num(raw.sold.price), fees: num(raw.sold.fees) } : null,
  }
}

export function cleanPurchase(raw: Partial<InvPurchase>): InvPurchase {
  return {
    id: String(raw.id ?? '').trim() || nextId([]),
    date: raw.date ?? new Date().toISOString().slice(0, 10),
    kind: raw.kind,
    title: raw.title?.trim() || undefined,
    series: raw.series ?? '',
    platform: raw.platform ?? '',
    seller: raw.seller ?? '',
    price: num(raw.price),
    shipping: num(raw.shipping),
    fees: num(raw.fees),
    received: raw.received ?? true,
    link: raw.link || undefined,
    notes: raw.notes || undefined,
    items: (raw.items ?? []).map(cleanItem),
  }
}

export function readInventory(): InventoryData {
  try {
    const raw = JSON.parse(localStorage.getItem(INVENTORY_KEY) ?? 'null') as InventoryData | null
    if (raw && Array.isArray(raw.purchases)) {
      return {
        version: 1,
        purchases: raw.purchases.map(cleanPurchase),
        deleted: Array.isArray(raw.deleted) ? raw.deleted.map(String) : [],
      }
    }
  } catch {
    /* ignore */
  }
  return { version: 1, purchases: [] }
}

export function writeInventory(data: InventoryData) {
  try {
    localStorage.setItem(INVENTORY_KEY, JSON.stringify(data))
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function useInventory(): [InventoryData, (next: InventoryData) => void] {
  const [data, setData] = useState<InventoryData>(readInventory)
  useEffect(() => {
    const update = () => setData(readInventory())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return [data, writeInventory]
}

/** Prochain identifiant libre : A001, A002… */
export function nextId(purchases: InvPurchase[]): string {
  let max = 0
  for (const p of purchases) {
    const m = /^A(\d+)$/i.exec(p.id)
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `A${String(max + 1).padStart(3, '0')}`
}

export function purchaseTotal(p: InvPurchase): number {
  return p.price + p.shipping + p.fees
}

/** Cote unitaire du jour : cote manuelle, sinon celle du site (null pour une carte gradée). */
export type ValueOf = (item: InvItem) => number | null

/** Part de la cote Near Mint selon l'état (Cardmarket). */
export function conditionRatio(condition: string | undefined): number {
  return LOOSE_CONDITIONS.find((c) => c.id === (condition || 'nm'))?.ratio ?? 1
}

export function conditionAbbr(condition: string | undefined): string {
  return LOOSE_CONDITIONS.find((c) => c.id === (condition || 'nm'))?.abbr ?? 'NM'
}

export const CONDITIONS = LOOSE_CONDITIONS.map((c) => ({ id: c.id, abbr: c.abbr, label: c.label }))

/** « PSA 10 », « pca 9,5 », « BGS 10 Black Label », « CGC Pristine 10 » → société et code de note ; null si illisible. */
export function parseGrade(grade: string | undefined): { company: string; note: string } | null {
  const text = (grade ?? '').trim()
  if (!text) return null
  const names = GRADING_COMPANIES.flatMap((c) => [c.id, c.short, c.label, ...(c.aliases ?? [])])
    .sort((x, y) => y.length - x.length)
    .map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&').replace(/\s+/g, '\\s*'))
  const m = text.match(new RegExp(`^(${names.join('|')})\\s*(.*)$`, 'i'))
  const company = m ? findCompany(m[1]) : undefined
  if (!m || !company) return null
  const rest = m[2].toLowerCase()
  const num = rest.match(/(10\s*\+|\d{1,2}(?:[.,]5)?)(?!\d)/)
  if (!num) return null
  let note = num[1].replace(/\s+/g, '').replace(',', '.')
  if (note === '10') {
    if (/black/.test(rest)) note = '10B'
    else if (/pristine|gold|parfait/.test(rest)) note = '10P'
    else if (/perfect/.test(rest)) note = '10PF'
  }
  if (Number.parseFloat(note) > 10) return null
  return { company: company.id, note: gradesFor(company.id).includes(note) ? note : closestGrade(company.id, note) }
}

/** Texte stocké : « BGS 10 Black Label », « PCA 10+ », « CGC 9,5 ». */
export function gradeText(company: string, note: string): string {
  const short = GRADING_COMPANIES.find((c) => c.id === company)?.short ?? company
  return `${short} ${gradeDisplay(note, company)}`
}

export function unitValue(item: InvItem, siteValue: ValueOf): number | null {
  if (item.manualValue != null && item.manualValue > 0) return item.manualValue
  // Carte gradée : siteValue donne directement la cote de la note.
  if (item.grade) return siteValue(item)
  const nm = siteValue(item)
  return nm == null ? null : nm * conditionRatio(item.condition)
}

/** Cote à l'achat ajustée à l'état (la cote relevée est celle du Near Mint). */
function valueAtPurchaseOf(item: InvItem): number | null {
  if (item.valueAtPurchase == null || item.grade) return null
  return item.valueAtPurchase * conditionRatio(item.condition)
}

/**
 * Répartit le coût total d'un achat entre ses lignes.
 * Les parts imposées sont gardées ; le reste suit la cote (à l'achat, sinon du jour) × quantité.
 * Sans aucune cote connue, la répartition se fait au nombre de cartes.
 */
export function allocateCosts(p: InvPurchase, value: (item: InvItem) => number | null): number[] {
  const total = purchaseTotal(p)
  const fixed = p.items.map((it) => (it.costOverride != null ? it.costOverride : null))
  const fixedSum = fixed.reduce<number>((s, v) => s + (v ?? 0), 0)
  const rest = Math.max(0, total - fixedSum)
  const free = p.items.map((_, i) => (fixed[i] == null ? i : -1)).filter((i) => i >= 0)
  if (!free.length) return fixed.map((v) => v ?? 0)
  const weights = free.map((i) => {
    const it = p.items[i]
    const v = valueAtPurchaseOf(it) ?? value(it)
    return v != null && v > 0 ? v * it.qty : 0
  })
  const known = weights.filter((w) => w > 0).length
  const out = fixed.map((v) => v ?? 0)
  if (known === free.length) {
    const sum = weights.reduce((s, w) => s + w, 0)
    free.forEach((i, k) => (out[i] = (rest * weights[k]) / sum))
  } else if (known === 0) {
    const qty = free.reduce((s, i) => s + p.items[i].qty, 0)
    free.forEach((i) => (out[i] = (rest * p.items[i].qty) / qty))
  } else {
    // Cotes partielles : les lignes sans cote reçoivent la cote moyenne connue par carte.
    const knownQty = free.reduce((s, i, k) => s + (weights[k] > 0 ? p.items[i].qty : 0), 0)
    const knownSum = weights.reduce((s, w) => s + w, 0)
    const avg = knownSum / knownQty
    const w2 = free.map((i, k) => (weights[k] > 0 ? weights[k] : avg * p.items[i].qty))
    const sum = w2.reduce((s, w) => s + w, 0)
    free.forEach((i, k) => (out[i] = (rest * w2[k]) / sum))
  }
  return out
}

export interface ItemRow {
  purchase: InvPurchase
  item: InvItem
  /** Coût de revient de la ligne (prix + port + frais répartis). */
  cost: number
  unitCost: number
  /** Cote unitaire du jour, ou null. */
  unit: number | null
  /** Valeur de la ligne à la cote du jour (null si inconnue ou vendue). */
  value: number | null
  gain: number | null
  pct: number | null
  /** Écart entre le prix payé et la cote au moment de l'achat (+ = payé sous la cote). */
  dealGain: number | null
  /** Gain réalisé si la ligne est vendue. */
  realized: number | null
}

export function buildRows(purchases: InvPurchase[], siteValue: ValueOf): ItemRow[] {
  const rows: ItemRow[] = []
  for (const p of purchases) {
    const value = (it: InvItem) => unitValue(it, siteValue)
    const costs = allocateCosts(p, value)
    p.items.forEach((item, i) => {
      const cost = costs[i]
      const unit = value(item)
      const sold = item.sold
      const lineValue = !sold && unit != null ? unit * item.qty : null
      const gain = lineValue != null ? lineValue - cost : null
      rows.push({
        purchase: p,
        item,
        cost,
        unitCost: cost / item.qty,
        unit,
        value: lineValue,
        gain,
        pct: gain != null && cost > 0 ? (gain / cost) * 100 : null,
        dealGain: (() => {
          const v = valueAtPurchaseOf(item)
          return v != null ? v * item.qty - cost : null
        })(),
        realized: sold ? sold.price - sold.fees - cost : null,
      })
    })
  }
  return rows
}

export interface InventorySummary {
  invested: number
  /** Coût des cartes encore en main. */
  heldCost: number
  /** Coût des cartes en main dont la cote est connue. */
  valuedCost: number
  value: number
  resale: number
  gain: number
  pct: number | null
  realized: number
  soldCount: number
  unvalued: number
  cards: number
}

export function summarize(rows: ItemRow[]): InventorySummary {
  const s: InventorySummary = {
    invested: 0,
    heldCost: 0,
    valuedCost: 0,
    value: 0,
    resale: 0,
    gain: 0,
    pct: null,
    realized: 0,
    soldCount: 0,
    unvalued: 0,
    cards: 0,
  }
  for (const r of rows) {
    s.invested += r.cost
    if (r.item.sold) {
      s.realized += r.realized ?? 0
      s.soldCount += r.item.qty
      continue
    }
    s.cards += r.item.qty
    s.heldCost += r.cost
    if (r.value != null) {
      s.valuedCost += r.cost
      s.value += r.value
    } else {
      s.unvalued += r.item.qty
    }
  }
  s.gain = s.value - s.valuedCost
  s.resale = s.value * RESALE_RATIO
  s.pct = s.valuedCost > 0 ? (s.gain / s.valuedCost) * 100 : null
  return s
}

// ---------- Import du tableau (copier-coller Google Sheets ou CSV) ----------

/** Nombre au format français : « 1 234,56 € » → 1234.56. */
export function parseEuro(raw: string | undefined): number {
  if (!raw) return 0
  const s = raw.replace(/\s|\u00a0|€/g, '').replace(/\.(?=\d{3}(\D|$))/g, '')
  const n = Number.parseFloat(s.replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

/** « 27/12/2026 » → « 2026-12-27 ». */
export function parseDate(raw: string | undefined): string {
  const s = (raw ?? '').trim()
  const fr = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/.exec(s)
  if (fr) {
    const y = fr[3].length === 2 ? `20${fr[3]}` : fr[3]
    return `${y}-${fr[2].padStart(2, '0')}-${fr[1].padStart(2, '0')}`
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10)
  return new Date().toISOString().slice(0, 10)
}

/** Découpe un texte CSV ou TSV (guillemets gérés). */
export function parseTable(text: string): string[][] {
  const firstLine = text.split(/\r?\n/, 1)[0] ?? ''
  const sep = firstLine.includes('\t') ? '\t' : firstLine.split(';').length > firstLine.split(',').length ? ';' : ','
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        cell += '"'
        i++
      } else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"' && cell === '') quoted = true
    else if (c === sep) {
      row.push(cell)
      cell = ''
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell)
      if (row.some((v) => v.trim() !== '')) rows.push(row)
      row = []
      cell = ''
    } else cell += c
  }
  row.push(cell)
  if (row.some((v) => v.trim() !== '')) rows.push(row)
  return rows
}

const norm = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()

/** Colonnes reconnues, par mots-clés de l'en-tête. */
const COLUMNS: Record<string, (h: string) => boolean> = {
  id: (h) => h.startsWith('id'),
  type: (h) => h === 'type',
  date: (h) => h === 'date',
  series: (h) => h.startsWith('serie'),
  description: (h) => h.startsWith('description'),
  platform: (h) => h.startsWith('vendeur') || h.startsWith('site') || h.startsWith('plateforme'),
  price: (h) => h.startsWith('prix'),
  shipping: (h) => h.includes('livraison') || h === 'port' || h.includes('fdp'),
  fees: (h) => h.startsWith('autres frais') || h === 'frais',
  qty: (h) => h.startsWith('nb') || h.includes('quantite'),
  notes: (h) => h.startsWith('notes'),
  link: (h) => h.startsWith('lien'),
}

/** Une carte détectée dans une description : « Carapuce 170/165 », « Dracaufeu #199 ». */
function splitDescription(desc: string): Array<{ label: string; num: string | null }> {
  const parts = desc
    .split(/\s+\/\s+|\s*\+\s*|\s*;\s*/)
    .map((s) => s.trim())
    .filter(Boolean)
  return parts.map((label) => {
    const m = /#\s*(?:[a-z]+\s*)?(\d{1,3})\b|\b(\d{1,3})\s*\/\s*\d{2,3}\b/i.exec(label)
    return { label, num: m ? (m[1] ?? m[2]) : null }
  })
}

/** Séries du tableau reliées automatiquement à une série du catalogue. */
const SERIES_TO_SET: Record<string, string> = { '151': 'sv03.5' }

export interface ImportResult {
  purchases: InvPurchase[]
  skipped: number
}

/** Lit le tableau d'achats : une ligne = un achat ; les cartes repérées sont détaillées. */
export function importTable(text: string): ImportResult {
  const table = parseTable(text)
  if (!table.length) return { purchases: [], skipped: 0 }
  const header = table[0].map(norm)
  const col: Partial<Record<keyof typeof COLUMNS, number>> = {}
  for (const [key, test] of Object.entries(COLUMNS)) {
    const i = header.findIndex((h) => h && test(h))
    if (i >= 0) col[key as keyof typeof COLUMNS] = i
  }
  const hasHeader = col.description != null || col.price != null
  // Dernière colonne « TRUE/FALSE » sans en-tête : la case « reçu » de Google Sheets.
  const body = hasHeader ? table.slice(1) : table
  const purchases: InvPurchase[] = []
  let skipped = 0
  for (const r of body) {
    const get = (k: keyof typeof COLUMNS) => (col[k] != null ? (r[col[k]!] ?? '').trim() : '')
    const description = get('description')
    const price = parseEuro(get('price'))
    if (!description && !price) {
      skipped++
      continue
    }
    const qty = Math.max(1, Math.round(parseEuro(get('qty')) || 1))
    const series = get('series')
    const set = SERIES_TO_SET[series.trim()]
    const parts = splitDescription(description)
    let items: InvItem[]
    const detailed = set && parts.length > 1 && parts.length === qty && parts.every((p) => p.num)
    // Carte seule sans « # » : un numéro en fin de description (« Tortank-ex 200 »).
    if (set && parts.length === 1 && qty === 1 && !parts[0].num) {
      const tail = /\b(\d{1,3})\s*$/.exec(parts[0].label)
      if (tail) parts[0].num = tail[1]
    }
    const single = set && parts.length === 1 && qty === 1 && parts[0].num
    if (detailed || single) {
      items = parts.map((part) => ({
        id: uid(),
        label: part.label,
        qty: 1,
        ref: { set: set!, num: part.num!, variant: /reverse/i.test(part.label) ? 'reverse' : 'normal' },
      }))
    } else {
      items = [{ id: uid(), label: description || 'Achat', qty }]
    }
    const flag = r.find((v) => /^(true|false|vrai|faux)$/i.test(v.trim()))
    purchases.push(
      cleanPurchase({
        kind: guessKind(get('type'), description, qty),
        id: get('id') || undefined,
        date: parseDate(get('date')),
        series,
        platform: get('platform'),
        seller: get('notes'),
        price,
        shipping: parseEuro(get('shipping')),
        fees: parseEuro(get('fees')),
        link: get('link') || undefined,
        received: flag ? /^(true|vrai)$/i.test(flag.trim()) : true,
        items,
      }),
    )
  }
  return { purchases, skipped }
}

/** Fusionne des achats importés : un achat au même identifiant est remplacé. */
export function mergePurchases(current: InvPurchase[], incoming: InvPurchase[]): InvPurchase[] {
  const byId = new Map(current.map((p) => [p.id, p]))
  for (const p of incoming) byId.set(p.id, p)
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id, 'fr', { numeric: true }))
}

/** Export CSV (séparateur « ; », lisible par Excel et Google Sheets en français). */
export function exportCsv(rows: ItemRow[]): string {
  const head = [
    'ID achat',
    'Date',
    'Série',
    'Plateforme',
    'Vendeur',
    'Carte',
    'État',
    'Quantité',
    'Coût de revient',
    'Cote du jour',
    'Valeur',
    'Plus-value',
    'Vendue le',
    'Prix de vente',
  ]
  const f = (n: number | null | undefined) => (n == null ? '' : n.toFixed(2).replace('.', ','))
  const q = (s: string) => (/[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s)
  const lines = rows.map((r) =>
    [
      r.purchase.id,
      r.purchase.date,
      r.purchase.series,
      r.purchase.platform,
      r.purchase.seller,
      itemTitle(r.item),
      r.item.grade || conditionAbbr(r.item.condition),
      String(r.item.qty),
      f(r.cost),
      f(r.unit),
      f(r.value),
      f(r.gain),
      r.item.sold?.date ?? '',
      f(r.item.sold?.price),
    ]
      .map((v) => q(String(v)))
      .join(';'),
  )
  return [head.join(';'), ...lines].join('\n')
}

export function itemTitle(item: InvItem): string {
  const state = item.grade
    ? ` · ${item.grade}`
    : item.condition && item.condition !== 'nm'
      ? ` · ${conditionAbbr(item.condition)}`
      : ''
  if (item.ref?.name) {
    const rev = item.ref.variant === 'reverse' ? ' reverse' : ''
    return `${item.ref.name} ${item.ref.num}${rev}${state}`
  }
  return `${item.label}${state}`
}

/** Fusion pour la synchro : union des achats, la version locale gagne, les suppressions restent. */
export function mergeInventory(remote: unknown, local: unknown): InventoryData {
  const data = (v: unknown) =>
    v && typeof v === 'object' && Array.isArray((v as InventoryData).purchases)
      ? (v as InventoryData)
      : { version: 1 as const, purchases: [], deleted: [] }
  const r = data(remote)
  const l = data(local)
  const deleted = [...new Set([...(r.deleted ?? []), ...(l.deleted ?? [])])]
  const gone = new Set(deleted)
  const purchases = mergePurchases(
    r.purchases.map(cleanPurchase),
    l.purchases.map(cleanPurchase),
  ).filter((p) => !gone.has(p.id))
  return { version: 1, purchases, deleted }
}

/** Enregistre des achats : un numéro réutilisé n'est plus considéré comme supprimé. */
export function withPurchases(data: InventoryData, purchases: InvPurchase[]): InventoryData {
  const ids = new Set(purchases.map((p) => p.id))
  return { version: 1, purchases, deleted: (data.deleted ?? []).filter((id) => !ids.has(id)) }
}

export function withoutPurchase(data: InventoryData, id: string): InventoryData {
  return {
    version: 1,
    purchases: data.purchases.filter((p) => p.id !== id),
    deleted: [...new Set([...(data.deleted ?? []), id])],
  }
}

const plainText = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')

/** « 044 » = « 44 », « SV06 » = « SV6 ». */
export const cardNumKey = (n: string) => n.trim().toLowerCase().replace(/^([a-z]*)0+(?=\d)/, '$1')

/** Recherche dans le catalogue : mots du nom ou de la série + numéro éventuel. */
export function searchCatalog(catalog: FrCatalogEntry[], query: string, limit = 12): FrCatalogEntry[] {
  // « #341 », « 341/190 », « Mimikyu #341 PSA10 » : le # et le total sont ignorés, la note aussi.
  const q = plainText(query)
    .replace(/#/g, ' ')
    .replace(/\b(\d{1,3})\/\d{1,3}\b/g, '$1')
    .replace(/\b(psa|pca|ccc|cgc|bgs|ca)\s*\d{1,2}(?:[.,]5)?\+?/g, ' ')
    .trim()
  if (q.length < 2 && !/^\d$/.test(q)) return []
  const tokens = q.split(/\s+/).filter(Boolean)
  // Numéro simple (« 144 ») ou de promo / galerie (« SWSH144 », « TG05 », « SV085 »).
  const isNum = (t: string) => /^\d+$/.test(t) || /^[a-z]{1,5}\d{1,3}[a-z]?$/.test(t)
  const nums = tokens.filter(isNum).map(cardNumKey)
  const words = tokens.filter((t) => !isNum(t))
  // Niveaux, du plus sûr au plus large : on garde le premier qui donne quelque chose.
  // 0 : numéro + tous les mots · 1 : numéro + au moins un mot (« GOLD STAR » en trop)
  // 2 : tous les mots, numéro ignoré (« Hypotrempe #64 », 64 = total de la série)
  // 3 : titre libre (« Amphinobi GX Shinny PSA 9 ») : le nom doit y être, les autres mots
  //     départagent ; les cartes qui en reprennent le plus passent devant.
  const tiers: FrCatalogEntry[][] = [[], [], [], []]
  const score = new Map<FrCatalogEntry, number>()
  const nameWords = words.filter((w) => w.length >= 3)
  for (const c of catalog) {
    const numOk = !nums.length || nums.includes(cardNumKey(c.num))
    let hits = 0
    let nameHit = false
    let exact = false
    if (words.length) {
      const name = plainText(`${c.name} ${c.alias ?? ''}`)
      const nameTokens = name.split(/[^a-z0-9]+/).filter(Boolean)
      const hay = `${name} ${plainText(c.setName)} ${c.num.toLowerCase()}`
      const hayTokens = hay.split(/[^a-z0-9]+/).filter(Boolean)
      for (const w of words) {
        const inName = name.includes(w) || (w.length >= 5 && nameTokens.some((t) => close(w, t)))
        if (inName || hay.includes(w) || synonymHit(w, c) || (w.length >= 5 && hayTokens.some((t) => close(w, t))))
          hits += 1
        if (w.length >= 3 && inName) nameHit = true
      }
      // Nom tapé tel quel (« Mimiqui », « Mimikyu ») : passe devant « Mimiqui-GX ».
      const sameAs = (tokens: string[]) =>
        tokens.length === words.length && words.every((w, i) => w === tokens[i] || close(w, tokens[i]))
      exact =
        sameAs(plainText(c.name).split(/[^a-z0-9]+/).filter(Boolean)) ||
        sameAs(plainText(c.alias ?? '').split(/[^a-z0-9]+/).filter(Boolean))
    }
    const all = hits === words.length
    score.set(c, hits * 10 + (exact ? 5 : 0))
    if (numOk && all) tiers[0].push(c)
    else if (nums.length && numOk && hits > 0) tiers[1].push(c)
    else if (nums.length && words.length && all) tiers[2].push(c)
    else if (nameHit && nameWords.length > 1) tiers[3].push(c)
  }
  const at = tiers.findIndex((t) => t.length)
  const out = at < 0 ? [] : tiers[at]
  return out
    .sort((a, b) => (score.get(b) ?? 0) - (score.get(a) ?? 0) || (b.eur ?? 0) - (a.eur ?? 0))
    .slice(0, limit)
}

/** Faute de frappe : une lettre de différence (deux pour les mots longs). « Shinny » ≈ « shiny ». */
function close(a: string, b: string): boolean {
  if (a === b) return true
  const max = a.length >= 8 ? 2 : 1
  // Première lettre identique : les fautes y sont rares, et ça garde la recherche rapide.
  if (a[0] !== b[0] || Math.abs(a.length - b.length) > max || b.length < 4) return false
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    let best = i
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
      best = Math.min(best, cur[j])
    }
    if (best > max) return false
    prev = cur
  }
  return prev[b.length] <= max
}

/** Mots d'annonce qui désignent une version : « shiny » (et ses fautes), « gold », « full art »… */
function synonymHit(word: string, c: FrCatalogEntry): boolean {
  const set = plainText(c.setName)
  const num = c.num.toLowerCase()
  if (/^(shiny|shinny|shiney|chromatique|brillant|chroma)$/.test(word))
    return /^sv\d/.test(num) || /occult|hidden|vault|shiny|eclat|brillant|shining|chromatique|destin/.test(set)
  if (/^(gold|or|doree|dore)$/.test(word)) return /gold|★|star/.test(plainText(c.name)) || /^(sv|tg)\d/.test(num)
  return false
}

export interface ListedCard {
  num: string
  variant: Variant
  qty: number
}

/**
 * Lit une liste de numéros collée telle quelle :
 * « 2, 5, 8 », « 1-30 », « 25x2 », « 170/165 », une carte par ligne
 * (« 4 — Salamèche (reverse) »), ou des blocs titrés (« Bloc Reverses : … »).
 */
export function parseCardList(text: string, defaultVariant: Variant = 'normal'): ListedCard[] {
  const out = new Map<string, ListedCard>()
  const add = (num: string, variant: Variant, qty = 1) => {
    const n = cardNumKey(num)
    if (!n) return
    const k = `${n}|${variant}`
    const prev = out.get(k)
    out.set(k, { num: n, variant, qty: (prev?.qty ?? 0) + qty })
  }
  let current = defaultVariant
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const isRev = /\breverse|\brev\b|\bholo inversée/i.test(line)
    const isNormal = /\bnormale?s?\b|\bcommunes?\b|\bholo\b(?! inv)/i.test(line)
    // « 4 — Salamèche (reverse) » : un numéro en tête suivi d'un nom.
    const single = /^\s*#?\s*([a-z]{0,4}\d{1,3})\s*(?:\/\s*\d{2,3})?\s*[—–\-:.)]\s*\D/i.exec(line)
    if (single && !/^\d+\.\s/.test(line)) {
      add(single[1], isRev ? 'reverse' : isNormal ? 'normal' : current)
      continue
    }
    // Titre de bloc : « 1. Bloc Normales (63 cartes) », « Reverses : »
    const letters = line
      .replace(/\b(reverse|rev|x\d+|×\d+)\b/gi, '')
      .replace(/\b[a-z]{0,4}\d{1,3}\s*[rh]\b/gi, '')
      .replace(/[^a-zà-ÿ]/gi, '')
    const numbersAfterColon = /:\s*[\d#]/.test(line)
    if (letters.length > 2 && !numbersAfterColon) {
      if (isRev) current = 'reverse'
      else if (isNormal) current = 'normal'
      continue
    }
    const variant = isRev ? 'reverse' : numbersAfterColon && isNormal ? 'normal' : current
    const body = numbersAfterColon ? line.slice(line.indexOf(':') + 1) : line
    for (const tok of body.split(/[,;\s]+/)) {
      const t = tok.replace(/^#/, '').trim()
      if (!t) continue
      const range = /^(\d{1,3})\s*[-–à]\s*(\d{1,3})$/.exec(t)
      if (range) {
        const [a, b] = [Number(range[1]), Number(range[2])].sort((x, y) => x - y)
        if (b - a <= 400) for (let i = a; i <= b; i++) add(String(i), variant)
        continue
      }
      // « 15R » = reverse, « 15H » = holo (version normale d'une rare).
      const m = /^([a-z]{0,4}?\d{1,3})(?:\/\d{2,3})?([rh])?(?:[x×*](\d{1,3}))?$/i.exec(t)
      if (m) {
        const v: Variant = m[2] ? (/r/i.test(m[2]) ? 'reverse' : 'normal') : variant
        add(m[1], v, m[3] ? Number(m[3]) : 1)
      }
    }
  }
  return [...out.values()]
}

/** Famille de rareté pour le résumé d'un lot. */
export function rarityGroup(rarity: string | null | undefined): 'commune' | 'peu-commune' | 'holo' | null {
  if (!rarity) return null
  const r = rarity.toLowerCase()
  if (/peu commune|uncommon/.test(r)) return 'peu-commune'
  if (/^commune$|^common$/.test(r)) return 'commune'
  return 'holo'
}

/** Type de l'achat, deviné pour les achats importés avant l'ajout du champ. */
export function purchaseKind(p: InvPurchase): PurchaseKind {
  if (p.kind) return p.kind
  const count = p.items.reduce((n, it) => n + it.qty, 0)
  return guessKind('', `${p.title ?? ''} ${p.items.map((it) => it.label).join(' ')}`, count)
}

export function kindLabel(kind: PurchaseKind | undefined): string {
  return PURCHASE_KINDS.find((k) => k.id === kind)?.short ?? 'Achat'
}

/**
 * Nom affiché d'un achat : celui saisi, sinon selon le type
 * (« Bundle Règne Delta », « Lot de 63 cartes · Pokémon 151 », « Dracaufeu-ex 199 »).
 */
export function purchaseTitle(p: InvPurchase, cardTitle: (item: InvItem) => string): string {
  if (p.title) return p.title
  const kind = purchaseKind(p)
  const setNames = [...new Set(p.items.map((it) => it.ref?.setName).filter(Boolean))]
  const where = setNames.length === 1 ? setNames[0]! : p.series || ''
  const count = p.items.reduce((n, it) => n + it.qty, 0)
  if (kind === 'carte') {
    return p.items.map(cardTitle).join(' · ') || 'Carte'
  }
  if (kind === 'lot') {
    if (p.items.length <= 3 && p.items.every((it) => it.ref)) return p.items.map(cardTitle).join(' · ')
    return `Lot de ${count} carte${count > 1 ? 's' : ''}${where ? ` · ${where}` : ''}`
  }
  const base = kindLabel(kind)
  // Un bundle importé garde souvent sa description d'origine : on la reprend si elle nomme déjà la série.
  const label = p.items.length === 1 && !p.items[0].ref ? p.items[0].label : ''
  if (label && new RegExp(base, 'i').test(label)) return label
  return `${base}${where ? ` ${where}` : ''}`
}

/** Série d'un achat laissée vide : on reprend celle des cartes reliées (« A + B » si plusieurs). */
export function withSeries(p: InvPurchase, fromCards = false): InvPurchase {
  if (p.series?.trim() && !fromCards) return p
  const names = [...new Set(p.items.map((it) => it.ref?.setName?.trim()).filter((n): n is string => !!n))]
  const series = names.slice(0, 3).join(' + ')
  return names.length && series !== p.series ? { ...p, series } : p
}

/**
 * Frais de plateforme payés par l'acheteur, quand la règle est connue (null sinon).
 * Vinted : protection acheteurs 0,70 € + 5 % du prix (hors port).
 * Leboncoin (paiement sécurisé, livraison) : environ 0,70 € + 5 % aussi.
 * Cardmarket : aucun frais côté acheteur.
 */
export function platformFee(platform: string, price: number): { fee: number; rule: string } | null {
  if (!(price > 0)) return null
  // Arrondi au centime inférieur sur un demi-centime : 53,10 € → 0,70 + 2,655 = 3,35 €
  // (relevé sur une commande Leboncoin réelle).
  const round = (n: number) => Math.ceil(n * 100 - 0.5 - 1e-9) / 100
  switch (platform) {
    case 'Vinted':
      return { fee: round(0.7 + price * 0.05), rule: '0,70 € + 5 % du prix' }
    case 'Leboncoin':
      return { fee: round(0.7 + price * 0.05), rule: 'environ 0,70 € + 5 % du prix (paiement sécurisé)' }
    case 'Cardmarket':
      return { fee: 0, rule: 'pas de frais pour l’acheteur' }
    default:
      return null
  }
}

/** Une carte de « Mes cartes » (série TCGdex, numéro, version, quantité). */
export interface OwnedCard {
  set: string
  num: string
  variant: Variant
  qty: number
}

/**
 * Cartes possédées qui ne figurent dans aucun achat (hors l'achat `exceptId`) :
 * quantité possédée moins quantité déjà rangée dans un achat.
 */
export function unassignedCards(owned: OwnedCard[], purchases: InvPurchase[], exceptId?: string): OwnedCard[] {
  const key = (set: string, num: string, variant: string) => `${set}|${cardNumKey(num)}|${variant}`
  const used = new Map<string, number>()
  for (const p of purchases) {
    if (p.id === exceptId) continue
    for (const it of p.items) {
      if (!it.ref) continue
      const k = key(it.ref.set, it.ref.num, it.ref.variant)
      used.set(k, (used.get(k) ?? 0) + it.qty)
    }
  }
  const out: OwnedCard[] = []
  for (const c of owned) {
    const k = key(c.set, c.num, c.variant)
    const left = c.qty - (used.get(k) ?? 0)
    used.set(k, Math.max(0, (used.get(k) ?? 0) - c.qty))
    if (left > 0) out.push({ ...c, qty: left })
  }
  return out
}

/** Cartes sans version reverse (ex, full art, illustrations, gold…) : seules les communes,
 *  peu communes et rares en ont une. */
export function hasNoReverse(rarity: string | null | undefined): boolean {
  return !!rarity && /double|ultra|illustration|hyper|sp[eé]ciale|secr[eè]te|gold|ace|radieu|amazing|shiny|chromatique/i.test(rarity)
}
