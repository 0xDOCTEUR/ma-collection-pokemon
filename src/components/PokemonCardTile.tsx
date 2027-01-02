import { CARD_PLACEHOLDER } from '../utils/imageFallback'
import { bestPrice, getPrices } from '../prices'
import { cardImageChain } from '../utils/cardImages'
import { printedNumber } from '../utils/cardNumber'
import type { ReactElement, ReactNode } from 'react'
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { formatPrice, formatPrices } from '../api/pokemon'
import type { CardStatus, CardVariant, PokemonCard } from '../types'
import { gradedKey, gradedLabel, useGraded } from '../utils/graded'
import { RarityIcon } from './RaritySelect'
import type { CardPotential } from '../utils/psaHunt'
import {
  formatCount,
  frenchPrinting,
  hasEnoughGrades,
  isFrenchPrinting,
  primaryPrinting,
  printingLabel,
  type PsaPrinting,
} from '../utils/population'

interface Props {
  card: PokemonCard
  normalStatus: CardStatus
  reverseStatus: CardStatus
  normalCount?: number
  reverseCount?: number
  onSetStatus: (variant: CardVariant, status: CardStatus) => void
  onAdjustCount?: (variant: CardVariant, delta: number) => void
  onOpenDetail: () => void
  /** null = la série n’a pas de population. Tableau vide = cette carte n’en a pas. */
  population: PsaPrinting[] | null
  potential?: CardPotential | null
  /** Affiché en recherche multi-séries. */
  setLabel?: string | null
  onOpenSet?: () => void
  listActions?: ReactNode
  /** Vrai si au moins une variante de cette carte est déjà gradée. */
  graded?: boolean
  /** Ouvre la fiche sur le réglage de gradation. */
  onOpenGrade?: () => void
  /** Sélection pour un achat de l'inventaire : les boutons ajoutent la carte à l'achat. */
  pickMode?: boolean
}

function toggleOwned(current: CardStatus): CardStatus {
  return current === 'owned' ? 'missing' : 'owned'
}

function versionName(label: string): string | null {
  if (!label || label === 'Français') return null
  return printingLabel(label).replace(/^Français · /, '')
}

function PopulationLine({ printings }: { printings: PsaPrinting[] | null }) {
  if (printings == null) return null
  const primary = primaryPrinting(printings)
  if (!primary) {
    return <p className="tile-pop is-thin">PSA : pas de chiffre</p>
  }
  const french = frenchPrinting(printings)
  const thin = !hasEnoughGrades(primary)
  const primaryIsFrench = isFrenchPrinting(primary.label)
  const frenchCount = printings.filter((row) => isFrenchPrinting(row.label)).length
  // Les versions précises passent en info-bulle pour garder une seule ligne sur la vignette.
  const details = [
    versionName(primary.label),
    french && !primaryIsFrench ? versionName(french.label) : null,
    thin ? 'peu notée' : null,
    frenchCount > 1 ? 'autres versions dans la fiche' : null,
  ].filter(Boolean)
  return (
    <p className={thin ? 'tile-pop is-thin' : 'tile-pop'} title={details.join(' · ') || undefined}>
      PSA 10 : {formatCount(primary.psa10)} {primaryIsFrench ? 'FR' : 'EN'}
      {french && !primaryIsFrench ? (
        <span className="tile-pop-fr"> · {formatCount(french.psa10)} FR</span>
      ) : null}
    </p>
  )
}

/**
 * « J'ai » d'une version : un bouton quand on ne l'a pas ; dès qu'on l'a, il devient un compteur
 * − n + (descendre à 0 la retire). Un seul contrôle par version, toujours au même endroit.
 */
