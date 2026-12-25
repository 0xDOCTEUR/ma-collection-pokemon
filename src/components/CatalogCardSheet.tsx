import { useBackClose } from '../utils/overlayHistory'
import type { FrPriceLookup } from '../utils/frPrices'
import type { PsaHuntData } from '../utils/psaHunt'
import { LanguageCompare } from './LanguageCompare'
import { useEffect, useId, useState, type ReactNode } from 'react'
import { ConditionTable, PsaPriceTable } from './AdvicePrices'
import { buyLinksForCard } from '../utils/marketplace'
import { PokemonLink, SeriesLink } from './NavLinks'
import { formatEuro } from '../api/pokemon'
import { fetchPsaPrices, loosePrices, type PsaPriceQuote } from '../utils/advicePrice'
import {
  fetchTcgdexFrenchSet,
  normalizeCardNum,
  type TcgdexFrenchCardInfo,
} from '../utils/frenchSets'
import { frenchCardName, betterPopUrl, ebaySoldUrl } from '../utils/generations'
import { formatCount, formatGemRate, type PsaPrinting } from '../utils/population'
import {
  catalogSetName,
  huntFallbackImageUrl,
  huntImageUrl,
  huntPrintingLabel,
  languageLabel,
  toEur,
  type PsaHuntCard,
} from '../utils/psaHunt'
import type { CardStatus, CardVariant } from '../types'
import { CardImageLightbox } from './CardImageLightbox'
import { CheckIcon, GradeBadgeButton } from './PokemonCardTile'
import { CopyStepper } from './CopyStepper'
import { GradedEditor } from './GradedEditor'
import { gradedKey, useGraded } from '../utils/graded'

interface Props {
  /** Catalogue PSA : pour comparer la carte en français, anglais et japonais. */
  hunt?: PsaHuntData | null
  frPrices?: FrPriceLookup | null
  card: PsaHuntCard
  onClose: () => void
  /** État confirmé après un scan. */
  highlightedCondition?: string | null
  normalStatus?: CardStatus
  reverseStatus?: CardStatus
  normalCount?: number
  reverseCount?: number
  /** Vrai seulement si cette carte a vraiment une version reverse. */
  hasReverse?: boolean
  onSetStatus?: (variant: CardVariant, status: CardStatus) => void
  onAdjustCount?: (variant: CardVariant, delta: number) => void
  listActions?: ReactNode
  /** Identifiants de la collection, pour enregistrer la gradation. */
  collectionSetId?: string
  collectionCardId?: string
  initialGradeVariant?: 'normal' | 'reverse' | null
}

function asPrinting(card: PsaHuntCard): PsaPrinting {
  return { label: card.printing || 'Normal', total: card.total, psa10: card.psa10, updatedAt: null }
}

