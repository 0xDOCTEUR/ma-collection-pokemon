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
  formatCensusDate,
  formatCount,
  formatGemRate,
  isFrenchPrinting,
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
  sourceUrl,
  sourceName,
  censusDate,
  frenchSourceUrl = null,
  frenchSourceName = null,
  frenchCensusDate = null,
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
            {activeVariant?.psa && (
              <p className="variant-psa">
                PSA · {activeVariant.label} : {formatCount(activeVariant.psa.total)} notées ·{' '}
                {formatCount(activeVariant.psa.psa10)} en 10
              </p>
            )}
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
                <div className="card-sheet-avgs">
                  <div>
                    <span className="stat-label">Tendance</span>
                    <strong>{formatEuro(stats.trend)}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Moy. 1 j</span>
                    <strong>{formatEuro(stats.avg1)}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Moy. 7 j</span>
                    <strong>{formatEuro(stats.avg7)}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Moy. 30 j</span>
                    <strong>{formatEuro(stats.avg30)}</strong>
                  </div>
                  <div>
                    <span className="stat-label">Plus bas</span>
                    <strong>{formatEuro(stats.low)}</strong>
                  </div>
                </div>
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

            <AdvicePrices card={card} stats={stats} highlightedCondition={scannedCondition} />

            <PopulationBlock
              cardName={card.name}
              cardNumber={card.localId ?? ''}
              printings={population}
              rank={rank}
              comparableCount={comparableCount}
              sourceUrl={sourceUrl}
              sourceName={sourceName}
              censusDate={censusDate}
              frenchSourceUrl={frenchSourceUrl}
              frenchSourceName={frenchSourceName}
              frenchCensusDate={frenchCensusDate}
              potential={potential}
            />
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
  sourceUrl,
  sourceName,
  censusDate,
  frenchSourceUrl,
  frenchSourceName,
  frenchCensusDate,
  potential,
}: {
  cardName: string
  cardNumber: string
  printings: PsaPrinting[] | null
  rank: number | null
  comparableCount: number
  sourceUrl: string | null
  sourceName: string
  censusDate: string | null
  frenchSourceUrl: string | null
  frenchSourceName: string | null
  frenchCensusDate: string | null
  potential: CardPotential | null
}) {
  // Sans chiffres PSA chargés, on garde au moins les liens Better Pop et eBay.
  if (printings == null) {
    return (
      <section className="pop-block">
        <div className="pop-block-head">
          <h3>Population PSA</h3>
        </div>
        <PopLinks cardName={cardName} cardNumber={cardNumber} />
      </section>
    )
  }

  const primary = primaryPrinting(printings)
  const rows = [...printings].sort((a, b) => a.psa10 - b.psa10 || a.total - b.total)
  const hasFrench = rows.some((row) => isFrenchPrinting(row.label))
  const censusLabel = formatCensusDate(censusDate)
  const frenchCensusLabel = formatCensusDate(frenchCensusDate)

  return (
    <section className="pop-block">
      <div className="pop-block-head">
        <h3>Population PSA</h3>
        <p className="muted">
          Exemplaires déjà notés par PSA · moins il y a de 10, plus la carte est rare en 10.
        </p>
        {potential && (
          <p className="pop-note">
            <PotentialStamp potential={potential} inline /> {potential.reason}
          </p>
        )}
      </div>

      <PopLinks cardName={cardName} cardNumber={cardNumber} />

      {rows.length === 0 ? (
        <p className="pop-note">Pas encore de chiffre PSA pour cette carte.</p>
      ) : (
        <table className="pop-table">
          <thead>
            <tr>
              <th>Version</th>
              <th>Cartes notées</th>
              <th>Notes 10</th>
              <th>Part de 10</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const compared =
                primary != null && row.label === primary.label && row.total === primary.total
              return (
                <tr
                  key={`${row.label}-${row.total}`}
                  className={compared ? 'is-compared' : undefined}
                >
                  <td>
                    {printingLabel(row.label)}
                    {compared && rows.length > 1 ? <small> comparée</small> : null}
                  </td>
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
          Classement dans la série : <strong>{rank === 1 ? '1re' : `${rank}e`}</strong> plus rare
          sur {comparableCount} cartes, pour la version {printingLabel(primary.label).toLowerCase()}{' '}
          ({formatCount(primary.psa10)} notes 10). La 1re est celle qui a le moins de notes 10.
        </p>
      )}
      {primary && primary.total < MIN_POPULATION_SAMPLE && (
        <p className="pop-note">
          Moins de {MIN_POPULATION_SAMPLE} cartes notées pour la version{' '}
          {printingLabel(primary.label).toLowerCase()}. On ne la classe pas : un petit chiffre veut
          surtout dire que presque personne ne l’envoie chez PSA.
        </p>
      )}

      <p className="pop-note">
        {hasFrench
          ? 'Les lignes « Français » comptent les cartes françaises. Les autres lignes comptent les cartes anglaises. Ce n’est pas la même quantité imprimée. '
          : 'Ces chiffres comptent les cartes anglaises. Le numéro est le même en français, pas la quantité imprimée. '}
        Source anglaise : {sourceName}
        {censusLabel ? `, recensement du ${censusLabel}` : ''}
        {sourceUrl && (
          <>
            .{' '}
            <a href={sourceUrl} target="_blank" rel="noreferrer">
              Voir la source anglaise
            </a>
          </>
        )}
        {hasFrench && frenchSourceName && (
          <>
            . Source française : {frenchSourceName}
            {frenchCensusLabel ? `, recensement du ${frenchCensusLabel}` : ''}
            {frenchSourceUrl && (
              <>
                .{' '}
                <a href={frenchSourceUrl} target="_blank" rel="noreferrer">
                  Voir la source française
                </a>
              </>
            )}
          </>
        )}
        .
      </p>
    </section>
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
