#!/usr/bin/env node
/**
 * Rejoue le moteur des opportunités mois par mois sur l'historique, avec seulement ce qui
 * était connu à chaque date, et mesure la suite à 3, 6 et 12 mois.
 *
 * Usage : RAREBOX_DIR=/chemin/vers/rarebox-price-history npm run backtest
 * Écrit src/data/opportunityBacktest.json (chiffres affichés dans l'onglet).
 *
 * - Achat simulé au prix médian des 14 jours SUIVANT le signal (on n'achète pas à l'instant T).
 * - Référence : cartes du même mois, de même langue, tranche d'âge et tranche de prix.
 * - Limite connue : le catalogue est celui d'aujourd'hui, et le marché a surtout monté.
 */
import './ts-resolve.mjs'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cardKey, pickSeries, setLocation } from './rarebox.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = process.env.RAREBOX_DIR
if (!DIR) throw new Error('RAREBOX_DIR manquant')
const engine = await import('../src/utils/opportunityEngine.ts')
const { mainSpecies } = await import('../src/utils/generations.ts')
const json = async (p) => JSON.parse(await readFile(p, 'utf8'))
const hunt = await json(path.join(ROOT, 'public/data/psa-hunt.json'))
const release = await json(path.join(ROOT, 'src/data/setReleaseDates.json'))
const groups = await json(path.join(DIR, 'maps/groups.json'))
const EUR = 0.92
const DAY = 86400000
const toDay = (s) => Math.round(Date.parse(s) / DAY)
const iso = (d) => new Date(d * DAY).toISOString().slice(0, 10)

const cards = []
const seen = new Set()
for (const row of hunt.cards) {
  if (/reverse/i.test(row[4])) continue
  const set = hunt.sets[row[0]]
  const loc = setLocation(set, groups)
  if (!loc) continue
  const id = `${loc.game}/${loc.key}#${cardKey(row[3])}`
  if (seen.has(id)) continue
  seen.add(id)
  const rel = release[set.id]
  cards.push({
    id,
    loc,
    key: cardKey(row[3]),
    species: mainSpecies(row[2]),
    ja: set.language === 'ja',
    rel: rel?.length >= 10 ? toDay(rel) : null,
  })
}
const files = new Map()
let end = 0
for (const c of cards) {
  const p = path.join(DIR, 'data', c.loc.game, `${c.loc.key}.json`)
  if (!files.has(p)) files.set(p, existsSync(p) ? await json(p) : null)
  const s = pickSeries(files.get(p)?.cards?.[c.key], '')
  c.points = (s ?? [])
    .filter(([, v]) => v > 0)
    .map(([d, v]) => [d, v * EUR])
    .sort((a, b) => a[0] - b[0])
  if (c.points.length) end = Math.max(end, c.points.at(-1)[0])
}
const tracked = cards.filter((c) => c.points.some(([, v]) => v >= engine.RULES.minEur))

