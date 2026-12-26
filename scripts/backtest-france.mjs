#!/usr/bin/env node
/**
 * Juge les verdicts sur le prix payé en France : le signal vient des prix américains connus au
 * 1er du mois, la suite vient des ventes eBay France (public/data/fr-sales.json).
 *
 * Usage : RAREBOX_DIR=/chemin/vers/rarebox-price-history npm run backtest:france
 * Écrit src/data/opportunityBacktestFr.json (chiffres affichés dans l'onglet).
 *
 * - Achat au prix médian du mois du signal, revente au prix médian 3 et 6 mois plus tard.
 * - Écart : contre la médiane des cartes sorties depuis plus de 3 mois, le même mois.
 * - Limites : cartes rares de 2023 et après seulement, 2 ventes par mois au minimum.
 */
import './ts-resolve.mjs'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cardKey, pickSeries, setLocation } from './rarebox.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const DIR = process.env.RAREBOX_DIR
if (!DIR) throw new Error('RAREBOX_DIR manquant')
const engine = await import('../src/utils/opportunityEngine.ts')
const { mainSpecies } = await import('../src/utils/generations.ts')
const { FRENCH_SETS } = await import('../src/utils/frenchSets.ts')
const json = async (p) => JSON.parse(await readFile(p, 'utf8'))
const hunt = await json(path.join(ROOT, 'public/data/psa-hunt.json'))
const release = await json(path.join(ROOT, 'src/data/setReleaseDates.json'))
const french = await json(path.join(ROOT, 'public/data/fr-sales.json'))
const groups = await json(path.join(DIR, 'maps/groups.json'))
const EUR = 0.92
const MIN_ENTRY = 10
const MIN_MONTH_SALES = 2
const HORIZONS = { m3: 3, m6: 6 }
const toDay = (s) => Math.round(Date.parse(s) / 86400000)

const cards = []
const files = new Map()
const seen = new Set()
for (const row of hunt.cards) {
  if (/reverse/i.test(row[4])) continue
  const set = hunt.sets[row[0]]
  if (set.language === 'ja') continue
  const loc = setLocation(set, groups)
  if (!loc) continue
  const key = cardKey(row[3])
  const id = `${loc.game}/${loc.key}#${key}`
  if (seen.has(id)) continue
  seen.add(id)
  const p = path.join(DIR, 'data', loc.game, `${loc.key}.json`)
  if (!files.has(p)) files.set(p, existsSync(p) ? await json(p) : null)
  const points = (pickSeries(files.get(p)?.cards?.[key], '') ?? [])
    .filter(([, v]) => v > 0)
    .map(([d, v]) => [d, v * EUR])
    .sort((a, b) => a[0] - b[0])
  if (!points.length) continue
  const num = String(row[3]).split('/')[0]
  const fr = french.cards[`${FRENCH_SETS[set.id]?.tcgdexId ?? set.id}-${num.padStart(3, '0')}`]
  const rel = release[set.id]
  cards.push({
    id,
    points,
    species: mainSpecies(row[2]),
    rel: rel?.length >= 10 ? toDay(rel) : null,
    fr: fr
      ? new Map(fr.filter((r) => r[2] >= MIN_MONTH_SALES).map((r) => [r[0], r[1] / 100]))
      : null,
  })
}