export function CatalogCardSheet({
  hunt = null,
  frPrices = null,
  card,
  onClose,
  highlightedCondition = null,
  normalStatus = 'missing',
  reverseStatus = 'missing',
  normalCount,
  reverseCount,
  hasReverse = false,
  onSetStatus,
  onAdjustCount,
  listActions = null,
  collectionSetId,
  collectionCardId,
  initialGradeVariant = null,
}: Props) {
  const titleId = useId()
  const gradedMap = useGraded()
  const gradeSetId = collectionSetId ?? card.set.id
  const gradeCardId = collectionCardId ?? card.cardId
  const normalGraded = Boolean(gradedMap[gradedKey(gradeSetId, gradeCardId, 'normal')])
  const reverseGraded = Boolean(
    hasReverse && gradedMap[gradedKey(gradeSetId, gradeCardId, 'reverse')],
  )
  const [gradePanel, setGradePanel] = useState<'normal' | 'reverse' | null>(initialGradeVariant)
  const rawEur = toEur(card.rawUsd)
  const psaEur = toEur(card.psa10Usd)
  const loose = rawEur != null && rawEur > 0 ? loosePrices(rawEur) : []
  const [frInfo, setFrInfo] = useState<TcgdexFrenchCardInfo | null>(null)

  useBackClose(onClose)
  useEffect(() => {
    if (card.set.language === 'ja') {
      setFrInfo(null)
      return
    }
    let cancelled = false
    setFrInfo(null)
    fetchTcgdexFrenchSet(card.set.id)
      .then((map) => {
        if (!cancelled) setFrInfo(map?.get(normalizeCardNum(card.number)) ?? null)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [card.set.id, card.set.language, card.number])

  const displayName = frInfo?.name || frenchCardName(card.name)
  const image = frInfo?.imageLarge || huntImageUrl(card, 'high')
  const fallbackImage = huntFallbackImageUrl(card)
  const printing = asPrinting(card)
  const [quote, setQuote] = useState<PsaPriceQuote | null>(null)
  const [quoteState, setQuoteState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const [zoomOpen, setZoomOpen] = useState(false)

  useEffect(() => {
    setGradePanel(initialGradeVariant)
  }, [card.cardId, initialGradeVariant])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !zoomOpen) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, zoomOpen])

  useEffect(() => {
    let cancelled = false
    setQuoteState('loading')
    setQuote(null)
    fetchPsaPrices(card.cardId)
      .then((next) => {
        if (cancelled) return
        setQuote(next)
        setQuoteState(next ? 'ready' : 'empty')
      })
      .catch(() => {
        if (!cancelled) setQuoteState('error')
      })
    return () => {
      cancelled = true
    }
  }, [card.cardId])

  return (
    <div className="card-sheet-backdrop" onClick={onClose} role="presentation">
      <aside
        className="card-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        <header className="card-sheet-head">
          <div>
            <p className="card-sheet-num">
              #{card.number || '—'} ·{' '}
              <SeriesLink setId={card.set.id} name={catalogSetName(card.set)}>
                {catalogSetName(card.set)}
              </SeriesLink>
            </p>
            <h2 id={titleId}>
              <PokemonLink name={displayName} number={card.number || undefined}>
                {displayName}
              </PokemonLink>
            </h2>
            <p className="muted">
              {languageLabel(card.set.language)} · {huntPrintingLabel(card.printing)}
            </p>
          </div>
          <button type="button" className="btn ghost" onClick={onClose}>
            Fermer
          </button>
        </header>

        <div className="card-sheet-body">
          {image ? (
            <button
              type="button"
              className="card-sheet-art-btn"
              onClick={() => setZoomOpen(true)}
              title="Voir l’image en grand"
            >
              <img
                className="card-sheet-art"
                src={image}
                alt={displayName}
                width={245}
                height={342}
                onError={(e) => {
                  const img = e.currentTarget
                  if (fallbackImage && img.dataset.fallbackTried !== '1') {
                    img.dataset.fallbackTried = '1'
                    img.src = fallbackImage
                  }
                }}
              />
            </button>
          ) : (
            <div className="card-sheet-art hunt-fallback" aria-hidden="true" />
          )}

          <div className="card-sheet-main">
            {(onSetStatus || listActions) && (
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
                {onSetStatus && hasReverse && (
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
                {onAdjustCount ? (
                  <>
                    <CopyStepper
                      count={normalCount ?? (normalStatus === 'owned' ? 1 : 0)}
                      onAdd={() => onAdjustCount('normal', 1)}
                      onRemove={() => onAdjustCount('normal', -1)}
                    />
                    {hasReverse ? (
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
                  onClick={() =>
                    setGradePanel((panel) => (panel === 'normal' ? null : 'normal'))
                  }
                />
                {hasReverse && (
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
                    setId={gradeSetId}
                    cardId={gradeCardId}
                    variant="normal"
                    startOpen={gradePanel === 'normal'}
                    hideIdlePrompt
                    onClose={() => setGradePanel((panel) => (panel === 'normal' ? null : panel))}
                  />
                ) : null}
                {hasReverse && (gradePanel === 'reverse' || reverseGraded) ? (
                  <GradedEditor
                    setId={gradeSetId}
                    cardId={gradeCardId}
                    variant="reverse"
                    startOpen={gradePanel === 'reverse'}
                    hideIdlePrompt
                    onClose={() => setGradePanel((panel) => (panel === 'reverse' ? null : panel))}
                  />
                ) : null}
              </div>
            )}

            <section className="advice-block">
              <h3>Prix selon l’état</h3>
              {loose.length === 0 ? (
                <p className="pop-note">Pas de prix pour cette carte.</p>
              ) : (
                <ConditionTable rows={loose} highlighted={highlightedCondition} />
              )}
            </section>

            <section className="advice-block psa-block">
              <h3>PSA</h3>
              {quoteState === 'loading' && <p className="pop-note">Chargement…</p>}
              {quoteState === 'ready' && quote ? (
                <PsaPriceTable quote={quote} />
              ) : quoteState !== 'loading' && psaEur != null && psaEur > 0 ? (
                <table className="pop-table advice-table">
                  <tbody>
                    <tr className="is-compared">
                      <td>PSA 10</td>
                      <td>{formatEuro(psaEur)}</td>
                    </tr>
                  </tbody>
                </table>
              ) : null}
              {card.total > 0 && (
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
                    <tr>
                      <td>{huntPrintingLabel(card.printing)}</td>
                      <td>{formatCount(card.total)}</td>
                      <td>{formatCount(card.psa10)}</td>
                      <td>{formatGemRate(printing)}</td>
                    </tr>
                  </tbody>
                </table>
              )}
              <div className="pop-links">
                <a
                  className="pop-betterpop"
                  href={betterPopUrl(card.name)}
                  target="_blank"
                  rel="noreferrer"
                >
                  Population détaillée sur Better Pop ↗
                </a>
                <a
                  className="pop-betterpop is-ebay"
                  href={ebaySoldUrl(
                    `${card.name} ${card.number}${card.set.language === 'ja' ? ' japanese' : ''}`,
                    'com',
                  )}
                  target="_blank"
                  rel="noreferrer"
                >
                  Dernières ventes eBay ↗
                </a>
              </div>
            </section>

            <LanguageCompare hunt={hunt} cardId={card.cardId} frPrices={frPrices} />

            <div className="buy-bar">
              <span className="buy-label">Acheter</span>
              {buyLinksForCard({
                id: card.set.language === 'ja' ? undefined : card.cardId,
                name: `${card.name}${card.set.language === 'ja' ? ' japanese' : ''}`,
                number: card.number,
              }).map((link) => (
                <a
                  key={link.id}
                  className={`buy-pill is-${link.id}`}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                >
                  {link.label} ↗
                </a>
              ))}
            </div>
          </div>
        </div>
      </aside>
      {zoomOpen && image ? (
        <CardImageLightbox
          src={image}
          alt={displayName}
          fallbackSrc={fallbackImage}
          onClose={() => setZoomOpen(false)}
        />
      ) : null}
    </div>
  )
}
