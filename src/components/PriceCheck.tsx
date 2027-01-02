import { useEffect, useMemo, useState } from 'react'
import { euroValue, formatEuro } from '../api/pokemon'
import type { PokemonCard } from '../types'
import { PROMO_LIKE, SPECIAL_PRODUCT, buildCatalogSetCards, type CollectionSetInfo } from '../utils/collectionSets'
import type { PsaHuntData } from '../utils/psaHunt'
import { FRENCH_SETS, fetchTcgdexFrenchSet } from '../utils/frenchSets'
import { isSpecialProductSet } from '../utils/specialProducts'
import { MissingImages } from './MissingImages'
import { FilterBar, FilterGroup } from './FilterBar'
import { listingResultsByKey, marketPrices, type ListingResult } from './ListingPrices'

type Issue = { level: 'warn' | 'info'; text: string }
type Row = { key: string; card: PokemonCard | null; result: ListingResult; issues: Issue[] }

const DAY = 86_400_000
const ORDER = ['Neuve / Mint', 'Near Mint', 'Excellent', 'Bon état', 'Abîmée']

/** Ce qui cloche dans une recherche d'annonces enregistrée. */
function checkResult(r: ListingResult, card: PokemonCard | null): Issue[] {
  const out: Issue[] = []
  const m = marketPrices(r)
  if (r.found != null && r.found > 0 && !r.kept) out.push({ level: 'warn', text: `Aucune annonce gardée sur ${r.found} trouvées (nom ou numéro à vérifier)` })
  if (r.found === 0) out.push({ level: 'warn', text: 'Aucune annonce trouvée' })
  if (r.notes?.length) out.push({ level: 'warn', text: `Site bloqué : ${r.notes.join(' ')}` })
  // États dans le désordre (sur les vraies ventes seulement).
  // Seulement avec au moins 3 ventes de chaque côté : en dessous, la fiche corrige déjà l'ordre toute seule.
  const sold = ORDER.map((k) => r.groups.find((g) => g.key === k)).map((g) => (g && g.soldCount >= 3 ? g.soldMean : null))
  for (let i = 0; i < sold.length - 1; i += 1)
    for (let j = i + 1; j < sold.length; j += 1)
      if (sold[i] && sold[j] && sold[j]! > sold[i]! * 1.1)
        out.push({ level: 'warn', text: `Ventes ${ORDER[j]} (${formatEuro(sold[j]!)}) plus chères que ${ORDER[i]} (${formatEuro(sold[i]!)})` })
  // Notes PSA dans le désordre.
  const psa = [10, 9, 8, 7].map((n) => {
    const g = r.groups.find((x) => x.key === `PSA ${n}`)
    return g && g.soldCount >= 3 ? m(`PSA ${n}`) : null
  })
  for (let i = 0; i < psa.length - 1; i += 1)
    if (psa[i] && psa[i + 1] && psa[i]!.eur < psa[i + 1]!.eur)
      out.push({ level: 'warn', text: `PSA ${10 - i} (${formatEuro(psa[i]!.eur)}) moins chère que PSA ${9 - i} (${formatEuro(psa[i + 1]!.eur)})` })
  // Prix France très loin de la cote (souvent : mauvaises annonces mélangées).
  const nm = m('Near Mint')
  const cote = card ? euroValue(card, 'normal') : 0
  if (nm && cote > 5 && (nm.eur > cote * 4 || nm.eur < cote / 4))
    out.push({ level: 'info', text: `Near Mint ${formatEuro(nm.eur)} contre une cote de ${formatEuro(cote)} : à vérifier` })
  if (Date.now() - r.at > 30 * DAY) out.push({ level: 'info', text: `Recherche vieille de ${Math.round((Date.now() - r.at) / DAY)} jours : à relancer` })
  if (r.found == null) out.push({ level: 'info', text: 'Recherche faite avec une ancienne version : à relancer' })
  return out
}

type SetIssue = { set: CollectionSetInfo; notes: string[]; info: string[]; cards: { card: PokemonCard; why: string }[] }

