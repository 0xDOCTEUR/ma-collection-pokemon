import { releaseDateOf } from './InvestPanel'

const DAY = 86400000

/**
 * Série toute récente : les prix baissent presque toujours ensuite.
 * Mesuré sur les ventes eBay France de 377 cartes rares, séries de janvier 2024 à novembre 2026
 * (prix du mois d'achat contre prix six mois plus tard, médiane des cartes).
 */
export function RecentSetNotice({ setId }: { setId: string }) {
  const release = releaseDateOf(setId)
  const age = release ? Math.floor((Date.now() - Date.parse(release)) / DAY) : null
  if (age == null || age < 0 || age > 91) return null
  const first = age <= 31
  const since = age < 14 ? `${age} jour${age > 1 ? 's' : ''}` : `${Math.floor(age / 7)} semaines`
  return (
    <p className="recent-set-notice" role="note">
      <strong>Série sortie il y a {since} : mieux vaut attendre.</strong> En France, les cartes
      rares achetées {first ? 'le premier mois' : 'le deuxième ou le troisième mois'} ont perdu{' '}
      {first ? '24' : '15'}&nbsp;% en six mois.
    </p>
  )
}
