#!/usr/bin/env node
/**
 * Construit public/data/sets/<id>.json pour des séries françaises absentes du catalogue
 * (ex. ME03, ME04, ME05), depuis l'API TCGdex, au même format que me06.json.
 *
 * Usage : node scripts/fetch-tcgdex-sets.mjs me03 me04 me05
 * Sans argument : toutes les séries de la série « me » qui n'ont pas encore de fichier.
 */
import { existsSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.tcgdex.net/v2/fr'
const OUT_DIR = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/sets')
const today = new Date().toISOString().slice(0, 10).replaceAll('-', '/')

async function getJson(url, tries = 4) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url)
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`${res.status} ${url}`)
      return await res.json()
    } catch (err) {
      if (i === tries - 1) throw err
      await new Promise((r) => setTimeout(r, 1000 * (i + 1)))
    }
  }
}

const round = (n) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.round(n * 100) / 100 : null
const price = (eur, usd, source) =>
  eur == null && usd == null ? null : { eur, usd, source, updatedAt: today }

async function buildSet(setId) {
  const set = await getJson(`${API}/sets/${setId}`)
  if (!set?.cards?.length) {
    console.warn(`${setId} : introuvable ou sans cartes chez TCGdex`)
    return null
  }
  const printedTotal = set.cardCount?.official ?? set.cards.length
  const out = []
  const missingImages = []
  const queue = [...set.cards]
  const workers = Array.from({ length: 8 }, async () => {
    while (queue.length) {
      const brief = queue.shift()
      const c = await getJson(`${API}/cards/${brief.id}`).catch(() => null)
      if (!c) continue
      const cm = c.pricing?.cardmarket ?? {}
      const tp = c.pricing?.tcgplayer ?? {}
      const tpNormal = tp.normal ?? tp.holofoil ?? tp['holo'] ?? null
      const tpReverse = tp['reverse-holofoil'] ?? tp.reverse ?? null
      const usdToEur = 0.92
      const number = String(Number(c.localId) || c.localId)
      // Pas encore d'image française (cartes secrètes récentes) : image anglaise, sinon japonaise.
      let img = c.image
      if (!img) {
        const en = await getJson(`https://api.tcgdex.net/v2/en/cards/${brief.id}`).catch(() => null)
        img = en?.image
      }
      if (!img) missingImages.push(brief.id)
      img ??= `https://assets.tcgdex.net/fr/me/${setId}/${c.localId}`
      const hasReverse = Boolean(c.variants?.reverse)
      out.push({
        id: `${setId}-${number}`,
        setId,
        tcgdexId: c.id,
        name: c.name,
        number,
        localId: c.localId,
        rarity: c.rarity ?? null,
        artist: c.illustrator ?? null,
        types: c.types ?? [],
        imageSmall: `${img}/low.webp`,
        imageLarge: `${img}/high.webp`,
        hasReverse,
        hasNormal: c.variants?.normal !== false || !hasReverse,
        prices: tpNormal?.marketPrice
          ? price(round(tpNormal.marketPrice * usdToEur), round(tpNormal.marketPrice), 'tcgplayer')
          : { eur: null, usd: null, source: null, updatedAt: today },
        reversePrices: tpReverse?.marketPrice
          ? price(
              round(tpReverse.marketPrice * usdToEur),
              round(tpReverse.marketPrice),
              'tcgplayer',
            )
          : null,
        printedTotal,
        cardmarketPrices: price(round(cm.trend ?? cm.avg), null, 'cardmarket'),
        reverseCardmarketPrices: hasReverse
          ? price(round(cm['trend-holo'] ?? cm['avg-holo']), null, 'cardmarket')
          : null,
      })
    }
  })
  await Promise.all(workers)
  out.sort((a, b) => Number(a.localId) - Number(b.localId) || a.localId.localeCompare(b.localId))
  await mkdir(OUT_DIR, { recursive: true })
  await writeFile(resolve(OUT_DIR, `${setId}.json`), JSON.stringify(out))
  if (missingImages.length) console.log(`${setId} : sans image ${missingImages.join(', ')}`)
  console.log(
    `${setId} « ${set.name} » : ${out.length} cartes (officielles ${printedTotal}), logo ${set.logo ?? '—'}, sortie ${set.releaseDate ?? '—'}`,
  )
  return set
}

let ids = process.argv.slice(2)
if (ids.length === 0) {
  const serie = await getJson(`${API}/series/me`)
  ids = (serie?.sets ?? [])
    .map((s) => s.id)
    .filter((id) => !existsSync(resolve(OUT_DIR, `${id}.json`)))
  console.log('Séries trouvées sans fichier :', ids.join(', ') || 'aucune')
}
for (const id of ids) await buildSet(id)
