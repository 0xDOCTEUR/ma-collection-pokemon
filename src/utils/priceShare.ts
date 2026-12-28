import { useEffect, useState } from 'react'
import { supabase } from './cloudSync'
import type { InvPurchase } from './inventory'

/**
 * Cote communautaire : partage anonyme des prix d'achat et de vente de l'inventaire.
 * Uniquement si l'utilisateur l'a accepté. Rien qui permette de le reconnaître :
 * ni compte, ni vendeur, ni lien d'annonce, ni note — seulement la carte, le prix,
 * la plateforme, l'état et le mois.
 */

const CHOICE_KEY = 'bubbledex-share-prices'
const SALT_KEY = 'bubbledex-share-salt'
const EVENT = 'bubbledex-share-change'
const TABLE = 'price_reports'

export type ShareChoice = 'yes' | 'no' | null

export function readShareChoice(): ShareChoice {
  try {
    const v = localStorage.getItem(CHOICE_KEY)
    return v === 'yes' || v === 'no' ? v : null
  } catch {
    return null
  }
}

export function setShareChoice(choice: 'yes' | 'no') {
  try {
    localStorage.setItem(CHOICE_KEY, choice)
  } catch {
    /* stockage indisponible */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function useShareChoice(): ShareChoice {
  const [c, setC] = useState<ShareChoice>(readShareChoice)
  useEffect(() => {
    const update = () => setC(readShareChoice())
    window.addEventListener(EVENT, update)
    window.addEventListener('storage', update)
    return () => {
      window.removeEventListener(EVENT, update)
      window.removeEventListener('storage', update)
    }
  }, [])
  return c
}

/** Sel propre à l'appareil : un même achat renvoyé deux fois n'est compté qu'une fois. */
function salt(): string {
  try {
    let s = localStorage.getItem(SALT_KEY)
    if (!s) {
      s = crypto.randomUUID()
      localStorage.setItem(SALT_KEY, s)
    }
    return s
  } catch {
    return 'no-storage'
  }
}

async function reportId(...parts: string[]): Promise<string> {
  const bytes = new TextEncoder().encode(parts.join('|'))
  const hash = await crypto.subtle.digest('SHA-256', bytes)
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

export interface PriceReport {
  id: string
  type: 'achat' | 'vente'
  card_set: string
  card_num: string
  variant: 'normal' | 'reverse'
  condition: string
  grade: string | null
  /** Prix unitaire de la carte seule, hors port et frais de plateforme. */
  price_eur: number
  platform: string
  /** Mois seulement (AAAA-MM). */
  month: string
}

const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Lignes partageables d'un achat. Seuls les achats d'une seule carte (en un ou plusieurs
 * exemplaires) donnent un prix fiable : dans un lot, le prix par carte n'est qu'une
 * répartition, qui fausserait la cote.
 */
export function isShareable(p: InvPurchase): boolean {
  return p.received !== false && p.items.length === 1 && Boolean(p.items[0].ref)
}

export async function reportsOf(p: InvPurchase): Promise<PriceReport[]> {
  if (!isShareable(p)) return []
  const item = p.items[0]
  const ref = item.ref!
  const out: PriceReport[] = []
  const base = {
    card_set: ref.set,
    card_num: ref.num,
    variant: ref.variant,
    condition: item.condition ?? 'nm',
    grade: item.grade ?? null,
    platform: p.platform || 'Autre',
  }
  const s = salt()
  // Prix de la carte seule : sans port ni frais de plateforme, qui varient d'un achat à
  // l'autre et fausseraient la cote.
  const unit = p.price / item.qty
  if (unit > 0 && p.date) {
    out.push({
      ...base,
      id: await reportId(s, p.id, item.id, 'achat-v2'),
      type: 'achat',
      price_eur: round2(unit),
      month: p.date.slice(0, 7),
    })
  }
  if (item.sold && item.sold.price > 0 && item.sold.date) {
    // Prix de vente affiché, sans retirer les frais du vendeur.
    const net = item.sold.price / item.qty
    if (net > 0)
      out.push({
        ...base,
        id: await reportId(s, p.id, item.id, 'vente-v2'),
        type: 'vente',
        price_eur: round2(net),
        month: item.sold.date.slice(0, 7),
      })
  }
  return out
}

export interface ShareResult {
  /** Achats d'une seule carte reliée, donc partageables. */
  eligible: number
  /** Prix envoyés (achats et ventes). */
  sent: number
  error?: string
}

/** Envoie les prix des achats si le partage est accepté. Ne lève jamais d'exception. */
export async function sharePurchases(purchases: InvPurchase[]): Promise<ShareResult> {
  if (readShareChoice() !== 'yes' || !purchases.length) return { eligible: 0, sent: 0 }
  try {
    const perPurchase = await Promise.all(purchases.map(reportsOf))
    const eligible = perPurchase.filter((r) => r.length > 0).length
    const rows = perPurchase.flat()
    if (!rows.length) return { eligible, sent: 0 }
    // Insertion simple, ligne par ligne : la table n'autorise que l'ajout (pas la lecture),
    // et un « upsert » a besoin de lire. Un prix déjà envoyé répond « doublon » (23505) : ignoré.
    const results = await Promise.all(rows.map((row) => supabase().from(TABLE).insert(row)))
    const failed = results.map((r) => r.error).find((e) => e && e.code !== '23505')
    if (failed) return { eligible, sent: 0, error: `${failed.code ?? ''} ${failed.message}`.trim() }
    return { eligible, sent: rows.length }
  } catch (e) {
    return { eligible: 0, sent: 0, error: e instanceof Error ? e.message : String(e) }
  }
}

/** Vrai si le compte connecté est administrateur de BubbleDex (fonction côté Supabase). */
export async function isAdmin(): Promise<boolean> {
  try {
    const { data, error } = await supabase().rpc('is_bubbledex_admin')
    return !error && data === true
  } catch {
    return false
  }
}

/** Tous les prix partagés (lisibles par l'administrateur seulement). */
export async function fetchSharedPrices(): Promise<Array<PriceReport & { created_at?: string }>> {
  const out: Array<PriceReport & { created_at?: string }> = []
  for (let from = 0; from < 50000; from += 1000) {
    const { data, error } = await supabase()
      .from(TABLE)
      .select('*')
      .order('created_at', { ascending: false })
      .range(from, from + 999)
    if (error) throw new Error(`${error.code ?? ''} ${error.message}`.trim())
    out.push(...(data as Array<PriceReport & { created_at?: string }>))
    if (!data || data.length < 1000) break
  }
  return out
}
