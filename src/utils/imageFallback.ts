/**
 * Images de cartes : jamais d'icône cassée. Un seul écouteur pour tout le site essaie les images de
 * secours (anglaise, puis source de secours), puis affiche un dos neutre BubbleDex.
 */

/** Dos neutre sombre et doré (dessin maison, aucune illustration officielle). */
export const CARD_PLACEHOLDER = `data:image/svg+xml,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 245 342" width="245" height="342"><rect width="245" height="342" rx="14" fill="#111824"/><rect x="9" y="9" width="227" height="324" rx="10" fill="none" stroke="#f5c542" stroke-opacity=".45" stroke-width="2"/><g fill="none" stroke="#f5c542" stroke-width="5"><circle cx="122" cy="150" r="38"/><circle cx="136" cy="135" r="7"/><circle cx="163" cy="112" r="8"/></g><text x="122" y="232" fill="#f5c542" fill-opacity=".8" font-family="sans-serif" font-size="17" text-anchor="middle">Image indisponible</text></svg>',
)}`

/** Séries signalées sans image : dernier essai chez pokemontcg.io, sous son propre identifiant. */
const PTCG_SETS: Record<string, string> = { 'swsh10.5': 'pgo', det1: 'det1' }

const CARD_HOSTS = /assets\.tcgdex\.net|images\.pokemontcg\.io|images\.scrydex\.com|api\.cardprice\.com|tcgplayer/i
export const isCardImage = (url: string) => CARD_HOSTS.test(url) && !/logo|symbol/i.test(url)

/** Autres adresses de la même carte, dans l'ordre à essayer. */
export function imageCandidates(url: string): string[] {
  const out: string[] = []
  if (url.includes('assets.tcgdex.net/fr/')) out.push(url.replace('/fr/', '/en/'))
  const m = url.match(/assets\.tcgdex\.net\/(?:fr|en)\/[^/]+\/([^/]+)\/([^/]+)\/(low|high)\./)
  const ptcg = m ? PTCG_SETS[m[1]] : undefined
  if (m && ptcg) out.push(`https://images.pokemontcg.io/${ptcg}/${m[2].replace(/^0+(?=\d)/, '')}${m[3] === 'high' ? '_hires' : ''}.png`)
  return out
}

const tries = new WeakMap<HTMLImageElement, { done: Set<string>; mine: string }>()

function repair(img: HTMLImageElement, failed: string): void {
  // Le composant a déjà changé d'image (ou l'a retirée) : on le laisse faire.
  if (!img.isConnected || img.getAttribute('src') !== failed) return
  let state = tries.get(img)
  // Nouvelle image posée par le site dans le même élément : on repart de zéro.
  if (!state || state.mine !== failed) state = { done: new Set(), mine: '' }
  state.done.add(failed)
  const extra = img.dataset.fallback
  const next = [...imageCandidates(failed), ...(extra ? [extra] : [])].find((u) => !state.done.has(u))
  const card = isCardImage(failed) || !!extra || state.done.size > 1
  if (next) state.mine = next
  else if (card) state.mine = CARD_PLACEHOLDER
  // Autre image (logo, sprite…) : on la masque.
  else return void (img.style.visibility = 'hidden')
  tries.set(img, state)
  img.style.visibility = ''
  img.src = state.mine
}

export function installImageFallback(): void {
  document.documentElement.style.setProperty('--card-placeholder', `url("${CARD_PLACEHOLDER}")`)
  document.addEventListener(
    'error',
    (event) => {
      const img = event.target
      if (!(img instanceof HTMLImageElement)) return
      const failed = img.getAttribute('src')
      if (!failed || !/^https?:/i.test(failed)) return
      // Après les onError des composants, qui gardent la priorité.
      setTimeout(() => repair(img, failed), 0)
    },
    true,
  )
}
