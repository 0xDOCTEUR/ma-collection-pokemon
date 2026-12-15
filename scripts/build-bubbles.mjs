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

function pct(now, then) {
  if (!then || then <= 0) return null
  return Math.round(((now - then) / then) * 1000) / 10
}

async function main() {
  const hunt = JSON.parse(await readFile(HUNT_FILE, 'utf8'))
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
    if (String(printing || '').toLowerCase().includes('reverse')) continue
    seen.add(cardId)
    const set = hunt.sets[setIndex]
    const loc = set && setLocation(set, groups)
    if (!loc) continue
    const source = `${loc.game}/${loc.key}`
    const entry = bySource.get(source) ?? { loc, rows: [] }
    entry.rows.push({ cardId, name, number, printing, rawUsd: row[8] })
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
      for (const { cardId, number, printing, rawUsd } of rows) {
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
        out.push({ cardId, day, eur: Math.round(eur * 100) / 100, changes, activity })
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

  const updated = new Date(lastDay * 86400000).toISOString().slice(0, 10)
  const payload = {
    updated,
    source: 'TCGplayer (historique Rarebox / tcgcsv.com)',
    usdToEur: USD_TO_EUR,
    periods: PERIODS,
    // [cardId, prix €, variation 24 h %, 7 j %, 30 j %, changements de prix sur 30 j]
    cards: fresh.map((c) => [c.cardId, c.eur, ...c.changes, c.activity]),
  }
  await writeFile(OUT_FILE, JSON.stringify(payload))
  console.log(`bubbles.json : ${fresh.length} cartes, ${setsRead} séries, prix du ${updated}`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
