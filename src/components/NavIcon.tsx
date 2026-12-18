type IconName = 'collection' | 'scan' | 'market' | 'pregrade' | 'collapse' | 'expand'

const PATHS: Record<IconName, string> = {
  collection: 'M4 5h6v14H4zM14 5h6v14h-6zM7 9h0M17 9h0',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 12h10',
  market: 'M4 19h16M6 15l4-4 3 3 5-6M15 8h3v3',
  pregrade: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM16 16l4 4',
  collapse: 'M15 6l-6 6 6 6',
  expand: 'M9 6l6 6-6 6',
}

/** Petites icônes au trait pour le menu (visibles seules quand il est replié). */
export function NavIcon({ name }: { name: IconName }) {
  return (
    <svg
      className="nav-icon"
      viewBox="0 0 24 24"
      width="18"
      height="18"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.9"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={PATHS[name]} />
    </svg>
  )
}
