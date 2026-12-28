import { describe, expect, it } from 'vitest'
import {
  allocateCosts,
  buildRows,
  cleanPurchase,
  importTable,
  mergeInventory,
  nextId,
  parseDate,
  parseCardList,
  parseEuro,
  guessKind,
  purchaseTitle,
  itemTitle,
  rarityGroup,
  summarize,
  type InvItem,
} from './inventory'

const lot = cleanPurchase({
  id: 'A006',
  date: '2026-11-20',
  price: 320,
  shipping: 0,
  fees: 22.38,
  items: [
    { id: 'a', label: 'Dracaufeu', qty: 1, ref: { set: 'sv03.5', num: '199', variant: 'normal' } },
    { id: 'b', label: 'Salamèche', qty: 1, ref: { set: 'sv03.5', num: '168', variant: 'normal' } },
  ],
})

const cote: Record<string, number> = { '199': 345.7, '168': 95.02 }
const siteValue = (it: InvItem) => (it.ref ? (cote[it.ref.num] ?? null) : null)

describe('inventaire', () => {
  it('lit les montants et dates au format français', () => {
    expect(parseEuro('1 234,56 €')).toBeCloseTo(1234.56)
    expect(parseEuro('22,38 €')).toBeCloseTo(22.38)
    expect(parseEuro('')).toBe(0)
    expect(parseDate('09/12/2026')).toBe('2026-12-09')
  })

  it('répartit un lot au prorata de la cote, frais compris', () => {
    const [a, b] = allocateCosts(lot, siteValue)
    expect(a + b).toBeCloseTo(342.38)
    expect(a / b).toBeCloseTo(345.7 / 95.02)
  })

  it('répartit au nombre de cartes sans aucune cote', () => {
    const p = cleanPurchase({
      price: 30,
      items: [
        { id: 'x', label: 'lot', qty: 2 },
        { id: 'y', label: 'autre', qty: 1 },
      ],
    })
    expect(allocateCosts(p, () => null)).toEqual([20, 10])
  })

  it('garde une part imposée', () => {
    const p = cleanPurchase({ ...lot, items: lot.items.map((it, i) => (i === 0 ? { ...it, costOverride: 300 } : it)) })
    const [a, b] = allocateCosts(p, siteValue)
    expect(a).toBe(300)
    expect(b).toBeCloseTo(42.38)
  })

  it('calcule la plus-value et le résumé', () => {
    const rows = buildRows([lot], siteValue)
    const s = summarize(rows)
    expect(s.invested).toBeCloseTo(342.38)
    expect(s.value).toBeCloseTo(440.72)
    expect(s.gain).toBeCloseTo(98.34)
  })

  it('compte une carte vendue en gain réalisé', () => {
    const sold = cleanPurchase({
      ...lot,
      items: [{ ...lot.items[0], sold: { date: '2026-12-30', price: 400, fees: 5 } }, lot.items[1]],
    })
    const s = summarize(buildRows([sold], siteValue))
    expect(s.soldCount).toBe(1)
    expect(s.realized).toBeGreaterThan(0)
    expect(s.cards).toBe(1)
  })

  it('importe un copier-coller Google Sheets et détaille les cartes 151', () => {
    const text = [
      'ID Achat\tDate\tType\tSerie\tDescription\tVendeur / site\tPrix payé (€)\tFrais livraison (€)\tAutres frais (€)\tCoût total (€)\tNb cartes\tCoût moyen / carte (€)\tNotes\tLien\t',
      'A001\t11/11/2026\tLot\t151\tLot 90 cartes CO / UNCO\tLeboncoin\t20,00 €\t\t4,69 €\t24,69 €\t90\t0,27 €\tDYLAN\t\tTRUE',
      'A022\t10/12/2026\tLot\t151\tCarabaffe #171 / Bulbizarre #MEW 166 / Psykokwak #175\tVinted\t150,00 €\t\t14,49 €\t164,49 €\t3\t54,83 €\tBourdon\t\tTRUE',
      'A017\t09/12/2026\tCarte seul\t151\tCarapuce 170/165\tLeboncoin\t90,00 €\t\t8,67 €\t98,67 €\t1\t98,67 €\tSB\t\tFALSE',
    ].join('\n')
    const { purchases } = importTable(text)
    expect(purchases).toHaveLength(3)
    const [a1, a22, a17] = purchases
    expect(a1.items).toHaveLength(1)
    expect(a1.items[0].qty).toBe(90)
    expect(a1.fees).toBeCloseTo(4.69)
    expect(a1.platform).toBe('Leboncoin')
    expect(a1.seller).toBe('DYLAN')
    expect(a22.items.map((i) => i.ref?.num)).toEqual(['171', '166', '175'])
    expect(a17.items[0].ref?.num).toBe('170')
    expect(a17.received).toBe(false)
  })

  it('donne le prochain identifiant et fusionne la synchro', () => {
    expect(nextId([lot])).toBe('A007')
    const merged = mergeInventory({ purchases: [lot] }, { purchases: [{ ...lot, price: 300 }] })
    expect(merged.purchases).toHaveLength(1)
    expect(merged.purchases[0].price).toBe(300)
  })

  it('ne fait pas revenir un achat supprimé sur un autre appareil', () => {
    const merged = mergeInventory({ purchases: [lot] }, { purchases: [], deleted: ['A006'] })
    expect(merged.purchases).toHaveLength(0)
    expect(merged.deleted).toEqual(['A006'])
  })
})

