#!/usr/bin/env node
/**
 * Prix Cardmarket (en euros) de TOUTES les cartes françaises, via l'API TCGdex.
 *
 * Écrit public/data/fr-prices.json :
 * {
 *   updated, source,
 *   sets: [{ id, name }],
 *   cards: [[tcgdexId, nom, setIndex, numéro, tendance €, moyenne 30 j €, prix bas €, moyenne 7 j €, image,
 *            reverse tendance, reverse moyenne 30 j, rareté, produit TCGplayer]]
 * }
 * Lancé chaque matin par le workflow de publication. ~20 000 cartes : une
 * requête par carte, en parallèle limité, avec reprises en cas d'erreur.
 */
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const API = 'https://api.tcgdex.net/v2/fr'
const API_EN = 'https://api.tcgdex.net/v2/en'
const OUT = resolve(dirname(fileURLToPath(import.meta.url)), '../public/data/fr-prices.json')
const CONCURRENCY = Number(process.env.FR_PRICES_CONCURRENCY || 16)
const MIN_CARDS = 2000
/**
 * Sous-séries sans aucun prix Cardmarket chez TCGdex (Galerie de Galar, Coffres Étincelants,
 * Galeries des Dresseurs…) : prix Cardmarket repris de l'API gratuite pokemontcg.io.
 * Clé = série pokemontcg.io, valeur = identifiant TCGdex utilisé par le site.
 */
const PTCG_SUBSETS = {
  swsh12pt5gg: 'swsh12.5gg',
  swsh12tg: 'swsh12tg',
  swsh11tg: 'swsh11tg',
  swsh10tg: 'swsh10tg',
  swsh9tg: 'swsh9tg',
  cel25c: 'cel25cc',
  swsh45sv: 'swsh4.5sv',
  sma: 'sma',
}
/** Séries anglaises sans équivalent français chez TCGdex. */
const EXTRA_EN_SETS = ['sma']

async function getJson(url, tries = 4) {
  let last
  for (let i = 0; i < tries; i += 1) {
    try {
      const res = await fetch(url, { headers: { accept: 'application/json' } })
      if (res.status === 404) return null
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return await res.json()
    } catch (error) {
      last = error
      await new Promise((r) => setTimeout(r, 500 * 2 ** i))
    }
  }
  throw last
}

function num(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0
    ? Math.round(value * 100) / 100
    : null
}

async function pool(items, worker) {
  let next = 0
  let done = 0
  const runners = Array.from({ length: CONCURRENCY }, async () => {
    while (next < items.length) {
      const i = next
      next += 1
      await worker(items[i], i)
      done += 1
      if (done % 2000 === 0) console.log(`  ${done}/${items.length} cartes`)
    }
  })
  await Promise.all(runners)
}

