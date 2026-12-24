#!/usr/bin/env node
/**
 * Prix du marché français (ValoTCG) pour quelques séries, enregistrés dans
 * public/data/valotcg/<setId>.json. Clé : secret VALOTCG_API_KEY (jamais affichée).
 *
 * Coût : 1 crédit par page de 100 cartes listées + 1 crédit par lot de 100 prix.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const BASE = 'https://api.valotcg.com/data/v1'
const KEY = process.env.VALOTCG_API_KEY
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/valotcg')

/** Séries suivies : identifiant de série du site → édition ValoTCG (française). */
const EDITIONS = {
  'sv03.5': 358, // 151
}

if (!KEY) {
  console.error('Secret VALOTCG_API_KEY absent')
  process.exit(1)
}
const headers = { Authorization: `Bearer ${KEY}`, Accept: 'application/json' }

async function call(path, init = {}) {
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = await fetch(`${BASE}${path}`, { ...init, headers: { ...headers, ...init.headers } })
    if (res.status === 429) {
      await new Promise((r) => setTimeout(r, 7000))
      continue
    }
    const body = await res.json().catch(() => null)
    if (!res.ok) throw new Error(`${res.status} ${path} ${JSON.stringify(body?.error ?? body)}`)
    return { body, remaining: res.headers.get('x-credits-remaining') }
  }
  throw new Error(`429 répétés sur ${path}`)
}

const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v * 100) / 100 : null)

/** Résume les prix d'une variante en quelques champs utiles au site. */
function summarize(prices) {
  const pick = (pred) => prices.find((p) => p.status === 'available' && pred(p))
  const cmTrend = pick((p) => p.source === 'cardmarket' && p.metric === 'trend')
  const cmAvg30 = pick((p) => p.source === 'cardmarket' && p.metric === 'avg_30d')
  const cmLow = pick(
    (p) => p.source === 'cardmarket' && p.metric === 'low' && p.market_language === 'global',
  )
  const frLow = pick(
    (p) => p.source === 'cardmarket' && p.metric === 'low' && p.market_language === 'fr',
  )
  const ebay = pick((p) => p.source === 'ebay' && p.metric === 'sold_median_raw')
  const us = pick((p) => p.source === 'us_market')
  return {
    cmTrend: num(cmTrend?.amount),
    cmAvg30: num(cmAvg30?.amount),
    cmLow: num(cmLow?.amount),
    frListings: frLow
      ? {
          observedAt: frLow.observed_at,
          conditions: (frLow.conditions ?? []).map((c) => ({
            condition: c.condition,
            low: num(c.amount),
            median: num(c.median_amount),
            offers: c.offers_count ?? null,
          })),
        }
      : null,
    ebayFr: ebay
      ? {
          median: num(ebay.amount),
          sales: ebay.sales_count ?? null,
          days: ebay.window_days ?? null,
          observedAt: ebay.observed_at,
          market: ebay.market_language,
        }
      : null,
    usEur: num(us?.amount_eur ?? (us?.currency === 'EUR' ? us.amount : null)),
    observedAt: cmTrend?.observed_at ?? null,
  }
}

await mkdir(OUT, { recursive: true })
for (const [setId, editionId] of Object.entries(EDITIONS)) {
  const ids = []
  let cursor = null
  do {
    const q = `/cards?game=pokemon&edition_id=${editionId}&page_size=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`
    const { body } = await call(q)
    for (const c of body.items ?? []) ids.push(c.card_id)
    cursor = body.next_cursor
  } while (cursor)

  const cards = {}
  let remaining = null
  for (let i = 0; i < ids.length; i += 100) {
    const { body, remaining: r } = await call('/cards/batch', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ids: ids.slice(i, i + 100) }),
    })
    remaining = r
    for (const item of body.items ?? []) {
      if (item.status !== 'ok' || !item.card) continue
      const byVariant = {}
      for (const p of item.prices ?? []) (byVariant[p.variant ?? 'default'] ??= []).push(p)
      const entry = {
        id: item.card.card_id,
        name: item.card.name,
        rarity: item.card.rarity,
        cardmarketId: item.card.cardmarket_product_id ?? null,
        cardmarketUrl: item.card.cardmarket_url ?? null,
        variants: Object.fromEntries(
          Object.entries(byVariant).map(([v, ps]) => [v, summarize(ps)]),
        ),
      }
      // Plusieurs fiches possibles pour un même numéro (variantes de rareté) : on garde la première.
      cards[String(item.card.number)] ??= entry
    }
  }
  const file = { source: 'ValoTCG', fetchedAt: new Date().toISOString(), editionId, cards }
  await writeFile(resolve(OUT, `${setId}.json`), JSON.stringify(file))
  console.log(`${setId} : ${Object.keys(cards).length} cartes, crédits restants ${remaining}`)
}
