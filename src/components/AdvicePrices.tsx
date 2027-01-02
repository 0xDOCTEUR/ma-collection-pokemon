import { publishSheetPrices } from '../utils/sheetPrices'
import { Fragment, useEffect, useState, type ReactNode } from 'react'
import { gradeLabel, type FrGraded } from '../utils/frGraded'
import { CompactGradeSelect } from './GradeChooser'
import { gradeNumber } from '../utils/graded'
import { parseGrade } from '../utils/inventory'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import { formatEuro } from '../api/pokemon'
import { cardmarketEuroValue, tcgEuroValue } from '../api/pokemon'
import type { CardmarketLiveStats, PokemonCard } from '../types'
import { type FrMarketPrices, frListingFor, frShortDate } from './FrenchMarket'
import { fetchPsaPrices, gradeAdvice, loosePrices, type PsaPriceQuote } from '../utils/advicePrice'
import { useFrGraded } from '../utils/frGraded'
import {
  allListingResults,
  marketPrices,
  LISTING_CONDITION,
  ListingBar,
  ListingButton,
  ListingCell,
  listingGroup,
  useListingPrices,
  type ListingPricesState,
} from './ListingPrices'

function nearMintEuro(card: PokemonCard, stats: CardmarketLiveStats | null): number | null {
  const live = stats?.trend ?? stats?.avg7 ?? stats?.avg30 ?? null
  // Même contrôle que la cote affichée en haut de la fiche : une cote Cardmarket 4× plus haute
  // ou plus basse que TCGplayer vient d'une autre version de la carte, on l'écarte.
  const tcg = tcgEuroValue(card, 'normal')
  const liveOk = live != null && live > 0 && !(tcg >= 2 && (live < tcg / 4 || live > tcg * 4))
  if (liveOk) return live
  const stored = cardmarketEuroValue(card, 'normal')
  if (stored > 0) return stored
  const reverse = cardmarketEuroValue(card, 'reverse')
  return reverse > 0 ? reverse : null
}

/** Prix conseillé selon l'état, en tableau (Near Mint en doré). */
type Priced = { eur: number; estimate: boolean; sold?: boolean; us?: boolean; weight?: number }
/**
 * Du meilleur au moins bon (Mint → Poor, 10 → 7) : un prix ne peut pas passer sous le suivant.
 * Quand deux prix s'inversent, celui qui a le moins de données est recalculé à partir de
 * l'autre, avec l'écart habituel entre les deux (ratio de la cote).
 */
function keepOrder(
  list: Array<Priced | null>,
  ratio: (i: number) => number,
  capFor?: (i: number) => number,
): Array<Priced | null> {
  const out = list.map((p) => (p ? { ...p } : null))
  for (let pass = 0; pass < 8; pass += 1) {
    let changed = false
    for (let i = 0; i < out.length - 1; i += 1) {
      const a = out[i]
      const b = out[i + 1]
      if (!a || !b) continue
      const r = Math.max(1, ratio(i))
      // Trop d'écart vers le haut aussi (une seule annonce PCA 10 à 3 000 € quand la 9,5 se vend
      // 300 €) : on ne garde pas un prix plus de 3 fois l'écart habituel, s'il a moins de données.
      const cap = capFor ? capFor(i) : Math.max(2.5, r * 3)
      // Jamais pour un prix tiré de vraies ventes (poids ≥ 100) : seulement annonces / estimations.
      if (a.eur > b.eur * cap && (a.weight ?? 0) < 100) {
        if ((a.weight ?? 0) <= (b.weight ?? 0)) {
          out[i] = { eur: b.eur * r, estimate: true, weight: b.weight }
          changed = true
        } else if ((b.weight ?? 0) < (a.weight ?? 0) && b.weight !== undefined && b.weight < 100) {
          out[i + 1] = { eur: a.eur / r, estimate: true, weight: a.weight }
          changed = true
        }
        continue
      }
      // Écart habituel respecté pour les prix estimés : un Mint estimé reste au moins « Near Mint
      // × écart de la cote » (pas 307 € pour un Near Mint vendu 304 €).
      if (a.estimate && (a.weight ?? 0) < (b.weight ?? 0) && a.eur < b.eur * r - 0.005) {
        out[i] = { ...a, eur: b.eur * r, estimate: true, weight: b.weight }
        changed = true
        continue
      }
      if (b.estimate && (b.weight ?? 0) < (a.weight ?? 0) && b.eur > a.eur / r + 0.005) {
        out[i + 1] = { ...b, eur: a.eur / r, estimate: true, weight: a.weight }
        changed = true
        continue
      }
      if (a.eur >= b.eur) continue
      if ((a.weight ?? 0) <= (b.weight ?? 0)) out[i] = { eur: b.eur * r, estimate: true, weight: b.weight }
      else out[i + 1] = { eur: a.eur / r, estimate: true, weight: a.weight }
      changed = true
    }
    if (!changed) break
  }
  return out
}

/** Flèche d'une ligne : ouvre le détail des annonces de cet état / cette note. */
function ExpandCell({ open, has, onToggle }: { open: boolean; has: boolean; onToggle: () => void }) {
  return (
    <td className="count-col">
      {has ? (
        <button type="button" className="row-expand" aria-expanded={open} onClick={onToggle} title="Voir les annonces">
          {open ? '▾' : '▸'}
        </button>
      ) : null}
    </td>
  )
}