const windowMedian = (points, from, to) => {
  const v = []
  for (let d = from; d <= to; d++) {
    const x = engine.priceAt(points, d)
    if (x != null) v.push(x)
  }
  return v.length >= (to - from) / 2 ? engine.median(v) : null
}
const HORIZONS = { m3: 97, m6: 187, m12: 372 }
const band = (p) => (p < 50 ? 0 : p < 150 ? 1 : 2)
const ageBand = (a) => (a == null ? 9 : a < 3 ? 0 : a < 6 ? 1 : a < 12 ? 2 : 3)
const first = Math.min(...tracked.map((c) => c.points[0][0]))
const dates = []
for (let y = 2024, m = 1; ; m === 12 ? ((y += 1), (m = 1)) : (m += 1)) {
  const d = toDay(`${y}-${String(m).padStart(2, '0')}-01`)
  if (d + HORIZONS.m3 + 7 > end) break
  if (d - first >= engine.RULES.minHistoryDays) dates.push(d)
}
const obs = []
for (const t of dates) {
  const rows = []
  for (const c of tracked) {
    const m = engine.computeMetrics(c.points, t)
    if (m && m.last >= engine.RULES.minEur && m.historyDays >= engine.RULES.minHistoryDays)
      rows.push({ c, m, species: c.species, ch3: m.ch3 })
  }
  const ctx = engine.speciesContext(rows)
  const month = rows.flatMap((r, i) => {
    const entry = windowMedian(r.c.points, t + 1, t + 14)
    if (entry == null) return []
    const ageYears = r.c.rel == null ? null : (t - r.c.rel) / 365
    const v = engine.verdictOf(r.m, {
      speciesRise: ctx[i].rise,
      speciesCards: ctx[i].cards,
      ageYears,
      japanese: r.c.ja,
    })
    const o = {
      t,
      id: r.c.id,
      fees: engine.riseNeeded(entry),
      ...v,
      sell: engine.isSellSignal(r.m, v.regime),
      quiet: r.m.activity < engine.RULES.minActivity,
      g: `${r.c.ja}|${ageBand(ageYears)}|${band(r.m.last)}`,
    }
    for (const [h, n] of Object.entries(HORIZONS)) {
      const exit = t + n + 7 <= end ? windowMedian(r.c.points, t + n - 7, t + n + 7) : null
      o[h] = exit ? exit / entry - 1 : null
    }
    return [o]
  })
  for (const h of Object.keys(HORIZONS)) {
    const by = new Map()
    for (const o of month) if (o[h] != null && !o.quiet) by.set(o.g, [...(by.get(o.g) ?? []), o[h]])
    for (const o of month) {
      const ref = by.get(o.g)
      o[`x${h}`] =
        o[h] != null && ref?.length >= 8 ? (1 + o[h]) / (1 + engine.median(ref)) - 1 : null
    }
  }
  obs.push(...month)
}
const round = (v) => (v == null ? null : Math.round(v * 1000) / 1000)
function stats(sel) {
  const s = obs.filter(sel)
  const out = { signals: s.length, cards: new Set(s.map((o) => o.id)).size }
  for (const h of Object.keys(HORIZONS)) {
    const v = s.filter((o) => o[h] != null)
    if (v.length < 30) {
      out[h] = null
      continue
    }
    const months = new Map()
    for (const o of v)
      if (o[`x${h}`] != null) months.set(o.t, [...(months.get(o.t) ?? []), o[`x${h}`]])
    const meds = [...months.values()].map(engine.median)
    out[h] = {
      n: v.length,
      median: round(engine.median(v.map((o) => o[h]))),
      vsMarket: round(engine.median(v.filter((o) => o[`x${h}`] != null).map((o) => o[`x${h}`]))),
      // Part des cartes qui couvrent leurs frais, calculés sur le prix de chaque carte.
      paysFees: round(v.filter((o) => o[h] > o.fees).length / v.length),
      loses10: round(v.filter((o) => o[h] < -0.1).length / v.length),
      monthsWon: meds.filter((x) => x > 0).length,
      months: meds.length,
    }
  }
  return out
}
const result = {
  model: engine.MODEL_VERSION,
  from: iso(dates[0]),
  to: iso(dates.at(-1)),
  months: dates.length,
  all: stats((o) => !o.quiet && o.regime !== 'nodata'),
  buy: stats((o) => o.verdict === 'buy'),
  watch: stats((o) => o.verdict === 'watch'),
  wait: stats((o) => o.verdict === 'wait' && !o.quiet),
  flat: stats((o) => o.regime === 'flat'),
  avoid: stats((o) => o.verdict === 'avoid'),
  sell: stats((o) => o.sell),
  heatOnly: stats((o) => o.verdict === 'avoid' && !o.sell),
}
await writeFile(
  path.join(ROOT, 'src/data/opportunityBacktest.json'),
  `${JSON.stringify(result, null, 2)}\n`,
)
for (const k of ['all', 'buy', 'watch', 'wait', 'flat', 'avoid', 'sell', 'heatOnly']) {
  console.log(k.padEnd(6), result[k].signals, 'signaux', result[k].cards, 'cartes')
  for (const h of Object.keys(HORIZONS))
    if (result[k][h]) console.log('   ', h, JSON.stringify(result[k][h]))
}
const y = (o) => iso(o.t).slice(0, 4)
for (const yr of ['2025', '2026'])
  for (const k of ['buy', 'avoid', 'sell']) {
    const s = stats((o) => (k === 'sell' ? o.sell : o.verdict === k) && y(o) === yr)
    console.log(yr, k, 'm3', JSON.stringify(s.m3), 'm6', JSON.stringify(s.m6))
  }
