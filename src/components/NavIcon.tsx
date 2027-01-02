type IconName =
  | 'collection'
  | 'binder'
  | 'cloud'
  | 'pokemon'
  | 'lists'
  | 'pepites'
  | 'bulles'
  | 'scan'
  | 'market'
  | 'links'
  | 'pregrade'
  | 'graded'
  | 'notes'
  | 'music'
  | 'collapse'
  | 'expand'
  | 'check'

const PATHS: Record<IconName, string> = {
  collection: 'M4 5h6v14H4zM14 5h6v14h-6zM7 9h0M17 9h0',
  pokemon:
    'M12 20a8 8 0 1 0 0-16 8 8 0 0 0 0 16zM4 12h5M15 12h5M14.5 12a2.5 2.5 0 1 1-5 0 2.5 2.5 0 0 1 5 0z',
  cloud: 'M7 18h10a4 4 0 0 0 .5-7.97A6 6 0 0 0 6 9.5 4.25 4.25 0 0 0 7 18zM10 14l2 2 3-4',
  binder: 'M6 4h12v16H6zM9 4v16M12 9h4M12 13h4',
  lists: 'M9 6h11M9 12h11M9 18h11M4.5 6h0M4.5 12h0M4.5 18h0',
  pepites: 'M6 4h12l3 5-9 11L3 9zM3 9h18M12 20 9 9l3-5 3 5z',
  bulles: 'M9 14a5 5 0 1 0 0-.01zM17.5 8a2.5 2.5 0 1 0 0-.01zM18 17a2 2 0 1 0 0-.01z',
  scan: 'M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M7 12h10',
  links: 'M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1',
  market: 'M4 19h16M6 15l4-4 3 3 5-6M15 8h3v3',
  pregrade: 'M11 18a7 7 0 1 1 0-14 7 7 0 0 1 0 14zM16 16l4 4',
  graded: 'M7 3h10v18H7zM9 6h6M9 10h6',
  // Boîtier de gradation : étiquette avec la note en haut, la carte dessous.
  music: 'M9 18V5l11-2v13M9 18a3 3 0 1 1-6 0 3 3 0 0 1 6 0zM20 16a3 3 0 1 1-6 0 3 3 0 0 1 6 0z',
  notes: 'M6 2h12v20H6zM6 7.5h12M8.5 4.75h4M14.5 4.75h1M8.5 10h7v9.5h-7zM10.5 13.5h3',
  collapse: 'M15 6l-6 6 6 6',
  expand: 'M9 6l6 6-6 6',
  check: 'M5 4h14v16H5zM9 12l2 2 4-4',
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
