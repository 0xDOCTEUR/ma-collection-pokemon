import { useEffect, useState } from 'react'
import { PokedocLogo } from './PokedocLogo'

/** Cartes très connues de la série 151, déjà utilisées par le site. */
const HERO_CARDS = [
  { name: 'Pikachu', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/025/high.webp' },
  { name: 'Dracaufeu-ex', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/006/high.webp' },
  { name: 'Mewtwo', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/150/high.webp' },
  { name: 'Mew-ex', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/151/high.webp' },
  { name: 'Évoli', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/133/high.webp' },
  { name: 'Ronflex', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/143/high.webp' },
  { name: 'Ectoplasma', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/094/high.webp' },
  { name: 'Léviator', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/130/high.webp' },
  { name: 'Dracolosse', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/149/high.webp' },
  { name: 'Tortank-ex', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/009/high.webp' },
  { name: 'Florizarre-ex', src: 'https://assets.tcgdex.net/fr/sv/sv03.5/003/high.webp' },
] as const

const HERO_ROTATE_MS = 3800

interface Props {
  onOpenCollection: () => void
  onOpenScan: () => void
  onOpenLists: () => void
  onOpenEstimate: () => void
  onOpenPreGrade: () => void
  onOpenMarket?: () => void
}

export function HomePage({
  onOpenCollection,
  onOpenScan,
  onOpenEstimate,
  onOpenPreGrade,
  onOpenMarket,
}: Props) {
  const [heroIndex, setHeroIndex] = useState(0)

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion || HERO_CARDS.length < 2) return
    const timer = window.setInterval(() => {
      setHeroIndex((current) => (current + 1) % HERO_CARDS.length)
    }, HERO_ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [])

  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-bg" aria-hidden="true">
          <div className="home-hero-arts">
            {HERO_CARDS.map((card, index) => (
              <img
                key={card.src}
                src={card.src}
                alt=""
                className={index === heroIndex ? 'home-hero-art is-active' : 'home-hero-art'}
                onError={(e) => {
                  ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                }}
              />
            ))}
          </div>
          <div className="home-hero-shade" />
        </div>

        <div className="home-hero-copy">
          <PokedocLogo className="hero-logo home-brand" />
          <h1 id="home-title" className="home-headline">
            Suis ta collection Pokémon
          </h1>
          <p className="home-lead">Tes cartes, leur valeur et le marché, au même endroit.</p>
          <div className="home-cta">
            <button type="button" className="btn primary home-cta-main" onClick={onOpenCollection}>
              Ma collection
            </button>
            <button type="button" className="btn ghost home-cta-secondary" onClick={onOpenScan}>
              Scanner une carte
            </button>
          </div>
        </div>
      </section>

      <section className="home-continue" aria-label="Aller à">
        <ul className="home-paths">
          <li>
            <button type="button" className="home-path" onClick={onOpenCollection}>
              <span className="home-path-label">Séries</span>
              <span className="home-path-desc">Coche tes cartes, série par série.</span>
            </button>
          </li>
          <li>
            <button type="button" className="home-path" onClick={onOpenEstimate}>
              <span className="home-path-label">Classeur</span>
              <span className="home-path-desc">Tes cartes, leur valeur et tes listes d’achat.</span>
            </button>
          </li>
          {onOpenMarket && (
            <li>
              <button type="button" className="home-path" onClick={onOpenMarket}>
                <span className="home-path-label">Marché</span>
                <span className="home-path-desc">Hausses, cartes à faire grader, prix.</span>
              </button>
            </li>
          )}
          <li>
            <button type="button" className="home-path" onClick={onOpenScan}>
              <span className="home-path-label">Scanner</span>
              <span className="home-path-desc">Reconnais une carte avec l’appareil photo.</span>
            </button>
          </li>
          <li>
            <button type="button" className="home-path" onClick={onOpenPreGrade}>
              <span className="home-path-label">Pré-grade</span>
              <span className="home-path-desc">Évalue une carte avant de l’envoyer chez PSA.</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
