/** Compteur d’exemplaires : seulement si la carte est déjà possédée. */
export function CopyStepper({
  count,
  reverse = false,
  onAdd,
  onRemove,
}: {
  count: number
  reverse?: boolean
  onAdd: () => void
  onRemove: () => void
}) {
  if (count <= 0) return null
  const label = reverse ? 'exemplaires reverse' : 'exemplaires'
  return (
    <div className="copy-stepper" role="group" aria-label={`${count} ${label}`}>
      <button
        type="button"
        className="chip tile-icon-btn copy-stepper-btn"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onRemove()
        }}
        aria-label={reverse ? 'Retirer un exemplaire reverse' : 'Retirer un exemplaire'}
        title={reverse ? 'Retirer un exemplaire reverse' : 'Retirer un exemplaire'}
      >
        −
      </button>
      <span className="copy-stepper-count">
        {count}
        {reverse ? <span className="tile-icon-tag">R</span> : null}
      </span>
      <button
        type="button"
        className="chip tile-icon-btn copy-stepper-btn"
        onClick={(event) => {
          event.preventDefault()
          event.stopPropagation()
          onAdd()
        }}
        aria-label={reverse ? 'Ajouter un exemplaire reverse' : 'Ajouter un exemplaire'}
        title={reverse ? 'Ajouter un exemplaire reverse' : 'Ajouter un exemplaire'}
      >
        +
      </button>
    </div>
  )
}
