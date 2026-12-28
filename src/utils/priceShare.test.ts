import { describe, expect, it } from 'vitest'
import { reportsOf } from './priceShare'
import { cleanPurchase } from './inventory'

const ref = { set: 'sv03.5', num: '150', variant: 'normal' as const, name: 'Mewtwo' }

describe('partage des prix', () => {
  it('donne le prix unitaire port et frais compris pour une seule carte', async () => {
    const p = cleanPurchase({
      id: 'A001',
      date: '2026-12-28',
      platform: 'Vinted',
      price: 70,
      shipping: 4,
      fees: 4.2,
      items: [{ id: 'x', label: 'Mewtwo', qty: 1, ref }],
    })
    const [r] = await reportsOf(p)
    expect(r.type).toBe('achat')
    expect(r.price_eur).toBe(78.2)
    expect(r.month).toBe('2026-12')
    expect(r).not.toHaveProperty('seller')
  })

  it('ignore les lots et les cartes non reliées', async () => {
    const lot = cleanPurchase({
      id: 'A002',
      price: 100,
      items: [
        { id: 'a', label: 'A', qty: 1, ref },
        { id: 'b', label: 'B', qty: 1, ref },
      ],
    })
    expect(await reportsOf(lot)).toEqual([])
    const free = cleanPurchase({ id: 'A003', price: 10, items: [{ id: 'c', label: 'Lot', qty: 1 }] })
    expect(await reportsOf(free)).toEqual([])
  })

  it('ajoute la vente, frais déduits', async () => {
    const p = cleanPurchase({
      id: 'A004',
      date: '2026-10-01',
      price: 50,
      items: [{ id: 'd', label: 'Mewtwo', qty: 1, ref, sold: { date: '2026-12-01', price: 80, fees: 5 } }],
    })
    const rows = await reportsOf(p)
    expect(rows.map((r) => [r.type, r.price_eur])).toEqual([
      ['achat', 50],
      ['vente', 75],
    ])
    expect(rows[0].id).not.toBe(rows[1].id)
  })
})
