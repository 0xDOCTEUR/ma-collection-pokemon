import { DOCDEX_ICON_D_TRANSFORM, DOCDEX_ICON_BG, DOCDEX_MARK_PATH } from '../utils/dockexMark'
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
        viewBox="20 20 300 300"
        width={compact ? 26 : 32}
        height={compact ? 26 : 32}
        aria-hidden="true"
      >
        <rect x="20" y="20" width="300" height="300" rx="70" fill={DOCDEX_ICON_BG} />
        <path
          fillRule="evenodd"
          fill="#0c1118"
          transform={DOCDEX_ICON_D_TRANSFORM}
          d={DOCDEX_MARK_PATH}
        />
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
