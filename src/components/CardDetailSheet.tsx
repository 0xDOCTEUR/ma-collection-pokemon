import { betterPopUrl, ebaySoldUrl, englishCardName } from '../utils/generations'
import { GradedEditor } from './GradedEditor'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import { PokemonLink } from './NavLinks'
import { useEffect, useId, useMemo, useState, type ReactNode } from 'react'
import {
  fetchCardmarketLive,
  formatCardmarketPrice,
  formatEuro,
  formatTcgPrice,
  tcgEuroValue,
  euroValue,
} from '../api/pokemon'
import type {
  CardmarketLiveStats,
  CardStatus,
  CardVariant,
  PokemonCard,
  PriceRangeDays,
  PriceHistoryPoint,
} from '../types'
import { buildVisualVariants } from '../utils/cardVariants'
import { buyLinksForCard, cardBuyQuery } from '../utils/marketplace'
import { buildTrendPoints, recordPriceSnapshot } from '../utils/priceHistory'
import { PriceTrendChart } from './PriceTrendChart'
import { AdvicePrices } from './AdvicePrices'
import { CardImageLightbox } from './CardImageLightbox'
import { PotentialStamp } from './PotentialStamp'
import type { CardPotential } from '../utils/psaHunt'
import {
  MIN_POPULATION_SAMPLE,
  formatCount,
  formatGemRate,
  primaryPrinting,
  printingLabel,
  type PsaPrinting,
} from '../utils/population'

interface Props {
  card: PokemonCard
  onClose: () => void
  population: PsaPrinting[] | null
  rank: number | null
  comparableCount: number
  sourceUrl: string | null
  sourceName: string
  censusDate: string | null
  frenchSourceUrl?: string | null
  frenchSourceName?: string | null
  frenchCensusDate?: string | null
  potential?: CardPotential | null
  /** État confirmé après un scan, pour le prix conseillé sans note. */
  scannedCondition?: string | null
  normalStatus?: CardStatus
  reverseStatus?: CardStatus
  onSetStatus?: (variant: CardVariant, status: CardStatus) => void
  listActions?: ReactNode
}