describe('liste de cartes collée', () => {
  it('lit des numéros, plages et quantités', () => {
    const r = parseCardList('2, 5, 8\n10-12\n25x2 170/165')
    expect(r.map((c) => `${c.num}${c.qty > 1 ? 'x' + c.qty : ''}`)).toEqual(['2', '5', '8', '10', '11', '12', '25x2', '170'])
    expect(r.every((c) => c.variant === 'normal')).toBe(true)
  })

  it('lit le format de Michel par blocs', () => {
    const r = parseCardList('1. Bloc Normales (63 cartes)\n2, 5, 8, 164\n\n2. Reverses\n004, 018, 019')
    expect(r.filter((c) => c.variant === 'normal').map((c) => c.num)).toEqual(['2', '5', '8', '164'])
    expect(r.filter((c) => c.variant === 'reverse').map((c) => c.num)).toEqual(['4', '18', '19'])
  })

  it('lit une carte par ligne avec son nom', () => {
    const r = parseCardList('4 — Salamèche (reverse)\n14 — Coconfort (reverse)\n150 — Mewtwo')
    expect(r).toEqual([
      { num: '4', variant: 'reverse', qty: 1 },
      { num: '14', variant: 'reverse', qty: 1 },
      { num: '150', variant: 'normal', qty: 1 },
    ])
  })

  it('compte les doublons', () => {
    const r = parseCardList('12, 12, 13')
    expect(r.find((c) => c.num === '12')?.qty).toBe(2)
  })
})

describe('état des cartes', () => {
  it('ajuste la cote selon l’état, NM par défaut', () => {
    const p = cleanPurchase({
      price: 100,
      items: [
        { id: 'n', label: 'Dracaufeu', qty: 1, ref: { set: 'sv03.5', num: '199', variant: 'normal' } },
        { id: 'e', label: 'Dracaufeu EX', qty: 1, condition: 'ex', ref: { set: 'sv03.5', num: '199', variant: 'normal' } },
      ],
    })
    expect(p.items[0].condition).toBeUndefined()
    const [nm, ex] = buildRows([p], siteValue)
    expect(nm.unit).toBeCloseTo(345.7)
    expect(ex.unit).toBeCloseTo(345.7 * 0.8)
    expect(ex.cost).toBeLessThan(nm.cost)
  })
})

describe('suffixes R et H', () => {
  it('lit « 15R » comme reverse et ne prend pas la ligne pour un titre', () => {
    const r = parseCardList('3, 4, 8, 15, 15R, 16R, 17, 19R, 22, 22R, 90, 90R, 107')
    expect(r.filter((c) => c.variant === 'reverse').map((c) => c.num)).toEqual(['15', '16', '19', '22', '90'])
    expect(r.filter((c) => c.variant === 'normal').map((c) => c.num)).toEqual(['3', '4', '8', '15', '17', '22', '90', '107'])
  })

  it('classe les raretés', () => {
    expect(rarityGroup('Commune')).toBe('commune')
    expect(rarityGroup('Peu Commune')).toBe('peu-commune')
    expect(rarityGroup('Double rare')).toBe('holo')
    expect(rarityGroup(null)).toBeNull()
  })
})

