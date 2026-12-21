#!/usr/bin/env node
/**
 * Audit lecture seule du catalogue : public/data/psa-hunt.json
 * et les cartes telles que l’appli les construit (même regroupement
 * que buildCatalogSetCards). N’écrit rien, ne corrige rien.
 */
import { readFile } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PRICE_GAP = 50

function numKey(n) {
  return String(n ?? '')
    .trim()
    .replace(/^0+(?=\d)/, '')
    .toLowerCase()
}

function isReversePrinting(printing) {
  return /reverse/i.test(printing ?? '')
}

function cardImageUrl(cardId) {
  if (!cardId || String(cardId).startsWith('fr:')) return null
  return `https://api.cardprice.com/images/cards/${encodeURIComponent(cardId)}.png`
}

function expand(file) {
  const cards = []
  file.cards.forEach((row, index) => {
    const set = file.sets[row[0]]
    if (!set) return
    cards.push({
      key: `${row[0]}-${row[1]}-${row[4]}-${index}`,
      set,
      cardId: row[1],
      name: row[2],
      number: row[3],
      printing: row[4] ?? '',
      total: row[5],
      psa10: row[6],
      psa10Usd: row[7],
      rawUsd: row[8],
      slug: row[9],
      rarity: typeof row[10] === 'string' ? row[10] : '',
    })
  })
  return { ...file, cards }
}

/** Même regroupement que src/utils/collectionSets.ts → buildCatalogSetCards. */
function buildCatalogSetCards(setId, hunt) {
  const rowsForSet = hunt.cards.filter((c) => c.set.id === setId)
  const byCardId = new Map()
  for (const row of rowsForSet) {
    const list = byCardId.get(row.cardId) ?? []
    list.push(row)
    byCardId.set(row.cardId, list)
  }
  const productsByNumber = new Map()
  for (const [cardId, rows] of byCardId.entries()) {
    const num = numKey(rows[0].number)
    const list = productsByNumber.get(num) ?? []
    list.push(cardId)
    productsByNumber.set(num, list)
  }
  const cards = []
  for (const [cardId, rows] of byCardId.entries()) {
    const siblings = productsByNumber.get(numKey(rows[0].number)) ?? [cardId]
    const masterRow = rows.find((r) => /master\s*ball/i.test(r.printing)) ?? null
    const pokeRow = rows.find((r) => /pok[eé]\s*ball/i.test(r.printing)) ?? null
    const baseRows = rows.filter((r) => r.printing === '')
    let variantLabel = null
    let variantRow = null
    if (siblings.length > 1) {
      if (masterRow) {
        variantLabel = 'Master Ball'
        variantRow = masterRow
      } else if (pokeRow) {
        variantLabel = 'Poké Ball'
        variantRow = pokeRow
      } else if (
        rows.some((r) => isReversePrinting(r.printing)) &&
        siblings.some((id) => (byCardId.get(id) ?? []).some((r) => /master\s*ball/i.test(r.printing)))
      ) {
        variantLabel = 'Poké Ball'
        variantRow = rows.find((r) => isReversePrinting(r.printing)) ?? null
      } else if (baseRows.length === 0) {
        variantLabel = 'Variante'
      }
    }
    const reverseRow = variantRow ? null : (rows.find((r) => isReversePrinting(r.printing)) ?? null)
    const normalCandidates = rows.filter((r) => !isReversePrinting(r.printing))
    const primary =
      variantRow ??
      [...normalCandidates].sort(
        (a, b) => (a.printing === '' ? -1 : 0) - (b.printing === '' ? -1 : 0) || b.total - a.total,
      )[0] ??
      rows[0]
    const image = cardImageUrl(cardId) ?? ''
    const normalUsd = primary.rawUsd
    const reverseUsd = reverseRow?.rawUsd ?? null
    cards.push({
      id: cardId,
      setId,
      name: primary.name + (variantLabel ? ` (${variantLabel})` : ''),
      number: primary.number,
      rarity: primary.rarity || 'Autre',
      printing: primary.printing,
      imageSmall: image,
      hasReverse: reverseRow != null,
      usd: normalUsd,
      reverseUsd,
      rows,
    })
  }
  return cards
}

function blobOf(card, set) {
  return `${card.name} ${card.number} ${card.rarity} ${card.printing ?? ''} ${set?.name ?? ''}`
}

function isSpecialText(text) {
  return /jumbo|oversize|oversized|not tournament legal/i.test(text)
}

function money(n) {
  return n == null ? '—' : `$${Number(n).toFixed(2)}`
}

function take(list, n = 12) {
  return list.slice(0, n)
}

