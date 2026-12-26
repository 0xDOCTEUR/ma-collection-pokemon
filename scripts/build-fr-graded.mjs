#!/usr/bin/env node
/**
 * Ventes eBay France brutes → public/data/fr-graded.json : cartes françaises gradées, par société
 * et par note. Seules des médianes sont publiées, jamais une vente isolée.
 *
 * Usage : node scripts/build-fr-graded.mjs <dossier des ventes> <taux.csv: date,Euro,euros pour 1 $>
 * Format : { updated,
 *   multiples: { société: { note: [multiple du prix non gradé, cartes] } },
 *   vsPsa: { société: { note: [rapport au même grade PSA, cartes en commun] } },
 *   cards: { tcgdexId: { société: { note: [centimes | null, ventes, mois couverts,
 *            [[trimestre depuis 2024, centimes, ventes], ...],
 *            [centimes, ventes] des 45 derniers jours, s'il y en a au moins 3 (sinon absent)] } } } }
 */
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { gunzipSync } from 'node:zlib'
import { gradedFrenchSale } from '../src/utils/frGradedTitle.ts'

const [dir, ratesPath] = process.argv.slice(2)
const DAY = 86400000
const rates = new Map(
  (await readFile(ratesPath, 'utf8'))
    .trim()
    .split('\n')
    .map((l) => l.split(','))
    .filter((l) => Number(l[2]))
    .map((l) => [l[0], Number(l[2])]),
)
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
const raw = JSON.parse(
  await readFile(new URL('../public/data/fr-sales.json', import.meta.url), 'utf8'),
)
const GRADES = ['9', '9.5', '10', '10+']
/** Trois ventes au minimum pour annoncer un prix. */
const MIN_SALES = 3
const today = raw.updated
const daysAgo = (n) => new Date(Date.parse(today) - n * DAY).toISOString().slice(0, 10)
const month = (d) => (Number(d.slice(0, 4)) - 2023) * 12 + Number(d.slice(5, 7)) - 12
const quarter = (d) =>
  (Number(d.slice(0, 4)) - 2024) * 4 + Math.floor((Number(d.slice(5, 7)) - 1) / 3)

const cards = {}
/** société → note → carte → multiples du prix non gradé du même moment. */
const ratios = {}
const seen = new Set()
let read = 0
for (const f of (await readdir(dir)).filter((n) => n.endsWith('.json.gz')).sort()) {
  const set = JSON.parse(gunzipSync(await readFile(`${dir}/${f}`)).toString())
  for (const [id, c] of Object.entries(set.cards)) {
    const number = id.slice(id.lastIndexOf('-') + 1)
    const byGrade = new Map()
    for (const row of c.rows) {
      const [date, price, currency, title] = row
      const sale = row[row.length - 1]
      if (!date || !price || currency !== 'USD' || seen.has(sale)) continue
      const g = gradedFrenchSale(title, number, set.id === '30th')
      if (!g || !GRADES.includes(g.grade)) continue
      seen.add(sale)
      read += 1
      const key = `${g.company}|${g.grade}`
      byGrade.set(key, [...(byGrade.get(key) ?? []), [date, price * rate(date)]])
    }
    const bare = new Map((raw.cards[id] ?? []).map(([m, cents]) => [m, cents / 100]))
    for (const [key, list] of byGrade) {
      const [company, grade] = key.split('|')
      // Fausses annonces et prix délirants : trop loin des autres ventes de la même note.
      const mid = median(list.map(([, p]) => p))
      const sales = list.filter(([, p]) => list.length < 4 || (p > mid / 4 && p < mid * 4)).sort()
      for (const [date, eur] of sales) {
        if (date < daysAgo(540)) continue
        const near = [-1, 0, 1].flatMap((k) => bare.get(month(date) + k) ?? [])
        const base = near.length ? median(near) : 0
        if (base < 20) continue
        const perCard = ((ratios[company] ??= {})[grade] ??= new Map())
        perCard.set(id, [...(perCard.get(id) ?? []), eur / base])
      }
      const last6 = sales.filter(([d]) => d >= daysAgo(182))
      const last12 = sales.filter(([d]) => d >= daysAgo(365))
      const used = last6.length >= MIN_SALES ? last6 : last12.length >= MIN_SALES ? last12 : null
      // Le prix américain est celui du jour : il se compare à des ventes toutes récentes.
      const lastWeeks = sales.filter(([d]) => d >= daysAgo(45))
      const quarters = new Map()
      for (const [date, eur] of sales) {
        const q = quarter(date)
        if (q >= 0) quarters.set(q, [...(quarters.get(q) ?? []), eur])
      }
      const points = [...quarters]
        .filter(([, v]) => v.length >= 2)
        .sort((a, b) => a[0] - b[0])
        .map(([q, v]) => [q, Math.round(median(v) * 100), v.length])
      if (!used && points.length < 4) continue
      ;((cards[id] ??= {})[company] ??= {})[grade] = [
        used ? Math.round(median(used.map(([, p]) => p)) * 100) : null,
        used?.length ?? 0,
        used === last6 ? 6 : 12,
        points.length >= 4 ? points : [],
        ...(lastWeeks.length >= MIN_SALES
          ? [[Math.round(median(lastWeeks.map(([, p]) => p)) * 100), lastWeeks.length]]
          : []),
      ]
    }
  }
}

const round = (v) => Math.round(v * 100) / 100
const multiples = {}
const vsPsa = {}
for (const [company, grades] of Object.entries(ratios))
  for (const [grade, perCard] of Object.entries(grades)) {
    const mids = [...perCard.values()].map(median)
    if (mids.length >= 20) (multiples[company] ??= {})[grade] = [round(median(mids)), mids.length]
    const psa = ratios.PSA?.[grade === '10+' ? '10' : grade]
    if (company === 'PSA' || !psa) continue
    const both = [...perCard].filter(([id]) => psa.has(id))
    if (both.length >= 20)
      (vsPsa[company] ??= {})[grade] = [
        round(median(both.map(([id, v]) => median(v) / median(psa.get(id))))),
        both.length,
      ]
  }
await writeFile(
  new URL('../public/data/fr-graded.json', import.meta.url),
  JSON.stringify({ updated: today, multiples, vsPsa, cards }),
)
const cells = Object.values(cards).flatMap((c) => Object.values(c).flatMap((g) => Object.values(g)))
console.log(`${read} ventes gradées, ${Object.keys(cards).length} cartes`)
console.log(
  `${cells.filter((c) => c[0]).length} prix, ${cells.filter((c) => c[3].length).length} courbes`,
)
console.log(JSON.stringify(multiples), JSON.stringify(vsPsa))

// Contrôle : l'estimation (multiple × prix non gradé) contre le prix médian réel.
for (const [company, grades] of Object.entries(multiples))
  for (const [grade, [m]] of Object.entries(grades)) {
    const err = Object.entries(cards).flatMap(([id, c]) => {
      const cell = c[company]?.[grade]
      const base = raw.recent[id]?.[0]
      return cell?.[0] && base >= 2000 ? [Math.abs((m * base) / cell[0] - 1)] : []
    })
    if (err.length >= 5)
      console.log(company, grade, 'écart médian', round(median(err)), `(${err.length} cartes)`)
  }
