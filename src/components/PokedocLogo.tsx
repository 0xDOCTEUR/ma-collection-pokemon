import { DOCDEX_MARK_PATH, DOCDEX_MARK_VIEWBOX } from '../utils/dockexMark'
interface Props {
  compact?: boolean
  className?: string
  onClick?: () => void
}

export function PokedocLogo({ compact = false, className = '', onClick }: Props) {
  const classes =
    `pokedoc-logo ${compact ? 'compact' : ''} ${onClick ? 'is-link' : ''} ${className}`.trim()
  const content = (
    <>
      <svg
        className="pokedoc-ball dockex-mark"
        viewBox={DOCDEX_MARK_VIEWBOX}
        width={compact ? 24 : 30}
        height={compact ? 29 : 36}
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="dockex-gold" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe7a3" />
            <stop offset="0.55" stopColor="#f0c24b" />
            <stop offset="1" stopColor="#d9962b" />
          </linearGradient>
        </defs>
        <path fillRule="evenodd" fill="url(#dockex-gold)" d={DOCDEX_MARK_PATH} />
      </svg>
      <span className="pokedoc-word">
        DOC<span className="pokedoc-dex">DEX</span>
      </span>
    </>
  )

  if (onClick) {
    return (
      <button
        type="button"
        className={classes}
        onClick={onClick}
        title="Retour à l’accueil"
        aria-label="Retour à l’accueil"
      >
        {content}
      </button>
    )
  }

  return <div className={classes}>{content}</div>
}