export function CardDetailSheet({
  card,
  onClose,
  population,
  rank,
  comparableCount,
  potential = null,
  scannedCondition = null,
  normalStatus = 'missing',
  reverseStatus = 'missing',
  onSetStatus,
  listActions = null,
}: Props) {
  const titleId = useId()
  const [range, setRange] = useState<PriceRangeDays>(1825)
  const [stats, setStats] = useState<CardmarketLiveStats | null>(null)
  // Côte Cardmarket en direct, écartée si elle contredit TCGplayer de plus de 4×
  // (carte rare associée par erreur à sa version commune).
  const liveCardmarket = (() => {
    const v = stats ? (stats.trend ?? stats.avg1 ?? stats.avg7) : null
    if (v == null || !Number.isFinite(v) || v <= 0) return null
    const tcg = tcgEuroValue(card, 'normal')
    if (tcg >= 2 && (v < tcg / 4 || v > tcg * 4)) return null
    return v
  })()
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [variantId, setVariantId] = useState('normal')
  const buyLinks = useMemo(() => buyLinksForCard(card), [card])

  const historyKey = card.tcgdexId || card.id
  const variants = useMemo(() => buildVisualVariants(card, population), [card, population])
  const activeVariant = variants.find((row) => row.id === variantId) ?? variants[0]

  useEffect(() => {
    setVariantId((prev) =>
      variants.some((row) => row.id === prev) ? prev : (variants[0]?.id ?? 'normal'),
    )
  }, [card.id, variants])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !zoomOpen) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, zoomOpen])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      if (!card.tcgdexId) {
        setLoading(false)
        setError('Identifiant Cardmarket manquant pour cette carte.')
        return
      }
      try {
        setLoading(true)
        setError(null)
        const live = await fetchCardmarketLive(
          card.tcgdexId,
          card.setId.startsWith('jp-') ? 'ja' : 'fr',
        )
        if (cancelled) return
        if (!live) {
          setError('Impossible de charger les moyennes Cardmarket.')
          setStats(null)
          return
        }
        recordPriceSnapshot(historyKey, live)
        setStats(live)
      } catch {
        if (!cancelled) setError('Erreur réseau en chargeant Cardmarket.')
      } finally {
        if (!cancelled) setLoading(false)
      }
    })()
    return () => {
      cancelled = true
    }
  }, [card.tcgdexId, historyKey])

  // Historique long de la carte (Rarebox / TCGplayer, recalé en euros) : sert de courbe
  // quand Cardmarket ne donne que quelques moyennes.
  const [rarebox, setRarebox] = useState<PriceHistoryPoint[]>([])
  useEffect(() => {
    let cancelled = false
    setRarebox([])
    const currentEur = euroValue(card, 'normal')
    if (currentEur <= 0) return
    const slotId = `${card.setId}:${card.id}:normal`
    loadRareboxSeriesForSlots([
      {
        id: slotId,
        setId: card.setId,
        number: card.number,
        variant: 'normal',
        currentEur,
        language: card.setId.startsWith('jp-') ? 'ja' : 'en',
      },
    ])
      .then((res) => {
        if (!cancelled) setRarebox(res[slotId] ?? [])
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [card.setId, card.id])

  const cmPoints = buildTrendPoints(historyKey, stats, range)
  const rareboxPoints = useMemo(
    () => buildCollectionTrendFromRarebox({ card: rarebox }, euroValue(card, 'normal'), range),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rarebox, range],
  )
  const points = rareboxPoints.length >= cmPoints.length ? rareboxPoints : cmPoints
  const artSrc = activeVariant?.imageUrl || card.imageLarge || card.imageSmall
  const artFallback = activeVariant?.fallbackUrl || card.imageFallback || card.imageSmall

  return (
    <div className="card-sheet-backdrop" onClick={onClose} role="presentation">
      <aside
        className="card-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(e) => e.stopPropagation()}
      >
        <header className="card-sheet-head">
          <div>
            <p className="card-sheet-num">
              {card.number}/{card.printedTotal}
            </p>
            <h2 id={titleId}>
              <PokemonLink name={card.name}>{card.name}</PokemonLink>
            </h2>
            <p className="muted">{card.rarity}</p>
          </div>
          <button type="button" className="btn ghost" onClick={onClose}>
            Fermer
          </button>
        </header>

        <div className="card-sheet-body">
          <div className="card-sheet-art-col">
            {variants.length > 1 && (
              <div className="variant-tabs" role="tablist" aria-label="Versions de la carte">
                {variants.map((row) => (
                  <button
                    key={row.id}
                    type="button"
                    role="tab"
                    aria-selected={row.id === activeVariant?.id}
                    className={row.id === activeVariant?.id ? 'variant-tab is-on' : 'variant-tab'}
                    onClick={() => setVariantId(row.id)}
                  >
                    {row.label}
                  </button>
                ))}
              </div>
            )}
            <button
              type="button"
              className="card-sheet-art-btn"
              onClick={() => setZoomOpen(true)}
              title="Voir l’image en grand"
            >
              <img
                key={`${card.id}:${activeVariant?.id}:${artSrc}`}
                className="card-sheet-art"
                src={artSrc}
                alt={`${card.name} · ${activeVariant?.label ?? 'Normale'}`}
                width={245}
                height={342}
                onError={(e) => {
                  const img = e.currentTarget
                  if (artFallback && img.dataset.fallbackTried !== '1' && img.src !== artFallback) {
                    img.dataset.fallbackTried = '1'
                    img.src = artFallback
                  }
                }}
              />
            </button>
            {activeVariant?.note && <p className="variant-note">{activeVariant.note}</p>}
          </div>

          <div className="card-sheet-main">
            {onSetStatus && (
              <div className="sheet-collection-bar">
                <div>
                  <span className="stat-label">Ma collection</span>
                  <strong className="sheet-collection-state">
                    {normalStatus === 'owned' || (card.hasReverse && reverseStatus === 'owned')
                      ? 'Dans ta collection'
                      : 'Manquante'}
                  </strong>
                </div>
                <div className="sheet-collection-actions">
                  <button
                    type="button"
                    className={normalStatus === 'owned' ? 'chip active-owned' : 'chip'}
                    onClick={() =>
                      onSetStatus('normal', normalStatus === 'owned' ? 'missing' : 'owned')
                    }
                  >
                    {normalStatus === 'owned' ? '✓ J’ai' : '+ J’ai'}
                  </button>
                  {card.hasReverse && (
                    <button
                      type="button"
                      className={reverseStatus === 'owned' ? 'chip active-owned' : 'chip'}
                      onClick={() =>
                        onSetStatus('reverse', reverseStatus === 'owned' ? 'missing' : 'owned')
                      }
                    >
                      {reverseStatus === 'owned' ? '✓ J’ai reverse' : '+ Reverse'}
                    </button>
                  )}
                  {listActions}
                </div>
                {(normalStatus === 'owned' || (card.hasReverse && reverseStatus === 'owned')) && (
                  <div className="sheet-graded">
                    {normalStatus === 'owned' ? (
                      <GradedEditor setId={card.setId} cardId={card.id} variant="normal" />
                    ) : null}
                    {card.hasReverse && reverseStatus === 'owned' ? (
                      <GradedEditor setId={card.setId} cardId={card.id} variant="reverse" />
                    ) : null}
                  </div>
                )}
              </div>
            )}

            <div className="buy-bar">
              <span className="stat-label">Acheter</span>
              <div className="buy-markets" aria-label="Sites d’achat">
                {buyLinks.map((link) => (
                  <a
                    key={link.id}
                    className="btn primary buy-market-btn"
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    title={cardBuyQuery(card, link.id)}
                  >
                    {link.label}
                  </a>
                ))}
              </div>
            </div>

            <div className="card-sheet-prices">
              <div>
                <span className="stat-label">TCGPlayer</span>
                <strong>{formatTcgPrice(card, 'normal')}</strong>
                {card.hasReverse && <small>Reverse {formatTcgPrice(card, 'reverse')}</small>}
              </div>
              <div>
                <span className="stat-label">Cardmarket</span>
                <strong>
                  {liveCardmarket != null
                    ? formatEuro(liveCardmarket)
                    : formatCardmarketPrice(card, 'normal')}
                </strong>
                {card.hasReverse && <small>Reverse {formatCardmarketPrice(card, 'reverse')}</small>}
              </div>
            </div>

            {/* Évolution du prix, en haut de la fiche (avant prix conseillés et population). */}
            <PriceTrendChart points={points} range={range} onRangeChange={setRange} />

            {loading && <p className="state-msg">Chargement des moyennes…</p>}
            {error && <p className="state-msg error">{error}</p>}

            {!loading && stats && (
              <>
                <table className="pop-table avgs-table">
                  <thead>
                    <tr>
                      <th>Tendance</th>
                      <th>1 j</th>
                      <th>7 j</th>
                      <th>30 j</th>
                      <th>Plus bas</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td>{formatEuro(stats.trend)}</td>
                      <td>{formatEuro(stats.avg1)}</td>
                      <td>{formatEuro(stats.avg7)}</td>
                      <td>{formatEuro(stats.avg30)}</td>
                      <td>{formatEuro(stats.low)}</td>
                    </tr>
                  </tbody>
                </table>
                {stats.updated && (
                  <p className="muted card-sheet-updated">
                    Mis à jour{' '}
                    {new Intl.DateTimeFormat('fr-FR', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(stats.updated))}
                  </p>
                )}
              </>
            )}

            <AdvicePrices card={card} stats={stats} highlightedCondition={scannedCondition}>
              <PopulationBlock
                cardName={card.name}
                cardNumber={card.localId ?? ''}
                printings={population}
                rank={rank}
                comparableCount={comparableCount}
                potential={potential}
              />
            </AdvicePrices>
          </div>
        </div>
      </aside>
      {zoomOpen ? (
        <CardImageLightbox
          src={artSrc}
          alt={`${card.name} · ${activeVariant?.label ?? 'Normale'}`}
          fallbackSrc={artFallback}
          onClose={() => setZoomOpen(false)}
        />
      ) : null}
    </div>
  )
}

function PopulationBlock({
  cardName,
  cardNumber,
  printings,
  rank,
  comparableCount,
  potential,
}: {
  cardName: string
  cardNumber: string
  printings: PsaPrinting[] | null
  rank: number | null
  comparableCount: number
  potential: CardPotential | null
}) {
  const primary = printings ? primaryPrinting(printings) : null
  const rows = printings
    ? [...printings].sort((a, b) => a.psa10 - b.psa10 || a.total - b.total)
    : []

  return (
    <>
      {rows.length > 0 && (
        <table className="pop-table">
          <thead>
            <tr>
              <th>Population</th>
              <th>Notées</th>
              <th>En 10</th>
              <th>Taux</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const compared =
                rows.length > 1 &&
                primary != null &&
                row.label === primary.label &&
                row.total === primary.total
              return (
                <tr
                  key={`${row.label}-${row.total}`}
                  className={compared ? 'is-compared' : undefined}
                >
                  <td>{printingLabel(row.label)}</td>
                  <td>{formatCount(row.total)}</td>
                  <td>{formatCount(row.psa10)}</td>
                  <td>{formatGemRate(row)}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
      )}

      {primary && primary.total >= MIN_POPULATION_SAMPLE && rank != null && (
        <p className="pop-note">
          <strong>{rank === 1 ? '1re' : `${rank}e`}</strong> plus rare en 10 de la série (sur{' '}
          {comparableCount})
        </p>
      )}
      {potential && (
        <p className="pop-note" title={potential.reason}>
          <PotentialStamp potential={potential} inline />
        </p>
      )}

      <PopLinks cardName={cardName} cardNumber={cardNumber} />
    </>
  )
}

function PopLinks({ cardName, cardNumber }: { cardName: string; cardNumber: string }) {
  return (
    <div className="pop-links">
      <a
        className="pop-betterpop"
        href={betterPopUrl(englishCardName(cardName))}
        target="_blank"
        rel="noreferrer"
      >
        Population détaillée sur Better Pop ↗
      </a>
      <a
        className="pop-betterpop is-ebay"
        href={ebaySoldUrl(`${cardName} ${cardNumber}`.trim(), 'fr')}
        target="_blank"
        rel="noreferrer"
      >
        Dernières ventes eBay ↗
      </a>
    </div>
  )
}