describe('type d’achat', () => {
  it('devine le type depuis le tableau', () => {
    expect(guessKind('Bundle', 'Bundle Regne delta', 60)).toBe('bundle')
    expect(guessKind('Carte seul', 'Carapuce 170/165', 1)).toBe('carte')
    expect(guessKind('Lot', 'Lot 90 cartes CO / UNCO', 90)).toBe('lot')
    expect(guessKind('', 'ETB 151', 1)).toBe('etb')
  })

  it('nomme l’achat selon son type', () => {
    const bundle = cleanPurchase({
      kind: 'bundle',
      series: 'AUTRE',
      items: [
        { id: '1', label: 'Herbizarre', qty: 1, ref: { set: 'me06', num: '3', variant: 'normal', name: 'Herbizarre', setName: 'Règne Delta' } },
        { id: '2', label: 'x', qty: 50, ref: { set: 'me06', num: '4', variant: 'normal', name: 'Florizarre', setName: 'Règne Delta' } },
      ],
    })
    expect(purchaseTitle(bundle, itemTitle)).toBe('Bundle Règne Delta')
    const lot = cleanPurchase({ kind: 'lot', series: '151', items: [{ id: '1', label: 'Lot 90 cartes', qty: 90 }] })
    expect(purchaseTitle(lot, itemTitle)).toBe('Lot de 90 cartes · 151')
    expect(purchaseTitle({ ...lot, title: 'Mon lot' }, itemTitle)).toBe('Mon lot')
  })
})

describe('gradation', () => {
  it('lit société et note', async () => {
    const { parseGrade, gradeText } = await import('./inventory')
    expect(parseGrade('PSA 10')).toEqual({ company: 'PSA', note: '10' })
    expect(parseGrade('pca 9,5')).toEqual({ company: 'PCA', note: '9.5' })
    expect(parseGrade('Collect Aura 10')).toEqual({ company: 'CollectAura', note: '10' })
    expect(parseGrade('CA 9,5')).toEqual({ company: 'CollectAura', note: '9.5' })
    expect(parseGrade('PCA 10+')).toEqual({ company: 'PCA', note: '10+' })
    expect(parseGrade('BGS 10 Black Label')).toEqual({ company: 'BGS', note: '10B' })
    expect(parseGrade('CGC Pristine 10')).toEqual({ company: 'CGC', note: '10P' })
    expect(parseGrade('PSA 9,5')).toEqual({ company: 'PSA', note: '9' })
    expect(gradeText('BGS', '10B')).toBe('BGS 10 Black Label')
    expect(parseGrade(gradeText('CCC', '10P'))).toEqual({ company: 'CCC', note: '10P' })
    expect(parseGrade('rien')).toBeNull()
    expect(gradeText('PCA', '9.5')).toBe('PCA 9,5')
  })
})

describe('série automatique', () => {
  it('reprend la série des cartes si vide', async () => {
    const { withSeries } = await import('./inventory')
    const base = { id: 'A1', date: '', series: '', platform: '', price: 1, shipping: 0, fees: 0, items: [] } as never as import('./inventory').InvPurchase
    const it = (setName: string) => ({ id: setName, label: '', qty: 1, ref: { set: 'x', num: '1', variant: 'normal' as const, setName } })
    expect(withSeries({ ...base, items: [it('Évolutions')] }).series).toBe('Évolutions')
    expect(withSeries({ ...base, items: [it('Évolutions'), it('151')] }).series).toBe('Évolutions + 151')
    expect(withSeries({ ...base, series: 'XY', items: [it('151')] }).series).toBe('XY')
  })
})

describe('recherche de carte', () => {
  it('trouve par numéro, #numéro, nom anglais et ignore la note', async () => {
    const { searchCatalog } = await import('./inventory')
    const cat = [
      { set: 'jp', setName: 'Shiny Treasure ex (JP)', num: '341', name: 'Mimiqui', alias: 'Mimikyu', image: null, eur: 16, reverseEur: null },
      { set: 'sv03.5', setName: '151', num: '199', name: 'Dracaufeu-ex', image: null, eur: 300, reverseEur: null },
    ]
    for (const q of ['341', '#341', 'Mimikyu #341 PSA10', 'mimiqui 341/190', 'Mimikyu'])
      expect(searchCatalog(cat, q).map((c) => c.num), q).toEqual(['341'])
  })
})

describe('recherche avec le total de la série', () => {
  it('« Hypotrempe 64 » montre les Hypotrempe si aucun n° 64', async () => {
    const { searchCatalog } = await import('./inventory')
    const cat = [
      { set: 'sv06.5', setName: 'Fable Nébuleuse', num: '067', name: 'Hypotrempe', image: null, eur: 22, reverseEur: null },
      { set: 'sv06.5', setName: 'Fable Nébuleuse', num: '010', name: 'Hypotrempe', image: null, eur: 0.1, reverseEur: null },
      { set: 'sv06.5', setName: 'Fable Nébuleuse', num: '064', name: 'Machinations de Xanthin', image: null, eur: 0.2, reverseEur: null },
    ]
    expect(searchCatalog(cat, 'Hypotrempe #64').map((c) => c.num)).toEqual(['067', '010'])
    expect(searchCatalog(cat, 'Hypotrempe 67').map((c) => c.num)).toEqual(['067'])
    expect(searchCatalog(cat, '64').map((c) => c.num)).toEqual(['064'])
  })
})

