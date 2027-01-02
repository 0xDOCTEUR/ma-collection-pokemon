import type { PriceHistoryPoint } from '../types'
import { useEffect, useMemo, useState } from 'react'
import type { PokemonCard } from '../types'
import { formatAdvice, potentialSignal } from '../utils/investSignal'
import { GRADE_TEXT, ownedLabel, useOpportunity, VERDICT_LABEL } from '../utils/opportunities'
import { RULES } from '../utils/opportunityEngine'
import { fetchPsaPrices, type PsaPriceQuote } from '../utils/advicePrice'
import type { ListingResult } from './ListingPrices'
import RELEASE_DATES from '../data/setReleaseDates.json'

const releaseDates = RELEASE_DATES as Record<string, string>

/** Séries locales françaises → identifiant du catalogue anglais, pour la date de sortie. */
const RELEASE_ALIAS: Record<string, string> = {
  'sv03.5': 'sv3pt5',
  me06: 'me6',
  me05: 'me5',
  me04: 'me4',
  me03: 'me3',
  '30th': 'me55',
  '30th-c': 'me55c',
}

export function releaseDateOf(setId: string): string | null {
  const d = releaseDates[setId] ?? releaseDates[RELEASE_ALIAS[setId] ?? '']
  return d && d.length >= 10 ? d : null
}

/** Sortie il y a moins de trois mois : les cartes rares baissent presque toujours ensuite. */
export function isRecentRelease(release: string | null): boolean {
  if (!release) return false
  const age = (Date.now() - Date.parse(release)) / 86400000
  return age >= 0 && age <= RULES.freshYears * 365
}

interface Props {
  card: PokemonCard
  setCards?: PokemonCard[] | null
  psa10Pop?: number | null
  /** Prix brut affiché (Near Mint). */
  rawEur?: number | null
  /** Population PSA : total noté et nombre de 10. */
  psaTotal?: number | null
  /** Carte du catalogue : mêmes données que le calcul des opportunités du marché. */
  catalogRef?: {
    cardId: string
    setId: string
    number: string
    name: string
    rarity: string
    sameRarityCount: number
  } | null
  /** Carte possédée : l'avis devient « garder » ou « vente possible ». */
  owned?: boolean
  /** Prix PSA 10 / PSA 9 français (ventes ou annonces récupérées), prioritaires sur la cote US. */
  psa10Fr?: number | null
  psa9Fr?: number | null
  /** Ventes françaises par mois (médiane) : pour juger si c'est le bon moment. */
  frHistory?: PriceHistoryPoint[] | null
  /** Dernière recherche d'annonces (extension) : offre, ventes récentes, bonnes affaires. */
  listing?: ListingResult | null
}

/** Ce que disent les annonces du moment, comparées au prix juste (Near Mint affiché). */
function listingMoment(fair: number | null | undefined, r: ListingResult | null | undefined) {
  if (!fair || !r) return null
  const g = r.groups.find((x) => x.key === 'Near Mint')
  if (!g) return null
  const onSale = (g.ads ?? []).filter((a) => !a.v).map((a) => a.p).sort((a, b) => a - b)
  const med = onSale.length ? onSale[onSale.length >> 1] : null
  // Une annonce sous le tiers de la médiane est presque toujours une autre carte ou un lot.
  const cheapest = onSale.find((p) => !med || p >= med / 3) ?? null
  const sold = g.soldCount ?? 0
  const reasons: string[] = []
  let verdict = 'Dans la moyenne'
  let cls = 'watch'
  if (cheapest != null && cheapest <= fair * 0.85) {
    verdict = 'Bonne affaire en vente'
    cls = 'buy'
    reasons.push(`Une annonce Near Mint à ${euro(cheapest)}, ${Math.round((1 - cheapest / fair) * 100)} % sous le prix juste (${euro(fair)})`)
  } else if (cheapest != null && cheapest >= fair * 1.25) {
    verdict = 'Vendeurs trop gourmands'
    cls = 'avoid'
    reasons.push(`La moins chère est à ${euro(cheapest)}, ${Math.round((cheapest / fair - 1) * 100)} % au-dessus du prix juste (${euro(fair)}) : négocie ou attends`)
  } else if (cheapest != null) {
    reasons.push(`La moins chère est à ${euro(cheapest)}, proche du prix juste (${euro(fair)})`)
  }
  if (med != null && g.soldMean) {
    const gap = med / g.soldMean - 1
    if (Math.abs(gap) >= 0.15) reasons.push(`Annonces ${gap > 0 ? '+' : ''}${Math.round(gap * 100)} % par rapport aux ventes conclues (${euro(g.soldMean)})`)
  }
  reasons.push(
    sold >= 5
      ? `${sold} ventes eBay récentes : se revend facilement`
      : sold
        ? `Seulement ${sold} vente${sold > 1 ? 's' : ''} eBay récente${sold > 1 ? 's' : ''} : revente plus lente`
        : 'Aucune vente eBay récente : difficile à revendre vite',
  )
  reasons.push(`${onSale.length} annonce${onSale.length > 1 ? 's' : ''} Near Mint en vente${onSale.length <= 2 ? ' : peu d’offre' : ''}`)
  return { verdict, cls, reasons }
}

