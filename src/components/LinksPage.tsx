import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  LINK_GROUPS,
  linkKey,
  linkUrl,
  isSearchable,
  myLinkUrl,
  toTemplate,
  SAMPLE_WORD,
  mergeLinks,
  DEFAULT_PICKS,
  parseBookmarks,
  readMyLinks,
  readPicked,
  safeUrl,
  saveMyLinks,
  savePicked,
  type MyLink,
  type SiteLink,
} from '../utils/links'
import { englishCardName } from '../utils/generations'
import { PanelPrice } from './PanelPrice'
import './LinksPage.css'

const LINKS_VERSION = '3.1'

/** Nom traduit en anglais (PokéWallet cherche en anglais), numéros laissés tels quels. */
function priceQuery(query: string) {
  const words = query.trim().split(/\s+/)
  const numbers = words.filter((w) => /\d/.test(w))
  const name = words.filter((w) => !/\d/.test(w)).join(' ')
  return [name ? englishCardName(name) : '', ...numbers].filter(Boolean).join(' ')
}

/** Icône du site ; l'initiale reste visible si elle ne charge pas. Pour tes liens perso, aucune demande externe. */
function SiteIcon({ name, url }: { name: string; url?: string }) {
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

/** `panel` : version de l'extension quand la page est dans son panneau latéral. */
export function LinksPage({ panel }: { panel?: string } = {}) {
  const [query, setQuery] = useState('')
  const [mine, setMine] = useState<MyLink[]>(() => readMyLinks())
  const [picked, setPicked] = useState<string[]>(() => readPicked())
  const [choosing, setChoosing] = useState(false)
  const [need, setNeed] = useState('')
  const [blocked, setBlocked] = useState(false)
  const [name, setName] = useState('')
  const [url, setUrl] = useState('')
  const [group, setGroup] = useState('')
  const [message, setMessage] = useState('')
  const [imported, setImported] = useState<MyLink[] | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const groups = useMemo(() => [...new Set(mine.map((l) => l.group))], [mine])
  const folders = useMemo(() => [...new Set((imported ?? []).map((l) => l.group))], [imported])

  // Le panneau et le site partagent les mêmes réglages : on suit les changements de l'autre.
  useEffect(() => {
    const reload = () => {
      setMine(readMyLinks())
      setPicked(readPicked())
    }
    window.addEventListener('storage', reload)
    return () => window.removeEventListener('storage', reload)
  }, [])

  const update = (next: MyLink[]) => {
    setMine(next)
    saveMyLinks(next)
  }

  const toggle = (key: string) => {
    const next = picked.includes(key) ? picked.filter((k) => k !== key) : [...picked, key]
    setPicked(next)
    savePicked(next)
  }

  const all = LINK_GROUPS.map((g) => ({
    ...g,
    links: g.links.filter((l) => picked.includes(linkKey(g, l))),
    more: g.links.filter((l) => !picked.includes(linkKey(g, l))),
  }))
  const shown = all.filter((g) => g.links.length > 0)

  // Les sites sans recherche directe : la carte est copiée, il reste à la coller.
  // Le prix s'affiche dans le panneau à partir de l'extension 0.12.
  const canPrice = !!panel && panel.localeCompare('0.12.0', undefined, { numeric: true }) >= 0
  // À partir de la 0.15, l'extension n'affiche plus rien : le bloc du prix vient d'ici.
  const drawsPrice = !!panel && panel.localeCompare('0.15.0', undefined, { numeric: true }) >= 0
  const askPrice = () => {
    if (canPrice && query.trim()) window.parent.postMessage({ source: 'bubbledex-panel', price: priceQuery(query) }, '*')
  }

  const [copied, setCopied] = useState('')
  const copy = () => {
    const text = query.trim()
    if (!text) return
    navigator.clipboard?.writeText(text).then(
      () => setCopied(text),
      () => setCopied(''),
    )
  }
  const siteLink = (link: SiteLink) => (
    <a key={link.name} href={linkUrl(link, query)} target="_blank" rel="noreferrer" onClick={link.search ? undefined : copy}>
      <SiteIcon name={link.name} url={link.home} />
      <span>
        <b>{link.name}</b>
        <small>{link.hint}</small>
        {link.access ? (
          <small className={/^(consultation )?libre|^gratuit|^sans compte|gratuits/i.test(link.access) ? 'links-access is-free' : 'links-access'}>
            {link.access}
          </small>
        ) : null}
      </span>
      {query.trim() && link.search ? <em>recherche</em> : null}
    </a>
  )

  // Liens qui savent chercher, rangés par besoin.
  const searchable = [
    ...shown.flatMap((g) =>
      g.links.filter((l) => l.search).map((l) => ({ need: g.title, name: l.name, url: linkUrl(l, query) })),
    ),
    ...mine.filter(isSearchable).map((l) => ({ need: l.group, name: l.name, url: myLinkUrl(l, query) })),
  ]
  const needs = [...new Set(searchable.map((l) => l.need))]
  const current = needs.includes(need) ? need : needs[0]
  const targets = searchable.filter((l) => l.need === current)

  const search = (event: FormEvent) => {
    event.preventDefault()
    if (!query.trim()) return
    copy()
    askPrice()
    // Dans le panneau, c'est l'extension qui ouvre les onglets : Chrome ne les bloque pas.
    if (panel !== undefined && window.parent !== window) {
      window.parent.postMessage({ source: 'bubbledex-panel', urls: targets.map((t) => t.url) }, '*')
      return
    }
    let refused = false
    for (const target of targets) {
      const opened = window.open(target.url, '_blank')
      if (opened) opened.opener = null
      else refused = true
    }
    setBlocked(refused)
  }

  const add = (event: FormEvent) => {
    event.preventDefault()
    const clean = safeUrl(url)
    if (!clean) {
      setMessage('Adresse non valide.')
      return
    }
    update(
      mergeLinks(mine, [
        { name: name.trim() || new URL(clean).hostname.replace(/^www\./, ''), url: toTemplate(clean), group: group.trim() || 'Mes liens' },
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
    <section className={panel === undefined ? 'links-page' : 'links-page links-panel'}>
      <header className="links-head panel">
        <div className="links-tools">
          <button type="button" className="links-choose" aria-expanded={choosing} onClick={() => setChoosing(!choosing)}>
            {choosing ? 'Terminé' : 'Choisir mes sites principaux'}
          </button>
          <span className="links-version">
        Liens v{LINKS_VERSION}
        {panel ? ` · ext. ${panel}` : ''}
      </span>
        </div>
        <p className="links-eyebrow">Liens</p>
      <h2>{panel === undefined ? 'Que cherches-tu ?' : 'BubbleSearch'}</h2>
      <p className="links-intro">Tape une carte, choisis ton besoin : les résultats s’ouvrent sur tes sites.</p>
      <form className="links-searchbar" onSubmit={search}>
        <input
          className="links-search"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setBlocked(false)
          }}
          placeholder="Ex. : Léviator EX 114/122"
          aria-label="Carte recherchée"
          autoFocus={panel !== undefined || window.matchMedia('(min-width: 800px)').matches}
        />
        <button type="submit" disabled={!query.trim() || !targets.length}>
          Rechercher
        </button>
        {canPrice ? (
          <button type="button" className="links-price" disabled={!query.trim()} onClick={askPrice}>
            Prix
          </button>
        ) : null}
      </form>
      {needs.length ? (
        <div className="links-needs">
          <div className="bubbles-seg" role="group" aria-label="Besoin">
          {needs.map((n) => (
            <button key={n} type="button" className={n === current ? 'is-on' : undefined} aria-pressed={n === current} onClick={() => setNeed(n)}>
              {n}
            </button>
          ))}
          </div>
          <small>S’ouvre sur : {targets.map((t) => t.name).join(', ')}</small>
        </div>
      ) : (
        <p className="links-intro">Pour chercher, coche au moins un site principal (Cardmarket, eBay, Vinted…).</p>
      )}
      {blocked ? (
        <div className="links-needs" role="status">
          <small>Ton navigateur a bloqué des onglets. Autorise les pop-ups pour BubbleDex, ou ouvre-les ici :</small>
          {targets.map((t) => (
            <a key={t.name} href={t.url} target="_blank" rel="noreferrer">
              {t.name}
            </a>
          ))}
        </div>
      ) : null}
      </header>
      {drawsPrice ? <PanelPrice /> : null}
      {choosing ? (
        <>
        <button
          type="button"
          className="links-choose"
          onClick={() => {
            setPicked(DEFAULT_PICKS)
            savePicked(DEFAULT_PICKS)
          }}
        >
          Revenir à la sélection conseillée
        </button>
        <div className="links-grid">
          {LINK_GROUPS.map((g) => (
            <fieldset key={g.id} className="links-card panel">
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
        </>
      ) : null}
      {copied ? (
        <p className="links-intro" role="status">
          « {copied} » copiée : Ctrl+V sur les sites sans recherche directe.
        </p>
      ) : null}

      <div className="links-grid">
        {all.map((g) => (
          <div key={g.id} className="links-card panel">
            <h3>{g.title}</h3>
            {g.links.map(siteLink)}
            {g.more.length ? (
              <details>
                <summary>Autres sites ({g.more.length})</summary>
                {g.more.map(siteLink)}
              </details>
            ) : null}
          </div>
        ))}
        {groups.map((g) => (
          <div key={`mine-${g}`} className="links-card links-mine panel">
            <h3>{g}</h3>
            {mine
              .filter((l) => l.group === g)
              .map((l) => (
                <div key={l.url} className="links-row">
                  <a href={myLinkUrl(l, query)} target="_blank" rel="noreferrer">
                    <SiteIcon name={l.name} />
                    <span>
                      <b>{l.name}</b>
                      <small>{new URL(l.url).hostname.replace(/^www\./, '')}</small>
                    </span>
                    {query.trim() && isSearchable(l) ? <em>recherche</em> : null}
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

      <div className="links-card links-add panel">
        <h3>Ajouter mes liens</h3>
        <p>
          Pour qu’un de tes sites réponde à la recherche : cherche « {SAMPLE_WORD} » dessus, puis colle ici l’adresse de la
          page de résultats.
        </p>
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
