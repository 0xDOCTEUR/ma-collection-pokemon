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

/** Lecteur discret : démarre seulement après un clic, volume bas, pistes en boucle. */
export function BackgroundMusic() {
  const audioRef = useRef<HTMLAudioElement | null>(null)
  const indexRef = useRef(0)
  const [index, setIndex] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [muted, setMuted] = useState(false)
  const [volume, setVolume] = useState(() =>
    typeof window === 'undefined' ? DEFAULT_VOLUME : readSavedVolume(),
  )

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
    const next = (indexRef.current + 1) % BACKGROUND_TRACKS.length
    applyTrack(next, true)
  }

  const track = BACKGROUND_TRACKS[index]

  return (
    <div className="bg-music" role="group" aria-label="Musique de fond">
      <audio
        ref={audioRef}
        preload="none"
        onEnded={playNext}
        onPlay={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <div className="bg-music-row">
        <button
          type="button"
          className="bg-music-btn"
          onClick={togglePlay}
          aria-pressed={playing}
          aria-label={playing ? 'Mettre la musique en pause' : 'Lancer la musique'}
          title={playing ? 'Pause' : 'Lecture'}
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
          <span className="bg-music-label">{playing ? 'Pause' : 'Musique'}</span>
        </button>
        <button
          type="button"
          className={muted ? 'bg-music-btn is-muted' : 'bg-music-btn'}
          onClick={() => setMuted((v) => !v)}
          aria-pressed={muted}
          aria-label={muted ? 'Remettre le son' : 'Couper le son'}
          title={muted ? 'Remettre le son' : 'Couper le son'}
        >
          {muted ? (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M4 10v4h3l4 3V7L7 10H4zm12.5 2 2.5 2.5m0-5L16.5 12"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
              <path
                d="M4 10v4h3l4 3V7L7 10H4zm11.2 1.2a3 3 0 0 1 0 3.6M17.5 8a6 6 0 0 1 0 8"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                strokeLinecap="round"
              />
            </svg>
          )}
        </button>
      </div>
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
      <p className="bg-music-now" title={`${track.title} — ${track.artist}`}>
        {track.title}
      </p>
    </div>
  )
}

/** Crédits des pistes, à garder visibles en bas de page. */
export function MusicCredits() {
  return (
    <div className="footer-credits">
      <p className="footer-credits-title">Musique de fond</p>
      <ul>
        {BACKGROUND_TRACKS.map((track) => (
          <li key={track.file}>
            {'credit' in track && track.credit ? (
              <>
                {track.credit}{' '}
                <a href={track.href} target="_blank" rel="noreferrer">
                  fiche
                </a>
              </>
            ) : (
              <>
                <a href={track.href} target="_blank" rel="noreferrer">
                  {track.title}
                </a>
                {' — '}
                {track.artist}
                {' — '}
                <a href={track.licenseHref} target="_blank" rel="noreferrer">
                  {track.license}
                </a>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  )
}