type Group = 'fr' | 'en' | 'ja' | 'autres'
const GROUPS: [Group, string][] = [['fr', 'FR'], ['en', 'EN'], ['ja', 'JP'], ['autres', 'Autres']]
const SECONDARY = /competition|contest|school|gem pack|aura seeker|chinese|trainer kit|kit du dresseur/i

/** « Autres » : promos, coffrets, decks, concours, séries chinoises. Sinon la langue, comme l'onglet Séries. */
export function setGroup(set: CollectionSetInfo, originalName = ''): Group {
  const names = `${set.name} ${originalName}`
  if (!set.featured && (isSpecialProductSet(set) || PROMO_LIKE.test(names) || SPECIAL_PRODUCT.test(names) || SECONDARY.test(names)))
    return 'autres'
  if (set.language === 'ja') return 'ja'
  return set.language === 'fr' || FRENCH_SETS[set.id] ? 'fr' : 'en'
}

const duplicates = (x: SetIssue) => (x.notes.some((n) => n.includes('en double')) ? 1 : 0)

const numOf = (n: string) => (/^\d+$/.test(n) ? Number(n) : null)

/** Les cartes telles que la série s'affiche : le catalogue complété par la liste française TCGdex. */
export async function siteCards(
  set: CollectionSetInfo,
  cardsBySet: Record<string, PokemonCard[] | undefined>,
  hunt: PsaHuntData | null,
): Promise<PokemonCard[]> {
  if (hunt && !set.featured) {
    const fr = FRENCH_SETS[set.id] ? await fetchTcgdexFrenchSet(set.id) : null
    if (fr) return buildCatalogSetCards(set.id, hunt, fr)
  }
  return cardsBySet[set.id] ?? (hunt && !set.featured ? buildCatalogSetCards(set.id, hunt) : [])
}

/** Vérifie une série avec les seules données du site : images, cotes, numéros. */
export function checkSet(set: CollectionSetInfo, cards: PokemonCard[]): SetIssue | null {
  const notes: string[] = []
  const bad: { card: PokemonCard; why: string }[] = []
  if (!cards.length) return null
  const total = cards[0].printedTotal
  const nums = cards.map((c) => numOf(c.number)).filter((n): n is number => n != null)
  const maxNum = nums.length ? Math.max(...nums) : 0
  const info: string[] = []
  if (total > 0 && nums.length) {
    const have = new Set(nums.filter((n) => n <= total)).size
    if (have < total) info.push(`${total - have} carte${total - have > 1 ? 's' : ''} sur ${total} absente${total - have > 1 ? 's' : ''} du catalogue`)
    if (maxNum > 0 && maxNum < total * 0.6) notes.push(`Total imprimé ${total}, mais la plus haute carte est la ${maxNum} : total sans doute faux`)
  }
  const seen = new Map<string, number>()
  for (const c of cards) seen.set(`${c.number}|${c.name}`, (seen.get(`${c.number}|${c.name}`) ?? 0) + 1)
  const dups = [...seen.values()].filter((n) => n > 1).length
  if (dups) notes.push(`${dups} carte${dups > 1 ? 's' : ''} en double (même nom, même numéro)`)
  let noPrice = 0
  for (const c of cards) {
    if (!c.imageSmall && !c.imageLarge && !c.altImage) bad.push({ card: c, why: 'sans image' })
    else if (!c.number) bad.push({ card: c, why: 'sans numéro' })
    const v = Math.max(euroValue(c, 'normal'), c.hasReverse ? euroValue(c, 'reverse') : 0)
    if (!v) noPrice += 1
  }
  if (noPrice && noPrice >= cards.length * 0.3) info.push(`${noPrice} carte${noPrice > 1 ? 's' : ''} sur ${cards.length} sans cote`)
  // Trop de cartes : un bug. Pas assez : la source ne les a pas encore.
  // En trop (hors cartes ajoutées par la liste française) : un bug. En moins : la source ne les a pas.
  const tolerance = Math.max(3, (set.cardCount ?? 0) * 0.1)
  const fromCatalog = cards.filter((c) => !c.id.startsWith('fr-')).length
  if (set.cardCount && fromCatalog - set.cardCount > tolerance) notes.push(`${fromCatalog} cartes affichées pour ${set.cardCount} attendues`)
  else if (set.cardCount && set.cardCount - cards.length > tolerance) info.push(`${cards.length} cartes affichées pour ${set.cardCount} attendues`)
  return notes.length || bad.length || info.length ? { set, notes, info, cards: bad } : null
}

