/**
 * Prix PSA 9 et PSA 8 des cartes candidates au gradage (onglet Marché, « Cartes à faire
 * grader »). Le catalogue du jour ne donne que le PSA 10 : on lit la fiche de chaque carte
 * candidate sur CardPrice (gratuit), une fois par jour.
 *
 * Sortie : public/data/psa9.json
 *   { updated, cards: { "<cardId>": [psa9Usd, psa8Usd] } }
 */
import { readFileSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'

const HUNT = 'public/data/psa-hunt.json'
const OUT = 'public/data/psa9.json'
const USD_TO_EUR = JSON.parse(
  readFileSync(new URL('../src/data/fx.json', import.meta.url), 'utf8'),
).usdToEur
const CONCURRENCY = 8

// Candidats un peu plus larges que les filtres de l'onglet, pour que les réglages restent libres.
const MIN_GRADED = 150
const MIN_RAW_EUR = 5
const MIN_MULTIPLE = 2

function positive(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

async function getJson(url, tries = 3) {
  for (let attempt = 1; attempt <= tries; attempt += 1) {
    try {
      const res = await fetch(url, {
        headers: { accept: 'application/json' },
        signal: AbortSignal.timeout(20000),
      })
      if (res.ok) return await res.json()
      if (res.status !== 429 && res.status < 500) return null
    } catch {
      /* nouvel essai */
    }
    await new Promise((r) => setTimeout(r, 800 * attempt))
  }
  return null
}

const hunt = JSON.parse(await readFile(HUNT, 'utf8'))
let previous = {}
try {
  previous = JSON.parse(await readFile(OUT, 'utf8')).cards ?? {}
} catch {
  /* premier passage */
}

// Une ligne par carte : la version la plus envoyée chez PSA (hors reverse et hors FR).
const best = new Map()
for (const row of hunt.cards) {
  const [setIdx, cardId, , , printing, total, psa10, psa10Usd, rawUsd] = row
  const set = hunt.sets[setIdx]
  if (!set || set.language === 'fr' || /reverse/i.test(printing)) continue
  if (positive(rawUsd) == null || positive(psa10Usd) == null) continue
  const prev = best.get(cardId)
  if (!prev || total > prev.total) best.set(cardId, { cardId, total, psa10, psa10Usd, rawUsd })
}
const candidates = [...best.values()].filter(
  (c) =>
    c.total >= MIN_GRADED &&
    c.rawUsd * USD_TO_EUR >= MIN_RAW_EUR &&
    c.psa10Usd / c.rawUsd >= MIN_MULTIPLE,
)
console.log(`${candidates.length} cartes candidates au gradage`)

const cards = {}
let ok = 0
let next = 0
async function worker() {
  while (next < candidates.length) {
    const c = candidates[next]
    next += 1
    const id = c.cardId.replace(/^me06-/, 'me6-')
    const detail = await getJson(`https://api.cardprice.com/api/card/${encodeURIComponent(id)}`)
    const graded = detail?.graded
    // Un PSA 9 égal (ou presque) au PSA 10 est une erreur de cote : on ne le garde pas.
    let psa9 = positive(graded?.grade9)
    let psa8 = positive(graded?.grade8)
    if (psa9 != null && psa9 >= c.psa10Usd * 0.9) psa9 = null
    if (psa8 != null && psa8 >= c.psa10Usd * 0.9) psa8 = null
    if (psa9 != null || psa8 != null) {
      cards[c.cardId] = [psa9, psa8]
      ok += 1
    } else if (previous[c.cardId]) {
      cards[c.cardId] = previous[c.cardId]
    }
  }
}
await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()))
console.log(`${ok} cartes avec un prix PSA 9 / PSA 8 (${Object.keys(cards).length} au total)`)

if (Object.keys(cards).length < Object.keys(previous).length * 0.8) {
  console.log('Trop peu de prix par rapport à la veille : fichier conservé')
} else {
  await writeFile(OUT, JSON.stringify({ updated: new Date().toISOString().slice(0, 10), cards }))
  console.log(`${OUT} écrit`)
}
