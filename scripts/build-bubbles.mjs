#!/usr/bin/env node
/**
 * Pokébubble : calcule les variations de prix (24 h, 7 j, 30 j) de chaque carte
 * suivie, à partir de l'historique quotidien Rarebox (prix TCGplayer, via
 * tcgcsv.com), et écrit public/data/bubbles.json.
 *
 * Lancé chaque jour par la mise en ligne du site (GitHub Actions).
 * En local : RAREBOX_DIR=/chemin/vers/rarebox-price-history node scripts/build-bubbles.mjs
 */
import './ts-resolve.mjs'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { cardKey as rareboxCardKey, pickSeries, setLocation } from './rarebox.mjs'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HUNT_FILE = path.join(ROOT, 'public/data/psa-hunt.json')
const OUT_FILE = path.join(ROOT, 'public/data/bubbles.json')
const RAW = 'https://raw.githubusercontent.com/novaoc/rarebox-price-history/main'
const LOCAL = process.env.RAREBOX_DIR
/** Taux du jour (scripts/fetch-fx.mjs), le même que celui du site. */
const USD_TO_EUR = JSON.parse(await readFile(path.join(ROOT, 'src/data/fx.json'), 'utf8')).usdToEur
const MIN_EUR = 1
/** Premier jour de l'historique Rarebox (8 février 2024). */
const FIRST_DAY = 19761
const PERIODS = [1, 7, 30]

async function readJson(rel) {
  if (LOCAL) {
    const file = path.join(LOCAL, rel)
    if (!existsSync(file)) return null
    return JSON.parse(await readFile(file, 'utf8'))
  }
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await fetch(`${RAW}/${rel}`)
      if (res.status === 404) return null
      if (res.ok) return await res.json()
    } catch {
      /* nouvel essai */
    }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)))
  }
  return null
}

/**
 * Prix connu à une date. Rarebox n'enregistre un point que quand le prix change,
 * avec au moins un point par semaine : un point plus vieux que 8 jours avant la
 * date voulue signifie que la carte n'était pas suivie à ce moment-là. Dans ce
 * cas on ne calcule pas de variation (sinon un prix vieux d'un an passerait
 * pour une hausse « en 24 h »).
 */
function valueOnOrBefore(series, day) {
  let best = null
  let bestDay = null
  for (const [d, v] of series) {
    if (d > day) break
    if (v > 0) {
      best = v
      bestDay = d
    }
  }
  if (bestDay == null || day - bestDay > 8) return null
  return best
}

/** Dernier prix connu au jour donné (un prix reste valable tant qu'il ne change pas). */
function valueAt(series, day) {
  let best = null
  for (const [d, v] of series) {
    if (d > day) break
    if (v > 0) best = v
  }
  return best
}

