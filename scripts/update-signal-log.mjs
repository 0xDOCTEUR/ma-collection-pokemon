#!/usr/bin/env node
/**
 * Carnet des signaux : note chaque nouveau « acheter », « éviter » ou « vendre » à sa date, sur la
 * branche « data ». Rien n'est jamais réécrit : c'est ce qui permettra de vérifier le moteur
 * sur des mois qu'il n'a pas vus.
 *
 * Usage : node scripts/update-signal-log.mjs <dossier de la branche data>
 * Fichier : <dossier>/signal-log.json
 * { active: { cardId: verdict }, entries: [[date, modèle, cardId, verdict, prix €], ...] }
 */
import './ts-resolve.mjs'
import { existsSync } from 'node:fs'
import { readFile, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const { isSellSignal } = await import('../src/utils/opportunityEngine.ts')
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const dir = resolve(process.argv[2] || 'data-branch')
const snap = JSON.parse(await readFile(resolve(ROOT, 'public/data/opportunities.json'), 'utf8'))
const file = resolve(dir, 'signal-log.json')
const log = existsSync(file)
  ? JSON.parse(await readFile(file, 'utf8'))
  : { active: {}, entries: [] }
const active = {}
let added = 0
for (const row of snap.cards) {
  const [cardId, eur, base, regime, , ch3] = row
  if (base !== 'buy' && base !== 'avoid') continue
  const verdict = isSellSignal({ ch3, pastPeak: row[14] === 1 }, regime) ? 'sell' : base
  active[cardId] = verdict
  if (log.active[cardId] === verdict) continue
  log.entries.push([snap.updated, snap.model, cardId, verdict, eur])
  added += 1
}
await writeFile(file, JSON.stringify({ active, entries: log.entries }))
console.log(`Carnet des signaux : ${added} nouveaux, ${log.entries.length} au total`)
