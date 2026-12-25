import { useMemo } from 'react'
import type { PokemonCard, PriceHistoryPoint } from '../types'
import { potentialSignal, timingSignal } from '../utils/investSignal'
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

interface Props {
  card: PokemonCard
  /** Historique long (5 ans) en euros. */
  history: PriceHistoryPoint[]
  setCards?: PokemonCard[] | null
  psa10Pop?: number | null
  askEur?: number | null
  soldEur?: number | null
}

/** Onglet « Investir » : moment du marché et potentiel de la carte. */
export function InvestPanel({ card, history, setCards, psa10Pop, askEur, soldEur }: Props) {
  const releaseDate = releaseDateOf(card.setId)
  const timing = useMemo(
    () => timingSignal(history, { releaseDate, askEur, soldEur }),
    [history, releaseDate, askEur, soldEur],
  )
  const potential = useMemo(
    () =>
      potentialSignal({
        name: card.name,
        rarity: card.rarity,
        setId: card.setId,
        releaseDate,
        sameRarityCount: setCards?.filter((c) => c.rarity === card.rarity).length,
        psa10Pop,
      }),
    [card, releaseDate, setCards, psa10Pop],
  )

  return (
    <div className="invest-panel">
      <section className={`invest-block is-${timing.verdict}`}>
        <header>
          <span>Moment</span>
          <b>{timing.label}</b>
        </header>
        <ul>
          {timing.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
        <p className={`invest-confidence is-${timing.confidence}`}>
          Fiabilité{' '}
          <b>
            {timing.confidence === 'high'
              ? 'bonne'
              : timing.confidence === 'medium'
                ? 'moyenne'
                : 'faible'}
          </b>
          {timing.confidenceNote ? ` · ${timing.confidenceNote}` : ''}
        </p>
      </section>

      <section className={`invest-block is-${potential.verdict}`}>
        <header>
          <span>Potentiel</span>
          <b>{potential.label}</b>
        </header>
        <ul>
          {potential.reasons.map((r) => (
            <li key={r}>{r}</li>
          ))}
          {potential.packsPerCard ? (
            <li>
              Tirage : 1 booster sur ~{potential.packsPerCard.toLocaleString('fr-FR')}
              {potential.packsMeasured ? ' (relevé TCGplayer)' : ' (moyenne des séries récentes)'}
            </li>
          ) : null}
        </ul>
      </section>

      <p className="invest-note">
        Prix lissés par mois (une vente isolée ne change pas le verdict), marché américain TCGplayer
        ou Cardmarket. Les quantités imprimées ne sont pas publiées ; les taux de tirage sont des
        estimations. Ce n’est pas un conseil financier.
      </p>
    </div>
  )
}
