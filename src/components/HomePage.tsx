import { PokedocLogo } from './PokedocLogo'

/** Carte Mew (151) pour le fond du hero. */
const HERO_ART = 'https://assets.tcgdex.net/fr/sv/sv03.5/151/high.webp'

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
  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-bg" aria-hidden="true">
          <img
            src={HERO_ART}
            alt=""
            className="home-hero-art"
            onError={(e) => {
              ;(e.currentTarget as HTMLImageElement).style.display = 'none'
            }}
          />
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
