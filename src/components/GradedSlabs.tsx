import { useEffect, useMemo, useState, type CSSProperties } from 'react'
import { createPortal } from 'react-dom'
import { GRADING_COMPANIES, gradedLabel, useGraded, type GradedInfo } from '../utils/graded'
import { slabTemplate, type SlabRect } from '../utils/slabTemplates'
import type { PokemonCard } from '../types'
import { ScrollRow } from './ScrollRow'
import type { ReactNode } from 'react'

function GradedRowWrap({ strip, children }: { strip: boolean; children: ReactNode }) {
  return strip ? (
    <ScrollRow className="graded-strip-row">{children}</ScrollRow>
  ) : (
    <div className="graded-slabs-grid">{children}</div>
  )
}

interface SetOption {
  id: string
  name: string
}

interface GradedRow {
  key: string
  setId: string
  setName: string
  card: PokemonCard | null
  cardId: string
  variant: 'normal' | 'reverse'
  graded: GradedInfo
}

interface Props {
  sets: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  onOpenCard: (setId: string, card: PokemonCard) => void
  /** Bande horizontale sous le classeur (au lieu d'une page entière). */
  strip?: boolean
}

function parseGradedKey(
  key: string,
): { setId: string; cardId: string; variant: 'normal' | 'reverse' } | null {
  const parts = key.split('|')
  if (parts.length < 3) return null
  const variant = parts[parts.length - 1]
  if (variant !== 'normal' && variant !== 'reverse') return null
  const setId = parts[0]
  const cardId = parts.slice(1, -1).join('|')
  if (!setId || !cardId) return null
  return { setId, cardId, variant }
}

function companyText(company: string): string {
  const found = GRADING_COMPANIES.find((item) => item.id === company)
  return (found?.label ?? company).replace(/ \(.*\)$/, '')
}

function cardImage(card: PokemonCard | null | undefined): string | undefined {
  return card?.imageLarge || card?.imageSmall
}

function boxStyle(box: SlabRect): CSSProperties {
  return { left: box.left, top: box.top, width: box.width, height: box.height }
}

function gradeText(grade: string): string {
  return grade.replace('.', ',')
}

function cardNumberLabel(number?: string): string | undefined {
  if (!number) return undefined
  const trimmed = number.replace(/^0+/, '')
  return trimmed || number
}

function cardTitle(cardName: string, cardNumber?: string): string {
  const number = cardNumberLabel(cardNumber)
  return number ? `${cardName} #${number}` : cardName
}

function formatGradedEuro(value: number): string {
  return `${value.toLocaleString('fr-FR')} €`
}

function savedGradedValue(value: number | null | undefined): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : null
}

function SlabCase({
  companyId,
  company,
  grade,
  cardName,
  setName,
  cardNumber,
  image,
}: {
  companyId: string
  company: string
  grade: string
  cardName: string
  setName?: string
  cardNumber?: string
  image?: string
}) {
  const template = slabTemplate(companyId)

  const card = image ? (
    <img src={image} alt={cardName} loading="lazy" />
  ) : (
    <span className="graded-slab-fallback">{cardName}</span>
  )
  if (template.photoSrc && template.regions) {
    return (
      <span className="graded-slab-case is-photo is-vide">
        <img className="graded-slab-photo" src={template.photoSrc} alt="" draggable={false} />
        <span className="graded-slab-photo-card" style={boxStyle(template.regions.card)}>
          {card}
        </span>
        {template.frameSrc ? (
          <img
            className="graded-slab-photo-frame"
            src={template.frameSrc}
            alt=""
            draggable={false}
          />
        ) : null}
        <span className="graded-slab-photo-title" style={boxStyle(template.regions.title)}>
          <span className="graded-slab-photo-name">{cardTitle(cardName, cardNumber)}</span>
          {setName ? <span className="graded-slab-photo-set">{setName}</span> : null}
        </span>
        <span className="graded-slab-photo-texts" style={boxStyle(template.regions.texts)}>
          <span className="graded-slab-photo-company">{company}</span>
          <span className="graded-slab-photo-grade">{gradeText(grade)}</span>
        </span>
      </span>
    )
  }

  return (
    <span className="graded-slab-case is-missing-photo">
      <span className="graded-slab-missing-label">
        <span className="graded-slab-company">{company}</span>
        <span className="graded-slab-grade">{gradeText(grade)}</span>
      </span>
      <span className="graded-slab-missing-photo">{template.missingPhotoText}</span>
      <span className="graded-slab-window">{card}</span>
    </span>
  )
}