describe('recherche des promos', () => {
  it('« Amphinobi SWSH144 » trouve la promo', async () => {
    const { searchCatalog } = await import('./inventory')
    const cat = [
      { set: 'swshp', setName: 'Promos SWSH', num: 'SWSH144', name: 'Amphinobi', image: null, eur: 50, reverseEur: null },
      { set: 'sv03', setName: 'Flammes', num: '056', name: 'Amphinobi', image: null, eur: 1, reverseEur: null },
    ]
    expect(searchCatalog(cat, 'Amphinobi SWSH144').map((c) => c.num)).toEqual(['SWSH144'])
    expect(searchCatalog(cat, 'swsh144').map((c) => c.num)).toEqual(['SWSH144'])
    expect(searchCatalog(cat, 'Amphinobi GOLD STAR SWSH144').map((c) => c.num)).toEqual(['SWSH144'])
  })
})

describe('frais de plateforme', () => {
  it('suit les montants réels relevés', async () => {
    const { platformFee } = await import('./inventory')
    expect(platformFee('Leboncoin', 53.1)?.fee).toBe(3.35)
    expect(platformFee('Vinted', 45)?.fee).toBe(2.95)
    expect(platformFee('Vinted', 59)?.fee).toBe(3.65)
    expect(platformFee('Vinted', 10.1)?.fee).toBe(1.2)
  })
})

describe('titre libre', () => {
  it('« Amphinobi GX Shinny PSA 9 » propose l’Amphinobi-GX shiny en premier', async () => {
    const { searchCatalog } = await import('./inventory')
    const cat = [
      { set: 'sm115', setName: 'Destinées Occultes', num: 'SV69', name: 'Amphinobi-GX', image: null, eur: 40, reverseEur: null },
      { set: 'sm1', setName: 'Soleil et Lune', num: '130', name: 'Amphinobi-GX', image: null, eur: 60, reverseEur: null },
      { set: 'sv03', setName: 'Flammes', num: '056', name: 'Amphinobi', image: null, eur: 1, reverseEur: null },
    ]
    expect(searchCatalog(cat, 'Amphinobi GX Shinny PSA 9')[0]?.num).toBe('SV69')
  })
})

describe('fautes de frappe', () => {
  it('« Dracofeu » trouve Dracaufeu, le nom exact passe devant', async () => {
    const { searchCatalog } = await import('./inventory')
    const cat = [
      { set: 'a', setName: 'X', num: '6', name: 'Dracaufeu-ex', image: null, eur: 300, reverseEur: null },
      { set: 'b', setName: 'Y', num: '4', name: 'Dracaufeu', image: null, eur: 100, reverseEur: null },
      { set: 'c', setName: 'Z', num: '1', name: 'Salamèche', image: null, eur: 1, reverseEur: null },
    ]
    expect(searchCatalog(cat, 'Dracofeu').map((c) => c.num)).toEqual(['4', '6'])
    expect(searchCatalog(cat, 'Salamech').map((c) => c.num)).toEqual(['1'])
  })
})

describe('cartes hors achats', () => {
  it('retire de la collection ce qui est déjà dans un autre achat', async () => {
    const { unassignedCards } = await import('./inventory')
    const owned = [
      { set: 'sv03.5', num: '001', variant: 'normal' as const, qty: 2 },
      { set: 'sv03.5', num: '4', variant: 'normal' as const, qty: 1 },
      { set: 'sv03.5', num: '4', variant: 'reverse' as const, qty: 1 },
    ]
    const ref = (num: string, variant: 'normal' | 'reverse') => ({ set: 'sv03.5', num, variant })
    const purchases = [
      { id: 'A1', items: [{ id: 'a', label: '', qty: 1, ref: ref('1', 'normal') }, { id: 'b', label: '', qty: 1, ref: ref('4', 'normal') }] },
      { id: 'A2', items: [{ id: 'c', label: '', qty: 1, ref: ref('4', 'reverse') }] },
    ] as never
    expect(unassignedCards(owned, purchases, 'A2')).toEqual([
      { set: 'sv03.5', num: '001', variant: 'normal', qty: 1 },
      { set: 'sv03.5', num: '4', variant: 'reverse', qty: 1 },
    ])
  })
})

describe('cartes sans reverse', () => {
  it('reconnaît les ex et les illustrations', async () => {
    const { hasNoReverse } = await import('./inventory')
    expect(hasNoReverse('Double rare')).toBe(true)
    expect(hasNoReverse('Illustration spéciale rare')).toBe(true)
    expect(hasNoReverse('Commune')).toBe(false)
    expect(hasNoReverse('Rare')).toBe(false)
    expect(hasNoReverse(null)).toBe(false)
  })
})
