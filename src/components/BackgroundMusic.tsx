import { useEffect, useRef, useState } from 'react'

/** Playlist « Pokémon & Chill lofi beats » (GameChops) sur Spotify. */
const PLAYLIST_ID = '2Ryg9Mq25idinvrNCw4cK0'
const EMBED_URL = `https://open.spotify.com/embed/playlist/${PLAYLIST_ID}?utm_source=generator&theme=0`

/**
 * Musique : lecteur Spotify intégré, dans une bulle flottante.
 * Connecté à Spotify (Premium) dans le navigateur : titres en entier ; sinon extraits de 30 s.
 * Le lecteur reste chargé quand on ferme le volet : la musique continue.
 */
export function BackgroundMusic() {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [open, setOpen] = useState(false)
  const [loaded, setLoaded] = useState(false)

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('mousedown', onPointer)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('mousedown', onPointer)
    }
  }, [open])

  return (
    <div className="bg-music" ref={rootRef} role="group" aria-label="Musique">
      {loaded ? (
        <div className={open ? 'bg-music-panel bg-spotify is-open' : 'bg-music-panel bg-spotify'} role="dialog" aria-label="Lecteur Spotify" aria-hidden={!open}>
          <iframe
            title="Playlist Pokémon lofi sur Spotify"
            src={EMBED_URL}
            width="100%"
            height="352"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
          <p className="bg-spotify-note">
            Connecté à Spotify dans ce navigateur : titres en entier. Sinon, extraits de 30 secondes.
          </p>
        </div>
      ) : null}
      <button
        type="button"
        className={loaded ? 'bg-music-bubble is-playing' : 'bg-music-bubble'}
        onClick={() => {
          setLoaded(true)
          setOpen((v) => !v)
        }}
        aria-expanded={open}
        aria-label={open ? 'Fermer le lecteur de musique' : 'Ouvrir le lecteur de musique'}
        title="Musique (Spotify)"
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path d="M9 18.5a2.5 2.5 0 1 1-2.2-2.48V7.2l10-2.2v9.52A2.5 2.5 0 1 1 14.6 12V8.1L9 9.3v9.2z" fill="currentColor" />
        </svg>
      </button>
    </div>
  )
}
