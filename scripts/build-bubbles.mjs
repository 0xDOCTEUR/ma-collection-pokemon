#!/usr/bin/env node
/**
 * Pokébubble : calcule les variations de prix (24 h, 7 j, 30 j) de chaque carte
 * suivie, à partir de l'historique quotidien Rarebox (prix TCGplayer, via
 * tcgcsv.com), et écrit public/data/bubbles.json.
 *
 * Lancé chaque jour par la mise en ligne du site (GitHub Actions).
 * En local : RAREBOX_DIR=/chemin/vers/rarebox-price-history node scripts/build-bubbles.mjs
 */
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const HUNT_FILE = path.join(ROOT, 'public/data/psa-hunt.json')
const OUT_FILE = path.join(ROOT, 'public/data/bubbles.json')
const RAW = 'https://raw.githubusercontent.com/novaoc/rarebox-price-history/main'
const LOCAL = process.env.RAREBOX_DIR
const USD_TO_EUR = 0.92
const MIN_EUR = 1
const PERIODS = [1, 7, 30]
/** Opportunités : seuils pour ne garder que des signaux solides. */
const OPP_MIN_EUR = 20
const OPP_MIN_DAYS = 180
const OPP_MAX = 200

/** Même correspondance que src/utils/rareboxHistory.ts. */
const SET_KEY_ALIAS = { 'sv03.5': 'sv3pt5', me06: 'me6' }
/** Catégories TCGplayer : 3 = Pokémon, 85 = Pokémon Japon. */
const CATEGORY = { en: '3', jp: '85' }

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

function rareboxCardKey(number) {
  let raw = String(number).trim().toLowerCase().split('/')[0] ?? ''
  raw = raw.replace(/\s+/g, '')
  const promo = raw.match(/^([a-z]+)0*(\d+)$/i)
  if (promo) return `${promo[1]}${Number.parseInt(promo[2], 10)}`
  if (/^\d+$/.test(raw)) return String(Number.parseInt(raw, 10))
  return raw
}

function setLocation(set, groups) {
  const game = set.language === 'ja' ? 'pokemon-ja' : 'pokemon'
  const tcg = String(set.id).match(/^(en|jp)-(\d+)$/)
  if (tcg) {
    const key = groups?.[CATEGORY[tcg[1]]]?.[tcg[2]]
    return key ? { game, key } : null
  }
  return { game, key: (SET_KEY_ALIAS[set.id] ?? set.id).toLowerCase() }
}

function pickSeries(variants, printing) {
  if (!variants) return null
  const lower = Object.fromEntries(Object.keys(variants).map((k) => [k.toLowerCase(), k]))
  const p = String(printing || '').toLowerCase()
  const order = p.includes('1st')
    ? ['1st edition holofoil', '1st edition normal', '1st edition']
    : ['holofoil', 'normal', 'unlimited holofoil', 'unlimited']
  for (const name of order) {
    const real = lower[name]
    if (real && variants[real]?.length) return variants[real]
  }
  for (const [name, series] of Object.entries(variants)) {
    if (!name.toLowerCase().includes('reverse') && series?.length) return series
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

async function main() {
  const hunt = JSON.parse(await readFile(HUNT_FILE, 'utf8'))
  // Mêmes indicateurs que l'onglet « Investir » de la fiche (même fichier source).
  const invest = await import('../src/utils/investSignal.ts')
  const releaseDates = JSON.parse(
    await readFile(path.join(ROOT, 'src/data/setReleaseDates.json'), 'utf8'),
  )
  // Nombre de cartes par rareté dans chaque série (taux de tirage d'une carte précise).
  const rarityCount = new Map()
  for (const row of hunt.cards) {
    if (
      String(row[4] || '')
        .toLowerCase()
        .includes('reverse')
    )
      continue
    const key = `${hunt.sets[row[0]]?.id}|${row[10] ?? ''}`
    rarityCount.set(key, (rarityCount.get(key) ?? 0) + 1)
  }
  const opportunities = []
  const nowMs = Date.now()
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
      total: row[5],
      psa10: row[6],
      rarity: typeof row[10] === 'string' ? row[10] : '',
    })
    bySource.set(source, entry)
  }

  const out = []
  let lastDay = 0
  let setsRead = 0
  const queue = [...bySource.values()]
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const { loc, rows } = queue.shift()
      const file = await readJson(`data/${loc.game}/${loc.key}.json`)
      if (!file?.cards) continue
      setsRead += 1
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
      for (const { cardId, name, number, printing, rawUsd, setId, total, psa10, rarity } of rows) {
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
        // Opportunité d'achat ou de vente : historique long, carte assez chère, fiabilité bonne.
        if (eur >= OPP_MIN_EUR && day - sorted[0][0] >= OPP_MIN_DAYS) {
          const points = sorted.map(([d, v]) => ({
            date: new Date(d * 86400000).toISOString().slice(0, 10),
            value: v * USD_TO_EUR,
            recorded: true,
          }))
          const releaseDate = releaseDates[setId] ?? null
          const timing = invest.timingSignal(points, {
            now: nowMs,
            releaseDate: releaseDate && releaseDate.length >= 10 ? releaseDate : null,
          })
          if (
            timing.confidence === 'high' &&
            (timing.verdict === 'buy' || timing.verdict === 'sell')
          ) {
            const potential = invest.potentialSignal({
              name,
              rarity,
              setId,
              releaseDate,
              sameRarityCount: rarityCount.get(`${setId}|${rarity}`),
              psa10Pop: psa10 ?? null,
              psaTotal: total ?? null,
              now: nowMs,
            })
            const pot = potential.verdict === 'strong' ? 2 : potential.verdict === 'medium' ? 1 : 0
            opportunities.push({
              cardId,
              eur: Math.round(eur * 100) / 100,
              verdict: timing.verdict === 'buy' ? 'b' : 's',
              strength: timing.strength,
              pot,
              reasons: timing.reasons.slice(0, 2),
            })
          }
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

  // Classement : force du signal, puis potentiel, puis prix (une carte chère bouge moins par hasard).
  const rank = (a, b) => b.strength - a.strength || b.pot - a.pot || b.eur - a.eur
  // Achat : un signal fort sur une carte sans potentiel (rareté courante, réimprimée) ne suffit pas.
  const rankBuy = (a, b) => b.strength + b.pot - (a.strength + a.pot) || b.eur - a.eur
  const buys = opportunities
    .filter((o) => o.verdict === 'b' && o.pot >= 1)
    .sort(rankBuy)
    .slice(0, OPP_MAX)
  const sells = opportunities
    .filter((o) => o.verdict === 's')
    .sort(rank)
    .slice(0, OPP_MAX)
  await writeFile(
    path.join(ROOT, 'public/data/opportunities.json'),
    JSON.stringify({
      updated,
      source: 'TCGplayer (historique Rarebox / tcgcsv.com)',
      // [cardId, prix €, force du signal, potentiel 0-2, raisons]
      buy: buys.map((o) => [o.cardId, o.eur, o.strength, o.pot, o.reasons]),
      sell: sells.map((o) => [o.cardId, o.eur, o.strength, o.pot, o.reasons]),
    }),
  )
  console.log(`opportunities.json : ${buys.length} à acheter, ${sells.length} à vendre`)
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