async function main() {
  const started = Date.now()
  const setList = (await getJson(`${API}/sets`)) ?? []
  console.log(`${setList.length} séries françaises`)

  const sets = []
  const jobs = []
  const frLocal = new Map()
  await pool(setList, async (brief) => {
    const set = await getJson(`${API}/sets/${encodeURIComponent(brief.id)}`).catch(() => null)
    if (!set?.cards?.length) return
    const index = sets.length
    sets.push({ id: set.id, name: set.name, serie: set.serie?.id ?? null, logo: set.logo ?? null })
    if (/^(me0[5-9]|30th)/.test(set.id))
      console.log(`Logo ${set.id} (${set.name}) : ${set.logo ?? 'aucun'}`)
    for (const card of set.cards) {
      jobs.push({ id: card.id, name: card.name, localId: card.localId, image: card.image, index })
    }
    frLocal.set(set.id, {
      index,
      ids: new Set(set.cards.map((c) => String(c.localId).toLowerCase())),
    })
  })
  console.log(`${jobs.length} cartes à interroger`)

  // Cartes absentes de la version française chez TCGdex (Galerie de Galar GG, Coffres
  // Étincelants SV, Trainer Gallery…) : même produit Cardmarket, on prend la fiche anglaise.
  const enTargets = [...new Set([...frLocal.keys(), ...EXTRA_EN_SETS])]
  let extra = 0
  await pool(enTargets, async (setId) => {
    const set = await getJson(`${API_EN}/sets/${encodeURIComponent(setId)}`).catch(() => null)
    if (!set?.cards?.length) return
    let target = frLocal.get(setId)
    if (!target) {
      const index = sets.length
      sets.push({
        id: set.id,
        name: set.name,
        serie: set.serie?.id ?? null,
        logo: set.logo ?? null,
      })
      target = { index, ids: new Set() }
      frLocal.set(setId, target)
    }
    for (const card of set.cards) {
      if (target.ids.has(String(card.localId).toLowerCase())) continue
      jobs.push({
        id: card.id,
        name: card.name,
        localId: card.localId,
        image: card.image,
        index: target.index,
        api: API_EN,
      })
      extra += 1
    }
  })
  console.log(`+ ${extra} cartes prises dans la version anglaise (absentes en français)`)

  /** Identifiant du produit TCGplayer d'une fiche TCGdex (taille standard), ou null. */
function tcgplayerId(card) {
  for (const v of card?.variants_detailed ?? []) {
    if (v?.size && v.size !== 'Standard') continue
    const id = v?.thirdParty?.tcgplayer
    if (Number.isFinite(id) && id > 0) return id
  }
  const tp = card?.pricing?.tcgplayer
  for (const k of Object.keys(tp ?? {})) {
    const id = tp[k]?.productId
    if (Number.isFinite(id) && id > 0) return id
  }
  return null
}

const rows = []
  let failed = 0
  const retry = []
  const priceJob = async (job) => {
    let card
    try {
      card = await getJson(`${job.api ?? API}/cards/${encodeURIComponent(job.id)}`)
    } catch {
      failed += 1
      return
    }
    const cm = card?.pricing?.cardmarket
    // Pas de prix sur la fiche française : on retente avec la fiche anglaise (même produit).
    if (!cm) {
      if (!job.api) retry.push({ ...job, api: API_EN })
      return
    }
    // Version holo quand elle existe et que la normale n'a pas de prix.
    const trend = num(cm.trend) ?? num(cm['trend-holo'])
    const avg30 = num(cm.avg30) ?? num(cm['avg30-holo'])
    const low = num(cm.low) ?? num(cm['low-holo'])
    const avg7 = num(cm.avg7) ?? num(cm['avg7-holo'])
    if (trend == null && avg30 == null && low == null) return
    // Sans image française chez TCGdex : chemin de l'image anglaise de la même carte.
    const serie = sets[job.index]?.serie
    const image =
      job.image ??
      (serie ? `https://assets.tcgdex.net/en/${serie}/${sets[job.index].id}/${job.localId}` : null)
    // Version reverse (« holo » chez TCGdex quand la normale a son propre prix) : pour le master set.
    const revTrend = num(cm.trend) != null ? num(cm['trend-holo']) : null
    const revAvg30 = num(cm.avg30) != null ? num(cm['avg30-holo']) : null
    rows.push([
      job.id,
      job.name,
      job.index,
      job.localId,
      trend,
      avg30,
      low,
      avg7,
      image,
      revTrend,
      revAvg30,
      // Rareté (inventaire : distinguer communes, peu communes et holos).
      card.rarity ?? null,
      // Produit TCGplayer : son image sert de secours quand TCGdex n'a pas de visuel.
      tcgplayerId(card),
    ])
  }
  await pool(jobs, priceJob)
  const before = rows.length
  await pool(retry, priceJob)
  console.log(
    `  ${retry.length} cartes sans prix en français, ${rows.length - before} trouvées en anglais`,
  )

  let ptcg = 0
  for (const [ptcgId, siteId] of Object.entries(PTCG_SUBSETS)) {
    // API lente et limitée sans clé : on espace les appels et on insiste un peu.
    await new Promise((r) => setTimeout(r, 1500))
    const data = await getJson(
      `https://api.pokemontcg.io/v2/cards?q=set.id:${ptcgId}&pageSize=250&select=id,name,number,rarity,cardmarket,images`,
      6,
    ).catch((error) => {
      console.log(`  pokemontcg.io ${ptcgId} : ${error?.message ?? error}`)
      return null
    })
    const list = data?.data ?? []
    if (!list.length) {
      console.log(`  pokemontcg.io ${ptcgId} : rien`)
      continue
    }
    let index = sets.findIndex((set) => set.id === siteId)
    if (index === -1) {
      index = sets.length
      sets.push({ id: siteId, name: ptcgId, serie: null, logo: null })
    }
    for (const card of list) {
      const p = card.cardmarket?.prices
      if (!p) continue
      const trend = num(p.trendPrice) ?? num(p.reverseHoloTrend)
      const avg30 = num(p.avg30)
      const low = num(p.lowPrice)
      const avg7 = num(p.avg7)
      if (trend == null && avg30 == null && low == null) continue
      rows.push([
        `${siteId}-${card.number}`,
        card.name,
        index,
        card.number,
        trend,
        avg30,
        low,
        avg7,
        card.images?.small ?? null,
        num(p.trendPrice) != null ? num(p.reverseHoloTrend) : null,
        num(p.avg30) != null ? num(p.reverseHoloAvg30) : null,
        card.rarity ?? null,
        null,
      ])
      ptcg += 1
    }
  }
  console.log(`  ${ptcg} cartes de sous-séries prises sur pokemontcg.io`)
  // Contrôle du lien direct Cardmarket utilisé par les boutons « Acheter ».
  try {
    const r = await fetch('https://prices.pokemontcg.io/cardmarket/sv3pt5-199', {
      redirect: 'manual',
    })
    console.log(`  lien Cardmarket direct : ${r.status} → ${r.headers.get('location')}`)
  } catch (error) {
    console.log(`  lien Cardmarket direct : échec ${error?.message ?? error}`)
  }

  console.log(`${rows.length} cartes avec un prix Cardmarket (${failed} échecs)`)
  // Contrôle des numéros spéciaux (Galerie de Galar, Coffre Étincelant, promos).
  for (const [setId, prefix] of [
    ['swsh12.5gg', 'GG'],
    ['sma', 'SV'],
    ['swsh4.5sv', 'SV'],
    ['swsh9tg', 'TG'],
    ['svp', ''],
    ['swshp', 'SWSH'],
  ]) {
    const n = rows.filter(
      (r) => sets[r[2]]?.id === setId && String(r[3]).toUpperCase().startsWith(prefix),
    ).length
    console.log(`  contrôle ${setId} ${prefix || '*'} : ${n} cartes avec prix`)
  }
  if (rows.length < MIN_CARDS) {
    throw new Error(`Trop peu de prix (${rows.length}) : fichier non écrit`)
  }

  rows.sort((a, b) => String(a[0]).localeCompare(String(b[0])))

  // Logos des séries japonaises (un seul appel : la liste des séries TCGdex en japonais).
  const jaLogos = {}
  try {
    const jaSets = await getJson('https://api.tcgdex.net/v2/ja/sets')
    for (const set of jaSets ?? []) if (set?.id && set.logo) jaLogos[set.id] = set.logo
  } catch (error) {
    console.log(`  logos japonais : échec ${error?.message ?? error}`)
  }
  console.log(`  ${Object.keys(jaLogos).length} logos de séries japonaises`)

  await mkdir(dirname(OUT), { recursive: true })
  await writeFile(
    OUT,
    JSON.stringify({
      updated: new Date().toISOString().slice(0, 10),
      source: 'Cardmarket via TCGdex',
      sets,
      cards: rows,
      jaLogos,
    }),
  )
  console.log(`fr-prices.json écrit en ${Math.round((Date.now() - started) / 1000)} s`)
  // Contrôle rapide dans le journal : les plus chères et quelques repères.
  const top = [...rows].sort((a, b) => (b[4] ?? 0) - (a[4] ?? 0)).slice(0, 15)
  for (const r of top) {
    console.log(`  ${r[4]} € (moy. 30 j ${r[5]} €) · ${r[1]} #${r[3]} · ${sets[r[2]]?.name}`)
  }
  for (const id of ['sv03.5-199', 'sv03.5-006', 'swsh7-215', 'base1-4']) {
    const r = rows.find((x) => x[0] === id)
    if (r) console.log(`  repère ${id} : ${r[4]} € (moy. 30 j ${r[5]} €, bas ${r[6]} €) · ${r[1]}`)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
