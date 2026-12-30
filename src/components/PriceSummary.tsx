import { useEffect, useState } from 'react'
import { formatEuro } from '../api/pokemon'
import { fetchPsaPrices } from '../utils/advicePrice'
import type { FrListing } from './FrenchMarket'

/**
 * Résumé des prix en haut de la fiche : la cote, puis trois repères (annonce FR, vente FR, PSA 10).
 * Chaque prix n'apparaît qu'ici ; le détail est dans les onglets.
 */
export function PriceSummary({
  cote,
  market = null,
  psa10Fr = null,
  nmFrom = null,
  cardId,
  frListing,
  ebayFr,
  cardmarketUrl,
  ebayUrl,
}: {
  cote: number | null
  /** Prix Near Mint tiré des ventes / annonces françaises (recherche d'annonces faite). */
  market?: { eur: number; sold: boolean } | null
  /** Prix d'une PSA 10 en France (ventes / annonces récupérées, ou ventes FR relevées). */
  psa10Fr?: number | null
  /** Annonce Near Mint la moins chère parmi les annonces récupérées. */
  nmFrom?: number | null
  cardId: string
  frListing: FrListing | null
  ebayFr: { median: number | null; sales: number | null } | null
  cardmarketUrl?: string
  ebayUrl: string
}) {
  const [psa10, setPsa10] = useState<number | null>(null)
  useEffect(() => {
    let alive = true
    setPsa10(null)
    fetchPsaPrices(cardId)
      .then((q) => alive && setPsa10(q?.rows.find((r) => r.label === 'PSA 10')?.eur ?? null))
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [cardId])

  return (
    <section className="price-summary" aria-label="Résumé des prix">
      <div className="price-summary-main">
        {market ? (
          <>
            <span className="price-summary-label">Prix en France</span>
            <strong>
              {market.sold ? '' : '≈ '}
              {formatEuro(Math.round(market.eur * 100) / 100)}
            </strong>
            <small>Near Mint, {market.sold ? 'ventes eBay en France' : 'annonces en France'}</small>
          </>
        ) : (
          <>
            <span className="price-summary-label">Cote</span>
            <strong>{cote != null ? formatEuro(cote) : '—'}</strong>
            <small>Cardmarket, toutes langues</small>
          </>
        )}
      </div>
      {market ? (
        // Prix France affiché : seulement ce qui ajoute une info (moins cher à vendre, PSA 10).
        <div className="price-summary-chips">
          {nmFrom != null ? (
            <div className="price-chip" title="Annonce Near Mint la moins chère (Vinted, Leboncoin, eBay)">
              <span>À vendre dès</span>
              <strong>{formatEuro(nmFrom)}</strong>
              <small>Near Mint</small>
            </div>
          ) : null}
          {psa10Fr != null || psa10 != null ? (
            <div className="price-chip is-psa">
              <span>PSA 10</span>
              <strong>{formatEuro((psa10Fr ?? psa10)!)}</strong>
              <small>{psa10Fr != null ? 'en France' : 'ventes US'}</small>
            </div>
          ) : null}
        </div>
      ) : (
      <div className="price-summary-chips">
          {frListing?.low != null ? (
            <a
              className="price-chip"
              href={cardmarketUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Annonce française la moins chère en Near Mint"
            >
              <span>À vendre en FR</span>
              <strong>{formatEuro(frListing.low)}</strong>
              <small>Near Mint, relevé ↗</small>
            </a>
          ) : null}
          {ebayFr?.median != null ? (
            <a
              className="price-chip"
              href={ebayUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Prix médian des ventes eBay en France"
            >
              <span>Vendue en FR</span>
              <strong>{formatEuro(ebayFr.median)}</strong>
              <small>{ebayFr.sales ?? '?'} ventes eBay ↗</small>
            </a>
          ) : (
            // Pas de ventes relevées pour cette carte : lien direct vers les dernières ventes.
            <a
              className="price-chip"
              href={ebayUrl}
              target="_blank"
              rel="noopener noreferrer"
              title="Ventes eBay conclues en France, les plus récentes d'abord"
            >
              <span>Vendue en FR</span>
              <strong>eBay</strong>
              <small>dernières ventes ↗</small>
            </a>
          )}
          {psa10 != null ? (
            <div className="price-chip is-psa">
              <span>PSA 10</span>
              <strong>{formatEuro(psa10)}</strong>
              <small>ventes US</small>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
