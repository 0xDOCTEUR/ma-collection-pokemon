import { useEffect, useState } from 'react'
import type { PokemonCard } from '../types'
import { buyLinksForCard, cardBuyQuery, encodeQuery } from '../utils/marketplace'

interface Listing {
  condition: string
  low: number | null
  median: number | null
  offers: number | null
}
interface VariantPrices {
  cmTrend: number | null
  cmAvg30: number | null
  cmLow: number | null
  frListings: { observedAt: string; conditions: Listing[] } | null
  ebayFr: {
    median: number | null
    sales: number | null
    days: number | null
    observedAt: string
  } | null
  usEur: number | null
  observedAt: string | null
}
interface ValoFile {
  fetchedAt: string
  cards: Record<string, { name: string; variants: Record<string, VariantPrices> }>
}

const cache = new Map<string, Promise<ValoFile | null>>()

function loadSet(setId: string): Promise<ValoFile | null> {
  let req = cache.get(setId)
  if (!req) {
    req = fetch(`${import.meta.env.BASE_URL}data/valotcg/${setId}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<ValoFile>) : null))
      .catch(() => null)
    cache.set(setId, req)
  }
  return req
}

const euro = (n: number | null | undefined) =>
  n == null ? '—' : n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

const CONDITION_LABEL: Record<string, string> = {
  MT: 'Mint',
  NM: 'Near Mint',
  EX: 'Excellent',
  GD: 'Good',
  LP: 'Light played',
  PL: 'Played',
  PO: 'Poor',
}

const shortDate = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : ''

/** Marché français d'une carte : annonces FR par état et ventes eBay en France (ValoTCG). */
export function FrenchMarket({ card }: { card: PokemonCard }) {
  const [file, setFile] = useState<ValoFile | null>(null)
  useEffect(() => {
    let alive = true
    setFile(null)
    loadSet(card.setId).then((f) => alive && setFile(f))
    return () => {
      alive = false
    }
  }, [card.setId])
  const entry = file?.cards[String(Number(card.number) || card.number)]
  const v = entry?.variants.default
  if (!v || (!v.frListings && !v.ebayFr && v.cmTrend == null)) return null
  const listings = (v.frListings?.conditions ?? []).filter((c) => c.low != null).slice(0, 3)
  // Fiche Cardmarket de la carte (les annonces) et ventes terminées sur eBay.fr.
  const cardmarketUrl = buyLinksForCard(card).find((l) => l.id === 'cardmarket')?.url
  const ebaySoldUrl = `https://www.ebay.fr/sch/i.html?_nkw=${encodeQuery(
    cardBuyQuery(card, 'ebay'),
  )}&LH_Sold=1&LH_Complete=1`

  return (
    <section className="fr-market panel-lite" aria-label="Marché français">
      <h3>Marché français</h3>
      {listings.length ? (
        <div className="fr-market-row">
          <span className="fr-market-label">
            Annonces FR les moins chères
            <small> · {shortDate(v.frListings?.observedAt)}</small>
          </span>
          <ul className="fr-market-listings">
            {listings.map((l) => (
              <li key={l.condition}>
                <a
                  href={cardmarketUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title="Voir les annonces sur Cardmarket (filtre « Français » et l'état)"
                >
                  <span>{CONDITION_LABEL[l.condition] ?? l.condition}</span>
                  <strong>{euro(l.low)}</strong>
                  {l.offers ? (
                    <small>
                      {l.offers} annonce{l.offers > 1 ? 's' : ''} ↗
                    </small>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {v.ebayFr?.median != null ? (
        <div className="fr-market-row">
          <a
            className="fr-market-label fr-market-link"
            href={ebaySoldUrl}
            target="_blank"
            rel="noopener noreferrer"
          >
            Ventes eBay en France ↗
          </a>
          <span>
            <strong>{euro(v.ebayFr.median)}</strong>
            <small>
              {' '}
              médiane de {v.ebayFr.sales ?? '?'} vente{(v.ebayFr.sales ?? 0) > 1 ? 's' : ''} sur{' '}
              {v.ebayFr.days ?? 30} jours
            </small>
          </span>
        </div>
      ) : null}
      {v.cmTrend != null ? (
        <div className="fr-market-row">
          <span className="fr-market-label">Cote Cardmarket (toutes langues)</span>
          <span>
            <strong>{euro(v.cmTrend)}</strong>
            {v.cmAvg30 != null ? <small> · moyenne 30 j {euro(v.cmAvg30)}</small> : null}
          </span>
        </div>
      ) : null}
      <p className="fr-market-source">
        Données ValoTCG · relevé du {shortDate(v.observedAt ?? file?.fetchedAt)}
      </p>
    </section>
  )
}
