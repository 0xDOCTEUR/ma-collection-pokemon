#!/usr/bin/env node
/**
 * Petit fichier pour le fond animé : nom + langue de chaque carte déjà dans bubbles.json.
 * Évite d'attendre les gros fichiers de notes PSA au chargement de la page.
 */
import { readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const BUBBLES_FILE = path.join(ROOT, 'public/data/bubbles.json')
const HUNT_FILE = path.join(ROOT, 'public/data/psa-hunt.json')
const FRENCH_FILE = path.join(ROOT, 'public/data/psa-french.json')
const OUT_FILE = path.join(ROOT, 'public/data/bubble-backdrop.json')

function indexHunt(file, into) {
  if (!file?.cards || !file?.sets) return
  for (const row of file.cards) {
    const set = file.sets[row[0]]
    const cardId = row[1]
    const name = row[2]
    if (!set || !cardId || !name || into.has(cardId)) continue
    into.set(cardId, { name, setId: set.id, language: set.language })
  }
}

async function readJson(file) {
  return JSON.parse(await readFile(file, 'utf8'))
}

const bubbles = await readJson(BUBBLES_FILE)
const names = new Map()
indexHunt(await readJson(HUNT_FILE), names)
try {
  indexHunt(await readJson(FRENCH_FILE), names)
} catch {
  /* le fond peut vivre sans les cartes françaises */
}

const cards = []
for (const row of bubbles.cards ?? []) {
  const cardId = row[0]
  const meta = names.get(cardId)
  if (!meta) continue
  cards.push([cardId, meta.name, meta.setId, meta.language, row[1], row[2], row[3], row[4], row[5]])
}

await writeFile(OUT_FILE, JSON.stringify({ cards }))
console.log(`bubble-backdrop.json : ${cards.length} cartes`)
