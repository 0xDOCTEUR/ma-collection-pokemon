#!/usr/bin/env node
/**
 * Récupère une seule fois les ventes eBay France passées (CompSniper) des cartes listées dans
 * fr-sales-plan.json. Clé : secret COMPSNIPER_API_KEY, jamais affichée.
 *
 * Usage : node scripts/fetch-fr-sales.mjs <dossier de sortie>
 * - Une page de 50 ventes = 1 requête payée. Le compteur est gardé dans meta.json : le total ne
 *   dépasse jamais `maxTotal`, même après plusieurs lancements.
 * - Peu de ventes : toutes les pages. Beaucoup : une page par tranche de temps, pour couvrir toute
 *   la vie de la carte plutôt que les seules ventes récentes.
 */
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync, gzipSync } from 'node:zlib'

const KEY = process.env.COMPSNIPER_API_KEY
if (!KEY) throw new Error('Secret COMPSNIPER_API_KEY absent')
const dir = process.argv[2] || 'fr-sales'
const plan = JSON.parse(await readFile(new URL('./fr-sales-plan.json', import.meta.url), 'utf8'))
await mkdir(dir, { recursive: true })
const metaPath = `${dir}/meta.json`
const meta = existsSync(metaPath) ? JSON.parse(await readFile(metaPath, 'utf8')) : { used: 0 }

const DAY = 86400000
const PAGE = 50
const LAUNCH_DAYS = 42
const iso = (t) => new Date(t).toISOString().slice(0, 10)
const today = Date.parse(iso(Date.now()))
// 3 ans au plus, avec un jour de marge.
const oldest = today - 1094 * DAY
const budget = Math.min(plan.runBudget, plan.maxTotal - meta.used)
let spent = 0
let last = 0
class Stop extends Error {}

async function page(keyword, from, to, n = 1) {
  if (spent >= budget) throw new Stop('budget atteint')
  const q = new URLSearchParams({
    keyword,
    startDate: iso(from),
    endDate: iso(to),
    ebaySite: 'ebay.fr',
    sort: 'lastSoldDescending',
    limit: String(PAGE),
    page: String(n),
  })
  for (let attempt = 0; attempt < 6; attempt++) {
    // 20 recherches par minute au plus.
    await new Promise((r) => setTimeout(r, Math.max(0, last + 3200 - Date.now())))
    last = Date.now()
    const res = await fetch(`https://api.compsniper.com/v1/research/sold?${q}`, {
      headers: { Authorization: `Bearer ${KEY}` },
    }).catch(() => null)
    if (res?.ok) {
      spent += 1
      meta.used += 1
      const quota = [...res.headers].filter(([k]) => /quota|usage|remaining|credit/i.test(k))
      if (spent === 1) console.log('EN-TETES', JSON.stringify(quota))
      return res.json()
    }
    const text = res ? (await res.text()).slice(0, 300) : 'réseau'
    console.log(`! ${res?.status ?? ''} ${keyword} : ${text}`)
    if (res && [400, 401, 402, 403].includes(res.status)) throw new Stop(`refus ${res.status}`)
    if (res?.status === 429 && /month|quota|plan/i.test(text)) throw new Stop('quota épuisé')
    await new Promise((r) => setTimeout(r, 20000))
  }
  throw new Stop('trop d’échecs')
}

const row = (r) => {
  const price = r.soldPrice ?? r.averageSoldPrice
  return [
    r.soldDate ?? r.lastSoldDate,
    price?.amount == null ? null : Number(price.amount),
    price?.currency ?? null,
    r.title ?? r.extendedTitle ?? '',
    r.soldUnits ?? 1,
    r.listingFormat ?? null,
    r.averageShipping?.amount == null ? null : Number(r.averageShipping.amount),
    r.itemId ?? null,
  ]
}

function dedupe(rows) {
  const seen = new Set()
  return rows.filter((r) => {
    const k = `${r[7]}|${r[0]}|${r[1]}`
    return !seen.has(k) && seen.add(k)
  })
}

async function card([id, keyword], release) {
  const from = Math.max(oldest, Date.parse(release) - 7 * DAY)
  const before = spent
  const first = await page(keyword, from, today)
  if (spent === 1)
    console.log('EXEMPLE', JSON.stringify({ ...first, results: first.results?.slice(0, 2) }))
  const rows = (first.results ?? []).map(row)
  const total = first.totals?.totalSold ?? null
  let complete = !first.hasNextPage
  if (first.hasNextPage) {
    if (total != null && total <= PAGE * plan.maxPerCard) {
      let n = 2
      let more = true
      while (more && n <= plan.maxPerCard + 1) {
        const p = await page(keyword, from, today, n)
        rows.push(...(p.results ?? []).map(row))
        more = p.hasNextPage
        n += 1
      }
      complete = !more
    } else {
      const end = Math.min(...rows.map((r) => Date.parse(r[0])).filter(Number.isFinite))
      // Une page réservée aux premières semaines, le reste réparti sur la suite.
      const launchEnd = from + LAUNCH_DAYS * DAY
      const windows = [[from, launchEnd]]
      const k = plan.maxPerCard - 2
      const step = (end - launchEnd) / k
      for (let i = 0; i < k && step > DAY; i++)
        windows.push([launchEnd + i * step + DAY, launchEnd + (i + 1) * step])
      for (const [a, b] of windows)
        rows.push(...((await page(keyword, a, b)).results ?? []).map(row))
    }
  }
  const unique = dedupe(rows)
  console.log(
    `${id} « ${keyword} » : ${total} vendus, ${unique.length} lus, ${spent - before} requête(s)`,
  )
  return { keyword, total, complete, launch: true, rows: unique }
}

let stopped = null
for (const set of plan.sets.filter((s) => plan.run.includes(s.id))) {
  const path = `${dir}/${set.id}.json.gz`
  const out = existsSync(path)
    ? JSON.parse(gunzipSync(await readFile(path)).toString())
    : { id: set.id, release: set.release, cards: {} }
  try {
    for (const c of set.cards) {
      const known = out.cards[c[0]]
      if (!known) out.cards[c[0]] = await card(c, set.release)
      else if (!known.complete && !known.launch) {
        // Lus avant que les premières semaines aient leur page : on la complète.
        const from = Math.max(oldest, Date.parse(set.release) - 7 * DAY)
        const p = await page(c[1], from, from + LAUNCH_DAYS * DAY)
        known.rows = dedupe([...known.rows, ...(p.results ?? []).map(row)])
        known.launch = true
      }
      // Trimestres sans aucune vente lue : une page chacun.
      if (known && plan.fill?.includes(set.id) && !known.filled) {
        for (let b = today; b - 91 * DAY > oldest; b -= 91 * DAY) {
          const a = b - 91 * DAY
          const count = known.rows.filter(
            (w) => Date.parse(w[0]) > a && Date.parse(w[0]) <= b,
          ).length
          if (count >= 8) continue
          const p = await page(c[1], a + DAY, b)
          known.rows = dedupe([...known.rows, ...(p.results ?? []).map(row)])
        }
        known.filled = true
      }
    }
  } catch (e) {
    if (!(e instanceof Stop)) console.log(e)
    stopped = e.message
  }
  await writeFile(path, gzipSync(JSON.stringify(out)))
  meta.updated = new Date().toISOString()
  await writeFile(metaPath, JSON.stringify(meta))
  if (stopped) break
}
console.log(
  `BILAN : ${spent} requête(s) ce lancement, ${meta.used} au total${stopped ? ` — arrêt : ${stopped}` : ''}`,
)
