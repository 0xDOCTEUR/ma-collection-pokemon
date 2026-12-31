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

  // Ouvert par le bouton « Spotify » du menu.
  useEffect(() => {
    const toggle = () => {
      setLoaded(true)
      setOpen((v) => !v)
    }
    window.addEventListener('bubbledex:music', toggle)
    return () => window.removeEventListener('bubbledex:music', toggle)
  }, [])

  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    const onPointer = (e: MouseEvent) => {
      const t = e.target as HTMLElement
      if (t.closest?.('[data-music-toggle]')) return
      if (!rootRef.current?.contains(t)) setOpen(false)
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
      {open ? (
        <button type="button" className="bg-spotify-close" onClick={() => setOpen(false)} aria-label="Fermer le lecteur">
          ✕
        </button>
      ) : null}
    </div>
  )
}