/** Vue des cartes déjà gradées : un boîtier par variante notée. */
export function GradedSlabs({ sets, cardsBySet, onOpenCard, strip = false }: Props) {
  const gradedMap = useGraded()
  // Boîtier ouvert en grand (clic sur une carte gradée).
  const [zoomKey, setZoomKey] = useState<string | null>(null)
  const [flipped, setFlipped] = useState(false)
  useEffect(() => setFlipped(false), [zoomKey])
  useEffect(() => {
    if (!zoomKey) return
    const esc = (e: KeyboardEvent) => e.key === 'Escape' && setZoomKey(null)
    window.addEventListener('keydown', esc)
    return () => window.removeEventListener('keydown', esc)
  }, [zoomKey])
  const setNameById = useMemo(() => {
    const map = new Map<string, string>()
    for (const set of sets) map.set(set.id, set.name)
    return map
  }, [sets])

  const rows = useMemo(() => {
    const out: GradedRow[] = []
    for (const [key, graded] of Object.entries(gradedMap)) {
      const parsed = parseGradedKey(key)
      if (!parsed || !graded) continue
      const cards = cardsBySet[parsed.setId] ?? []
      const card = cards.find((item) => item.id === parsed.cardId) ?? null
      out.push({
        key,
        setId: parsed.setId,
        setName: setNameById.get(parsed.setId) ?? parsed.setId,
        card,
        cardId: parsed.cardId,
        variant: parsed.variant,
        graded,
      })
    }
    out.sort((a, b) => {
      const bySet = a.setName.localeCompare(b.setName, 'fr')
      if (bySet !== 0) return bySet
      const an = a.card?.number ?? a.cardId
      const bn = b.card?.number ?? b.cardId
      const byNum = an.localeCompare(bn, undefined, { numeric: true })
      if (byNum !== 0) return byNum
      return a.variant.localeCompare(b.variant)
    })
    return out
  }, [gradedMap, cardsBySet, setNameById])

  if (strip && rows.length === 0) {
    return (
      <section className="panel graded-strip is-empty" aria-label="Mes cartes gradées">
        <h3 className="graded-strip-title">Mes cartes gradées</h3>
        <p className="muted">Ouvre une carte et indique sa note pour la voir ici.</p>
      </section>
    )
  }

  if (rows.length === 0) {
    return (
      <section className="panel graded-slabs-empty">
        <h2>Mes cartes gradées</h2>
        <p>
          Aucune carte gradée pour l’instant. Ouvre une fiche, clique sur le symbole de gradation,
          puis indique la société et la note.
        </p>
      </section>
    )
  }

  return (
    <section
      className={strip ? 'panel graded-strip' : 'graded-slabs-page'}
      aria-label="Mes cartes gradées"
    >
      {strip ? (
        <h3 className="graded-strip-title">
          Mes cartes gradées <span className="graded-strip-count">{rows.length}</span>
        </h3>
      ) : (
        <header className="panel graded-slabs-head">
          <h2>Mes cartes gradées</h2>
          <p className="muted">
            {rows.length} boîtier{rows.length > 1 ? 's' : ''} · clique pour ouvrir la fiche
          </p>
        </header>
      )}
      <GradedRowWrap strip={strip}>
        {rows.map((row) => {
          const name = row.card?.name ?? row.cardId
          const image = cardImage(row.card)
          const price = savedGradedValue(row.graded.value)
          return (
            <button
              key={row.key}
              type="button"
              className="graded-slab"
              onClick={() => setZoomKey(row.key)}
              title={`${name} · ${gradedLabel(row.graded)}`}
            >
              <SlabCase
                companyId={row.graded.company}
                company={companyText(row.graded.company)}
                grade={row.graded.grade}
                cardName={name}
                setName={row.setName}
                cardNumber={row.card?.number}
                image={image}
              />
              <span className="graded-slab-meta">
                <strong>
                  {cardTitle(name, row.card?.number)}
                  {row.variant === 'reverse' ? ' · R' : ''}
                </strong>
                <small>{row.setName}</small>
                {price != null ? (
                  <span className="graded-slab-price">{formatGradedEuro(price)}</span>
                ) : null}
              </span>
            </button>
          )
        })}
      </GradedRowWrap>
      {(() => {
        const row = rows.find((r) => r.key === zoomKey)
        if (!row) return null
        const name = row.card?.name ?? row.cardId
        const price = savedGradedValue(row.graded.value)
        return createPortal(
          <div
            className="slab-zoom"
            role="dialog"
            aria-modal="true"
            aria-label={`${name} · ${gradedLabel(row.graded)}`}
            onClick={() => setZoomKey(null)}
          >
            <div className="slab-zoom-inner" onClick={(e) => e.stopPropagation()}>
              <button
                type="button"
                className="slab-zoom-close"
                aria-label="Fermer"
                onClick={() => setZoomKey(null)}
              >
                ×
              </button>
              <button
                type="button"
                className={flipped ? 'slab-zoom-case is-flipped' : 'slab-zoom-case'}
                onClick={() => setFlipped((v) => !v)}
                title="Cliquer pour retourner le boîtier"
                aria-label="Retourner le boîtier"
              >
                <div className="slab-zoom-face is-front">
                  <SlabCase
                    companyId={row.graded.company}
                    company={companyText(row.graded.company)}
                    grade={row.graded.grade}
                    cardName={name}
                    setName={row.setName}
                    cardNumber={row.card?.number}
                    image={cardImage(row.card)}
                  />
                </div>
                <div className="slab-zoom-face is-back" aria-hidden="true">
                  <div className="slab-back-label">
                    <span>{companyText(row.graded.company)}</span>
                    <strong>{gradeText(row.graded.grade)}</strong>
                    <span className="slab-back-barcode" />
                  </div>
                  <div className="slab-back-card">
                    <span className="slab-back-swirl" />
                  </div>
                </div>
              </button>
              <button
                type="button"
                className="slab-zoom-flip"
                onClick={() => setFlipped((v) => !v)}
              >
                ⟲ {flipped ? 'Voir l’avant' : 'Voir le dos'}
              </button>
              <div className="slab-zoom-meta">
                <strong>
                  {cardTitle(name, row.card?.number)}
                  {row.variant === 'reverse' ? ' · Reverse' : ''}
                </strong>
                <span>
                  {row.setName} · {companyText(row.graded.company)} {gradeText(row.graded.grade)}
                  {price != null ? ` · ${formatGradedEuro(price)}` : ''}
                </span>
                {row.card ? (
                  <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                      setZoomKey(null)
                      if (row.card) onOpenCard(row.setId, row.card)
                    }}
                  >
                    Ouvrir la fiche de la carte
                  </button>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
        )
      })()}
    </section>
  )
}