/** Le mois du relevé est incomplet : il ne sert ni d'achat ni de revente. */
const [uy, um] = french.updated.split('-').map(Number)
const lastMonth = (uy - 2023) * 12 + um - 12 - 1
const obs = []
for (let month = 3; month + HORIZONS.m3 <= lastMonth; month++) {
  const t = Math.round(Date.UTC(2023, 11 + month, 1) / 86400000)
  const rows = []
  for (const c of cards) {
    const m = engine.computeMetrics(c.points, t)
    if (m) rows.push({ c, m, species: c.species, ch3: m.ch3 })
  }
  const known = rows.filter(
    (r) => r.m.historyDays >= engine.RULES.minHistoryDays && r.m.last >= engine.RULES.minEur,
  )
  const context = new Map(engine.speciesContext(known).map((x, i) => [known[i], x]))
  const now = rows.flatMap((r) => {
    const entry = r.c.fr?.get(month)
    if (!(entry >= MIN_ENTRY)) return []
    const x = context.get(r)
    // Le seuil de prix du site porte sur le prix français : ici, on juge aussi les cartes de 10 à 20 €.
    const { verdict, regime } = engine.verdictOf(
      { ...r.m, last: Math.max(r.m.last, engine.RULES.minEur) },
      {
        speciesRise: x?.rise ?? null,
        speciesCards: x?.cards ?? 0,
        ageYears: r.c.rel == null ? null : (t - r.c.rel) / 365,
        japanese: false,
      },
    )
    const o = {
      id: r.c.id,
      month,
      verdict,
      regime,
      sell: engine.isSellSignal(r.m, regime),
      fees: engine.riseNeeded(entry),
    }
    for (const [h, n] of Object.entries(HORIZONS)) {
      const exit = month + n <= lastMonth ? r.c.fr.get(month + n) : null
      o[h] = exit ? exit / entry - 1 : null
    }
    return [o]
  })
  for (const h of Object.keys(HORIZONS)) {
    // Les séries toutes récentes baissent presque toutes : elles fausseraient la comparaison.
    const all = now.filter((o) => o[h] != null && o.regime !== 'fresh')
    const ref = all.length >= 12 ? engine.median(all.map((o) => o[h])) : null
    for (const o of now.filter((x) => x[h] != null))
      o[`x${h}`] = ref == null ? null : (1 + o[h]) / (1 + ref) - 1
  }
  obs.push(...now)
}

const round = (v) => Math.round(v * 1000) / 1000
function stats(test) {
  const sel = obs.filter(test)
  const out = { signals: sel.length, cards: new Set(sel.map((o) => o.id)).size }
  for (const h of Object.keys(HORIZONS)) {
    const v = sel.filter((o) => o[h] != null && o[`x${h}`] != null)
    if (v.length < 30) {
      out[h] = null
      continue
    }
    const months = new Map()
    for (const o of v) months.set(o.month, [...(months.get(o.month) ?? []), o[`x${h}`]])
    out[h] = {
      n: v.length,
      cards: new Set(v.map((o) => o.id)).size,
      median: round(engine.median(v.map((o) => o[h]))),
      vsMarket: round(engine.median(v.map((o) => o[`x${h}`]))),
      loses10: round(v.filter((o) => o[h] < -0.1).length / v.length),
      paysFees: round(v.filter((o) => o[h] > o.fees).length / v.length),
      monthsWon: [...months.values()].filter((x) => engine.median(x) > 0).length,
      months: months.size,
    }
  }
  return out
}
const regime =
  (...list) =>
  (o) =>
    list.includes(o.regime)
const result = {
  model: engine.MODEL_VERSION,
  updated: french.updated,
  months: new Set(obs.map((o) => o.month)).size,
  /** Référence : toutes les cartes sorties depuis plus de 3 mois. */
  all: stats((o) => o.regime !== 'fresh'),
  good: stats(regime('healthy')),
  buy: stats((o) => o.verdict === 'buy'),
  watch: stats((o) => o.verdict === 'watch'),
  wait: stats((o) => o.verdict === 'wait'),
  avoid: stats((o) => o.verdict === 'avoid'),
  fresh: stats(regime('fresh')),
  jumpy: stats(regime('jumpy')),
  heat: stats(regime('heat')),
  sell: stats((o) => o.sell),
  fall: stats(regime('fall')),
  late: stats(regime('late')),
  flat: stats(regime('flat')),
  other: stats(regime('other')),
}
await writeFile(
  path.join(ROOT, 'src/data/opportunityBacktestFr.json'),
  `${JSON.stringify(result, null, 2)}\n`,
)
for (const [k, v] of Object.entries(result)) {
  if (typeof v !== 'object') continue
  console.log(k.padEnd(6), v.signals, 'signaux', v.cards, 'cartes')
  for (const h of Object.keys(HORIZONS)) if (v[h]) console.log('   ', h, JSON.stringify(v[h]))
}
for (const [name, half] of [
  ['début', (o) => o.month < 19],
  ['fin', (o) => o.month >= 19],
])
  for (const [k, test] of [
    ['good', regime('healthy')],
    ['buy', (o) => o.verdict === 'buy'],
    ['avoid', (o) => o.verdict === 'avoid'],
  ]) {
    const s = stats((o) => half(o) && test(o))
    console.log(name, k, 'm3', s.m3?.vsMarket, 'm6', s.m6?.vsMarket, s.m6?.n)
  }