function median(values) {
  const v = values.filter((x) => x != null && x > 0).sort((a, b) => a - b)
  if (!v.length) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

/**
 * Pépites : hausse qui TIENT, pas un pic d'un jour.
 * - prix de référence = médiane des prix d'il y a 60 à 120 jours ;
 * - niveau actuel = médiane des 7 derniers jours (un pic isolé ne compte pas) ;
 * - au moins +20 % sur la référence, et au-dessus sur au moins 85 % des vrais relevés
 *   de prix des 3 dernières semaines (5 relevés minimum) ;
 * - pas en train de retomber (prix ≥ 95 % de celui d'il y a 14 jours) ;
 * - assez de mouvements de prix sur 30 jours (= assez de ventes).
 */
const PEPITE_MIN_EUR = 5
const PEPITE_MIN_ACTIVITY = 8
const PEPITE_MIN_RISE = 0.2

function pepiteSignal(sorted, day, usd, activity) {
  if (usd * USD_TO_EUR < PEPITE_MIN_EUR || activity < PEPITE_MIN_ACTIVITY) return null
  const oldPoints = sorted.filter(([d]) => d >= day - 120 && d <= day - 60).map(([, v]) => v)
  const before = valueAt(sorted, day - 120)
  if (before) oldPoints.push(before)
  if (oldPoints.length < 3) return null
  const base = median(oldPoints)
  const recent = median(Array.from({ length: 7 }, (_, i) => valueAt(sorted, day - i)))
  if (!base || !recent) return null
  const rise = recent / base - 1
  if (rise < PEPITE_MIN_RISE) return null
  if (usd / recent > 1.25 || usd / recent < 0.85) return null
  const twoWeeks = valueAt(sorted, day - 14)
  if (twoWeeks && usd < twoWeeks * 0.95) return null
  // Seuls les vrais relevés de prix comptent : un prix qui n'a pas été mis à jour
  // ne prouve pas que la hausse tient (avant, il comptait comme un jour « tenu »).
  const recentPoints = sorted.filter(([d]) => d > day - 21 && d <= day).map(([, v]) => v)
  if (recentPoints.length < 5) return null
  const held = recentPoints.filter((v) => v >= base * 1.1).length
  if (held / recentPoints.length < 0.85) return null
  return {
    rise: Math.round(rise * 1000) / 10,
    held,
    baseEur: Math.round(base * USD_TO_EUR * 100) / 100,
  }
}

function pct(now, then) {
  if (!then || then <= 0) return null
  return Math.round(((now - then) / then) * 1000) / 10
}

/**
 * Prix des ventes françaises : le relevé eBay France, remplacé par celui de ValoTCG
 * (public/data/valotcg/<série>.json, mis à jour chaque jour) pour les séries qui en ont un.
 */
async function loadSales(trackedSets) {
  const { FRENCH_SETS } = await import('../src/utils/frenchSets.ts')
  const dir = path.join(ROOT, 'public/data/valotcg')
  const huntId = { 'sv03.5': 'sv3pt5' }
  const sales = new Map()
  const survey = JSON.parse(await readFile(path.join(ROOT, 'public/data/fr-sales.json'), 'utf8'))
  // Même limite que la fiche : au-delà de deux mois, le relevé ne donne plus un prix actuel.
  if (Date.now() - Date.parse(survey.updated) < 60 * 86400000) {
    const byFrenchSet = new Map(trackedSets.map((id) => [FRENCH_SETS[id]?.tcgdexId ?? id, id]))
    for (const [id, [cents, count, days]] of Object.entries(survey.recent)) {
      const cut = id.lastIndexOf('-')
      const setId = byFrenchSet.get(id.slice(0, cut))
      if (setId)
        sales.set(`${setId}|${rareboxCardKey(id.slice(cut + 1))}`, [cents / 100, count, days])
    }
  }
  if (!existsSync(dir)) return sales
  for (const file of await readdir(dir)) {
    if (!file.endsWith('.json')) continue
    const setId = file.replace(/\.json$/, '')
    const data = JSON.parse(await readFile(path.join(dir, file), 'utf8'))
    for (const [number, card] of Object.entries(data.cards ?? {})) {
      const s = card.variants?.default?.ebayFr
      if (s?.median > 0 && s.sales > 0)
        sales.set(`${huntId[setId] ?? setId}|${rareboxCardKey(number)}`, [
          s.median,
          s.sales,
          s.days,
        ])
    }
  }
  return sales
}

async function writeOpportunities({
  engine,
  mainSpecies,
  releaseDates,
  tracked,
  lastDay,
  updated,
}) {
  const sales = await loadSales([
    ...new Set(tracked.filter((c) => c.language !== 'ja').map((c) => c.setId)),
  ])
  const rows = tracked.flatMap((c) => {
    const m = engine.computeMetrics(c.points, lastDay)
    return m ? [{ c, m, species: mainSpecies(c.name), ch3: m.ch3 }] : []
  })
  // Comme dans le test : seules les cartes avec assez d'historique servent de comparaison.
  const known = rows.filter((r) => r.m.historyDays >= engine.RULES.minHistoryDays)
  const context = new Map(engine.speciesContext(known).map((x, i) => [known[i], x]))
  const r3 = (v) => (v == null ? null : Math.round(v * 1000) / 1000)
  const count = {}
  const cards = rows.map((r) => {
    const release = releaseDates[r.c.setId]
    const ageYears = release?.length >= 10 ? (lastDay - Date.parse(release) / 86400000) / 365 : null
    const sp = context.get(r)
    const ctx = {
      speciesRise: sp?.rise ?? null,
      speciesCards: sp?.cards ?? 0,
      ageYears,
      japanese: r.c.language === 'ja',
    }
    const { verdict, regime } = engine.verdictOf(r.m, ctx)
    count[verdict] = (count[verdict] ?? 0) + 1
    return [
      r.c.cardId,
      Math.round(r.m.last * 100) / 100,
      verdict,
      regime,
      r3(r.m.ch1),
      r3(r.m.ch3),
      r3(r.m.fromRecord),
      r3(r.m.spread),
      r3(ctx.speciesRise),
      ctx.speciesCards,
      ageYears == null ? null : Math.round(ageYears * 10) / 10,
      ctx.japanese ? 1 : 0,
      sales.get(`${r.c.setId}|${r.c.key}`) ?? null,
      r3(r.m.ch6),
      r.m.pastPeak ? 1 : 0,
    ]
  })
  if (cards.length < 500)
    throw new Error(`Seulement ${cards.length} cartes : opportunités non écrites.`)
  await writeFile(
    path.join(ROOT, 'public/data/opportunities.json'),
    JSON.stringify({ v: 2, model: engine.MODEL_VERSION, updated, cards }),
  )
  console.log(`opportunities.json : ${cards.length} cartes, ${JSON.stringify(count)}`)
}

/** Cartes normales et reverse d'une série, comme le master set du site. */
function masterSetSeries(cards) {
  const clean = (s) => s.filter(([, v]) => v > 0).sort((a, b) => a[0] - b[0])
  return Object.values(cards).flatMap((variants) => {
    const normal = pickSeries(variants, '')
    const reverse = Object.entries(variants).find(([k]) => /reverse/i.test(k))?.[1]
    return [normal, reverse].filter((s) => s?.length > 1).map(clean)
  })
}

/** Blocs sans courbe propre : promos et produits divers, sans cohérence entre eux. */
const NO_BLOC = new Set(['Other', 'POP', 'NP', 'Special Promos', 'Japanese'])

/** Comparateur de séries : un indice hebdomadaire par série et par bloc. */
async function writeSeriesIndex({ hunt, releaseDates, seriesInput, updated }) {
  const { ERAS, blocReturns, seriesReturns, toIndex } = await import('../src/utils/seriesIndex.ts')
  const end = Math.floor(Date.now() / 86400000)
  const weeks = Math.ceil((end - FIRST_DAY) / 7) + 1
  const setById = new Map(hunt.sets.map((s) => [s.id, s]))
  // Séries récentes du site encore absentes du catalogue du jour.
  const done = new Set(seriesInput.map((s) => s.key))
  for (const id of ['me03', 'me04', 'me05', 'me06', '30th', '30th-c']) {
    const { game, key } = setLocation({ id, language: 'fr' }, null)
    const file = done.has(`${game}/${key}`) ? null : await readJson(`data/${game}/${key}.json`)
    if (!file?.cards) continue
    setById.set(id, { id, series: 'Mega Evolution', language: 'fr' })
    seriesInput.push({ setId: id, key: `${game}/${key}`, cards: masterSetSeries(file.cards) })
  }
  const byBloc = new Map()
  const sets = []
  for (const { setId, cards } of seriesInput) {
    if (cards.length < 15) continue
    const set = setById.get(setId)
    const returns = seriesReturns(cards, end, weeks)
    const points = toIndex(returns)
    if (points.length < 4) continue
    const release = releaseDates[setId]
    sets.push({
      id: setId,
      bloc: set.series,
      language: set.language,
      release: release?.length >= 10 ? release : null,
      points,
    })
    if (NO_BLOC.has(set.series)) continue
    // Les prix s'effondrent dans les semaines qui suivent une sortie : une série n'entre dans son
    // bloc que 3 mois après, sinon chaque nouveauté ferait plonger la courbe du bloc.
    const from = release?.length >= 10 ? Date.parse(release) / 86400000 + 91 : 0
    const settled = returns.map((r, i) => (end - 7 * (weeks - 1 - i) >= from ? r : null))
    byBloc.set(set.series, [...(byBloc.get(set.series) ?? []), settled])
  }
  if (sets.length < 100) throw new Error(`Seulement ${sets.length} séries : comparateur non écrit.`)
  const blocs = [...byBloc]
    .filter(([, list]) => list.length >= 2)
    .map(([id, list]) => ({ id, sets: list.length, points: toIndex(blocReturns(list)) }))
    .filter((b) => b.points.length >= 4)
  const eras = ERAS.map(({ id, blocs: names }) => {
    const list = names.flatMap((n) => byBloc.get(n) ?? [])
    return { id, sets: list.length, points: list.length ? toIndex(blocReturns(list, 3)) : [] }
  }).filter((e) => e.points.length >= 4)
  await writeFile(
    path.join(ROOT, 'public/data/series-index.json'),
    JSON.stringify({ v: 1, updated, end, sets, blocs, eras }),
  )
  console.log(
    `series-index.json : ${sets.length} séries, ${blocs.length} blocs, ${eras.length} époques`,
  )
}

async function main() {
  const hunt = JSON.parse(await readFile(HUNT_FILE, 'utf8'))
  // Moteur des opportunités : le même fichier que le site et que le test historique.
  const engine = await import('../src/utils/opportunityEngine.ts')
  const { mainSpecies } = await import('../src/utils/generations.ts')
  const releaseDates = JSON.parse(
    await readFile(path.join(ROOT, 'src/data/setReleaseDates.json'), 'utf8'),
  )
  const tracked = []
  const groups = await readJson('maps/groups.json')

  // Une ligne par carte (version principale, hors reverse), regroupées par
  // fichier d'historique : une série présente deux fois dans le catalogue
  // (ex. « Ruby & Sapphire » et « EX Ruby and Sapphire ») ne donne qu'une bulle
  // par carte. Les séries au nom « maison » (ex1, sv3pt5…) passent en premier.
  const bySource = new Map()
  const seen = new Set()
  const order = hunt.cards
    .map((row, i) => ({ row, i }))
    .sort((a, b) => {
      const ta = /^(en|jp)-\d+$/.test(hunt.sets[a.row[0]]?.id ?? '') ? 1 : 0
      const tb = /^(en|jp)-\d+$/.test(hunt.sets[b.row[0]]?.id ?? '') ? 1 : 0
      return ta - tb || a.i - b.i
    })
  for (const { row } of order) {
    const [setIndex, cardId, name, number, printing] = row
    if (seen.has(cardId)) continue
    if (
      String(printing || '')
        .toLowerCase()
        .includes('reverse')
    )
      continue
    seen.add(cardId)
    const set = hunt.sets[setIndex]
    const loc = set && setLocation(set, groups)
    if (!loc) continue
    const source = `${loc.game}/${loc.key}`
    const entry = bySource.get(source) ?? { loc, rows: [] }
    entry.rows.push({
      cardId,
      name,
      number,
      printing,
      rawUsd: row[8],
      setId: set.id,
      language: set.language,
    })
    bySource.set(source, entry)
  }

  const out = []
  const seriesInput = []
  let lastDay = 0
  let setsRead = 0
  const queue = [...bySource.values()]
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const { loc, rows } = queue.shift()
      const file = await readJson(`data/${loc.game}/${loc.key}.json`)
      if (!file?.cards) continue
      setsRead += 1
      seriesInput.push({
        setId: rows[0].setId,
        key: `${loc.game}/${loc.key}`,
        cards: masterSetSeries(file.cards),
      })
      // Deux cartes différentes avec le même numéro dans une série : l'historique
      // ne dit pas laquelle est laquelle, on les écarte plutôt que d'afficher un
      // prix faux. Les doublons d'une même carte ne gardent qu'une bulle.
      const namesByKey = new Map()
      for (const { number, name } of rows) {
        const key = rareboxCardKey(number)
        const set = namesByKey.get(key) ?? new Set()
        set.add(String(name).toLowerCase())
        namesByKey.set(key, set)
      }
      const usedKeys = new Set()
      for (const { cardId, name, number, printing, rawUsd, setId, language } of rows) {
        const cardKey = rareboxCardKey(number)
        if ((namesByKey.get(cardKey)?.size ?? 0) > 1) continue
        if (usedKeys.has(cardKey)) continue
        usedKeys.add(cardKey)
        const series = pickSeries(file.cards[cardKey], printing)
        if (!series || series.length < 2) continue
        const sorted = [...series].sort((a, b) => a[0] - b[0])
        const [day, usd] = sorted[sorted.length - 1]
        const eur = usd * USD_TO_EUR
        if (eur < MIN_EUR) continue
        // L'historique et la cote du catalogue doivent parler de la même carte :
        // plus d'un facteur 2 d'écart = mauvaise version associée, on écarte.
        if (rawUsd && (usd / rawUsd > 2 || usd / rawUsd < 0.5)) continue
        lastDay = Math.max(lastDay, day)
        const changes = PERIODS.map((p) => pct(usd, valueOnOrBefore(sorted, day - p)))
        if (changes.every((c) => c == null)) continue
        // Activité : nombre de changements de prix sur les 30 derniers jours.
        // Peu de changements = peu de ventes, donc des variations peu fiables.
        const activity = sorted.filter(([d]) => d > day - 30).length
        const pepite = pepiteSignal(sorted, day, usd, activity)
        out.push({ cardId, day, eur: Math.round(eur * 100) / 100, changes, activity, pepite })
        if (eur >= engine.RULES.minEur) {
          tracked.push({
            cardId,
            key: cardKey,
            name,
            setId,
            language,
            points: sorted.map(([d, v]) => [d, v * USD_TO_EUR]),
          })
        }
      }
    }
  })
  await Promise.all(workers)

  // Les cartes sans prix récent (plus de 10 jours) ne bougent plus : on les écarte.
  const fresh = out.filter((c) => c.day >= lastDay - 10)
  // Garde-fou : si la source a mal répondu, on garde le fichier de la veille.
  if (fresh.length < 1000) {
    throw new Error(`Seulement ${fresh.length} cartes lues : fichier précédent conservé.`)
  }
  fresh.sort((a, b) => b.eur - a.eur)

  const pepites = fresh
    .filter((c) => c.pepite)
    .sort((a, b) => b.pepite.rise - a.pepite.rise)
    .slice(0, 60)

  const updated = new Date(lastDay * 86400000).toISOString().slice(0, 10)
  const payload = {
    updated,
    source: 'TCGplayer (historique Rarebox / tcgcsv.com)',
    usdToEur: USD_TO_EUR,
    periods: PERIODS,
    // [cardId, prix €, variation 24 h %, 7 j %, 30 j %, changements de prix sur 30 j]
    cards: fresh.map((c) => [c.cardId, c.eur, ...c.changes, c.activity]),
    // Pépites : [cardId, prix €, hausse % vs il y a 2-4 mois, jours tenus sur 21, mouvements 30 j, prix de référence €]
    pepites: pepites.map((c) => [
      c.cardId,
      c.eur,
      c.pepite.rise,
      c.pepite.held,
      c.activity,
      c.pepite.baseEur,
    ]),
  }
  await writeFile(OUT_FILE, JSON.stringify(payload))

  await writeSeriesIndex({ hunt, releaseDates, seriesInput, updated })
  await writeOpportunities({ engine, mainSpecies, releaseDates, tracked, lastDay, updated })
  console.log(
    `bubbles.json : ${fresh.length} cartes, ${pepites.length} pépites, ${setsRead} séries, prix du ${updated}`,
  )
  const { spawnSync } = await import('node:child_process')
  spawnSync(process.execPath, [path.join(ROOT, 'scripts/build-bubble-backdrop.mjs')], {
    stdio: 'inherit',
  })
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
