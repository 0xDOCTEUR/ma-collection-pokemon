import {
  BUBBLEDEX_BUBBLE,
  BUBBLEDEX_BUBBLE_COLOR,
  BUBBLEDEX_BURST_PATH,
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
        viewBox="30 30 148 140"
        width={compact ? 27 : 23}
        height={compact ? 25 : 22}
        aria-hidden="true"
      >
        <defs>
          <mask id="bubbledex-cut" maskUnits="userSpaceOnUse" x="0" y="0" width="200" height="200">
            <rect width="200" height="200" fill="#fff" />
            <path d={BUBBLEDEX_BURST_PATH} fill="#000" />
          </mask>
        </defs>
        <circle
          {...circleProps(BUBBLEDEX_BUBBLE)}
          fill={BUBBLEDEX_BUBBLE_COLOR}
          mask="url(#bubbledex-cut)"
        />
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