async function main() {
  const raw = JSON.parse(await readFile(resolve(ROOT, 'public/data/psa-hunt.json'), 'utf8'))
  const hunt = expand(raw)
  const setsById = new Map(hunt.sets.map((s) => [s.id, s]))

  const huntDupes = []
  const huntSeen = new Map()
  for (const row of hunt.cards) {
    const key = `${row.set.id}|${row.name}|${row.number}|${row.printing}`
    const prev = huntSeen.get(key)
    if (prev) huntDupes.push({ set: row.set.id, name: row.name, number: row.number, printing: row.printing, ids: [prev.cardId, row.cardId] })
    else huntSeen.set(key, row)
  }

  const noImage = []
  const catalogDupes = []
  const absurd = []
  const specials = []
  const catalogSets = hunt.sets.filter((s) => s.language !== 'fr')

  for (const set of catalogSets) {
    const cards = buildCatalogSetCards(set.id, hunt)
    if (cards.length === 0) continue

    const byNameNum = new Map()
    for (const card of cards) {
      if (!card.imageSmall) {
        noImage.push({ set: set.id, setName: set.name, id: card.id, name: card.name, number: card.number })
      }
      const dupKey = `${card.name}|${numKey(card.number)}`
      const list = byNameNum.get(dupKey) ?? []
      list.push(card)
      byNameNum.set(dupKey, list)

      const text = blobOf(card, set)
      if (isSpecialText(text) || /jumbo cards|miscellaneous|world championship decks/i.test(set.name)) {
        specials.push({
          set: set.id,
          setName: set.name,
          name: card.name,
          number: card.number,
          rarity: card.rarity,
          usd: card.usd,
        })
      }

      const prices = card.rows.map((r) => r.rawUsd).filter((n) => typeof n === 'number' && n > 0)
      const baseRow = card.rows.find((r) => r.printing === '') ?? card.rows[0]
      const baseUsd = baseRow?.rawUsd
      if (baseUsd > 0) {
        for (const row of card.rows) {
          if (!(row.rawUsd > 0) || row === baseRow) continue
          const hi = Math.max(baseUsd, row.rawUsd)
          const lo = Math.min(baseUsd, row.rawUsd)
          if (hi / lo >= PRICE_GAP) {
            absurd.push({
              kind: 'ecart-x50-contre-carte-de-base',
              set: set.id,
              setName: set.name,
              name: card.name,
              number: card.number,
              base: baseUsd,
              variant: row.printing || 'normale',
              variantUsd: row.rawUsd,
              ratio: Math.round(hi / lo),
            })
          }
        }
      }
      if (card.usd > 0 && card.reverseUsd > 0 && card.usd === card.reverseUsd) {
        absurd.push({
          kind: 'prix-variante-identique-a-la-normale',
          set: set.id,
          setName: set.name,
          name: card.name,
          number: card.number,
          usd: card.usd,
        })
      }
      if (prices.length >= 2) {
        const hi = Math.max(...prices)
        const lo = Math.min(...prices)
        if (hi / lo >= PRICE_GAP) {
          absurd.push({
            kind: 'ecart-x50-impressions',
            set: set.id,
            setName: set.name,
            name: card.name,
            number: card.number,
            low: lo,
            high: hi,
            ratio: Math.round(hi / lo),
            printings: card.rows.map((r) => `${r.printing || 'normale'}=${money(r.rawUsd)}`).join(', '),
          })
        }
      }
    }

    for (const group of byNameNum.values()) {
      if (group.length < 2) continue
      catalogDupes.push({
        set: set.id,
        setName: set.name,
        name: group[0].name,
        number: group[0].number,
        ids: group.map((c) => c.id),
        prices: group.map((c) => money(c.usd)),
      })
    }

    // Prix d’une variante recopié sur une autre carte : même montant au centime,
    // noms différents, et au moins ×50 par rapport à la carte de base la moins chère du groupe.
    const byPrice = new Map()
    for (const card of cards) {
      for (const row of card.rows) {
        if (!(row.rawUsd > 1)) continue
        const key = row.rawUsd.toFixed(2)
        const list = byPrice.get(key) ?? []
        list.push({ card, row })
        byPrice.set(key, list)
      }
    }
    for (const [price, group] of byPrice) {
      const names = new Set(group.map((g) => `${g.card.name}|${g.card.number}`))
      if (names.size < 2) continue
      const bases = group
        .map((g) => g.card.rows.find((r) => r.printing === '')?.rawUsd)
        .filter((n) => n > 0)
      const cheapestBase = bases.length ? Math.min(...bases) : null
      if (!(cheapestBase > 0) || Number(price) / cheapestBase < PRICE_GAP) continue
      absurd.push({
        kind: 'prix-variante-recopie-sur-une-autre-carte',
        set: set.id,
        setName: set.name,
        price: Number(price),
        cheapestBase,
        cards: [...names].map((n) => n.replace('|', ' ')),
      })
    }
  }

  const jumbo = specials.filter((c) => /jumbo/i.test(`${c.setName} ${c.name} ${c.rarity}`))
  const oversize = specials.filter((c) => /oversize/i.test(`${c.setName} ${c.name} ${c.rarity}`))
  const illegal = specials.filter((c) => /not tournament legal/i.test(`${c.name} ${c.rarity}`))

  const absurdByKind = {}
  for (const row of absurd) absurdByKind[row.kind] = (absurdByKind[row.kind] ?? 0) + 1
  const catalogDupesBySet = {}
  for (const row of catalogDupes) catalogDupesBySet[row.setName] = (catalogDupesBySet[row.setName] ?? 0) + 1

  const report = {
    source: raw.sourceName,
    fetchedAt: raw.fetchedAt,
    huntSets: hunt.sets.length,
    huntRows: hunt.cards.length,
    catalogSets: catalogSets.length,
    duplicatesHuntExact: huntDupes.length,
    duplicatesCatalogNameNumber: catalogDupes.length,
    duplicatesCatalogBySet: Object.fromEntries(
      Object.entries(catalogDupesBySet).sort((a, b) => b[1] - a[1]).slice(0, 12),
    ),
    cardsWithoutImage: noImage.length,
    absurdPrices: absurd.length,
    absurdByKind,
    jumbo: jumbo.length,
    oversize: oversize.length,
    notTournamentLegal: illegal.length,
    samples: {
      duplicatesCatalogNameNumber: take(catalogDupes, 20),
      duplicatesHuntExact: take(huntDupes, 10),
      cardsWithoutImage: take(noImage, 15),
      absurdPrices: take(absurd, 25),
      jumbo: take(jumbo, 10),
      oversize: take(oversize, 10),
      notTournamentLegal: take(illegal, 10),
    },
  }

  console.log(JSON.stringify(report, null, 2))
}

await main()
