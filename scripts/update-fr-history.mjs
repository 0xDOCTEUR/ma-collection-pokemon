#!/usr/bin/env node
/**
 * Ajoute le relevé du jour (public/data/fr-prices.json) à l'historique des prix
 * Cardmarket des cartes françaises, gardé sur la branche « data » du dépôt.
 *
 * Usage : node scripts/update-fr-history.mjs <dossier de la branche data>
 * Fichier : <dossier>/fr-history.json
 * { days: [jour epoch, ...], cards: { tcgdexId: [prix tendance en centimes | null, ...] } }
 * Une colonne par jour sur les 120 derniers jours, puis une par semaine, sans limite : il faut
 * plusieurs années de prix français pour juger une série.
 */
import { existsSync } from 'node:fs'
import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const KEEP_DAYS = 120

async function main() {
  const dir = resolve(process.argv[2] || 'data-branch')
  const snapshotPath = resolve(ROOT, 'public/data/fr-prices.json')
  if (!existsSync(snapshotPath)) throw new Error('fr-prices.json absent : rien à ajouter')
  const snap = JSON.parse(await readFile(snapshotPath, 'utf8'))
  const day = Math.floor(Date.parse(`${snap.updated}T00:00:00Z`) / 86400000)

  const historyPath = resolve(dir, 'fr-history.json')
  const history = existsSync(historyPath)
    ? JSON.parse(await readFile(historyPath, 'utf8'))
    : { days: [], cards: {} }

  // Même jour déjà présent : on remplace la colonne.
  let col = history.days.indexOf(day)
  if (col === -1) {
    history.days.push(day)
    col = history.days.length - 1
    for (const id of Object.keys(history.cards)) history.cards[id].push(null)
  }
  for (const row of snap.cards) {
    const [id, , , , trend, avg30] = row
    const price = trend ?? avg30
    if (!history.cards[id]) history.cards[id] = new Array(history.days.length).fill(null)
    history.cards[id][col] = price == null ? null : Math.round(price * 100)
  }

  // Ordre chronologique ; au-delà de la fenêtre, on garde le dernier relevé de chaque semaine.
  const order = history.days.map((d, i) => [d, i]).sort((a, b) => a[0] - b[0])
  const recent = order.at(-1)[0] - KEEP_DAYS
  const week = (d) => Math.floor(d / 7)
  const keep = order.filter(
    ([d], k) => d > recent || k === order.length - 1 || week(d) !== week(order[k + 1][0]),
  )
  const days = keep.map(([d]) => d)
  const cards = {}
  for (const [id, values] of Object.entries(history.cards)) {
    const next = keep.map(([, i]) => values[i] ?? null)
    if (next.some((v) => v != null)) cards[id] = next
  }

  await mkdir(dir, { recursive: true })
  await writeFile(historyPath, JSON.stringify({ days, cards }))
  console.log(`Historique FR : ${days.length} relevé(s), ${Object.keys(cards).length} cartes`)
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
