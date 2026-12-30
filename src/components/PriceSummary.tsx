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
  nmGroup = null,
  valo = null,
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
  /** Groupe Near Mint des annonces récupérées (ventes, annonces), pour la fiabilité. */
  nmGroup?: { soldCount: number; soldMean: number | null; count: number; median: number | null } | null
  /** Prix ValoTCG rapporté par l'extension. */
  valo?: { eur: number | null; confidence: string | null; sales: number | null } | null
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

  const trust = market ? reliability(market.eur, nmGroup, cote, valo?.eur ?? null) : null
  return (
    <section className="price-summary" aria-label="Résumé des prix">
      <div className="price-summary-main">
        {market ? (
          <>
            <span className="price-summary-label">Prix</span>
            <strong>
              {market.sold ? '' : '≈ '}
              {formatEuro(Math.round(market.eur * 100) / 100)}
            </strong>
            <small>Near Mint · {market.sold ? 'ventes eBay' : 'annonces'}</small>
            {trust ? (
              <span className={`trust-badge is-${trust.level}`} title={trust.why.join('\n')}>
                <i aria-hidden="true">{trust.level === 'high' ? '▮▮▮' : trust.level === 'mid' ? '▮▮▯' : '▮▯▯'}</i>
                Fiabilité {trust.level === 'high' ? 'élevée' : trust.level === 'mid' ? 'moyenne' : 'faible'}
              </span>
            ) : null}
            {trust?.sources.length ? <small className="trust-sources">{trust.sources.join(' · ')}</small> : null}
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
          {psa10Fr != null || (psa10 != null && psa10 < market.eur * 40) ? (
            <div className="price-chip is-psa">
              <span>PSA 10</span>
              <strong>{formatEuro((psa10Fr ?? psa10)!)}</strong>
              <small>{psa10Fr != null ? 'ventes' : 'US'}</small>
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

/**
 * Fiabilité du prix Near Mint, façon « recoupement » : on part des ventes eBay, et la fiabilité
 * monte quand les autres sources (annonces en vente, cote Cardmarket) disent la même chose
 * (écart de 30 % au plus).
 */
function reliability(
  eur: number,
  g: { soldCount: number; soldMean: number | null; count: number; median: number | null } | null,
  cote: number | null,
  valo: number | null = null,
): { level: 'high' | 'mid' | 'low'; why: string[]; sources: string[] } {
  const near = (v: number | null | undefined) => v != null && v > 0 && Math.abs(v / eur - 1) <= 0.3
  const sold = g?.soldCount ?? 0
  const asking = g && g.count - sold > 0 ? g.median : null
  const agree = [asking != null && (g!.count - sold) >= 2 && near(asking), near(cote), near(valo)].filter(Boolean).length
  const why: string[] = []
  const sources: string[] = []
  if (sold) sources.push(`${sold} vente${sold > 1 ? 's' : ''} eBay ${formatEuro(g!.soldMean ?? eur)}`)
  if (asking != null) sources.push(`annonces ${formatEuro(asking)}`)
  if (valo) sources.push(`ValoTCG ${formatEuro(valo)}`)
  if (cote) sources.push(`Cardmarket ${formatEuro(cote)}`)
  why.push(sold ? `${sold} vente${sold > 1 ? 's' : ''} eBay conclue${sold > 1 ? 's' : ''}` : 'Aucune vente conclue : prix tiré des annonces')
  if (asking != null) why.push(near(asking) ? 'Les annonces en vente confirment le prix' : 'Les annonces en vente sont loin de ce prix')
  if (valo) why.push(near(valo) ? 'ValoTCG confirme le prix' : 'ValoTCG est loin de ce prix')
  if (cote) why.push(near(cote) ? 'La cote Cardmarket confirme le prix' : 'La cote Cardmarket (toutes langues) est loin de ce prix')
  const level = sold >= 5 && agree >= 1 ? 'high' : sold >= 3 || (sold >= 1 && agree >= 1) || ((g?.count ?? 0) >= 3 && agree >= 1) ? 'mid' : 'low'
  return { level, why, sources }
}
