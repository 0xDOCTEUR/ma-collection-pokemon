import { useMemo } from 'react'
import { LANG_LABEL, languageVersions } from '../utils/languageCompare'
import type { PsaHuntData } from '../utils/psaHunt'
import { cardmarketEurFor, type FrPriceLookup } from '../utils/frPrices'

function money(value: number | null): string {
  if (value == null) return '—'
  return value.toLocaleString('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    maximumFractionDigits: value < 100 ? 2 : 0,
  })
}

function count(value: number): string {
  return value.toLocaleString('fr-FR')
}

/**
 * La même carte en français, anglais et japonais : combien de PSA 10, à quel taux, à quel prix.
 * Sert à choisir la langue à acheter : un PSA 10 rare (souvent en français) ou bon marché
 * (souvent en japonais, mieux imprimé donc plus de 10).
 */
export function LanguageCompare({
  hunt,
  cardId,
  frPrices = null,
}: {
  hunt: PsaHuntData | null
  cardId: string
  frPrices?: FrPriceLookup | null
}) {
  const versions = useMemo(() => {
    const list = hunt ? languageVersions(hunt, cardId) : []
    // Prix brut français : la cote Cardmarket (marché européen) de la carte, via sa version anglaise.
    const en = list.find((v) => v.lang === 'en')
    return list.map((v) =>
      v.lang === 'fr' && v.rawEur == null && en
        ? { ...v, rawEur: cardmarketEurFor(frPrices, en.card.set.id, en.card.number) }
        : v,
    )
  }, [hunt, cardId, frPrices])
  if (versions.length < 2) return null

  const graded = versions.filter((v) => v.total > 0)
  const rarest = [...graded].sort((a, b) => a.psa10 - b.psa10)[0]
  const priced = versions.filter((v) => v.psa10Eur != null)
  const cheapest = [...priced].sort((a, b) => a.psa10Eur! - b.psa10Eur!)[0]

  return (
    <section className="advice-block lang-compare">
      <h3>Par langue</h3>
      <table className="pop-table">
        <thead>
          <tr>
            <th>Langue</th>
            <th>PSA 10</th>
            <th>Taux</th>
            <th>Brut</th>
            <th>Prix PSA 10</th>
          </tr>
        </thead>
        <tbody>
          {versions.map((v) => (
            <tr key={v.lang} className={v === rarest ? 'is-compared' : undefined}>
              <td title={`${v.card.set.name} #${v.card.number}`}>{LANG_LABEL[v.lang]}</td>
              <td>
                {count(v.psa10)}
                <small> / {count(v.total)}</small>
              </td>
              <td>{v.total > 0 ? `${Math.round(v.rate * 100)} %` : '—'}</td>
              <td>{money(v.rawEur)}</td>
              <td>{money(v.psa10Eur)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="pop-note">
        {rarest ? (
          <>
            PSA 10 le plus rare : <strong>{LANG_LABEL[rarest.lang].toLowerCase()}</strong> (
            {count(rarest.psa10)})
          </>
        ) : null}
        {rarest && cheapest && cheapest !== rarest ? ' · ' : null}
        {cheapest && cheapest !== rarest ? (
          <>
            le moins cher : <strong>{LANG_LABEL[cheapest.lang].toLowerCase()}</strong> (
            {money(cheapest.psa10Eur)})
          </>
        ) : null}
      </p>
    </section>
  )
}