/** Page « Contrôle » : passe en revue toutes les cartes cherchées et liste celles qui clochent. */
export function PriceCheck({
  cardsBySet,
  sets,
  hunt,
  onOpen,
  onOpenSet,
}: {
  cardsBySet: Record<string, PokemonCard[] | undefined>
  sets: CollectionSetInfo[]
  hunt: PsaHuntData | null
  onOpen: (card: PokemonCard) => void
  onOpenSet: (setId: string) => void
}) {
  const [showAll, setShowAll] = useState(false)
  const [images, setImages] = useState(false)
  const [groups, setGroups] = useState<Group[]>(['fr'])
  // Vérification de toutes les séries, par paquets pour ne pas figer la page.
  const [setIssues, setSetIssues] = useState<SetIssue[] | null>(null)
  const [progress, setProgress] = useState(0)
  useEffect(() => {
    let stop = false
    const run = async () => {
      const out: SetIssue[] = []
      for (let i = 0; i < sets.length && !stop; i += 10) {
        const batch = await Promise.all(
          sets.slice(i, i + 10).map(async (set) => checkSet(set, await siteCards(set, cardsBySet, hunt))),
        )
        for (const issue of batch) if (issue) out.push(issue)
        if (!stop) setProgress(Math.min(sets.length, i + 10))
      }
      if (!stop) setSetIssues(out.sort((a, b) => b.notes.length + b.cards.length - (a.notes.length + a.cards.length)))
    }
    const timer = setTimeout(() => void run(), 50)
    return () => {
      stop = true
      clearTimeout(timer)
    }
  }, [sets, cardsBySet, hunt])
  const rows = useMemo<Row[]>(() => {
    const all = listingResultsByKey()
    return Object.entries(all)
      .filter(([key]) => !key.startsWith('name:'))
      .map(([key, result]) => {
        const [setId, cardId] = [key.slice(0, key.indexOf(':')), key.slice(key.indexOf(':') + 1)]
        const card = cardsBySet[setId]?.find((c) => c.id === cardId) ?? null
        return { key, card, result, issues: checkResult(result, card) }
      })
      .sort((a, b) => b.issues.filter((i) => i.level === 'warn').length - a.issues.filter((i) => i.level === 'warn').length || b.result.at - a.result.at)
  }, [cardsBySet])
  const withIssues = rows.filter((r) => r.issues.length)
  const original = useMemo(() => new Map((hunt?.sets ?? []).map((s) => [s.id, s.name])), [hunt])
  const grouped = (setIssues ?? []).map((x) => ({ ...x, group: setGroup(x.set, original.get(x.set.id)) }))
  const filtered = grouped.filter((x) => groups.includes(x.group))
  // Les doublons d'abord, puis les séries avec le plus de cartes à corriger.
  const bugs = filtered
    .filter((x) => x.notes.length || x.cards.length)
    .sort((a, b) => duplicates(b) - duplicates(a) || b.cards.length - a.cards.length || b.notes.length - a.notes.length)
  const gaps = filtered.filter((x) => !x.notes.length && !x.cards.length)
  const setList = (list: SetIssue[]) => (
    <ul className="price-check-list">
      {list.map((x) => (
        <li key={x.set.id}>
          <details>
            <summary>
              <b>{x.set.name}</b>{' '}
              <span className="muted">{x.set.language === 'ja' ? 'JP' : x.set.language === 'en' ? 'EN' : 'FR'}</span>
              <ul>
                {x.notes.map((n) => (
                  <li key={n} className="is-warn">{n}</li>
                ))}
                {x.cards.length ? <li className="is-warn">{x.cards.length} carte{x.cards.length > 1 ? 's' : ''} à corriger</li> : null}
                {x.info.map((n) => (
                  <li key={n} className="is-info">{n}</li>
                ))}
              </ul>
            </summary>
            <div className="price-check-cards">
              <button type="button" className="link-btn" onClick={() => onOpenSet(x.set.id)}>Ouvrir la série ↗</button>
              {x.cards.slice(0, 40).map(({ card, why }) => (
                <button type="button" key={card.id} className="link-btn" onClick={() => onOpen(card)}>
                  {card.name} {card.number} · {why}
                </button>
              ))}
            </div>
          </details>
        </li>
      ))}
    </ul>
  )
  const shown = showAll ? rows : withIssues
  return (
    <section className="price-check">
      <FilterBar
        active={(groups.length !== 1 || groups[0] !== 'fr' ? 1 : 0) + (showAll ? 1 : 0)}
        filters={
          <>
            <FilterGroup label="Séries affichées">
              {GROUPS.map(([id, title]) => (
                <button
                  key={id}
                  type="button"
                  className={groups.includes(id) ? 'chip-toggle is-on' : 'chip-toggle'}
                  aria-pressed={groups.includes(id)}
                  onClick={() => setGroups((g) => (g.includes(id) ? g.filter((x) => x !== id) : [...g, id]))}
                >
                  {title}
                  {setIssues ? <small> {grouped.filter((x) => x.group === id && (x.notes.length || x.cards.length)).length}</small> : null}
                </button>
              ))}
            </FilterGroup>
            <FilterGroup label="Prix d’annonces">
              <label className="bubbles-check">
                <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Afficher aussi celles sans problème
              </label>
            </FilterGroup>
          </>
        }
      >
        <div className="bubbles-seg" role="group" aria-label="Contrôle">
          <button type="button" className={!images ? 'is-on' : undefined} onClick={() => setImages(false)}>
            Séries et prix
          </button>
          <button type="button" className={images ? 'is-on' : undefined} onClick={() => setImages(true)}>
            Images manquantes
          </button>
        </div>
      </FilterBar>
      {images ? (
        <MissingImages cardsBySet={cardsBySet} sets={sets} hunt={hunt} onOpen={onOpen} />
      ) : (
        <>
        <h2>Contrôle des séries</h2>
        {!setIssues ? (
          <p className="pop-note">Vérification… {progress}/{sets.length} séries</p>
        ) : (
          <>
            <h3>Bugs à corriger ({bugs.length})</h3>
            {bugs.length ? setList(bugs) : <p className="pop-note">Aucun bug dans les séries affichées.</p>}
            {gaps.length ? (
              <details className="price-check-gaps">
                <summary>Données manquantes, pas des bugs ({gaps.length})</summary>
                {setList(gaps)}
              </details>
            ) : null}
          </>
        )}
        <h2>Contrôle des prix d'annonces</h2>
        <p className="pop-note">
          {rows.length} carte{rows.length > 1 ? 's' : ''} cherchée{rows.length > 1 ? 's' : ''} ·{' '}
          <b>{withIssues.length}</b> à regarder. Seules tes cartes déjà passées dans « Annonces » sont vérifiées.
        </p>
        {!shown.length ? (
          <p className="pop-note">{rows.length ? 'Rien à signaler 👍' : 'Lance « Annonces » sur quelques cartes, puis reviens ici.'}</p>
        ) : (
          <ul className="price-check-list">
            {shown.map((r) => (
              <li key={r.key}>
                <button type="button" disabled={!r.card} onClick={() => r.card && onOpen(r.card)}>
                  <b>{r.card?.name ?? r.result.name}</b> <span className="muted">{r.result.number}</span>
                  {r.issues.length ? (
                    <ul>
                      {r.issues.map((i) => (
                        <li key={i.text} className={`is-${i.level}`}>{i.text}</li>
                      ))}
                    </ul>
                  ) : (
                    <small className="muted"> · rien à signaler</small>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
        </>
      )}
    </section>
  )
}