/** Le bon moment, d'après les ventes françaises : prix actuel vs moyenne des 6 derniers mois et plus haut. */
function frMoment(now: number | null | undefined, points: PriceHistoryPoint[] | null | undefined) {
  if (!now || !points || points.length < 4) return null
  const last6 = points.slice(-6).map((p) => p.value)
  const avg = last6.reduce((a, b) => a + b, 0) / last6.length
  const high = Math.max(...points.map((p) => p.value))
  const vsAvg = now / avg - 1
  const vsHigh = now / high - 1
  const verdict =
    vsAvg <= -0.1 ? 'Bon point d’entrée' : vsAvg >= 0.15 ? 'Plutôt cher' : 'Dans la moyenne'
  const cls = vsAvg <= -0.1 ? 'buy' : vsAvg >= 0.15 ? 'avoid' : 'watch'
  const pct = (v: number) => `${v >= 0 ? '+' : ''}${Math.round(v * 100)} %`
  return {
    verdict,
    cls,
    reasons: [
      `Prix actuel ${euro(now)} : ${pct(vsAvg)} par rapport à la moyenne des 6 derniers mois (${euro(avg)})`,
      `${pct(vsHigh)} par rapport à son plus haut (${euro(high)})`,
      `Sur ${points.length} mois de ventes en France`,
    ],
  }
}

const euro = (v: number) =>
  v.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: v < 100 ? 2 : 0,
  })

