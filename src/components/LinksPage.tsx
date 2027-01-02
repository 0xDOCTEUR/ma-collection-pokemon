import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  CATEGORIES,
  actionName,
  actionUrl,
  isPrefilled,
  parseLinkQuery,
  visibleActions,
  mergeLinks,
  myLinkUrl,
  isSearchable,
  toTemplate,
  SAMPLE_WORD,
  parseBookmarks,
  readMyLinks,
  safeUrl,
  saveMyLinks,
  type CategoryId,
  type LinkAction,
  type MyLink,
} from '../utils/links'
import { englishCardName } from '../utils/generations'
import { PanelPrice } from './PanelPrice'
import './LinksPage.css'

const LINKS_VERSION = '4.0'

const CATEGORY_KEY = 'bubbledex-links-cat'
type TabId = CategoryId | 'mine'

function readTab(): TabId {
  try {
    const v = localStorage.getItem(CATEGORY_KEY)
    return v === 'mine' || CATEGORIES.some((c) => c.id === v) ? (v as TabId) : 'prix'
  } catch {
    return 'prix'
  }
}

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
  const [tab, setTab] = useState<TabId>(() => readTab())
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
    const reload = () => setMine(readMyLinks())
    window.addEventListener('storage', reload)
    return () => window.removeEventListener('storage', reload)
  }, [])

  const update = (next: MyLink[]) => {
    setMine(next)
    saveMyLinks(next)
  }

  const parsed = useMemo(() => parseLinkQuery(query), [query])
  const filtering = parsed.needs.length > 0 || !!parsed.cert

  const chooseTab = (next: TabId) => {
    setTab(next)
    setBlocked(false)
    // Changer d'onglet retire les mots de besoin, la carte reste saisie.
    if (filtering) setQuery(parsed.card)
    try {
      localStorage.setItem(CATEGORY_KEY, next)
    } catch {
      /* stockage bloqué */
    }
  }

  const actions = tab === 'mine' && !filtering ? [] : visibleActions(parsed, tab === 'mine' ? 'prix' : tab)
  // Liens personnels : leur onglet, ou ceux dont le nom ou la rubrique contient un mot tapé.
  const shownMine = parsed.needs.length
    ? mine.filter((l) => parsed.needs.some((n) => `${l.name} ${l.group}`.toLowerCase().includes(n.word.toLowerCase())))
    : tab === 'mine' && !parsed.cert
      ? mine
      : []

  // Les sites sans recherche directe : la carte est copiée, il reste à la coller.
  // Le prix s'affiche dans le panneau à partir de l'extension 0.12.
  const canPrice = !!panel && panel.localeCompare('0.12.0', undefined, { numeric: true }) >= 0
  // À partir de la 0.15, l'extension n'affiche plus rien : le bloc du prix vient d'ici.
  const drawsPrice = !!panel && panel.localeCompare('0.15.0', undefined, { numeric: true }) >= 0
  const askPrice = () => {
    if (canPrice && parsed.card) window.parent.postMessage({ source: 'bubbledex-panel', price: priceQuery(parsed.card) }, '*')
  }

  const [copied, setCopied] = useState('')
  const copy = () => {
    const text = parsed.card
    if (!text) return
    navigator.clipboard?.writeText(text).then(
      () => setCopied(text),
      () => setCopied(''),
    )
  }
  const actionLink = (a: LinkAction) => (
    <a key={actionName(a)} href={actionUrl(a, parsed)} target="_blank" rel="noreferrer" onClick={a.search ? undefined : copy}>
      <SiteIcon name={a.site} url={a.noIcon ? undefined : a.home} />
      <b>{actionName(a)}</b>
      {isPrefilled(a, parsed) ? <em>recherche</em> : null}
    </a>
  )

  // « Rechercher » ouvre les recherches principales de ce qui est affiché.
  const prefilled = actions.filter((a) => isPrefilled(a, parsed))
  const main = prefilled.filter((a) => a.main)
  const targets = [
    ...(main.length ? main : prefilled).map((a) => ({ name: actionName(a), url: actionUrl(a, parsed) })),
    ...shownMine.filter((l) => parsed.card && isSearchable(l)).map((l) => ({ name: l.name, url: myLinkUrl(l, parsed.card) })),
  ]

  const search = (event: FormEvent) => {
    event.preventDefault()
    if (!targets.length && !parsed.card) return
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
          <span className="links-version">
            Liens v{LINKS_VERSION}
            {panel ? ` · ext. ${panel}` : ''}
          </span>
        </div>
        <p className="links-eyebrow">Liens</p>
      <h2>{panel === undefined ? 'Que cherches-tu ?' : 'BubbleSearch'}</h2>
      <p className="links-intro">Tape une carte, un besoin (vendu, pop, certif, jp…) ou les deux.</p>
      <form className="links-searchbar" onSubmit={search}>
        <input
          className="links-search"
          type="search"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value)
            setBlocked(false)
          }}
          placeholder="Ex. : Léviator EX 114/122 vendu"
          aria-label="Carte ou besoin"
          autoFocus={panel !== undefined || window.matchMedia('(min-width: 800px)').matches}
        />
        <button type="submit" disabled={!targets.length}>
          Rechercher
        </button>
        {canPrice ? (
          <button type="button" className="links-price" disabled={!parsed.card} onClick={askPrice}>
            Prix
          </button>
        ) : null}
      </form>
      <div className="links-tabs" role="group" aria-label="Catégorie">
        {[...CATEGORIES, { id: 'mine' as const, title: 'Mes liens' }].map((c) => {
          const on = !filtering && c.id === tab
          return (
            <button key={c.id} type="button" className={on ? 'is-on' : undefined} aria-pressed={on} onClick={() => chooseTab(c.id)}>
              {c.title}
            </button>
          )
        })}
      </div>
      {targets.length ? <small className="links-targets">« Rechercher » ouvre : {targets.map((t) => t.name).join(', ')}</small> : null}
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
      {copied ? (
        <p className="links-intro" role="status">
          « {copied} » copiée : Ctrl+V sur les sites sans recherche directe.
        </p>
      ) : null}

      {actions.length ? (
        <div className="links-list">{actions.map(actionLink)}</div>
      ) : null}
      {shownMine.length ? (
        <div className="links-list">
          {shownMine.map((l) => (
            <div key={l.url} className="links-row">
              <a href={myLinkUrl(l, parsed.card)} target="_blank" rel="noreferrer">
                <SiteIcon name={l.name} />
                <b>{l.name}</b>
                {parsed.card && isSearchable(l) ? <em>recherche</em> : null}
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
      ) : null}
      {!actions.length && !shownMine.length && tab !== 'mine' ? <p className="links-intro">Aucun lien pour ce besoin.</p> : null}

      {tab === 'mine' && !filtering ? (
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
      ) : null}
    </section>
  )
}
