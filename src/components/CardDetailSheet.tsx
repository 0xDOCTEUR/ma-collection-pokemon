import { useSheetPrices } from '../utils/sheetPrices'
import { cardImageChain } from '../utils/cardImages'
import { useBackClose } from '../utils/overlayHistory'
import { PurchaseEditor } from './PurchaseEditor'
import type { FrPriceLookup } from '../utils/frPrices'
import type { PsaHuntData } from '../utils/psaHunt'
import { LanguageCompare } from './LanguageCompare'
import { betterPopUrl, ebaySoldUrl, englishCardName } from '../utils/generations'
import { GradedEditor } from './GradedEditor'
import { gradedKey, useGraded } from '../utils/graded'
import { buildCollectionTrendFromRarebox, loadRareboxSeriesForSlots } from '../utils/rareboxHistory'
import { PokemonLink, SeriesLink } from './NavLinks'
import { CheckIcon, GradeBadgeButton } from './PokemonCardTile'
import { CopyStepper } from './CopyStepper'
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
import { FRENCH_SETS } from '../utils/frenchSets'
import { printedNumber } from '../utils/cardNumber'
import { PriceTrendChart } from './PriceTrendChart'
import { toFrGraded, useFrGraded } from '../utils/frGraded'
import { frenchCardId, useFrSales } from '../utils/frSales'
import { InvestPanel } from './InvestPanel'
import { SiteIcon } from './SiteIcon'
import { AdvicePrices } from './AdvicePrices'
import { CardImageLightbox } from './CardImageLightbox'
import {
  cardmarketLink,
  ebaySoldLink,
  frListingFor,
  frShortDate,
  useFrenchMarket,
} from './FrenchMarket'
import { marketPrices, useListingPrices } from './ListingPrices'
import { PriceSummary } from './PriceSummary'
import { FrGradedBlock } from './FrGradedBlock'
import { RecentSetNotice } from './RecentSetNotice'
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
  /** Catalogue PSA : pour comparer la carte en français, anglais et japonais. */
  hunt?: PsaHuntData | null
  frPrices?: FrPriceLookup | null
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
  normalCount?: number
  reverseCount?: number
  onSetStatus?: (variant: CardVariant, status: CardStatus) => void
  onAdjustCount?: (variant: CardVariant, delta: number) => void
  listActions?: ReactNode
  /** « + Achat » : note l'achat de cette carte dans l'inventaire. */
  onAddPurchase?: (variant: CardVariant) => void
  /** Ouvre tout de suite le réglage de gradation de cette variante. */
  initialGradeVariant?: 'normal' | 'reverse' | null
  /** Cartes de la même série (rareté comparée, taux de tirage). */
  setCards?: PokemonCard[] | null
  /** Nom et langue de la série, affichés sous le titre. */
  setName?: string | null
  setLanguage?: string | null
  /** Année de sortie de la série. */
  setYear?: string | null
  /** Carte du catalogue (même source que les opportunités du marché) pour l'onglet Investir. */
  catalogRef?: {
    cardId: string
    setId: string
    language?: string
    name: string
    number: string
    rarity: string
    total: number
    psa10: number
    sameRarityCount: number
  } | null
}

const SHOPS = [
  { id: 'ebay', label: 'eBay', home: 'https://www.ebay.fr' },
  { id: 'cardmarket', label: 'Cardmarket', home: 'https://www.cardmarket.com' },
  { id: 'vinted', label: 'Vinted', home: 'https://www.vinted.fr' },
  { id: 'leboncoin', label: 'LBC', home: 'https://www.leboncoin.fr' },
] as const

