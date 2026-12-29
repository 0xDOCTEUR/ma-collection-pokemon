// Illustrateurs des cartes (pokemontcg.io, mêmes identifiants que psa-hunt.json : « xy12-100 »).
// Sert au scanner : « Illus. 5ban Graphics » lu sur la carte aide à retrouver la bonne.
// Sortie compacte : { artists: [noms], cards: { "xy12-100": index } }.
import { mkdirSync, writeFileSync } from 'node:fs'

const OUT = 'public/data/artists.json'
const headers = process.env.POKEMONTCG_API_KEY ? { 'X-Api-Key': process.env.POKEMONTCG_API_KEY } : {}

async function getPage(page, attempt = 1) {
  const url = `https://api.pokemontcg.io/v2/cards?select=id,artist&pageSize=250&page=${page}&orderBy=id`
  try {
    const res = await fetch(url, { headers })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } catch (error) {
    if (attempt >= 8) throw error
    // pokemontcg.io renvoie parfois des erreurs 500 passagères : on patiente de plus en plus.
    await new Promise((r) => setTimeout(r, 5000 * attempt))
    return getPage(page, attempt + 1)
  }
}

const artists = []
const index = new Map()
const cards = {}
let page = 1
let total = Infinity
const failed = []
while ((page - 1) * 250 < total) {
  let data
  try {
    data = await getPage(page)
  } catch (error) {
    // Page toujours en erreur : on la saute plutôt que de tout perdre.
    console.warn(`page ${page} sautée : ${error.message}`)
    failed.push(page)
    if (total === Infinity || failed.length > 10) throw error
    page += 1
    continue
  }
  total = data.totalCount ?? 0
  for (const card of data.data ?? []) {
    const name = (card.artist || '').trim()
    if (!name) continue
    if (!index.has(name)) {
      index.set(name, artists.length)
      artists.push(name)
    }
    cards[card.id] = index.get(name)
  }
  console.log(`page ${page} — ${Object.keys(cards).length}/${total}`)
  page += 1
  await new Promise((r) => setTimeout(r, 300))
}

if (Object.keys(cards).length < total * 0.8) throw new Error('Trop peu de cartes : rien écrit')
if (failed.length) console.warn(`Pages sautées : ${failed.join(', ')}`)
mkdirSync('public/data', { recursive: true })
writeFileSync(OUT, JSON.stringify({ fetchedAt: new Date().toISOString().slice(0, 10), artists, cards }))
console.log(`${artists.length} illustrateurs, ${Object.keys(cards).length} cartes → ${OUT}`)
