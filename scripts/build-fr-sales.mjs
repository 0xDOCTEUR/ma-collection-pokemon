#!/usr/bin/env node
/**
 * Ventes eBay France brutes (branche « fr-sales ») → public/data/fr-sales.json : prix médian et
 * nombre de ventes par mois, cartes non gradées, en français. Aucune annonce n'est publiée.
 *
 * Usage : node scripts/build-fr-sales.mjs <dossier des ventes> <taux.csv: date,Euro,euros pour 1 $>
 * Format : { updated, cards: { tcgdexId: [[mois depuis 2023-12, centimes, ventes], ...] },
 *            recent: { tcgdexId: [centimes, ventes] } } (90 derniers jours, 3 ventes au moins)
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { isRawFrenchSale } from '../src/utils/frSaleTitle.ts'

const [dir, ratesPath] = process.argv.slice(2)
const rates = new Map(
  (await readFile(ratesPath, 'utf8'))
    .trim()
    .split('\n')
    .map((l) => l.split(','))
    .filter((l) => Number(l[2]))
    .map((l) => [l[0], Number(l[2])]),
)
const DAY = 86400000
/** Taux de la veille (celui qu'utilise la source), ou du dernier jour ouvré avant. */
function rate(date) {
  for (let t = Date.parse(date) - DAY, i = 0; i < 40; i++, t -= DAY) {
    const r = rates.get(new Date(t).toISOString().slice(0, 10))
    if (r) return r
  }
  throw new Error(`Pas de taux pour ${date}`)
}
const median = (v) => {
  const s = [...v].sort((a, b) => a - b)
  const m = s.length >> 1
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

const cards = {}
const recent = {}
const today = new Date().toISOString().slice(0, 10)
const since = new Date(Date.now() - 90 * DAY).toISOString().slice(0, 10)
let kept = 0
let read = 0
for (const f of (await readdir(dir)).filter((n) => n.endsWith('.json.gz')).sort()) {
  const set = JSON.parse(gunzipSync(await readFile(`${dir}/${f}`)).toString())
  for (const [id, c] of Object.entries(set.cards)) {
    const number = id.slice(id.lastIndexOf('-') + 1)
    const months = new Map()
    const last = []
    for (const [date, price, currency, title] of c.rows) {
      read += 1
      if (!date || !price || currency !== 'USD' || !isRawFrenchSale(title, number)) continue
      const m = (Number(date.slice(0, 4)) - 2023) * 12 + Number(date.slice(5, 7)) - 12
      months.set(m, [...(months.get(m) ?? []), price * rate(date)])
      if (date >= since) last.push(price * rate(date))
      kept += 1
    }
    if (last.length >= 3) recent[id] = [Math.round(median(last) * 100), last.length]
    // Une vente isolée peut être bradée ou abusive : deux au moins pour un point.
    const points = [...months]
      .sort((a, b) => a[0] - b[0])
      .filter(([, v]) => v.length >= 2)
      .map(([m, v]) => {
        // Peu de ventes : on s'appuie aussi sur les mois voisins pour ne pas faire de dents de scie.
        const pool =
          v.length >= 5 ? v : [...v, ...(months.get(m - 1) ?? []), ...(months.get(m + 1) ?? [])]
        return [m, Math.round(median(pool) * 100), v.length]
      })
    if (points.length >= 2) cards[id] = points
  }
}
await writeFile(
  new URL('../public/data/fr-sales.json', import.meta.url),
  JSON.stringify({ updated: today, cards, recent }),
)
console.log(`${Object.keys(cards).length} cartes, ${kept} ventes gardées sur ${read}`)
