interface Props {
  /** Avancement réel de la série, en pourcentage (0 à 100). */
  progress: number
}

const SIZE = 46
const STROKE = 5
const RADIUS = (SIZE - STROKE) / 2
const CIRCUMFERENCE = 2 * Math.PI * RADIUS

/** Anneau de progression d’une série : piste grise, arc rouge selon le pourcentage. */
export function SeriesProgressRing({ progress }: Props) {
  const filled = Math.min(100, Math.max(0, progress))
  const showArc = filled > 0
  const complete = filled >= 100
  const dashOffset = CIRCUMFERENCE * (1 - filled / 100)

  return (
    <div className="progress-ring progress-ring-sm">
      <svg
        className="progress-ring-svg"
        viewBox={`0 0 ${SIZE} ${SIZE}`}
        width={SIZE}
        height={SIZE}
        aria-hidden="true"
        focusable="false"
      >
        <circle className="progress-ring-hole" cx={SIZE / 2} cy={SIZE / 2} r={RADIUS - STROKE / 2} />
        <circle
          className="progress-ring-track"
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={RADIUS}
          fill="none"
          strokeWidth={STROKE}
        />
        {showArc ? (
          <circle
            className="progress-ring-fill"
            cx={SIZE / 2}
            cy={SIZE / 2}
            r={RADIUS}
            fill="none"
            strokeWidth={STROKE}
            strokeLinecap={complete ? 'butt' : 'round'}
            strokeDasharray={`${CIRCUMFERENCE} ${CIRCUMFERENCE}`}
            strokeDashoffset={complete ? 0 : dashOffset}
            transform={`rotate(-90 ${SIZE / 2} ${SIZE / 2})`}
          />
        ) : null}
      </svg>
      <strong>{Math.round(progress)}%</strong>
    </div>
  )
}
