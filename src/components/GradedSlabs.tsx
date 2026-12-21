import { useMemo, useState, type CSSProperties } from 'react'
import {
  GRADES,
  GRADING_COMPANIES,
  gradedLabel,
  useGraded,
  type GradedInfo,
  type GradedMap,
} from '../utils/graded'
import { slabTemplate, type SlabRect } from '../utils/slabTemplates'
import type { PokemonCard } from '../types'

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

interface PreviewPick {
  setName: string
  card: PokemonCard
}

interface Props {
  sets: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  onOpenCard: (setId: string, card: PokemonCard) => void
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

/** Prix d’exemple pour la maquette, afin de montrer le format même sans carte notée. */
const MOCKUP_SAMPLE_VALUES: Record<string, number> = {
  Bulbizarre: 12.5,
  Salamèche: 18,
  Carapuce: 16.5,
  Pikachu: 45,
}

function mockupPrice(card: PokemonCard, gradedMap: GradedMap): number {
  for (const [key, info] of Object.entries(gradedMap)) {
    const parsed = parseGradedKey(key)
    if (parsed?.cardId !== card.id) continue
    const saved = savedGradedValue(info?.value)
    if (saved != null) return saved
  }
  return MOCKUP_SAMPLE_VALUES[card.name] ?? 12.5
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
        <img
          className="graded-slab-photo"
          src={template.photoSrc}
          alt=""
          draggable={false}
        />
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

function findNamedCard(
  sets: SetOption[],
  cardsBySet: Record<string, PokemonCard[]>,
  names: string[],
): PreviewPick | null {
  const preferred = ['sv03.5', ...sets.map((set) => set.id)]
  const seen = new Set<string>()
  for (const name of names) {
    for (const setId of preferred) {
      if (seen.has(`${setId}|${name}`)) continue
      seen.add(`${setId}|${name}`)
      const cards = cardsBySet[setId] ?? []
      const card = cards.find((item) => item.name === name && (item.imageLarge || item.imageSmall))
      if (!card) continue
      const setName = sets.find((set) => set.id === setId)?.name ?? setId
      return { setName, card }
    }
  }
  return null
}

function pickPreviewCards(
  sets: SetOption[],
  cardsBySet: Record<string, PokemonCard[]>,
): PreviewPick[] {
  const first =
    findNamedCard(sets, cardsBySet, ['Bulbizarre']) ??
    findNamedCard(sets, cardsBySet, ['Pikachu'])
  const second = findNamedCard(sets, cardsBySet, ['Salamèche', 'Carapuce', 'Pikachu'])
  const picks: PreviewPick[] = []
  if (first) picks.push(first)
  if (second && second.card.id !== first?.card.id) picks.push(second)
  if (picks.length < 2) {
    const preferred = ['sv03.5', ...sets.map((set) => set.id)]
    const used = new Set(picks.map((item) => item.card.id))
    for (const setId of preferred) {
      const cards = cardsBySet[setId] ?? []
      for (const card of cards) {
        if (used.has(card.id) || !(card.imageLarge || card.imageSmall)) continue
        const setName = sets.find((set) => set.id === setId)?.name ?? setId
        picks.push({ setName, card })
        used.add(card.id)
        if (picks.length >= 2) return picks
      }
    }
  }
  return picks
}

function MockupPreview({
  sets,
  cardsBySet,
  gradedMap,
}: {
  sets: SetOption[]
  cardsBySet: Record<string, PokemonCard[]>
  gradedMap: GradedMap
}) {
  const [previewCompany, setPreviewCompany] = useState('PSA')
  const [previewGrade, setPreviewGrade] = useState('10')
  const picks = useMemo(() => pickPreviewCards(sets, cardsBySet), [sets, cardsBySet])
  const template = slabTemplate(previewCompany)

  if (picks.length === 0) {
    return (
      <p className="panel graded-slabs-empty">
        Aucune carte du catalogue n’est disponible pour la maquette.
      </p>
    )
  }

  return (
    <div className="graded-slabs-preview">
      <p className="muted graded-slabs-preview-note">
        Même boîtier vide pour toutes les sociétés. Seul le texte de l’étiquette change.
      </p>
      <div className="graded-slabs-grid is-mockup">
        {picks.map((pick) => (
          <div key={pick.card.id} className="graded-slab is-preview">
            <SlabCase
              companyId={previewCompany}
              company={companyText(previewCompany)}
              grade={previewGrade}
              cardName={pick.card.name}
              setName={pick.setName}
              cardNumber={pick.card.number}
              image={cardImage(pick.card)}
            />
            <span className="graded-slab-meta">
              <strong>{pick.card.name}</strong>
              <span className="graded-slab-price">
                {formatGradedEuro(mockupPrice(pick.card, gradedMap))}
              </span>
              <small>
                {pick.setName}
                {pick.card.number ? ` · ${pick.card.number}` : ''}
                {` · ${companyText(previewCompany)} ${gradeText(previewGrade)}`}
              </small>
            </span>
          </div>
        ))}
      </div>
      <form
        className="graded-slabs-replace panel"
        onSubmit={(event) => event.preventDefault()}
      >
        <p>Textes de l’étiquette, remplaçables pour la maquette :</p>
        <label>
          Société
          <select
            value={previewCompany}
            onChange={(event) => setPreviewCompany(event.target.value)}
          >
            {GRADING_COMPANIES.map((company) => (
              <option key={company.id} value={company.id}>
                {companyText(company.id)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Note
          <select
            value={previewGrade}
            onChange={(event) => setPreviewGrade(event.target.value)}
          >
            {GRADES.map((grade) => (
              <option key={grade} value={grade}>
                {grade}
              </option>
            ))}
          </select>
        </label>
      </form>
    </div>
  )
}

/** Vue des cartes déjà gradées : un boîtier par variante notée. */
export function GradedSlabs({ sets, cardsBySet, onOpenCard }: Props) {
  const gradedMap = useGraded()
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

  return (
    <section className="graded-slabs-page">
      <header className="panel graded-slabs-head">
        <h2>Mes cartes gradées</h2>
        <p className="muted">
          Maquette du boîtier. Aucune carte n’est ajoutée à ta collection.
        </p>
      </header>
      <MockupPreview sets={sets} cardsBySet={cardsBySet} gradedMap={gradedMap} />
      {rows.length > 0 ? (
        <>
          <header className="panel graded-slabs-head">
            <h2>Cartes déjà notées</h2>
            <p className="muted">
              {rows.length} boîtier{rows.length > 1 ? 's' : ''} · clique pour ouvrir la fiche
            </p>
          </header>
          <div className="graded-slabs-grid">
            {rows.map((row) => {
              const name = row.card?.name ?? row.cardId
              const image = cardImage(row.card)
              const price = savedGradedValue(row.graded.value)
              return (
                <button
                  key={row.key}
                  type="button"
                  className="graded-slab"
                  onClick={() => {
                    if (row.card) onOpenCard(row.setId, row.card)
                  }}
                  disabled={!row.card}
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
                      {name}
                      {row.variant === 'reverse' ? ' · R' : ''}
                    </strong>
                    {price != null ? (
                      <span className="graded-slab-price">{formatGradedEuro(price)}</span>
                    ) : null}
                    <small>
                      {row.setName}
                      {row.card?.number ? ` · ${row.card.number}` : ''}
                    </small>
                  </span>
                </button>
              )
            })}
          </div>
        </>
      ) : null}
    </section>
  )
}
