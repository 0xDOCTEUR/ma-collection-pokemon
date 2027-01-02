import { describe, expect, it, vi } from 'vitest'
import { cached } from './cache'
import { bestPrice, type PriceRecord } from './index'

const record = (source: PriceRecord['source'], price: number, condition: string | null = null): PriceRecord => ({
  cardId: 'sv03.5:199',
  price,
  source,
  currency: 'EUR',
  condition,
  updatedAt: null,
})

describe('prix', () => {
  it('préfère les ventes du bon état à la cote', () => {
    const records = [record('cardmarket', 300), record('annonces-ventes', 280, 'nm'), record('annonces-ventes', 100, 'pl')]
    expect(bestPrice(records)?.price).toBe(280)
    expect(bestPrice(records, 'ex')?.price).toBe(300)
  })

  it('n’appelle la source qu’une fois pour deux demandes simultanées', async () => {
    const load = vi.fn(async () => 5)
    const both = await Promise.all([cached('t', 1000, load), cached('t', 1000, load)])
    expect(both).toEqual([5, 5])
    expect(load).toHaveBeenCalledTimes(1)
  })
})