export function CardDetailSheet({
  hunt = null,
  frPrices = null,
  card,
  onClose,
  population,
  rank,
  comparableCount,
  scannedCondition = null,
  normalStatus = 'missing',
  reverseStatus = 'missing',
  normalCount,
  reverseCount,
  onSetStatus,
  onAdjustCount,
  listActions = null,
  onAddPurchase,
  initialGradeVariant = null,
  setCards = null,
  setName = null,
  setLanguage = null,
  setYear = null,
  catalogRef = null,
}: Props) {
  const titleId = useId()
  const gradedMap = useGraded()
  const normalGraded = Boolean(gradedMap[gradedKey(card.setId, card.id, 'normal')])
  const reverseGraded = Boolean(
    card.hasReverse && gradedMap[gradedKey(card.setId, card.id, 'reverse')],
  )
  const [gradePanel, setGradePanel] = useState<'normal' | 'reverse' | null>(initialGradeVariant)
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
  const [, setError] = useState<string | null>(null)
  const [zoomOpen, setZoomOpen] = useState(false)
  const [variantId, setVariantId] = useState('normal')
  const buyLinks = useMemo(() => buyLinksForCard(card), [card])
  const fr = useFrenchMarket(card)
  const owned = normalStatus === 'owned' || reverseStatus === 'owned'
  // Onglets de la fiche : Marché (prix), Gradation (PSA), Ma carte (prix d'achat, si possédée).
  const [tab, setTab] = useState<'market' | 'grading' | 'invest' | 'mine'>('market')
  useBackClose(onClose)
  useEffect(() => {
    if (tab === 'mine' && !owned) setTab('market')
  }, [tab, owned])

  const historyKey = card.tcgdexId || card.id
  const variants = useMemo(() => buildVisualVariants(card, population), [card, population])
  const activeVariant = variants.find((row) => row.id === variantId) ?? variants[0]

  useEffect(() => {
    setVariantId((prev) =>
      variants.some((row) => row.id === prev) ? prev : (variants[0]?.id ?? 'normal'),
    )
  }, [card.id, variants])

  useEffect(() => {
    setGradePanel(initialGradeVariant)
  }, [card.id, initialGradeVariant])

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
        language: setLanguage === 'ja' || card.setId.startsWith('jp-') ? 'ja' : 'en',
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
  }, [card.setId, card.id, setLanguage])

  const cmPoints = buildTrendPoints(historyKey, stats, range)
  const rareboxPoints = useMemo(
    // Recalée sur la même cote Cardmarket que celle affichée dans le tableau de prix.
    () =>
      buildCollectionTrendFromRarebox(
        { card: rarebox },
        liveCardmarket ?? euroValue(card, 'normal'),
        range,
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rarebox, range, liveCardmarket],
  )
  // Vraies ventes françaises d'abord, dès que la période demandée en contient assez.
  const frGraded = useFrGraded()
  const frSales = useFrSales(setLanguage === 'ja' ? undefined : frenchCardId(card))
  const frFrom = new Date(Date.now() - range * 86400000).toISOString().slice(0, 10)
  const frPoints = frSales?.points.filter((p) => p.date >= frFrom) ?? []
  const french = range >= 365 && frPoints.length >= 3
  // Assez de ventes françaises récentes : les prix par état partent d'elles, pas de la cote.
  const soldInFrance = fr?.ebayFr?.median != null ? fr.ebayFr : (frSales?.recent ?? null)
  const frenchBase =
    soldInFrance?.median != null && (soldInFrance.sales ?? 0) >= 5 ? soldInFrance.median : null
  const sheetListing = useListingPrices(card, setLanguage)
  const sheetMarketRaw = marketPrices(sheetListing.result)('Near Mint')
  // Prix finaux des tableaux (garde-fous compris) : le haut de fiche et Investir montrent les mêmes.
  const sheetPrices = useSheetPrices(card.id)
  const finalNm = sheetPrices.conditions?.nm?.eur
  const sheetMarket = sheetMarketRaw && finalNm ? { ...sheetMarketRaw, eur: finalNm } : sheetMarketRaw
  const finalGrade = (note: string) => (sheetListing.result ? sheetPrices.grades?.[`PSA ${note}`]?.eur ?? null : null)
  /** Prix PSA français d'une note : annonces / ventes récupérées, sinon ventes FR relevées. */
  const psaFr = (note: string): number | null => {
    const m = marketPrices(sheetListing.result)(`PSA ${note}`)
    if (m) return m.eur
    const i = frGradedData?.grades.indexOf(note) ?? -1
    const p = i >= 0 ? frGradedData?.rows.find((r) => r.id === 'PSA')?.prices[i] : null
    return p?.sales ? p.eur : null
  }
  const frGradedId = setLanguage !== 'ja' ? frenchCardId(card) : undefined
  const frGradedData = useMemo(
    () => (frGraded && frGradedId ? toFrGraded(frGraded, frGradedId, frenchBase) : null),
    [frGraded, frGradedId, frenchBase],
  )
  const american = !french && rareboxPoints.length >= cmPoints.length && rareboxPoints.length > 0
  const points = french ? frPoints : american ? rareboxPoints : cmPoints
  // Sans variante : la meilleure grande image (le dos de carte du catalogue passe en dernier).
  const artSrc = activeVariant?.imageUrl || cardImageChain(card, true)[0] || card.imageSmall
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
              {card.printedTotal ? printedNumber(card) : `#${card.number}`}
              {setName ? (
                <>
                  {' · '}
                  <SeriesLink setId={card.setId} name={setName}>
                    {setName}
                  </SeriesLink>
                </>
              ) : null}
              {setYear ? ` · ${setYear}` : null}
            </p>
            <h2 id={titleId}>
              <PokemonLink name={card.name} number={printedNumber(card)}>
                {card.name}
              </PokemonLink>
            </h2>
            <p className="muted">
              {[
                card.rarity && card.rarity !== 'Autre' ? card.rarity : null,
                // Une série qui existe en français est présentée en français : pas d'étiquette.
                setLanguage === 'ja'
                  ? 'Japonais'
                  : setLanguage === 'en' && !FRENCH_SETS[card.setId]
                    ? 'Anglais'
                    : null,
              ]
                .filter(Boolean)
                .join(' · ') || 'Rareté inconnue'}
            </p>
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
                  // Grande image, puis toutes les images de secours de la carte, dans l'ordre.
                  const img = e.currentTarget
                  const chain = [
                    ...(artFallback ? [artFallback] : []),
                    ...cardImageChain(card, true),
                    ...cardImageChain(card),
                  ].filter((u, i, all) => u !== artSrc && all.indexOf(u) === i)
                  const step = Number(img.dataset.fallbackStep ?? '0')
                  if (step < chain.length) {
                    img.dataset.fallbackStep = String(step + 1)
                    img.src = chain[step]
                  }
                }}
              />
            </button>
            {activeVariant?.note && <p className="variant-note">{activeVariant.note}</p>}
          </div>

          <div className="card-sheet-main">
            {(onSetStatus || listActions || onAddPurchase) && (
              <div className="sheet-collection-bar">
                {onSetStatus && (
                  <button
                    type="button"
                    className={
                      normalStatus === 'owned'
                        ? 'chip tile-icon-btn active-owned'
                        : 'chip tile-icon-btn'
                    }
                    onClick={() =>
                      onSetStatus('normal', normalStatus === 'owned' ? 'missing' : 'owned')
                    }
                    aria-pressed={normalStatus === 'owned'}
                    aria-label={normalStatus === 'owned' ? 'Je l’ai (retirer)' : 'Je l’ai'}
                    title={normalStatus === 'owned' ? 'Je l’ai — cliquer pour retirer' : 'Je l’ai'}
                  >
                    <CheckIcon />
                  </button>
                )}
                {onSetStatus && card.hasReverse && (
                  <button
                    type="button"
                    className={
                      reverseStatus === 'owned'
                        ? 'chip tile-icon-btn is-reverse active-owned'
                        : 'chip tile-icon-btn is-reverse'
                    }
                    onClick={() =>
                      onSetStatus('reverse', reverseStatus === 'owned' ? 'missing' : 'owned')
                    }
                    aria-pressed={reverseStatus === 'owned'}
                    aria-label={
                      reverseStatus === 'owned' ? 'J’ai la reverse (retirer)' : 'J’ai la reverse'
                    }
                    title={
                      reverseStatus === 'owned'
                        ? 'J’ai la reverse — cliquer pour retirer'
                        : 'J’ai la reverse'
                    }
                  >
                    <CheckIcon />
                    <span className="tile-icon-tag">R</span>
                  </button>
                )}
                {listActions}
                {onAddPurchase ? (
                  <button
                    type="button"
                    className="chip tile-icon-btn sheet-buy-btn"
                    onClick={() =>
                      onAddPurchase(
                        reverseStatus === 'owned' && normalStatus !== 'owned' ? 'reverse' : 'normal',
                      )
                    }
                    title="Noter l’achat de cette carte dans ton inventaire (prix, port, frais)"
                  >
                    + Achat
                  </button>
                ) : null}
                {onAdjustCount ? (
                  <>
                    <CopyStepper
                      count={normalCount ?? (normalStatus === 'owned' ? 1 : 0)}
                      onAdd={() => onAdjustCount('normal', 1)}
                      onRemove={() => onAdjustCount('normal', -1)}
                    />
                    {card.hasReverse ? (
                      <CopyStepper
                        reverse
                        count={reverseCount ?? (reverseStatus === 'owned' ? 1 : 0)}
                        onAdd={() => onAdjustCount('reverse', 1)}
                        onRemove={() => onAdjustCount('reverse', -1)}
                      />
                    ) : null}
                  </>
                ) : null}
                <GradeBadgeButton
                  graded={normalGraded}
                  onClick={() => setGradePanel((panel) => (panel === 'normal' ? null : 'normal'))}
                />
                {card.hasReverse && (
                  <GradeBadgeButton
                    reverse
                    graded={reverseGraded}
                    onClick={() =>
                      setGradePanel((panel) => (panel === 'reverse' ? null : 'reverse'))
                    }
                  />
                )}
                {gradePanel === 'normal' || normalGraded ? (
                  <GradedEditor
                    setId={card.setId}
                    cardId={card.id}
                    variant="normal"
                    startOpen={gradePanel === 'normal'}
                    hideIdlePrompt
                    onClose={() => setGradePanel((panel) => (panel === 'normal' ? null : panel))}
                  />
                ) : null}
                {card.hasReverse && (gradePanel === 'reverse' || reverseGraded) ? (
                  <GradedEditor
                    setId={card.setId}
                    cardId={card.id}
                    variant="reverse"
                    startOpen={gradePanel === 'reverse'}
                    hideIdlePrompt
                    onClose={() => setGradePanel((panel) => (panel === 'reverse' ? null : panel))}
                  />
                ) : null}
              </div>
            )}

            <PriceSummary
              cote={liveCardmarket ?? (euroValue(card, 'normal') || null)}
              market={sheetMarket}
              valo={sheetListing.result?.valo ?? null}
              nmGroup={sheetListing.result?.groups.find((g) => g.key === 'Near Mint') ?? null}
              psa10Fr={(() => {
                const f = finalGrade('10')
                if (f) return f
                const m = marketPrices(sheetListing.result)('PSA 10')
                if (m) return m.eur
                const i = frGradedData?.grades.indexOf('10') ?? -1
                const p = i >= 0 ? frGradedData?.rows.find((r) => r.id === 'PSA')?.prices[i] : null
                return p?.sales ? p.eur : null
              })()}
              nmFrom={(() => {
                const ads = (sheetListing.result?.groups.find((g) => g.key === 'Near Mint')?.ads ?? []).filter((a) => !a.v).map((a) => a.p).sort((x, y) => x - y)
                if (!ads.length) return null
                const med = ads[ads.length >> 1]
                return ads.find((p) => p >= med / 3) ?? null
              })()}
              cardId={card.id}
              frListing={frListingFor(fr, 'NM')}
              ebayFr={soldInFrance}
              cardmarketUrl={cardmarketLink(card)}
              ebayUrl={ebaySoldLink(card)}
            />

            {!owned && setLanguage !== 'ja' ? <RecentSetNotice setId={card.setId} /> : null}

            {/* Évolution du prix. */}
            <PriceTrendChart
              points={points}
              range={range}
              onRangeChange={setRange}
              title={french ? 'Ventes' : undefined}
              note={
                french
                  ? `Prix médian par mois, tous états · ${frSales!.sales} ventes eBay`
                  : american
                    ? 'Évolution estimée d’après les prix américains'
                    : undefined
              }
            />

            <div className="sheet-tabs" role="tablist" aria-label="Détails de la carte">
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'market'}
                className={tab === 'market' ? 'is-active' : ''}
                onClick={() => setTab('market')}
              >
                Marché
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'grading'}
                className={tab === 'grading' ? 'is-active' : ''}
                onClick={() => setTab('grading')}
              >
                Gradation
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={tab === 'invest'}
                className={tab === 'invest' ? 'is-active' : ''}
                onClick={() => setTab('invest')}
              >
                Investir
              </button>
              {owned ? (
                <button
                  type="button"
                  role="tab"
                  aria-selected={tab === 'mine'}
                  className={tab === 'mine' ? 'is-active' : ''}
                  onClick={() => setTab('mine')}
                >
                  Ma carte
                </button>
              ) : null}
            </div>

            {/* Marché et Gradation restent montés (cachés) : leurs prix finaux servent au haut de
                fiche et à Investir, et une recherche en cours ne se perd pas. */}
            {(
              <div role="tabpanel" className="sheet-tab-panel" hidden={tab !== 'market'}>
                <AdvicePrices
                  card={card}
                  stats={stats}
                  nmEur={frenchBase ?? liveCardmarket ?? (euroValue(card, 'normal') || null)}
                  baseNote={frenchBase != null ? 'À partir des ventes en France.' : undefined}
                  highlightedCondition={scannedCondition}
                  part="market"
                  setLanguage={setLanguage}
                  fr={fr}
                  cardmarketUrl={cardmarketLink(card)}
                />
                {/* Les mêmes 4 puces que le panneau BubbleSearch : le seul endroit pour acheter. */}
                <div className="sheet-shops" aria-label="Acheter cette carte">
                  {SHOPS.map((shop) => {
                    const link = buyLinks.find((l) => l.id === shop.id)
                    return link ? (
                      <a key={shop.id} href={link.url} target="_blank" rel="noreferrer" title={cardBuyQuery(card, link.id)}>
                        <SiteIcon name={shop.label} url={shop.home} />
                        {shop.label}
                      </a>
                    ) : null
                  })}
                </div>
                <details className="advice-block grading-more">
                  <summary>Ventes eBay et cote Cardmarket</summary>
                {fr?.ebayFr?.median != null ? (
                  <p className="sheet-line">
                    <a href={ebaySoldLink(card)} target="_blank" rel="noopener noreferrer">
                      Ventes eBay en France ↗
                    </a>
                    <span>
                      <strong>{formatEuro(fr.ebayFr.median)}</strong> · médiane de{' '}
                      {fr.ebayFr.sales ?? '?'} ventes sur {fr.ebayFr.days ?? 30} jours
                    </span>
                  </p>
                ) : (
                  <p className="sheet-line">
                    <a href={ebaySoldLink(card)} target="_blank" rel="noopener noreferrer">
                      Dernières ventes eBay en France ↗
                    </a>
                    <span>les plus récentes en premier</span>
                  </p>
                )}
                  <h4>Cote Cardmarket</h4>
                  <table className="pop-table advice-table">
                    <tbody>
                      {card.hasReverse && (
                        <tr>
                          <td>Cardmarket reverse</td>
                          <td>{formatCardmarketPrice(card, 'reverse')}</td>
                        </tr>
                      )}
                      {!loading && stats?.avg7 != null && (
                        <tr>
                          <td>Moyenne 7 jours</td>
                          <td>{formatEuro(stats.avg7)}</td>
                        </tr>
                      )}
                      {!loading && stats?.avg30 != null && (
                        <tr>
                          <td>Moyenne 30 jours</td>
                          <td>{formatEuro(stats.avg30)}</td>
                        </tr>
                      )}
                      {!loading && stats?.low != null && (
                        <tr>
                          <td>Plus bas en vente (toutes langues)</td>
                          <td>{formatEuro(stats.low)}</td>
                        </tr>
                      )}
                      {/* Prix américain : seulement en dernier recours, quand la carte n'a aucun prix en euros. */}
                      {!soldInFrance?.median && liveCardmarket == null && !euroValue(card, 'normal') ? (
                        <tr>
                          <td>TCGPlayer (USA)</td>
                          <td>{formatTcgPrice(card, 'normal')}</td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                <p className="sheet-sources">
                  Cote Cardmarket toutes langues
                  {fr ? ` · marché français ValoTCG, relevé du ${frShortDate(fr.observedAt)}` : ''}
                </p>
                </details>
              </div>
            )}

            {(
              <div role="tabpanel" className="sheet-tab-panel" hidden={tab !== 'grading'}>
                <AdvicePrices
                  card={card}
                  stats={stats}
                  nmEur={liveCardmarket ?? (euroValue(card, 'normal') || null)}
                  part="grading"
                  setLanguage={setLanguage}
                  frGraded={frGradedData}
                  details={
                    <>
                      {setLanguage !== 'ja' ? (
                        <FrGradedBlock
                          file={frGraded}
                          cardId={frenchCardId(card)}
                          quoteId={card.id}
                          rawEur={frenchBase}
                          detailsOnly
                        />
                      ) : null}
                      <LanguageCompare
                        hunt={hunt}
                        cardId={card.id}
                        frPrices={frPrices}
                        frPsa10={(() => {
                          const i = frGradedData?.grades.indexOf('10') ?? -1
                          const p = i >= 0 ? frGradedData?.rows.find((r) => r.id === 'PSA')?.prices[i] : null
                          return p?.sales ? p.eur : null
                        })()}
                      />
                    </>
                  }
                >
                  <PopulationBlock
                    cardName={card.name}
                    cardNumber={card.localId ?? ''}
                    printings={population}
                    rank={rank}
                    comparableCount={comparableCount}
                  />
                </AdvicePrices>
              </div>
            )}

            {tab === 'invest' ? (
              <div role="tabpanel" className="sheet-tab-panel">
                <InvestPanel
                  card={card}
                  psa10Fr={finalGrade('10') ?? psaFr('10')}
                  frHistory={frSales?.points ?? null}
                  psa9Fr={finalGrade('9') ?? psaFr('9')}
                  listing={sheetListing.result ?? null}
                  catalogRef={catalogRef}
                  owned={owned}
                  setCards={setCards}
                  psa10Pop={
                    catalogRef?.psa10 ?? primaryPrinting(population ?? undefined)?.psa10 ?? null
                  }
                  psaTotal={
                    catalogRef?.total ?? primaryPrinting(population ?? undefined)?.total ?? null
                  }
                  rawEur={sheetMarket?.eur ?? frenchBase ?? liveCardmarket ?? (euroValue(card, 'normal') || null)}
                />
              </div>
            ) : null}

            {tab === 'mine' && owned ? (
              <div role="tabpanel" className="sheet-tab-panel">
                <PurchaseEditor
                  setId={card.setId}
                  cardId={card.id}
                  hasReverse={normalStatus === 'owned' && reverseStatus === 'owned'}
                  defaultVariant={normalStatus === 'owned' ? 'normal' : 'reverse'}
                  valueOf={(variant) => euroValue(card, variant)}
                />
              </div>
            ) : null}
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
}: {
  cardName: string
  cardNumber: string
  printings: PsaPrinting[] | null
  rank: number | null
  comparableCount: number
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
