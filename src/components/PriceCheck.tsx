import { useMemo, useState } from 'react'
import { euroValue, formatEuro } from '../api/pokemon'
import type { PokemonCard } from '../types'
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
  const sold = ORDER.map((k) => r.groups.find((g) => g.key === k)).map((g) => (g?.soldCount ? g.soldMean : null))
  for (let i = 0; i < sold.length - 1; i += 1)
    for (let j = i + 1; j < sold.length; j += 1)
      if (sold[i] && sold[j] && sold[j]! > sold[i]! * 1.1)
        out.push({ level: 'warn', text: `Ventes ${ORDER[j]} (${formatEuro(sold[j]!)}) plus chères que ${ORDER[i]} (${formatEuro(sold[i]!)})` })
  // Notes PSA dans le désordre.
  const psa = [10, 9, 8, 7].map((n) => m(`PSA ${n}`))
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

/** Page « Contrôle » : passe en revue toutes les cartes cherchées et liste celles qui clochent. */
export function PriceCheck({
  cardsBySet,
  onOpen,
}: {
  cardsBySet: Record<string, PokemonCard[] | undefined>
  onOpen: (card: PokemonCard) => void
}) {
  const [showAll, setShowAll] = useState(false)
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
  const shown = showAll ? rows : withIssues
  return (
    <section className="price-check">
      <h2>Contrôle des prix</h2>
      <p className="pop-note">
        {rows.length} carte{rows.length > 1 ? 's' : ''} cherchée{rows.length > 1 ? 's' : ''} ·{' '}
        <b>{withIssues.length}</b> à regarder. Seules tes cartes déjà passées dans « Annonces » sont vérifiées.
      </p>
      <label className="price-check-all">
        <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Afficher aussi celles sans problème
      </label>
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
    </section>
  )
}
