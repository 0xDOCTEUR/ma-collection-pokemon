#!/usr/bin/env node
/**
 * Contrôle des prix série par série : compare le prix Cardmarket du jour
 * (cartes françaises, fr-prices.json) au prix américain de la même carte
 * (psa-hunt.json, converti en euros). Affiche, par série, la médiane du
 * rapport FR/US et les cartes aux écarts suspects (×4 ou plus).
 */
import { readFileSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { resolve, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const USD_TO_EUR = JSON.parse(
  readFileSync(new URL('../src/data/fx.json', import.meta.url), 'utf8'),
).usdToEur

function numKey(n) {
  return String(n)
    .trim()
    .replace(/^0+(?=\d)/, '')
    .toLowerCase()
}

function median(values) {
  const v = [...values].sort((a, b) => a - b)
  if (!v.length) return null
  const m = Math.floor(v.length / 2)
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
}

async function main() {
  const fr = JSON.parse(await readFile(resolve(ROOT, 'public/data/fr-prices.json'), 'utf8'))
  const hunt = JSON.parse(await readFile(resolve(ROOT, 'public/data/psa-hunt.json'), 'utf8'))
  const table = await readFile(resolve(ROOT, 'src/utils/frenchSets.ts'), 'utf8')
  const huntToTcgdex = new Map(
    [...table.matchAll(/"([^"]+)": \{ tcgdexId: "([^"]+)", name: "([^"]*)"/g)].map((m) => [
      m[1],
      { tcgdex: m[2], name: m[3] },
    ]),
  )

  const frPrice = new Map()
  for (const row of fr.cards) {
    const setId = fr.sets[row[2]]?.id
    const eur = row[4] ?? row[5]
    if (setId && eur) frPrice.set(`${setId}|${numKey(row[3])}`, { eur, name: row[1] })
  }

  const bySet = new Map()
  for (const row of hunt.cards) {
    const set = hunt.sets[row[0]]
    if (!set || set.language !== 'en') continue
    // Version normale seulement (pas reverse, Poké Ball, Master Ball, tampons…).
    if (row[4]) continue
    const meta = huntToTcgdex.get(set.id)
    const usd = row[8]
    if (!meta || !usd) continue
    const hit = frPrice.get(`${meta.tcgdex}|${numKey(row[3])}`)
    if (!hit) continue
    const us = usd * USD_TO_EUR
    if (us < 1 && hit.eur < 1) continue
    const list = bySet.get(meta.name) ?? []
    list.push({ name: hit.name, number: row[3], fr: hit.eur, us, ratio: hit.eur / us })
    bySet.set(meta.name, list)
  }

  let totalCards = 0
  let totalOutliers = 0
  const lines = []
  for (const [name, list] of bySet) {
    const ratios = list.filter((c) => c.us >= 2).map((c) => c.ratio)
    const outliers = list.filter(
      (c) => (c.fr >= 5 || c.us >= 5) && (c.ratio >= 4 || c.ratio <= 0.25),
    )
    totalCards += list.length
    totalOutliers += outliers.length
    lines.push({ name, n: list.length, med: median(ratios), outliers })
  }
  lines.sort((a, b) => b.outliers.length - a.outliers.length)
  console.log(
    `Contrôle des prix : ${totalCards} cartes comparées, ${totalOutliers} écarts ×4 ou plus`,
  )
  for (const l of lines) {
    console.log(
      `  ${l.name} : ${l.n} cartes, rapport FR/US médian ${l.med ? l.med.toFixed(2) : '—'}, ${l.outliers.length} écart(s)`,
    )
    for (const o of l.outliers
      .sort((a, b) => Math.max(b.ratio, 1 / b.ratio) - Math.max(a.ratio, 1 / a.ratio))
      .slice(0, 4)) {
      console.log(`      ${o.name} #${o.number} : FR ${o.fr} € / US ${o.us.toFixed(2)} €`)
    }
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
