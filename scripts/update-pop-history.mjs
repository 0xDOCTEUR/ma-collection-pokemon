#!/usr/bin/env node
/**
 * Historique quotidien de la population PSA (nombre de cartes notées) de chaque carte,
 * gardé sur la branche « data », et fichier dérivé pour le site :
 * public/data/pop-growth.json = nouvelles cartes notées sur 7 et 30 jours.
 *
 * Une carte qui reçoit beaucoup de nouvelles notes est une carte que les gens achètent
 * et envoient chez PSA : c'est une vraie mesure de demande (gratuite).
 *
 * Usage : node scripts/update-pop-history.mjs <dossier de la branche data>
 * Fichier : <dossier>/pop-history.json
 * { days: [jour epoch, ...], cards: { "cardId|version": [total noté | null, ...] } }
 */
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const KEEP_DAYS = 120
/** En dessous, la carte n'est presque jamais envoyée : inutile de la suivre. */
const MIN_TOTAL = 20

async function main() {
  const dir = resolve(process.argv[2] || 'data-branch')
  const hunt = JSON.parse(await readFile(resolve(ROOT, 'public/data/psa-hunt.json'), 'utf8'))
  const day = Math.floor(Date.now() / 86400000)

  const historyPath = resolve(dir, 'pop-history.json')
  const history = existsSync(historyPath)
    ? JSON.parse(await readFile(historyPath, 'utf8'))
    : { days: [], cards: {} }

  let col = history.days.indexOf(day)
  if (col === -1) {
    history.days.push(day)
    col = history.days.length - 1
    for (const id of Object.keys(history.cards)) history.cards[id].push(null)
  }
  const width = history.days.length
  // Lignes : [setIdx, cardId, name, number, printing, total, psa10, ...]
  for (const row of hunt.cards) {
    const total = row[5]
    if (!Number.isFinite(total) || total < MIN_TOTAL) continue
    const id = `${row[1]}|${row[4] || ''}`
    if (!history.cards[id]) history.cards[id] = new Array(width).fill(null)
    history.cards[id][col] = total
  }

  // On ne garde que les KEEP_DAYS derniers jours.
  const drop = Math.max(0, history.days.length - KEEP_DAYS)
  if (drop) {
    history.days = history.days.slice(drop)
    for (const id of Object.keys(history.cards)) history.cards[id] = history.cards[id].slice(drop)
  }
  await writeFile(historyPath, JSON.stringify(history))

  // Croissance sur 7 et 30 jours (par rapport au relevé le plus ancien dans la fenêtre).
  const days = history.days
  const last = days.length - 1
  const colAtLeast = (n) => {
    const target = days[last] - n
    let best = -1
    for (let i = 0; i <= last; i++) if (days[i] >= target) return i === last ? best : i
    return best
  }
  const c7 = colAtLeast(7)
  const c30 = colAtLeast(30)
  const growth = {}
  let kept = 0
  for (const [id, values] of Object.entries(history.cards)) {
    const now = values[last]
    if (now == null) continue
    const from = (c) => {
      if (c < 0) return null
      for (let i = c; i < last; i++) if (values[i] != null) return now - values[i]
      return null
    }
    const g7 = from(c7)
    const g30 = from(c30)
    if ((g7 ?? 0) <= 0 && (g30 ?? 0) <= 0) continue
    growth[id] = [g7, g30]
    kept += 1
  }
  const out = {
    updated: new Date(day * 86400000).toISOString().slice(0, 10),
    since: new Date(days[0] * 86400000).toISOString().slice(0, 10),
    days: days.length,
    cards: growth,
  }
  await writeFile(resolve(ROOT, 'public/data/pop-growth.json'), JSON.stringify(out))
  console.log(
    `Population PSA : ${Object.keys(history.cards).length} cartes suivies, ${days.length} jours (depuis ${out.since}), ${kept} en hausse`,
  )
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
