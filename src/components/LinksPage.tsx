import { useMemo, useRef, useState, type FormEvent } from 'react'
import {
  LINK_GROUPS,
  linkKey,
  linkUrl,
  mergeLinks,
  parseBookmarks,
  readMyLinks,
  readPicked,
  safeUrl,
  saveMyLinks,
  savePicked,
  type MyLink,
} from '../utils/links'
import './LinksPage.css'

const LINKS_VERSION = '1.1'

export function LinksPage() {
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState<MyLink[]>(() => readMyLinks())
  const [picked, setPicked] = useState<string[]>(() => readPicked())
  const [choosing, setChoosing] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [group, setGroup] = useState('')
  const [message, setMessage] = useState('')
  const [imported, setImported] = useState<MyLink[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const groups = useMemo(() => [...new Set(mine.map((l) => l.group))], [mine])
  const folders = useMemo(() => [...new Set((imported ?? []).map((l) => l.group))], [imported])

  const update = (next: MyLink[]) => {
    setMine(next)
    saveMyLinks(next)
  }

  const toggle = (key: string) => {
    const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]
    setPicked(next)
    savePicked(next)
  }

  const shown = LINK_GROUPS.map((g) => ({
    ...g,
    links: g.links.filter((l) => picked.includes(linkKey(g, l))),
  })).filter((g) => g.links.length > 0)

  const add = (event: FormEvent) => {
    event.preventDefault()
    const clean = safeUrl(url)
    if (!clean) {
      setMessage('Adresse non valide.')
      return
    }
    update(
      mergeLinks(mine, [
        { name: name.trim() || new URL(clean).hostname.replace(/^www\./, ''), url: clean, group: group.trim() || 'Mes liens' },
      ]),
    )
    setName('')
    setUrl('')
    setMessage('')
  }

  const readFile = async (file: File | undefined) => {
    if (!file) return
    const found = parseBookmarks(await file.text())
    setImported(found.length ? found : null)
    setMessage(found.length ? '' : 'Aucun lien trouvé dans ce fichier.')
    if (fileRef.current) fileRef.current.value = ''
  }

  const importLinks = (folder: string | null) => {
    const chosen = (imported ?? []).filter((l) => folder === null || l.group === folder)
    const next = mergeLinks(mine, chosen)
    setMessage(`${next.length - mine.length} lien(s) ajouté(s).`)
    update(next)
    setImported(null)
  }

  return (
    <section className="links-page">
      <span className="links-version">Liens v{LINKS_VERSION}</span>
      <h2>Liens</h2>
      <p className="links-intro">
        Tape une carte : les liens marqués « recherche » s’ouvrent directement dessus.
      </p>
      <input
        className="links-search"
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Ex. : Léviator EX 114/122"
        aria-label="Carte recherchée"
      />

      <button type="button" className="links-choose" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
        {choosing ? 'Terminé' : 'Choisir parmi les sites proposés'}
      </button>
      {choosing ? (
        <div className="links-grid">
          {LINK_GROUPS.map((g) => (
            <fieldset key={g.id} className="links-card">
              <legend>{g.title}</legend>
              {g.links.map((link) => (
                <label key={link.name}>
                  <input type="checkbox" checked={picked.includes(linkKey(g, link))} onChange={() => toggle(linkKey(g, link))} />
                  <span>
                    <b>{link.name}</b>
                    <small>{link.hint}</small>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </div>
      ) : null}
      {!choosing && !shown.length && !mine.length ? (
        <p className="links-intro">Aucun lien pour l’instant : ajoute les tiens plus bas, ou coche des sites proposés.</p>
      ) : null}

      <div className="links-grid">
        {shown.map((g) => (
          <div key={g.id} className="links-card">
            <h3>{g.title}</h3>
            {g.links.map((link) => (
              <a key={link.name} href={linkUrl(link, query)} target="_blank" rel="noreferrer">
                <span>
                  <b>{link.name}</b>
                  <small>{link.hint}</small>
                </span>
                {query.trim() && link.search ? <em>recherche</em> : null}
              </a>
            ))}
          </div>
        ))}
        {groups.map((g) => (
          <div key={`mine-${g}`} className="links-card links-mine">
            <h3>{g}</h3>
            {mine
              .filter((l) => l.group === g)
              .map((l) => (
                <div key={l.url} className="links-row">
                  <a href={l.url} target="_blank" rel="noreferrer">
                    <span>
                      <b>{l.name}</b>
                      <small>{new URL(l.url).hostname.replace(/^www\./, '')}</small>
                    </span>
                  </a>
                  <button
                    type="button"
                    title={`Retirer ${l.name}`}
                    aria-label={`Retirer ${l.name}`}
                    onClick={() => update(mine.filter((x) => x.url !== l.url))}
                  >
                    <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" aria-hidden="true">
                      <path d="M6 6l12 12M18 6 6 18" />
                    </svg>
                  </button>
                </div>
              ))}
          </div>
        ))}
      </div>

      <div className="links-card links-add">
        <h3>Ajouter mes liens</h3>
        <form onSubmit={add}>
          <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Adresse du site" aria-label="Adresse du site" />
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom (facultatif)" aria-label="Nom" />
          <input value={group} onChange={(e) => setGroup(e.target.value)} placeholder="Rubrique" aria-label="Rubrique" list="links-groups" />
          <datalist id="links-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
          <button type="submit">Ajouter</button>
        </form>
        <p>
          Pour tout reprendre d’un coup : dans Chrome, ouvre le gestionnaire de favoris (Ctrl+Maj+O),
          menu à trois points, « Exporter les favoris », puis choisis ce fichier ici.
        </p>
        <button type="button" onClick={() => fileRef.current?.click()}>
          Importer mes favoris
        </button>
        <input ref={fileRef} type="file" accept=".html,text/html" hidden onChange={(e) => void readFile(e.target.files?.[0])} />
        {imported ? (
          <div className="links-folders">
            <span>Quel dossier ?</span>
            {folders.map((f) => (
              <button key={f} type="button" onClick={() => importLinks(f)}>
                {f} ({imported.filter((l) => l.group === f).length})
              </button>
            ))}
            <button type="button" onClick={() => importLinks(null)}>
              Tout ({imported.length})
            </button>
            <button type="button" onClick={() => setImported(null)}>
              Annuler
            </button>
          </div>
        ) : null}
        {message ? <p role="status">{message}</p> : null}
      </div>
    </section>
  )
}