function OwnControl({
  count,
  reverse = false,
  pick = false,
  onToggle,
  onAdjust,
}: {
  count: number
  reverse?: boolean
  pick?: boolean
  onToggle: () => void
  onAdjust?: (delta: number) => void
}) {
  const stop = (event: { preventDefault: () => void; stopPropagation: () => void }) => {
    event.preventDefault()
    event.stopPropagation()
  }
  if (count <= 0 || !onAdjust) {
    const owned = count > 0
    return (
      <button
        type="button"
        className={`${owned ? 'tile-own is-owned' : 'tile-own'}${pick ? ' is-pick' : ''}`}
        onClick={(e) => {
          stop(e)
          onToggle()
        }}
        aria-pressed={owned}
        title={
          pick
            ? reverse
              ? 'Ajouter la reverse à l’achat'
              : 'Ajouter cette carte à l’achat'
            : reverse
              ? 'J’ai la reverse'
              : 'J’ai cette carte'
        }
      >
        <CheckIcon />
        <span>{reverse ? 'Reverse' : pick ? 'Ajouter' : 'J’ai'}</span>
      </button>
    )
  }
  return (
    <div
      className={`tile-own is-owned is-stepper${pick ? ' is-pick' : ''}`}
      role="group"
      aria-label={`${count} exemplaire${count > 1 ? 's' : ''}${reverse ? ' reverse' : ''}`}
    >
      <button
        type="button"
        onClick={(e) => {
          stop(e)
          onAdjust(-1)
        }}
        aria-label="Retirer un exemplaire"
        title={count === 1 ? 'Retirer de ma collection' : 'Retirer un exemplaire'}
      >
        −
      </button>
      <span className="tile-own-count">
        {reverse ? <small>Rev.</small> : null}×{count}
      </span>
      <button
        type="button"
        onClick={(e) => {
          stop(e)
          onAdjust(1)
        }}
        aria-label="Ajouter un exemplaire"
        title="Ajouter un exemplaire"
      >
        +
      </button>
    </div>
  )
}

/** Passe à l'image de secours suivante ; false quand il n'y en a plus. */
function nextFallback(img: HTMLImageElement, card: PokemonCard): boolean {
  const chain = cardImageChain(card)
  const step = Number(img.dataset.fallbackStep ?? '0')
  if (step >= chain.length) return false
  img.dataset.fallbackStep = String(step + 1)
  img.src = chain[step]
  return true
}

/** Prix affiché sur la vignette : le plus fiable parmi les sources (voir src/prices). */
function tilePrice(card: PokemonCard): string {
  const best = bestPrice(getPrices(card))
  if (!best) return formatPrice(card, 'normal')
  if (best.source.startsWith('annonces')) {
    const approx = best.source === 'annonces-demandes' ? '≈ ' : ''
    return `${approx}${Math.round(best.price).toLocaleString('fr-FR')} €`
  }
  const eur = best.currency === 'EUR'
  return formatPrices({ eur: eur ? best.price : null, usd: eur ? null : best.price, source: null, updatedAt: null })
}

