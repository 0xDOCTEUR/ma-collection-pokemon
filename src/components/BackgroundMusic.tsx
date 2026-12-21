import { useEffect, useRef, useState } from 'react'

const DEFAULT_VOLUME = 0.18
const VOLUME_KEY = 'bubbledex-music-volume'

export const BACKGROUND_TRACKS = [
  {
    file: 'music/this-is-christmas.mp3',
    title: 'This Is Christmas',
    artist: 'Xennial',
    href: 'https://freemusicarchive.org/music/xennial/the-bells-of-yule-a-christmas-instrumental-album/21-this-is-christmas/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/the-gingerbread-waltz.mp3',
    title: 'The Gingerbread Waltz',
    artist: 'Xennial',
    href: 'https://freemusicarchive.org/music/xennial/the-bells-of-yule-a-christmas-instrumental-album/22-the-gingerbread-waltz/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/the-bells-of-yuletides-past.mp3',
    title: 'The Bells of Yuletides Past',
    artist: 'Xennial',
    href: 'https://freemusicarchive.org/music/xennial/the-bells-of-yule-a-christmas-instrumental-album/23-the-bells-of-yuletides-past/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/christmas-shopping-centre.mp3',
    title: 'Christmas Shopping Centre',
    artist: 'Lobo Loco',
    href: 'https://freemusicarchive.org/music/Lobo_Loco/christmas-market-cc-by/christmas-shopping-centre-id-2398/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/silver-bells-cafe.mp3',
    title: 'Silver Bells Cafe',
    artist: 'Veslair music',
    href: 'https://freemusicarchive.org/music/veslair-music/mistletoe-jazz-club/silver-bells-cafe/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/snowbound-bossa.mp3',
    title: 'Snowbound Bossa',
    artist: 'Veslair music',
    href: 'https://freemusicarchive.org/music/veslair-music/mistletoe-jazz-club/snowbound-bossa/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/nouvelle-noel.mp3',
    title: 'Nouvelle Noel',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700072',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Nouvelle Noel" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/winter-walk-silver-trumpet.mp3',
    title: 'Winter Walk (Silver Trumpet Mix)',
    artist: 'spinningmerkaba et Donkey Horse Mule',
    href: 'https://ccmixter.org/files/jlbrock44/35050',
    license: 'CC BY 3.0',
    licenseHref: 'https://creativecommons.org/licenses/by/3.0/',
  },
  {
    file: 'music/8-bit-sunrise.mp3',
    title: '8-Bit Sunrise',
    artist: 'Brylie Christopher',
    href: 'https://freemusicarchive.org/music/Brylie_Christopher_Oxley/epicycles/8-bit-sunrise/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/pixel-peeker-polka-slower.mp3',
    title: 'Pixel Peeker Polka - slower',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1100832',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Pixel Peeker Polka - slower" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/lost-track.mp3',
    title: 'lostTrack',
    artist: 'airtone, avec un extrait de mwic',
    href: 'https://ccmixter.org/files/airtone/64772',
    license: 'CC BY 3.0',
    licenseHref: 'https://creativecommons.org/licenses/by/3.0/',
  },
  {
    file: 'music/ark.mp3',
    title: 'ARK',
    artist: 'zikweb, avec un extrait de Gurdonark',
    href: 'https://ccmixter.org/files/zikweb/70150',
    license: 'CC BY 2.5',
    licenseHref: 'https://creativecommons.org/licenses/by/2.5/',
  },
  {
    file: 'music/jazz-lounge-end-universe.mp3',
    title: 'Jazz Lounge at the End of the Universe (instrumental)',
    artist: 'manylegs',
    href: 'https://freemusicarchive.org/music/manylegs/outtakes-and-instrumentals/jazz-lounge-at-the-end-of-the-universe-instrumental/',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
  },
  {
    file: 'music/backbay-lounge.mp3',
    title: 'Backbay Lounge',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700068',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Backbay Lounge" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/carefree.mp3',
    title: 'Carefree',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1400037',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Carefree" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/dreamer.mp3',
    title: 'Dreamer',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1600043',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Dreamer" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/digital-lemonade.mp3',
    title: 'Digital Lemonade',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700010',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Digital Lemonade" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/enchanted-valley.mp3',
    title: 'Enchanted Valley',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200093',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Enchanted Valley" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/minstrel-guild.mp3',
    title: 'Minstrel Guild',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1200098',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Minstrel Guild" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
  {
    file: 'music/samba-isobel.mp3',
    title: 'Samba Isobel',
    artist: 'Kevin MacLeod',
    href: 'https://incompetech.com/music/royalty-free/index.html?isrc=USUAN1700071',
    license: 'CC BY 4.0',
    licenseHref: 'https://creativecommons.org/licenses/by/4.0/',
    credit:
      '"Samba Isobel" Kevin MacLeod (incompetech.com) Licensed under Creative Commons: By Attribution 4.0',
  },
] as const

function readSavedVolume() {
  try {
    const raw = localStorage.getItem(VOLUME_KEY)
    if (raw == null || raw === '') return DEFAULT_VOLUME
    const saved = Number(raw)
    if (Number.isFinite(saved) && saved >= 0 && saved <= 1) return saved
  } catch {
    /* ignore */
  }
  return DEFAULT_VOLUME
}

function trackUrl(file: string) {
  return `${import.meta.env.BASE_URL}${file}`
}

/** Lecteur discret : bulle flottante, démarre seulement après un clic, volume bas. */
export function BackgroundMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const indexRef = useRef(0)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(() =>
    typeof window === 'undefined' ? DEFAULT_VOLUME : readSavedVolume(),
  )
  const [creditsOpen, setCreditsOpen] = useState(false)
  const [panelOpen, setPanelOpen] = useState(false)

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.volume = volume
    audio.muted = muted
  }, [volume, muted])

  useEffect(() => {
    try {
      localStorage.setItem(VOLUME_KEY, String(volume))
    } catch {
      /* ignore */
    }
  }, [volume])

  useEffect(() => {
    if (!creditsOpen && !panelOpen) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      if (creditsOpen) setCreditsOpen(false)
      else setPanelOpen(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [creditsOpen, panelOpen])

  useEffect(() => {
    if (!panelOpen) return
    const onPointer = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setPanelOpen(false)
    }
    window.addEventListener('mousedown', onPointer)
    return () => window.removeEventListener('mousedown', onPointer)
  }, [panelOpen])

  function applyTrack(nextIndex: number, shouldPlay: boolean) {
    const audio = audioRef.current
    if (!audio) return
    indexRef.current = nextIndex
    setIndex(nextIndex)
    audio.src = trackUrl(BACKGROUND_TRACKS[nextIndex].file)
    audio.volume = volume
    audio.muted = muted
    if (shouldPlay) {
      void audio.play().then(
        () => setPlaying(true),
        () => setPlaying(false),
      )
    }
  }

  function togglePlay() {
    const audio = audioRef.current
    if (!audio) return
    if (playing) {
      audio.pause()
      setPlaying(false)
      return
    }
    if (!audio.getAttribute('src')) {
      applyTrack(indexRef.current, true)
      return
    }
    void audio.play().then(
      () => setPlaying(true),
      () => setPlaying(false),
    )
  }

  function playNext() {
    skipTrack(1, true)
  }

  function skipTrack(step: number, forcePlay = false) {
    const total = BACKGROUND_TRACKS.length
    const next = (indexRef.current + step + total) % total
    const audio = audioRef.current
    const started = Boolean(audio?.getAttribute('src'))
    // Avant le premier clic sur Lecture, on change seulement la piste affichée.
    if (!started && !forcePlay) {
      indexRef.current = next
      setIndex(next)
      return
    }
    applyTrack(next, forcePlay || playing)
  }

  const track = BACKGROUND_TRACKS[index]

  return (
    <div className="bg-music" ref={rootRef} role="group" aria-label="Musique de fond">
      <audio
        ref={audioRef}
        preload="none"
        onEnded={playNext}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      {panelOpen ? (
        <div className="bg-music-panel" role="dialog" aria-label="Réglages de la musique">
          <p className="bg-music-now" title={`${track.title} — ${track.artist}`}>
            {track.title}
          </p>
          <div className="bg-music-panel-row">
            <button
              type="button"
              className="bg-music-btn"
              onClick={togglePlay}
              aria-pressed={playing}
              aria-label={playing ? 'Mettre la musique en pause' : 'Lancer la musique'}
              title={`${playing ? 'Pause' : 'Lecture'} — ${track.title}`}
            >
              {playing ? (
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                  <path d="M8 5.5v13l11-6.5z" fill="currentColor" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="bg-music-btn"
              onClick={() => skipTrack(1, true)}
              aria-label="Piste suivante"
              title="Piste suivante"
            >
              <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                <path d="M17 6v12M7 6l8 6-8 6z" fill="currentColor" />
              </svg>
            </button>
            <label className="bg-music-volume">
              <span className="sr-only">Volume</span>
              <input
                type="range"
                min="0"
                max="1"
                step="0.01"
                value={volume}
                onChange={(e) => {
                  const next = Number(e.target.value)
                  setVolume(next)
                  if (next > 0) setMuted(false)
                }}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(volume * 100)}
                aria-label="Volume de la musique"
              />
            </label>
            <button
              type="button"
              className="bg-music-btn bg-music-info"
              onClick={() => setCreditsOpen(true)}
              aria-label="Voir les crédits de la musique"
              title={`Crédits — ${track.title}`}
            >
              i
            </button>
          </div>
        </div>
      ) : null}
      <button
        type="button"
        className={playing ? 'bg-music-bubble is-playing' : 'bg-music-bubble'}
        onClick={() => setPanelOpen((v) => !v)}
        aria-expanded={panelOpen}
        aria-label={panelOpen ? 'Fermer le lecteur de musique' : 'Ouvrir le lecteur de musique'}
        title="Musique de fond"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            d="M9 18.5a2.5 2.5 0 1 1-2.2-2.48V7.2l10-2.2v9.52A2.5 2.5 0 1 1 14.6 12V8.1L9 9.3v9.2z"
            fill="currentColor"
          />
        </svg>
      </button>
      {creditsOpen ? (
        <div
          className="bg-music-credits-backdrop"
          onClick={() => setCreditsOpen(false)}
        >
          <div
            className="bg-music-credits"
            role="dialog"
            aria-modal="true"
            aria-label="Crédits de la musique"
            onClick={(event) => event.stopPropagation()}
          >
            <button
              type="button"
              className="bg-music-credits-close"
              onClick={() => setCreditsOpen(false)}
              aria-label="Fermer les crédits"
            >
              ✕
            </button>
            <p className="bg-music-credits-title">Merci aux auteurs</p>
            <p className="bg-music-credits-lead">
              La musique de fond vient de pistes libres. Voici les crédits.
            </p>
            <ul>
              {BACKGROUND_TRACKS.map((item) => (
                <li key={item.file}>
                  {'credit' in item && item.credit ? (
                    <>
                      {item.credit}{' '}
                      <a href={item.href} target="_blank" rel="noreferrer">
                        fiche
                      </a>
                    </>
                  ) : (
                    <>
                      <a href={item.href} target="_blank" rel="noreferrer">
                        {item.title}
                      </a>
                      {' — '}
                      {item.artist}
                      {' — '}
                      <a href={item.licenseHref} target="_blank" rel="noreferrer">
                        {item.license}
                      </a>
                    </>
                  )}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : null}
    </div>
  )
}