/** Détail d'une ligne : ventes et annonces triées par prix, lien vers le comparateur. */
function RowDetail({ listing, groupKey, colSpan }: { listing: ListingPricesState; groupKey: string; colSpan: number }) {
  const g = listingGroup(listing.result, groupKey)
  if (!g) return null
  // Médiane calculée sur toutes les annonces, triées par prix.
  const byPrice = [...(g.ads ?? [])].sort((a, b) => a.p - b.p)
  // Affichage : d'abord celles encore en vente, puis les ventes conclues ; chacune du plus cher au moins cher.
  const ads = [...byPrice].sort((a, b) => Number(a.v) - Number(b.v) || b.p - a.p)
  // Prix suspects (moins du tiers ou plus du triple du prix médian : autre carte, lot, faute de
  // frappe) : grisés et pas pris pour « dès ».
  const med = byPrice.length ? byPrice[byPrice.length >> 1].p : 0
  const odd = (p: number) => med > 0 && (p < med / 3 || p > med * 3)
  const sane = ads.filter((a) => !odd(a.p) && !a.v)
  const from = sane.length ? Math.min(...sane.map((a) => a.p)) : g.min
  return (
    <tr className="row-detail">
      <td colSpan={colSpan}>
        <p className="row-detail-sum">
          {g.soldCount ? `${g.soldCount} vente${g.soldCount > 1 ? 's' : ''} eBay · moyenne ${formatEuro(g.soldMean ?? 0)}` : 'Aucune vente eBay'}
          {g.count ? ` · ${g.count} annonce${g.count > 1 ? 's' : ''} dès ${formatEuro(from ?? 0)} (moyenne ${formatEuro(g.mean ?? 0)})` : ''}
        </p>
        {ads.length ? (
          <ul className="row-detail-ads">
            {ads.map((a, i) => (
              <li key={i} className={odd(a.p) ? 'is-odd' : undefined} title={odd(a.p) ? 'Prix suspect : sûrement une autre carte ou un lot' : undefined}>
                <a href={a.u} target="_blank" rel="noopener noreferrer">
                  <b>{formatEuro(a.p)}</b>
                  <span className="site">{a.s}{a.v ? ' · vendue' : ''}</span>
                  <span className="t">{a.t}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="row-detail-sum muted">Relance « ↻ Annonces » pour voir les annonces une par une.</p>
        )}
        {listing.ext ? (
          <button type="button" className="detail-toggle" onClick={() => listing.openGroup(g.key)}>
            Voir dans le comparateur ↗
          </button>
        ) : null}
      </td>
    </tr>
  )
}

/** Bouton « Détail » : tableau simple par défaut (état + prix), tout le détail sur demande. */
function DetailToggle({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  return (
    <button type="button" className="detail-toggle" aria-expanded={open} onClick={onToggle}>
      {open ? 'Moins de détail ▴' : 'Détail ▾'}
    </button>
  )
}

export function ConditionTable({
  rows,
  highlighted = null,
  fr = null,
  cardmarketUrl,
  listing = null,
  publishKey,
}: {
  publishKey?: string
  rows: ReturnType<typeof loosePrices>
  highlighted?: string | null
  /** Annonces françaises (ValoTCG) : colonne « Annonce FR » quand elles existent. */
  fr?: FrMarketPrices | null
  cardmarketUrl?: string
  /** Moyennes des annonces Vinted / Leboncoin / eBay (extension). */
  listing?: ListingPricesState | null
}) {
  const [detailed, setDetailed] = useState(false)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const withFr = detailed && Boolean(fr?.frListings?.conditions.length)
  const withListing = detailed && Boolean(listing?.result)
  // Une annonce dans un état moins bon ne peut pas valoir plus qu'une annonce en meilleur état :
  // si c'est le cas (Poor à 299 € quand Played est à 150 €), c'est une erreur d'annonce, on l'écarte.
  const frByAbbr = new Map<string, number>()
  let cheapestBetter = Infinity
  for (const c of LOOSE_CONDITIONS) {
    const low = frListingFor(fr, c.abbr)?.low
    if (low == null) continue
    if (low <= cheapestBetter) frByAbbr.set(c.abbr, low)
    cheapestBetter = Math.min(cheapestBetter, low)
  }
  const listingKey = (id: string) => Object.keys(LISTING_CONDITION).find((k) => LISTING_CONDITION[k] === id) ?? ''
  // Recherche d'annonces faite : prix tirés du marché français (ventes, sinon annonces), et les
  // états sans annonce complétés avec l'écart entre états de la cote.
  const market = marketPrices(listing?.result ?? null)
  const anchors = rows.flatMap((r) => {
    const m = market(listingKey(r.id))
    return m ? [m.eur / r.eur] : []
  }).sort((a, b) => a - b)
  const factor = anchors.length ? anchors[anchors.length >> 1] : null
  const rawPrice = (row: (typeof rows)[number]): Priced => {
    const m = market(listingKey(row.id))
    const g = listing?.result ? listingGroup(listing.result, listingKey(row.id)) : null
    // Garde-fou : prix attendu = cote de l'état × écart entre la cote et le marché français de la
    // carte. Un prix observé avec peu de données (moins de 5 ventes) qui s'en écarte de plus de
    // 40 % est remplacé par ce prix attendu.
    const expected = factor ? row.eur * factor : null
    // Avec 3 annonces ou plus, ce sont elles qui comptent, pas la cote.
    if (m && expected && Math.abs(m.eur / expected - 1) > 0.4 && (g?.soldCount ?? 0) < 5 && (g?.count ?? 0) < 3)
      return { eur: expected, estimate: true, weight: 0 }
    // Moins de 3 ventes : une seule vente peut être une autre version ou une erreur. On prend le
    // consensus (médiane) entre ces ventes, les annonces en vente, ValoTCG et le prix attendu.
    if (m && m.sold && (g?.soldCount ?? 0) < 3) {
      const onSale = (g?.ads ?? []).filter((a) => !a.v).map((a) => a.p).sort((a, b) => a - b)
      const askMed = onSale.length >= 2 ? onSale[onSale.length >> 1] : null
      const askBased = askMed != null ? Math.max(askMed * 0.9, onSale[0] * 0.9) : null
      const valo = row.id === 'nm' ? listing?.result?.valo?.eur ?? null : null
      const refs = [m.eur, askBased, valo, expected].filter((v): v is number => v != null && v > 0).sort((a, b) => a - b)
      if (refs.length >= 3) {
        const mid = refs.length >> 1
        const med = refs.length % 2 ? refs[mid] : (refs[mid - 1] + refs[mid]) / 2
        if (Math.abs(m.eur / med - 1) > 0.5) return { eur: med, estimate: true, weight: 40 }
      }
    }
    if (m && m.sold && (g?.soldCount ?? 0) < 3)
      return { eur: m.eur, estimate: true, sold: true, weight: 50 + (g?.soldCount ?? 0) }
    // Annonces seules : jamais sous la moins chère quand il y en a au moins 3 (−10 % de négociation au plus).
    if (m && !m.sold && g?.min && (g.count ?? 0) >= 3) return { eur: Math.max(m.eur, g.min * 0.9), estimate: true, weight: g.count }
    if (m) return { eur: m.eur, estimate: !m.sold, sold: m.sold, weight: m.sold ? 100 + (g?.soldCount ?? 0) : (g?.count ?? 0) }
    if (factor) return { eur: row.eur * factor, estimate: true, weight: -1 }
    return { eur: row.eur, estimate: !row.reference, weight: row.reference ? 50 : -1 }
  }
  // Écart Mint / Near Mint : plus marqué sur les cartes chères, où une Mint se paie nettement plus.
  const mintGap = (nm: number) => (nm >= 100 ? 1.2 : nm >= 30 ? 1.15 : 1.08)
  const ordered = keepOrder(rows.map(rawPrice), (i) =>
    rows[i].id === 'mint' && rows[i + 1].id === 'nm'
      ? mintGap(rawPrice(rows[i + 1]).eur)
      : rows[i].eur / rows[i + 1].eur,
  )
  const simplePrice = (row: (typeof rows)[number]): Priced => ordered[rows.indexOf(row)] ?? rawPrice(row)
  const published = Object.fromEntries(rows.map((r, i) => [r.id, { eur: Math.round((ordered[i]?.eur ?? 0) * 100) / 100, estimate: !!ordered[i]?.estimate }]))
  useEffect(() => {
    if (publishKey) publishSheetPrices(publishKey, { conditions: published })
  })
  if (!detailed)
    return (
      <>
        <table className="pop-table advice-table condition-table is-simple">
          <thead>
            <tr>
              <th>État</th>
              <th>Prix</th>
              <th className="count-col" aria-label="Annonces" />
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const abbr = LOOSE_CONDITIONS.find((c) => c.id === row.id)?.abbr ?? ''
              const cls = highlighted === row.id ? 'is-scan' : row.reference ? 'is-compared' : undefined
              const gk = listingKey(row.id)
              const has = Boolean(listing?.result && listingGroup(listing.result, gk))
              return (
                <Fragment key={row.id}>
                <tr className={cls} title={row.hint}>
                  <td>
                    <span className="advice-abbr">{abbr}</span> {row.label}
                  </td>
                  {(() => {
                    const p = simplePrice(row)
                    return (
                      <td
                        className={p.estimate ? 'is-estimate' : undefined}
                        title={
                          p.sold
                            ? 'Moyenne des ventes eBay conclues en France'
                            : factor
                              ? 'Estimé d’après les annonces et les ventes de la carte'
                              : undefined
                        }
                      >
                        {p.estimate ? '≈ ' : ''}
                        {formatEuro(Math.round(p.eur * 100) / 100)}
                      </td>
                    )
                  })()}
                  <ExpandCell open={openRow === row.id} has={has} onToggle={() => setOpenRow(openRow === row.id ? null : row.id)} />
                </tr>
                {openRow === row.id && listing ? <RowDetail listing={listing} groupKey={gk} colSpan={3} /> : null}
                </Fragment>
              )
            })}
          </tbody>
        </table>
        <DetailToggle open={false} onToggle={() => setDetailed(true)} />
      </>
    )
  return (
    <>
    <table className="pop-table advice-table condition-table is-detailed">
      <thead>
        <tr>
          <th>État</th>
          <th title={listing?.result ? 'Prix tiré des ventes et annonces (même prix que la vue simple)' : "Cote Near Mint de Cardmarket ; les autres états sont estimés à partir d'elle"}>
            {listing?.result ? 'Prix' : 'Cote'}
          </th>
          {withFr ? (
            <th title="Annonce française la moins chère relevée par ValoTCG (pas en direct)">
              Annonce FR dès
              {fr?.frListings?.observedAt ? (
                <small> · {frShortDate(fr.frListings.observedAt)}</small>
              ) : null}
            </th>
          ) : null}
          {withListing ? (
            <th title="Prix moyen demandé sur Vinted, Leboncoin et eBay (annonces au bon numéro, hors prix extrêmes)">
              Annonces
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const abbr = LOOSE_CONDITIONS.find((c) => c.id === row.id)?.abbr ?? ''
          const cls = highlighted === row.id ? 'is-scan' : row.reference ? 'is-compared' : undefined
          const listingLow = withFr ? (frByAbbr.get(abbr) ?? null) : null
          return (
            <tr key={row.id} className={cls} title={row.hint}>
              <td>
                <span className="advice-abbr">{abbr}</span> {row.label}
                {highlighted === row.id ? <small> état du scan</small> : null}
              </td>
              {(() => {
                // Même prix que la vue simple (marché français) dès qu'une recherche existe.
                const p = listing?.result ? simplePrice(row) : { eur: row.eur, estimate: !row.reference }
                return (
                  <td className={p.estimate ? 'is-estimate' : undefined}>
                    {p.estimate ? '≈ ' : ''}
                    {formatEuro(Math.round(p.eur * 100) / 100)}
                  </td>
                )
              })()}
              {withFr ? (
                <td>
                  {listingLow != null ? (
                    <a
                      className="fr-listing-link"
                      href={cardmarketUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      title="Voir les annonces sur Cardmarket (filtre « Français » et l'état)"
                    >
                      {formatEuro(listingLow)}↗
                    </a>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
              ) : null}
              {withListing ? (
                <td>
                  <ListingCell
                    state={listing!}
                    group={listingGroup(
                      listing!.result,
                      Object.keys(LISTING_CONDITION).find((k) => LISTING_CONDITION[k] === row.id) ?? '',
                    )}
                  />
                </td>
              ) : null}
            </tr>
          )
        })}
      </tbody>
    </table>
    <DetailToggle open onToggle={() => setDetailed(false)} />
    </>
  )
}

/** Prix conseillé par note PSA (PSA 10 en doré). */
export function PsaPriceTable({ quote, listing = null }: { quote: PsaPriceQuote; listing?: ListingPricesState | null }) {
  const advice = gradeAdvice(quote.rows)
  const withListing = Boolean(listing?.result)
  // Autres notes trouvées dans les annonces (PCA, CGC, Collect Aura…), en lignes en plus.
  const extraGrades = withListing
    ? listing!.result!.groups.filter(
        (g) => /\d/.test(g.key) && g.count > 0 && !LISTING_CONDITION[g.key] && !quote.rows.some((r) => r.label === g.key),
      ).sort((a, b) => {
        const [ca, na] = [a.key.replace(/[\d.,\s]+$/, ''), parseFloat(a.key.replace(/^\D+/, '').replace(',', '.'))]
        const [cb, nb] = [b.key.replace(/[\d.,\s]+$/, ''), parseFloat(b.key.replace(/^\D+/, '').replace(',', '.'))]
        return ca.localeCompare(cb) || nb - na
      })
    : []
  return (
    <>
      {advice ? (
        <p className="grade-advice" title="Indicateur d'après l'écart de prix entre les notes.">
          <strong>Meilleur achat : {advice.best}</strong>
          <span>{advice.text}</span>
        </p>
      ) : null}
      <table className="pop-table advice-table">
        {withListing ? (
          <thead>
            <tr>
              <th>Note</th>
              <th title="Cote PSA (ventes américaines)">Cote</th>
              <th title="Prix moyen demandé sur Vinted, Leboncoin et eBay (annonces au bon numéro, hors prix extrêmes)">
                Annonces
              </th>
            </tr>
          </thead>
        ) : null}
        <tbody>
          {quote.rows.map((row) => (
            <tr key={row.label} className={row.label === 'PSA 10' ? 'is-compared' : undefined}>
              <td>
                {row.label}
                {row.found ? <small className="grade-found-tag"> trouvé</small> : null}
                {advice?.best === row.label ? (
                  <small className="grade-advice-tag"> conseillé</small>
                ) : null}
              </td>
              <td>{formatEuro(row.eur)}</td>
              {withListing ? (
                <td>
                  <ListingCell state={listing!} group={listingGroup(listing!.result, row.label)} />
                </td>
              ) : null}
            </tr>
          ))}
        </tbody>
      </table>
      {extraGrades.length ? (
        <>
          <h4 className="listing-extra-title">Autres sociétés de gradation · annonces</h4>
          <table className="pop-table advice-table">
            <thead>
              <tr>
                <th>Note</th>
                <th title="Prix moyen demandé sur Vinted, Leboncoin et eBay">Annonces</th>
              </tr>
            </thead>
            <tbody>
              {extraGrades.map((g) => (
                <tr key={g.key}>
                  <td>{g.key}</td>
                  <td>
                    <ListingCell state={listing!} group={g} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : null}
    </>
  )
}

/** Prix d'une gradation PSA, envoi compris (ordre de grandeur). */
const GRADING_FEE = 25

/** Écart de prix d'une société par rapport à PSA, pour une note : ratio + d'où il vient. */
export type RatioFor = (company: string, note: number) => { ratio: number; source: string } | null

const FILE_COMPANY: Record<string, string> = { 'Collect Aura': 'CA', CA: 'CA' }

/**
 * Écarts entre sociétés : d'abord mesurés sur les ventes françaises (fr-graded.json, mêmes
 * cartes vendues en PSA et dans l'autre société), sinon appris de tes recherches d'annonces
 * (moyennes des deux sociétés sur une même carte, à partir de 5 cartes). Sinon rien : pas de
 * chiffre inventé.
 */
export function useRatioFor(): RatioFor {
  const file = useFrGraded()
  return (company, note) => {
    if (company === 'PSA') return { ratio: 1, source: '' }
    const key = note >= 10 ? '10' : note >= 9 && note < 9.5 ? '9' : null
    const measured = key ? file?.vsPsa[(FILE_COMPANY[company] ?? company) as keyof typeof file.vsPsa]?.[key] : null
    if (measured) return { ratio: measured[0], source: `mesuré sur ${measured[1]} cartes vendues en France` }
    const label = `${company} ${String(note).replace(',', '.')}`
    const psaLabel = `PSA ${Math.floor(Math.min(10, note))}`
    const ratios: number[] = []
    for (const r of allListingResults()) {
      const a = r.groups.find((g) => g.key === label)?.mean
      const b = r.groups.find((g) => g.key === psaLabel)?.mean
      if (a && b) ratios.push(a / b)
    }
    if (ratios.length < 5) return null
    ratios.sort((x, y) => x - y)
    return { ratio: ratios[ratios.length >> 1], source: `d'après tes annonces sur ${ratios.length} cartes` }
  }
}

/** Valeur attendue d'une note gradée trouvée, d'après le prix PSA de la même note. */
function gradedFairValue(
  grade: string,
  quote: PsaPriceQuote,
  ratioFor: RatioFor,
): { value: number; why: string; psaLabel: string } | null {
  const parsed = parseGrade(grade)
  if (!parsed) return null
  const company = parsed.company
  // Pristine, Black Label, 10+ … : comparés au PSA 10 (PSA n'a rien au-dessus).
  const note = Math.min(10, gradeNumber(parsed.note))
  if (!Number.isFinite(note)) return null
  const psaRow = (n: number) => quote.rows.find((r) => r.label === `PSA ${n}`) ?? null
  const psa = (n: number) => psaRow(n)?.eur ?? null
  // Demi-note (9,5) : entre le 9 et le 10 PSA.
  const psaValue =
    note % 1 === 0
      ? psa(note)
      : psa(Math.floor(note)) != null && psa(Math.ceil(note)) != null
        ? (psa(Math.floor(note))! + psa(Math.ceil(note))!) / 2
        : null
  if (psaValue == null) return null
  const psaLabel = `PSA ${Math.floor(note)}`
  const where = psaRow(Math.floor(note))?.fr ? 'ventes France' : 'cote US'
  if (company === 'PSA')
    return { value: psaValue, why: `une ${grade} se vend ≈ ${formatEuro(psaValue)} (${where})`, psaLabel }
  const r = ratioFor(company, note)
  if (!r) return null
  const pct = Math.round((1 - r.ratio) * 100)
  return {
    value: Math.round(psaValue * r.ratio * 100) / 100,
    why: `une ${company} de même note se revend ${pct >= 0 ? `~${pct} % moins cher` : `~${-pct} % plus cher`} qu'une PSA (${r.source} ; ${psaLabel} ≈ ${formatEuro(psaValue)}, ${where})`,
    psaLabel,
  }
}

const FOUND_KEY = 'bubbledex-found-raw-v1'
const FOUND_PSA_KEY = 'bubbledex-found-psa-v1'

function readStore<T>(key: string): Record<string, T> {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '{}') as Record<string, T>
  } catch {
    return {}
  }
}

function writeStore<T>(key: string, id: string, value: T | null) {
  try {
    const all = readStore<T>(key)
    if (value == null) delete all[id]
    else all[id] = value
    localStorage.setItem(key, JSON.stringify(all))
  } catch {
    /* stockage indisponible */
  }
}

function parseEuro(text: string): number | null {
  const n = Number(text.replace(',', '.').replace(/[^\d.]/g, ''))
  return text.trim() && Number.isFinite(n) && n > 0 ? n : null
}

const euroText = (n: number | undefined) => (n ? String(n).replace('.', ',') : '')

/** Prix trouvés à la main (Vinted, Leboncoin…), souvent en français, mémorisés par carte. */
function useFoundPrices(cardId: string) {
  const [rawText, setRawText] = useState('')
  const [psaGrade, setPsaGrade] = useState('PSA 9')
  const [psaText, setPsaText] = useState('')
  useEffect(() => {
    setRawText(euroText(readStore<number>(FOUND_KEY)[cardId]))
    const psa = readStore<{ grade: string; eur: number }>(FOUND_PSA_KEY)[cardId]
    setPsaGrade(psa?.grade ?? 'PSA 9')
    setPsaText(euroText(psa?.eur))
  }, [cardId])
  const raw = parseEuro(rawText)
  const psa = parseEuro(psaText)
  return {
    rawText,
    psaText,
    psaGrade,
    raw,
    psa: psa != null ? { grade: psaGrade, eur: psa } : null,
    setRaw(text: string) {
      setRawText(text)
      writeStore(FOUND_KEY, cardId, parseEuro(text))
    },
    setPsa(grade: string, text: string) {
      setPsaGrade(grade)
      setPsaText(text)
      const eur = parseEuro(text)
      writeStore(FOUND_PSA_KEY, cardId, eur != null ? { grade, eur } : null)
    },
  }
}

type Found = ReturnType<typeof useFoundPrices>

/**
 * Prix trouvés sur le marché : vaut-il mieux prendre la brute, ou directement une PSA ?
 * Un prix PSA trouvé remplace la cote américaine de ce grade.
 */
function LooseVsGraded({
  found,
  cote,
  quote,
  ratioFor,
}: {
  found: Found
  cote: number | null
  quote: PsaPriceQuote
  ratioFor: RatioFor
}) {
  const raw = found.raw
  const price = (label: string) => quote.rows.find((r) => r.label === label)?.eur ?? null
  const src = (label: string) => (quote.rows.find((r) => r.label === label)?.fr ? 'ventes France' : 'cote US')
  let verdict: { cls: string; text: string } | null = null
  if (raw != null) {
    if (found.psa) {
      // Carte gradée trouvée : on la compare à la brute, mais à sa vraie valeur de revente.
      // Une même note ne vaut pas la même chose selon la société (PCA 9 < PSA 9).
      const { grade, eur } = found.psa
      const fair = gradedFairValue(grade, quote, ratioFor)
      const diff = eur - raw
      const tooExpensive = fair != null && eur > fair.value * 1.15
      if (tooExpensive && fair) {
        verdict = {
          cls: 'is-mid',
          text: `Chère pour une ${grade} : ${fair.why}, soit ≈ ${formatEuro(fair.value)} attendus. À ce prix, la brute ou une ${fair.psaLabel} est un meilleur achat.`,
        }
      } else if (diff <= raw * 0.2) {
        verdict = {
          cls: 'is-good',
          text:
            (diff <= 0
              ? `Prends la ${grade} : elle coûte ${formatEuro(-diff)} de moins que cette brute, et son état est garanti.`
              : `Prends la ${grade} : seulement ${formatEuro(diff)} de plus que cette brute, et son état est garanti.`) +
            (fair && !grade.startsWith('PSA')
              ? ` Prix correct pour une ${grade} (≈ ${formatEuro(fair.value)} attendus).`
              : ''),
        }
      } else {
        verdict = {
          cls: 'is-mid',
          text: `La brute coûte ${formatEuro(diff)} de moins que la ${grade} : bon choix si elle est vraiment Near Mint.`,
        }
      }
    } else {
      // Sinon, comparaison avec les prix PSA (ventes France si on les a, sinon cote US).
      const graded = ['PSA 10', 'PSA 9', 'PSA 8']
        .map((label) => [label, price(label)] as const)
        .filter((g): g is readonly [string, number] => g[1] != null)
      const better = graded.find(([, eur]) => eur <= raw * 1.2)
      const p9 = price('PSA 9')
      if (better) {
        const [label, eur] = better
        verdict = {
          cls: 'is-good',
          text:
            eur <= raw
              ? `Une ${label} se vend environ ${formatEuro(raw - eur)} de moins que cette brute (${src(label)}) : cherche plutôt une ${label}.`
              : `Une ${label} ne coûte qu'environ ${formatEuro(eur - raw)} de plus (${src(label)}) : cherche plutôt une ${label}.`,
        }
      } else if (p9 != null) {
        verdict = {
          cls: 'is-mid',
          text: `La brute reste moins chère qu'une PSA 9 (${formatEuro(p9 - raw)} d'écart, ${src('PSA 9')}) : bon choix si elle est vraiment Near Mint.`,
        }
      }
    }
  }
  const overCote = raw != null && cote ? Math.round((raw / cote - 1) * 100) : null

  return (
    <div className="loose-vs">
      <strong className="loose-vs-title">Prix trouvés sur le marché</strong>
      <label>
        <span>Brute la moins chère</span>
        <span className="loose-vs-input">
          <input
            inputMode="decimal"
            placeholder="ex. 120"
            value={found.rawText}
            onChange={(e) => found.setRaw(e.target.value)}
          />
          €
        </span>
      </label>
      <label>
        <span className="loose-vs-grade">
          <CompactGradeSelect value={found.psaGrade} onChange={(g) => found.setPsa(g, found.psaText)} />
          trouvée
        </span>
        <span className="loose-vs-input">
          <input
            inputMode="decimal"
            placeholder="ex. 312"
            value={found.psaText}
            onChange={(e) => found.setPsa(found.psaGrade, e.target.value)}
          />
          €
        </span>
      </label>
      {overCote != null && overCote > 0 ? (
        <small>
          Brute {overCote} % au-dessus de la cote ({formatEuro(cote!)})
        </small>
      ) : null}
      {verdict ? <p className={`loose-vs-verdict ${verdict.cls}`}>{verdict.text}</p> : null}
    </div>
  )
}

/** « Ça vaut le coup de la faire grader ? » : gain si la carte brute sort en 9 ou en 10. */
function GradeWorth({
  raw,
  rawLabel = 'Brute',
  quote,
}: {
  raw: number
  rawLabel?: string
  quote: PsaPriceQuote
}) {
  const price = (label: string) => quote.rows.find((r) => r.label === label)?.eur ?? null
  const p10 = price('PSA 10')
  const p9 = price('PSA 9')
  if (p10 == null) return null
  const gain = (p: number) => p - raw - GRADING_FEE
  const g10 = gain(p10)
  const g9 = p9 != null ? gain(p9) : null
  const verdict =
    g9 != null && g9 > 0
      ? { cls: 'is-good', text: 'Rentable, même si elle sort en 9.' }
      : g10 > 0
        ? { cls: 'is-mid', text: 'Rentable seulement si elle sort en 10 : pari risqué.' }
        : { cls: 'is-bad', text: 'Pas rentable : garde-la brute.' }
  const signed = (v: number) => `${v >= 0 ? '+' : '−'}${formatEuro(Math.abs(v))}`
  return (
    <div className={`grade-worth ${verdict.cls}`}>
      <strong>Faire grader cette carte ?</strong>
      <span>{verdict.text}</span>
      <small>
        {rawLabel} {formatEuro(raw)} + gradation ~{GRADING_FEE} € → PSA 10 {signed(g10)}
        {g9 != null ? ` · PSA 9 ${signed(g9)}` : ''}
      </small>
    </div>
  )
}

const COMPANY_ORDER = ['PSA', 'PCA', 'CCC', 'CGC', 'BGS', 'Collect Aura', 'SFG', 'AOG']
const roundEur = (eur: number) =>
  Math.round(eur).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 })

/**
 * Un seul tableau pour les cartes gradées : une ligne par société et par note, avec les ventes
 * en France et les annonces. Sans ventes françaises (cartes japonaises…), la cote américaine
 * prend la place des ventes françaises.
 */
function GradedPricesTable({
  frGraded,
  quote,
  listing,
  publishKey,
}: {
  publishKey?: string
  frGraded: FrGraded | null
  quote: PsaPriceQuote | null
  listing: ListingPricesState
}) {
  type Row = { key: string; company: string; note: number; fr?: { eur: number; sales: number } | null; us?: number | null }
  const rows = new Map<string, Row>()
  const add = (company: string, gradeText: string) => {
    const key = `${company} ${gradeText}`
    if (!rows.has(key)) rows.set(key, { key, company, note: parseFloat(gradeText.replace(',', '.')) + (/\+|gold|black|perfect/i.test(gradeText) ? 0.1 : 0) })
    return rows.get(key)!
  }
  // Ventes françaises si on les a ; sinon (ligne par ligne) la cote américaine.
  const useUs = !frGraded?.rows.length
  if (frGraded) {
    for (const r of frGraded.rows)
      r.prices.forEach((p, i) => {
        if (p) add(r.label, gradeLabel(frGraded.grades[i]).replace(',', '.')).fr = { eur: p.eur, sales: p.sales }
      })
  }
  if (useUs && quote)
    for (const r of quote.rows) {
      const m = /^(\S+)\s+(.+)$/.exec(r.label)
      if (m) add(m[1], m[2]).us = r.eur
    }
  for (const g of listing.result?.groups ?? []) {
    if (!/\d/.test(g.key) || LISTING_CONDITION[g.key] || !g.count) continue
    const m = /^(.+?)\s+([\d.,]+\+?)$/.exec(g.key)
    if (m) add(m[1], m[2].replace(',', '.'))
  }
  const list = [...rows.values()].sort((a, b) => {
    const ia = COMPANY_ORDER.indexOf(a.company)
    const ib = COMPANY_ORDER.indexOf(b.company)
    return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || a.company.localeCompare(b.company) || b.note - a.note
  })
  // Note sans annonce : estimée d'après les autres annonces (écart moyen annonces / prix de référence).
  const ref = (r: Row) => (r.fr && r.fr.sales ? r.fr.eur : (r.us ?? r.fr?.eur ?? null))
  const ratios = list.flatMap((r) => {
    const g = listingGroup(listing.result, r.key)
    const v = ref(r)
    return g?.mean && v ? [g.mean / v] : []
  }).sort((a, b) => a - b)
  const ratio = ratios.length ? ratios[Math.floor(ratios.length / 2)] : null
  // Société affichée : celle qui a le plus de ventes (puis d'annonces) pour cette carte.
  const companies = [...new Set(list.map((r) => r.company))]
  const weight = (c: string) =>
    list.filter((r) => r.company === c).reduce((n, r) => n + (r.fr?.sales ?? 0) * 2 + (listingGroup(listing.result, r.key)?.count ?? 0) + (r.us != null ? 1 : 0), 0)
  const best = [...companies].sort((x, y) => weight(y) - weight(x))[0]
  const [picked, setPicked] = useState<string | null>(null)
  const [detailed, setDetailed] = useState(false)
  const [openRow, setOpenRow] = useState<string | null>(null)
  const company = picked && companies.includes(picked) ? picked : best
  const withListing = detailed && Boolean(listing.result)
  const shownRows = list.filter((r) => r.company === company)
  /** Prix affiché en mode simple : vente française, sinon estimation, sinon cote US. */
  // Prix français : ventes en France, sinon ventes / annonces récupérées ; les notes sans rien
  // sont complétées avec l'écart entre notes (cote) recalé sur ces prix français.
  const market = marketPrices(listing.result)
  const usFactors = list.flatMap((r) => {
    const m = market(r.key)
    return m && r.us ? [m.eur / r.us] : []
  }).sort((a, b) => a - b)
  const usFactor = usFactors.length ? usFactors[usFactors.length >> 1] : null
  const rawPriceOf = (r: Row): Priced | null => {
    const g = listingGroup(listing.result, r.key)
    // Ventes françaises relevées, sauf si les annonces récupérées ont plus de ventes conclues.
    if (r.fr?.sales && (r.fr.sales >= (g?.soldCount ?? 0) || (g?.soldCount ?? 0) < 3)) return { eur: r.fr.eur, estimate: false, weight: 200 + r.fr.sales }
    const m = market(r.key)
    if (m) return { eur: m.eur, estimate: !m.sold, weight: m.sold ? 100 + (g?.soldCount ?? 0) : (g?.count ?? 0) }
    if (r.fr) return { eur: r.fr.eur, estimate: true, weight: -1 }
    // Note sans vente ni annonce : on part de la note voisine qui a un vrai prix (même société),
    // avec l'écart entre ces deux notes dans la cote US. Un seul facteur pour toutes les notes
    // donnait n'importe quoi (PSA 10 estimée à 60 000 €).
    if (r.us != null) {
      const same = list
        .filter((x) => x.company === r.company && x !== r && x.us)
        .map((x) => ({ x, real: x.fr?.sales ? x.fr.eur : market(x.key)?.eur }))
        .filter((o) => o.real)
        .sort((a, b) => Math.abs(a.x.note - r.note) - Math.abs(b.x.note - r.note))[0]
      // Écart entre deux notes plafonné (×5 par note d'écart au plus) : une cote US gonflée ne
      // doit pas donner une estimation délirante.
      if (same) {
        const steps = Math.max(1, Math.round(Math.abs(r.note - same.x.note)))
        const ratio = Math.min(5 ** steps, Math.max(1 / 5 ** steps, r.us / same.x.us!))
        return { eur: same.real! * ratio, estimate: true, weight: -1 }
      }
    }
    if (r.us != null && usFactor) return { eur: r.us * usFactor, estimate: true, weight: -1 }
    if (r.us != null) return { eur: r.us, estimate: false, us: true, weight: 10 }
    return null
  }
  // Même société, de la meilleure note à la moins bonne : jamais un 10 moins cher qu'un 9.
  const orderedRows = list.filter((r) => r.company === company).sort((a, b) => b.note - a.note)
  const orderedPrices = keepOrder(orderedRows.map(rawPriceOf), (i) => {
    const a = orderedRows[i].us
    const b = orderedRows[i + 1].us
    return a && b ? a / b : 1.1
  }, (i) => {
    // Entre deux notes, l'écart peut être énorme (une PSA 10 vaut souvent 4 à 6 PSA 9).
    const a = orderedRows[i].us
    const b = orderedRows[i + 1].us
    return a && b ? Math.max(3, (a / b) * 3) : 8
  })
  // Une carte gradée estimée ne vaut jamais moins que la même carte brute : plancher à partir du
  // Near Mint des annonces (note 10 : +50 %, 9 : prix du NM, 8 : −10 %, en dessous : −30 %).
  const rawNm = market('Near Mint')?.eur ?? null
  const floorFor = (note: number) => (rawNm ? rawNm * (note >= 10 ? 1.5 : note >= 9 ? 1 : note >= 8 ? 0.9 : 0.7) : 0)
  const priceOf = (r: Row): Priced | null => {
    const i = orderedRows.indexOf(r)
    const p = i >= 0 ? orderedPrices[i] : rawPriceOf(r)
    if (p && (p.weight ?? 0) < 100 && p.eur < floorFor(r.note)) return { ...p, eur: floorFor(r.note), estimate: true }
    return p
  }
  // Prix PSA partagés avec le haut de fiche et Investir (ordre gardé même si une autre société est affichée).
  const psaRows = list.filter((r) => r.company === 'PSA').sort((a, b) => b.note - a.note)
  const psaOrdered = company === 'PSA' ? psaRows.map(priceOf) : keepOrder(psaRows.map(rawPriceOf), () => 1.3)
  const gradesOut: Record<string, { eur: number; estimate: boolean }> = {}
  psaRows.forEach((r, i) => {
    let p = psaOrdered[i]
    if (p && (p.weight ?? 0) < 100 && p.eur < floorFor(r.note)) p = { ...p, eur: floorFor(r.note), estimate: true }
    if (p?.eur) gradesOut[`PSA ${r.note}`] = { eur: Math.round(p.eur * 100) / 100, estimate: !!p.estimate }
  })
  useEffect(() => {
    if (publishKey && list.length) publishSheetPrices(publishKey, { grades: gradesOut })
  })
  // Après tous les hooks : un retour plus haut faisait planter la fiche quand les prix arrivaient.
  if (!list.length) return <p className="pop-note">Pas encore de prix pour les versions gradées.</p>
  return (
    <>
      {companies.length > 1 ? (
        <div className="graded-seg" role="tablist" aria-label="Société de gradation">
          {companies.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={c === company}
              className={c === company ? 'is-on' : undefined}
              onClick={() => setPicked(c)}
            >
              {c}
            </button>
          ))}
        </div>
      ) : null}
      {!detailed ? (
        <>
          <table className="pop-table advice-table graded-prices is-simple">
            <thead>
              <tr>
                <th>Note</th>
                <th>Prix</th>
                <th className="count-col" aria-label="Annonces" />
              </tr>
            </thead>
            <tbody>
              {shownRows.map((r) => {
                const p = priceOf(r)
                const has = Boolean(listingGroup(listing.result, r.key))
                return (
                  <Fragment key={r.key}>
                  <tr>
                    <td>{r.key.replace(/(\d)\.(\d)/, '$1,$2')}</td>
                    <td className={p?.estimate ? 'is-estimate' : undefined}>
                      {p ? `${p.estimate ? '≈ ' : ''}${roundEur(p.eur)}` : <span className="muted">—</span>}
                      {p?.us ? <small className="listing-sold"> US</small> : null}
                    </td>
                    <ExpandCell open={openRow === r.key} has={has} onToggle={() => setOpenRow(openRow === r.key ? null : r.key)} />
                  </tr>
                  {openRow === r.key ? <RowDetail listing={listing} groupKey={r.key} colSpan={3} /> : null}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
          <DetailToggle open={false} onToggle={() => setDetailed(true)} />
        </>
      ) : (
      <>
      <table className="pop-table advice-table graded-prices is-detailed">
        <thead>
          <tr>
            <th>Note</th>
            <th title={useUs ? 'Ventes américaines (carte anglaise), en euros' : 'Ventes eBay en France'}>
              {useUs ? 'Cote US' : 'Ventes'}
            </th>
            {withListing ? <th title="Prix moyen demandé sur Vinted, Leboncoin et eBay">Annonces</th> : null}
          </tr>
        </thead>
        <tbody>
          {shownRows.map((r) => {
            const g = listingGroup(listing.result, r.key)
            const v = ref(r)
            return (
              <tr key={r.key}>
                <td>{r.key.replace(/(\d)\.(\d)/, '$1,$2')}</td>
                <td>
                  {r.fr?.sales ? (
                    <>
                      {roundEur(r.fr.eur)}
                      <small className="listing-sold"> {r.fr.sales} ventes</small>
                    </>
                  ) : r.fr ? (
                    <span className="is-estimate" title="Pas assez de ventes : estimé d'après la carte non gradée">≈ {roundEur(r.fr.eur)}</span>
                  ) : r.us != null ? (
                    roundEur(r.us)
                  ) : priceOf(r) ? (
                    <span className="is-estimate" title="Aucune vente : estimé d'après les ventes et annonces des autres notes">≈ {roundEur(priceOf(r)!.eur)}</span>
                  ) : (
                    <span className="muted">—</span>
                  )}
                </td>
                {withListing ? (
                  <td>
                    {g ? (
                      <ListingCell state={listing} group={g} />
                    ) : ratio && v ? (
                      <span className="is-estimate" title="Aucune annonce pour cette note : estimé d'après l'écart annonces / ventes des autres notes">≈ {roundEur(ratio * v)}</span>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                ) : null}
              </tr>
            )
          })}
        </tbody>
      </table>
      <DetailToggle open onToggle={() => setDetailed(false)} />
      </>
      )}
    </>
  )
}


export function AdvicePrices({
  card,
  stats,
  highlightedCondition = null,
  part = 'all',
  fr = null,
  cardmarketUrl,
  children,
  nmEur = null,
  baseNote,
  setLanguage = null,
  frGraded = null,
  details,
}: {
  card: PokemonCard
  stats: CardmarketLiveStats | null
  /** Partie affichée : prix selon l'état (Marché), PSA (Gradation) ou les deux. */
  part?: 'all' | 'market' | 'grading'
  fr?: FrMarketPrices | null
  cardmarketUrl?: string
  /** État choisi après un scan, pour le mettre en avant dans le tableau. */
  highlightedCondition?: string | null
  /** Population PSA, affichée dans le même bloc que les prix PSA. */
  children?: ReactNode
  /** Cote Near Mint affichée en haut de la fiche : le tableau part de la même valeur. */
  nmEur?: number | null
  /** D'où vient ce prix, quand ce n'est pas la cote. */
  baseNote?: string
  /** Langue de la série : les annonces sont cherchées dans la même langue. */
  setLanguage?: string | null
  /** Ventes françaises de cartes gradées (Gradation). */
  frGraded?: FrGraded | null
  /** Blocs secondaires de Gradation, rangés dans « Plus de détails ». */
  details?: ReactNode
}) {
  const [usQuote, setQuote] = useState<PsaPriceQuote | null>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'empty' | 'error'>('loading')
  const base = nmEur && nmEur > 0 ? nmEur : nearMintEuro(card, stats)
  const loose = base == null ? [] : loosePrices(base)
  const found = useFoundPrices(card.id)
  const listing = useListingPrices(card, setLanguage)
  const unrated = listingGroup(listing.result, 'État non précisé')
  const ratioFor = useRatioFor()
  // Ventes PSA françaises (assez de ventes) à la place de la cote américaine.
  const psaFr = new Map<string, number>()
  const psaRowFr = frGraded?.rows.find((r) => r.id === 'PSA')
  frGraded?.grades.forEach((g, i) => {
    const p = psaRowFr?.prices[i]
    if (p?.sales && /^\d+$/.test(g)) psaFr.set(`PSA ${g}`, p.eur)
  })
  const quote: PsaPriceQuote | null = (() => {
    if (!usQuote && !psaFr.size) return null
    const rows = (usQuote?.rows ?? []).map((r) => (psaFr.has(r.label) ? { ...r, eur: psaFr.get(r.label)!, fr: true } : r))
    for (const [label, eur] of psaFr) if (!rows.some((r) => r.label === label)) rows.push({ label, eur, fr: true })
    rows.sort((x, y) => parseFloat(y.label.slice(4)) - parseFloat(x.label.slice(4)))
    return { date: usQuote?.date ?? null, rows }
  })()
  // Un prix PSA trouvé (souvent français) remplace la cote américaine de ce grade.
  const shown: PsaPriceQuote | null = quote
    ? found.psa
      ? {
          ...quote,
          rows: [
            ...['PSA 10', 'PSA 9', 'PSA 8', 'PSA 7'].flatMap((label) => {
              if (label === found.psa!.grade) return [{ label, eur: found.psa!.eur, found: true }]
              const row = quote.rows.find((r) => r.label === label)
              return row ? [row] : []
            }),
            ...(found.psa.grade.startsWith('PSA')
              ? []
              : [{ label: found.psa.grade, eur: found.psa.eur, found: true }]),
          ],
        }
      : quote
    : null

  useEffect(() => {
    let cancelled = false
    setState('loading')
    setQuote(null)
    fetchPsaPrices(card.id)
      .then((next) => {
        if (cancelled) return
        setQuote(next)
        setState(next ? 'ready' : 'empty')
      })
      .catch(() => {
        if (!cancelled) setState('error')
      })
    return () => {
      cancelled = true
    }
  }, [card.id])

  return (
    <>
      {part !== 'grading' ? (
        <section className="advice-block">
          <div className="advice-head">
            <h3>Prix selon l’état</h3>
            <ListingButton state={listing} />
          </div>
          {baseNote ? <p className="pop-note">{baseNote}</p> : null}
          {loose.length === 0 ? (
            <p className="pop-note">Pas de prix pour cette carte.</p>
          ) : (
            <ConditionTable
              rows={loose}
              highlighted={highlightedCondition}
              fr={fr}
              cardmarketUrl={cardmarketUrl}
              listing={listing}
              publishKey={card.id}
            />
          )}
          <ListingBar
            state={listing}
            extra={unrated?.count ? `${unrated.count} annonce${unrated.count > 1 ? 's' : ''} sans état précisé (moy. ${formatEuro(unrated.mean ?? 0)})` : undefined}
          />
        </section>
      ) : null}

      {part !== 'market' ? (
        <>
          <section className="advice-block psa-block">
            <div className="advice-head">
              <h3>Prix des cartes gradées</h3>
              <ListingButton state={listing} />
            </div>
            {!frGraded?.rows.length && state === 'loading' ? <p className="pop-note">Chargement…</p> : null}
            {frGraded?.rows.length || state !== 'loading' ? (
              <GradedPricesTable frGraded={frGraded} quote={shown} listing={listing} publishKey={card.id} />
            ) : null}
            <ListingBar state={listing} />
          </section>
          <details className="advice-block grading-more">
            <summary>Plus de détails</summary>
            {state === 'ready' && shown ? (
              <>
                <h4>Prix PSA de référence</h4>
                <PsaPriceTable quote={shown} />
                <LooseVsGraded found={found} cote={base} quote={shown} ratioFor={ratioFor} />
                {(found.raw ?? base) != null ? (
                  <GradeWorth
                    raw={(found.raw ?? base)!}
                    rawLabel={found.raw != null ? 'Brute trouvée' : 'Brute'}
                    quote={shown}
                  />
                ) : null}
              </>
            ) : null}
            {children}
            {details}
          </details>
        </>
      ) : null}
    </>
  )
}