export function CheckIcon() {
  return (
    <svg className="tile-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <path
        d="m5 12.5 4.5 4.5L19 7.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Petite étiquette de boîtier : la carte peut être (ou est déjà) gradée. */
export function GradeIcon() {
  return (
    <svg className="tile-icon" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
      <rect
        x="6"
        y="2.5"
        width="12"
        height="19"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
      />
      <path
        d="M8.5 6.5h7"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9 11.5h6M9 14.5h4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.8"
        strokeLinecap="round"
      />
    </svg>
  )
}

export function GradeBadgeButton({
  graded,
  reverse = false,
  onClick,
}: {
  graded: boolean
  reverse?: boolean
  onClick: () => void
}) {
  const label = reverse
    ? graded
      ? 'Gradation reverse (voir ou modifier)'
      : 'Gradation reverse'
    : graded
      ? 'Gradation (voir ou modifier)'
      : 'Gradation'
  return (
    <button
      type="button"
      className={
        graded
          ? reverse
            ? 'chip tile-icon-btn is-reverse is-graded'
            : 'chip tile-icon-btn is-graded'
          : reverse
            ? 'chip tile-icon-btn is-reverse'
            : 'chip tile-icon-btn'
      }
      onClick={(event) => {
        event.preventDefault()
        event.stopPropagation()
        onClick()
      }}
      aria-pressed={graded}
      aria-label={label}
      title={label}
    >
      <GradeIcon />
      {reverse ? <span className="tile-icon-tag">R</span> : null}
    </button>
  )
}

function TileInner({
  card,
  normalStatus,
  reverseStatus,
  normalCount = normalStatus === 'owned' ? 1 : 0,
  reverseCount = reverseStatus === 'owned' ? 1 : 0,
  onSetStatus,
  onAdjustCount,
  onOpenDetail,
  population,
  setLabel = null,
  onOpenSet,
  listActions = null,
  graded = false,
  onOpenGrade,
  pickMode = false,
}: Props) {
  const [imgBroken, setImgBroken] = useState(false)
  useEffect(() => {
    setImgBroken(false)
  }, [card.id, card.imageSmall])
  const gradedMap = useGraded()
  const gradedInfo = card.setId ? gradedMap[gradedKey(card.setId, card.id, 'normal')] : undefined
  const gradeText = gradedInfo ? gradedLabel(gradedInfo) : graded ? 'Gradée' : null
  const overall: CardStatus =
    normalStatus === 'owned' || (card.hasReverse && reverseStatus === 'owned') ? 'owned' : 'missing'

  return (
    <article
      className={`tile status-${overall}`}
      title={overall === 'owned' ? 'Possédée' : 'Manquante'}
    >
      <button
        type="button"
        className={imgBroken ? 'tile-media is-broken' : 'tile-media'}
        onClick={onOpenDetail}
        title="Voir la cote, la population et le graphique"
      >
        {!imgBroken ? (
          <img
            key={card.imageSmall || card.id}
            // Pas d'image prévue : on part directement de la première image de secours.
            src={cardImageChain(card)[0]}
            data-fallback-step={1}
            alt={card.name}
            loading="lazy"
            width={245}
            height={342}
            onLoad={(e) => {
              // Certaines sources renvoient une image vide (1 px) : on la traite comme absente.
              const img = e.currentTarget
              if (img.naturalWidth < 40 || img.naturalHeight < 40) {
                if (!nextFallback(img, card)) setImgBroken(true)
              }
            }}
            onError={(e) => {
              if (!nextFallback(e.currentTarget, card)) setImgBroken(true)
            }}
          />
        ) : (
          <img src={CARD_PLACEHOLDER} alt={card.name} width={245} height={342} />
        )}
        <span className="tile-detail-hint">Cote</span>
      </button>

      <div className="tile-body">
        <div className="tile-copy">
          <div className="tile-top">
            <span className="tile-price tile-price-inline">{tilePrice(card)}</span>
          </div>
          <h3 className="tile-name" title={`${card.name} ${printedNumber(card)}`}>
            <span className="tile-name-text">{card.name}</span>{' '}
            <span className="tile-name-num">{printedNumber(card)}</span>
          </h3>
          {setLabel &&
            (onOpenSet ? (
              <button type="button" className="tile-set-label is-link" onClick={onOpenSet}>
                {setLabel}
              </button>
            ) : (
              <p className="tile-set-label">{setLabel}</p>
            ))}
          {/* Toujours la même case rareté : un nom long ou une ligne vide ne décale pas les boutons. */}
          <div className="tile-meta-row">
            {card.rarity && !/^(autres?|other|none)$/i.test(card.rarity.trim()) ? (
              <p className="tile-meta" title={card.rarity}>
                <RarityIcon rarity={card.rarity} />
                <span className="tile-meta-text">{card.rarity}</span>
              </p>
            ) : null}
          </div>
          <PopulationLine printings={population} />
        </div>

        <div className="tile-price-stack" aria-label="Prix">
          <span className="tile-price">{tilePrice(card)}</span>
          {card.hasReverse ? (
            <span className="tile-price-reverse">Rev. {formatPrice(card, 'reverse')}</span>
          ) : null}
        </div>

        <div className="variant-block">
          <p className="variant-title">
            Normale · {formatPrice(card, 'normal')}
            {card.hasReverse ? ` · Reverse ${formatPrice(card, 'reverse')}` : ''}
          </p>
          <div className="tile-actions is-v2">
            <div className="tile-own-row">
              <div className="tile-own-slot">
                <OwnControl
                  pick={pickMode}
                  count={onAdjustCount ? normalCount : normalStatus === 'owned' ? 1 : 0}
                  onToggle={() => onSetStatus('normal', toggleOwned(normalStatus))}
                  onAdjust={onAdjustCount ? (d) => onAdjustCount('normal', d) : undefined}
                />
              </div>
              {card.hasReverse ? (
                <div className="tile-own-slot is-reverse">
                  <OwnControl
                    reverse
                    pick={pickMode}
                    count={onAdjustCount ? reverseCount : reverseStatus === 'owned' ? 1 : 0}
                    onToggle={() => onSetStatus('reverse', toggleOwned(reverseStatus))}
                    onAdjust={onAdjustCount ? (d) => onAdjustCount('reverse', d) : undefined}
                  />
                </div>
              ) : null}
            </div>
            <div className="tile-extra-row">
              <div className="tile-extra-slot is-heart">{listActions}</div>
              <div className="tile-extra-slot is-grade">
                <button
                  type="button"
                  className={gradeText ? 'tile-grade-pill is-graded' : 'tile-grade-pill'}
                  onClick={(event) => {
                    event.preventDefault()
                    event.stopPropagation()
                    ;(onOpenGrade ?? onOpenDetail)()
                  }}
                  title={
                    gradeText
                      ? `Gradée ${gradeText} — modifier`
                      : 'Indiquer une gradation (PSA, CGC…)'
                  }
                >
                  <GradeIcon />
                  <span>{gradeText ?? 'Gradée ?'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  )
}

function samePopulation(a: PsaPrinting[] | null, b: PsaPrinting[] | null): boolean {
  if (a === b) return true
  if (!a || !b) return false
  return a.length === 0 && b.length === 0
}

function listsOf(node: ReactNode): unknown {
  return (node as ReactElement<{ lists?: unknown }> | null | undefined)?.props?.lists
}

/** Ne redessine une carte que si ce qu'elle affiche a changé (fluidité de la recherche). */
const MemoTile = memo(
  TileInner,
  (a, b) =>
    a.card === b.card &&
    a.normalStatus === b.normalStatus &&
    a.reverseStatus === b.reverseStatus &&
    (a.normalCount ?? 0) === (b.normalCount ?? 0) &&
    (a.reverseCount ?? 0) === (b.reverseCount ?? 0) &&
    Boolean(a.onAdjustCount) === Boolean(b.onAdjustCount) &&
    a.setLabel === b.setLabel &&
    a.potential === b.potential &&
    Boolean(a.onOpenSet) === Boolean(b.onOpenSet) &&
    Boolean(a.graded) === Boolean(b.graded) &&
    Boolean(a.onOpenGrade) === Boolean(b.onOpenGrade) &&
    Boolean(a.pickMode) === Boolean(b.pickMode) &&
    samePopulation(a.population, b.population) &&
    listsOf(a.listActions) === listsOf(b.listActions),
)

export function PokemonCardTile(props: Props) {
  // Les fonctions changent à chaque rendu de la page : on passe des versions
  // stables qui appellent toujours la dernière, pour que la mémoïsation tienne.
  const latest = useRef(props)
  useLayoutEffect(() => {
    latest.current = props
  })
  const stable = useMemo(
    () => ({
      onSetStatus: (variant: CardVariant, status: CardStatus) =>
        latest.current.onSetStatus(variant, status),
      onOpenDetail: () => latest.current.onOpenDetail(),
      onOpenSet: () => latest.current.onOpenSet?.(),
      onOpenGrade: () => latest.current.onOpenGrade?.(),
      onAdjustCount: (variant: CardVariant, delta: number) =>
        latest.current.onAdjustCount?.(variant, delta),
    }),
    [],
  )
  return (
    <MemoTile
      {...props}
      onSetStatus={stable.onSetStatus}
      onOpenDetail={stable.onOpenDetail}
      onOpenSet={props.onOpenSet ? stable.onOpenSet : undefined}
      onOpenGrade={props.onOpenGrade ? stable.onOpenGrade : undefined}
      onAdjustCount={props.onAdjustCount ? stable.onAdjustCount : undefined}
    />
  )
}