/** Onglet « Investir » : moment du marché et potentiel de la carte. */
export function InvestPanel({
  card,
  setCards,
  psa10Pop,
  rawEur,
  psaTotal,
  catalogRef = null,
  owned = false,
  psa10Fr = null,
  psa9Fr = null,
  frHistory = null,
  listing = null,
}: Props) {
  const moment = frMoment(rawEur, frHistory)
  const fromListing = listingMoment(rawEur, listing)
  const [quote, setQuote] = useState<PsaPriceQuote | null>(null)
  useEffect(() => {
    let cancelled = false
    setQuote(null)
    fetchPsaPrices(card.id)
      .then((q) => {
        if (!cancelled) setQuote(q)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [card.id])
  const format = useMemo(() => {
    const row = (label: string) => quote?.rows.find((r) => r.label === label)?.eur ?? null
    return formatAdvice({
      rawEur: rawEur ?? null,
      psa10Eur: psa10Fr ?? row('PSA 10'),
      psa9Eur: psa9Fr ?? row('PSA 9'),
      gemRate: psaTotal && psa10Pop != null && psaTotal >= 30 ? psa10Pop / psaTotal : null,
      psa10Pop,
    })
  }, [quote, rawEur, psaTotal, psa10Pop, psa10Fr, psa9Fr])
  const releaseDate = releaseDateOf(catalogRef?.setId ?? card.setId) ?? releaseDateOf(card.setId)
  const opp = useOpportunity(
    catalogRef?.cardId ?? card.id,
    catalogRef?.setId ?? card.setId,
    catalogRef?.number ?? card.number,
  )
  // Série toute récente, pas encore suivie : la règle vaut quand même.
  const tooRecent = opp === null && (rawEur ?? 0) >= RULES.minEur && isRecentRelease(releaseDate)
  const potential = useMemo(
    () =>
      potentialSignal(
        catalogRef
          ? {
              name: catalogRef.name,
              rarity: catalogRef.rarity || card.rarity,
              setId: catalogRef.setId,
              releaseDate,
              sameRarityCount: catalogRef.sameRarityCount,
              psa10Pop,
              psaTotal,
            }
          : {
              name: card.name,
              rarity: card.rarity,
              setId: card.setId,
              releaseDate,
              sameRarityCount: setCards?.filter((c) => c.rarity === card.rarity).length,
              psa10Pop,
              psaTotal,
            },
      ),
    [card, catalogRef, releaseDate, setCards, psa10Pop, psaTotal],
  )

  // Moment : les ventes françaises si on en a assez, sinon les règles du marché.
  const timing = moment ?? {
    cls: tooRecent || opp?.verdict === 'avoid' ? 'avoid' : (opp?.verdict ?? 'none'),
    verdict:
      opp === undefined
        ? 'Chargement…'
        : opp === null
          ? tooRecent
            ? owned
              ? 'À risque'
              : 'Éviter'
            : 'Non suivie'
          : owned && opp.verdict !== 'buy'
            ? ownedLabel(opp)
            : VERDICT_LABEL[opp.verdict],
    reasons: [
      ...(opp === null
        ? [
            tooRecent
              ? 'Série sortie il y a moins de 3 mois : la baisse suit souvent'
              : rawEur != null && rawEur >= 20
                ? 'Pas assez d’historique de prix pour juger le moment (moins de 6 mois de ventes suivies)'
                : rawEur != null
                  ? 'Moins de 20 € : les frais mangent le gain'
                  : 'Pas assez d’historique de prix',
          ]
        : []),
      ...(opp?.reasons ?? []),
      ...(opp?.goodPrice != null && opp.riseNeeded != null
        ? [`Bon prix : ${euro(opp.goodPrice)} ou moins. À la cote, il faut +${Math.round(opp.riseNeeded * 100)} % pour couvrir les frais`]
        : []),
      ...(opp
        ? [
            `Prix : ${GRADE_TEXT[opp.grade]}${opp.eu?.source === 'cardmarket' ? ` lissée, ${euro(opp.eu.value)}` : ''}${opp.eu?.sales ? ` (${opp.eu.sales} en ${opp.eu.days} jours)` : ''}`,
          ]
        : []),
    ],
  }
  // Les couleurs des blocs connaissent « sell » et « wait ».
  const tone = (cls: string) => (cls === 'avoid' ? 'sell' : cls === 'watch' ? 'wait' : cls)

  return (
    <div className="invest-panel">
      <div className="invest-cards">
        <section className={`invest-block is-${tone(timing.cls)}`}>
          <header>
            <span>Signal marché</span>
            <b>{timing.verdict}</b>
          </header>
          {fromListing ? (
            <p className={`invest-sub is-${tone(fromListing.cls)}`}>
              Annonces du moment <b>{fromListing.verdict}</b>
            </p>
          ) : null}
          {(fromListing?.reasons[0] ?? timing.reasons[0]) ? <p>{fromListing?.reasons[0] ?? timing.reasons[0]}</p> : null}
          <details>
            <summary>Voir le détail</summary>
            <ul>
              {[...timing.reasons, ...(fromListing?.reasons ?? [])].map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p>Le moment suit des règles testées sur trois ans de prix, jugées sur les ventes en France.</p>
          </details>
        </section>

        <section className={`invest-block is-${potential.verdict}`}>
          <header>
            <span>Potentiel & gradation</span>
            <b>{potential.label}</b>
          </header>
          <p className={`invest-sub is-format-${format.verdict}`}>
            Format conseillé <b>{format.label}</b>
          </p>
          {format.reasons[0] ? <p>{format.reasons[0]}</p> : null}
          <details>
            <summary>Voir le détail</summary>
            <div className="invest-proscons">
              <ul className="pros">
                {potential.pros.length ? potential.pros.map((r) => <li key={r}>{r}</li>) : <li className="muted">Rien de marquant</li>}
              </ul>
              <ul className="cons">
                {potential.cons.length ? potential.cons.map((r) => <li key={r}>{r}</li>) : <li className="muted">Rien de marquant</li>}
              </ul>
            </div>
            <ul>
              {potential.packsPerCard ? (
                <li>
                  Tirage : 1 booster sur ~{potential.packsPerCard.toLocaleString('fr-FR')}
                  {potential.packsMeasured ? ' (relevé TCGplayer)' : ' (moyenne des séries récentes)'}
                </li>
              ) : null}
              {format.reasons.slice(1).map((r) => (
                <li key={r}>{r}</li>
              ))}
            </ul>
            <p>Le potentiel et le format sont des avis, non testés.</p>
          </details>
        </section>
      </div>
      <p className="invest-note">Des repères, pas un conseil financier.</p>
    </div>
  )
}
