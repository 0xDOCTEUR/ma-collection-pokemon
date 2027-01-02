import { useState } from 'react'

/** Icône du site ; l'initiale reste visible si elle ne charge pas. Pour tes liens perso, aucune demande externe. */
export function SiteIcon({ name, url }: { name: string; url?: string }) {
  const [failed, setFailed] = useState(false)
  return (
    <i className="links-icon" aria-hidden="true">
      {name.charAt(0).toUpperCase()}
      {url && !failed ? (
        <img
          src={`https://www.google.com/s2/favicons?domain=${new URL(url).hostname}&sz=64`}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setFailed(true)}
        />
      ) : null}
    </i>
  )
}
