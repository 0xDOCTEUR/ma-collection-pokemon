import { useEffect, useRef, useState } from 'react'
import { PokedocLogo } from './PokedocLogo'
import { layoutWidth } from '../utils/layoutWidth'

/**
 * Cartes les plus chères du catalogue (prix brut psa-hunt.json, dollars × 0,92).
 * Une seule entrée par carte, même si plusieurs versions existent.
 */
const HERO_CARDS = [
  { name: 'Rayquaza ★', src: 'https://api.cardprice.com/images/cards/ex8-107.png' },
  { name: 'Noctali ★', src: 'https://api.cardprice.com/images/cards/pop5-17.png' },
  { name: 'Mimiqui', src: 'https://api.cardprice.com/images/cards/tcg-598366.png', scan: true },
  { name: 'Dracaufeu', src: 'https://api.cardprice.com/images/cards/ecard3-146.png' },
  { name: 'Pikachu', src: 'https://api.cardprice.com/images/cards/tcg-602183.png', scan: true },
  { name: 'Rayquaza Star', src: 'https://api.cardprice.com/images/cards/tcg-612315.png', scan: true },
  { name: 'Ectoplasma', src: 'https://api.cardprice.com/images/cards/tcg-613669.png', scan: true },
  { name: 'Pikachu Mario', src: 'https://api.cardprice.com/images/cards/tcg-602198.png', scan: true },
  { name: 'Dracaufeu ★ δ', src: 'https://api.cardprice.com/images/cards/ex15-100.png' },
  { name: 'Gobou ★', src: 'https://api.cardprice.com/images/cards/ex7-107.png' },
  { name: 'Mentali ★', src: 'https://api.cardprice.com/images/cards/pop5-16.png' },
] as const

const HERO_ROTATE_MS = 3800

/** 3 cartes sur téléphone, 4 en largeur moyenne, 5 sur grand écran. */
function heroVisibleCount(width: number) {
  if (width < 640) return 3
  if (width < 980) return 4
  return 5
}

interface Props {
  onOpenCollection: () => void
  onOpenScan: () => void
  onOpenLists: () => void
  onOpenEstimate: () => void
  onOpenPreGrade: () => void
  onOpenMarket?: () => void
  onOpenInventory?: () => void
}

export function HomePage({
  onOpenCollection,
  onOpenScan,
  onOpenEstimate,
  onOpenPreGrade,
  onOpenMarket,
  onOpenInventory,
}: Props) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const [visibleCount, setVisibleCount] = useState(() =>
    typeof window === 'undefined' ? 5 : heroVisibleCount(layoutWidth()),
  )
  const [slotWidth, setSlotWidth] = useState(0)
  const [offset, setOffset] = useState(0)
  const [skipTransition, setSkipTransition] = useState(false)

  const loopCards = [...HERO_CARDS, ...HERO_CARDS.slice(0, visibleCount)]

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const update = () => {
      const nextVisible = heroVisibleCount(layoutWidth())
      setVisibleCount(nextVisible)
      setSlotWidth(viewport.clientWidth / nextVisible)
    }

    update()
    const observer = new ResizeObserver(update)
    observer.observe(viewport)
    window.addEventListener('resize', update)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
    }
  }, [])

  useEffect(() => {
    setOffset(0)
    setSkipTransition(true)
  }, [visibleCount])

  useEffect(() => {
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduceMotion || HERO_CARDS.length < 2) return
    const timer = window.setInterval(() => {
      setSkipTransition(false)
      setOffset((current) => current + 1)
    }, HERO_ROTATE_MS)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!skipTransition) return
    const frame = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => setSkipTransition(false))
    })
    return () => window.cancelAnimationFrame(frame)
  }, [skipTransition])

  const onTrackTransitionEnd = () => {
    if (offset < HERO_CARDS.length) return
    setSkipTransition(true)
    setOffset(0)
  }

  return (
    <div className="home">
      <section className="home-hero" aria-labelledby="home-title">
        <div className="home-hero-bg" aria-hidden="true">
          <div className="home-hero-shade" />
        </div>

        <div
          className="home-hero-arts"
          aria-hidden="true"
          style={{
            ['--hero-visible' as string]: String(visibleCount),
            ['--hero-slot' as string]: slotWidth > 0 ? `${slotWidth}px` : undefined,
          }}
        >
          <div className="home-hero-viewport" ref={viewportRef}>
            <div
              className={skipTransition ? 'home-hero-track is-jumping' : 'home-hero-track'}
              style={{ transform: `translateX(-${offset * slotWidth}px)` }}
              onTransitionEnd={onTrackTransitionEnd}
            >
              {loopCards.map((card, index) => (
                <div className="home-hero-slot" key={`${card.src}-${index}`}>
                  <div className={'scan' in card && card.scan ? 'home-hero-card is-scan' : 'home-hero-card'}>
                    <img
                      src={card.src}
                      alt=""
                      className="home-hero-art"
                      onError={(e) => {
                        ;(e.currentTarget as HTMLImageElement).style.display = 'none'
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="home-hero-copy">
          <PokedocLogo className="hero-logo home-brand" />
          <h1 id="home-title" className="home-headline">
            Suis ta collection Pokémon
          </h1>
          <p className="home-lead">Tes cartes, leur valeur et le marché, au même endroit.</p>
          <div className="home-cta">
            <button type="button" className="btn primary home-cta-main" onClick={onOpenEstimate}>
              Ma collection
            </button>
            <button type="button" className="btn ghost home-cta-secondary" onClick={onOpenCollection}>
              Parcourir les séries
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
              <span className="home-path-label">Collection</span>
              <span className="home-path-desc">Tes cartes, leur valeur et tes listes d’achat.</span>
            </button>
          </li>
          {onOpenInventory && (
            <li>
              <button type="button" className="home-path" onClick={onOpenInventory}>
                <span className="home-path-label">Mon inventaire</span>
                <span className="home-path-desc">Note tes achats et vois ta plus-value à la cote.</span>
              </button>
            </li>
          )}
          {onOpenMarket && (
            <li>
              <button type="button" className="home-path" onClick={onOpenMarket}>
                <span className="home-path-label">Marché</span>
                <span className="home-path-desc">Hausses, pépites et cartes à faire grader.</span>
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
              <span className="home-path-desc">Estime la note de ta carte avant de l’envoyer chez PSA.</span>
            </button>
          </li>
        </ul>
      </section>
    </div>
  )
}
