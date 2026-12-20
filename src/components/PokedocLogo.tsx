import {
  BUBBLEDEX_BUBBLE,
  BUBBLEDEX_BUBBLE_COLOR,
  BUBBLEDEX_BURST_PATH,
  BUBBLEDEX_ICON_GRADIENT,
  BUBBLEDEX_SMALL_BUBBLE,
} from '../utils/dockexMark'

const circleProps = (c: { cx: number; cy: number; r: number }) => ({ cx: c.cx, cy: c.cy, r: c.r })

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
        viewBox="0 0 200 200"
        width={compact ? 26 : 32}
        height={compact ? 26 : 32}
        aria-hidden="true"
      >
        <defs>
          <linearGradient
            id="bubbledex-grad"
            gradientUnits="userSpaceOnUse"
            x1="0"
            y1="0"
            x2="200"
            y2="200"
          >
            <stop offset="0" stopColor={BUBBLEDEX_ICON_GRADIENT[0]} />
            <stop offset="1" stopColor={BUBBLEDEX_ICON_GRADIENT[1]} />
          </linearGradient>
        </defs>
        <rect width="200" height="200" rx="44" fill="url(#bubbledex-grad)" />
        <circle {...circleProps(BUBBLEDEX_BUBBLE)} fill={BUBBLEDEX_BUBBLE_COLOR} />
        <path d={BUBBLEDEX_BURST_PATH} fill="url(#bubbledex-grad)" />
        <circle {...circleProps(BUBBLEDEX_SMALL_BUBBLE)} fill={BUBBLEDEX_BUBBLE_COLOR} />
      </svg>
      <span className="pokedoc-word">
        Bubble<span className="pokedoc-dex">Dex</span>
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
