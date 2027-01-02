/** Panneau latéral BubbleSearch : une recherche, deux onglets, sans défilement. */
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import {
  LINK_ACTIONS,
  actionName,
  actionUrl,
  isSearchable,
  myLinkUrl,
  parseLinkQuery,
  priceQuery,
  readMyLinks,
  splitCard,
  visibleActions,
} from '../utils/links'
import { SiteIcon } from './SiteIcon'
import './PanelApp.css'
import '../design-system.css'

interface PriceRow {
  variant_type?: string
  trend?: number
  avg1?: number
  avg7?: number
  avg30?: number
  low?: number
  updated_at?: string
}
interface WalletCard {
  card_info?: { name?: string; card_number?: string; set_name?: string }
  cardmarket?: { product_url?: string; prices?: PriceRow[] }
}
interface PriceState {
  status: 'nokey' | 'loading' | 'ok' | 'error'
  message?: string
  cards?: WalletCard[]
}

const euro = (v?: number) =>
  typeof v === 'number' && v > 0 ? v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' }) : '—'

const label = (card: WalletCard) => {
  const number = String(card.card_info?.card_number || '')
  let name = String(card.card_info?.name || '')
  if (number) name = name.replace(` - ${number}`, '').trim()
  return [name, number, card.card_info?.set_name].filter(Boolean).join(' · ')
}

const toExtension = (data: object) => window.parent.postMessage({ source: 'bubbledex-panel', ...data }, '*')

const SHORTCUTS = [
  ['eBay', 'eBay — Ventes réussies'],
  ['Cardmarket', 'Cardmarket — Cote et annonces'],
  ['Vinted', 'Vinted — Annonces'],
  ['LBC', 'Leboncoin — Annonces'],
].map(([short, name]) => ({ short, action: LINK_ACTIONS.find((a) => actionName(a) === name)! }))

export function PanelApp({ version }: { version: string }) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'prix' | 'liens'>('prix')
  const [hasKey, setHasKey] = useState(true)
  const [price, setPrice] = useState<PriceState | null>(null)
  const [index, setIndex] = useState(0)
  const [variant, setVariant] = useState(0)
  const [mine] = useState(() => readMyLinks())
  const parsed = useMemo(() => parseLinkQuery(query), [query])
  // « Comparer les annonces » demande l'extension 0.16.
  const canCompare = version.localeCompare('0.16.0', undefined, { numeric: true }) >= 0

  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.source !== window.parent || !e.origin.startsWith('chrome-extension://')) return
      if (e.data?.source !== 'bubblesearch') return
      if (e.data.type === 'key') setHasKey(!!e.data.hasKey)
      // Dernière recherche gardée par l'extension (réouverture, ou recherche faite dans le comparateur).
      if (e.data.type === 'restore') {
        setQuery(String(e.data.query || ''))
        setPrice((e.data.price as PriceState) || null)
        setIndex(0)
        setVariant(0)
        setTab('prix')
      }
      if (e.data.type === 'price') {
        setPrice(e.data as PriceState)
        setIndex(0)
        setVariant(0)
      }
    }
    window.addEventListener('message', receive)
    toExtension({ ready: true })
    return () => window.removeEventListener('message', receive)
  }, [])

  const submit = (event: FormEvent) => {
    event.preventDefault()
    // Un besoin seul (« certif », « pop ») : ce sont les liens qu'on cherche.
    if (!parsed.card) return setTab('liens')
    setTab('prix')
    setPrice({ status: 'loading' })
    const { name, number } = splitCard(parsed.card)
    toExtension({ price: priceQuery(parsed.card), search: { query, name, number } })
  }

  const compare = () => {
    const { name, number, lang } = splitCard(parsed.card)
    toExtension({ compare: { name, number, lang, cmName: priceQuery(name) } })
  }

  const cards = price?.status === 'ok' ? (price.cards ?? []) : []
  const card = cards[index]
  const rows = (card?.cardmarket?.prices ?? []).filter((p) =>
    [p.trend, p.avg1, p.avg7, p.avg30, p.low].some((v) => typeof v === 'number' && v > 0),
  )
  const row = rows[variant] ?? rows[0]
  const url = card?.cardmarket?.product_url ?? ''

  // Sans les classeurs (accessoires) : la grille du panneau reste régulière.
  const actions = (parsed.needs.length || parsed.cert ? visibleActions(parsed, 'prix') : LINK_ACTIONS).filter(
    (a) => a.short !== 'Classeurs',
  )
  const shownMine = mine
    .filter((l) =>
      parsed.needs.length
        ? parsed.needs.some((n) => `${l.name} ${l.group}`.toLowerCase().includes(n.word.toLowerCase()))
        : !parsed.cert,
    )
    .slice(0, 6)

  return (
    <main className="panelapp">
      <form className="pa-search" onSubmit={submit}>
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Léviator EX 114/122"
          aria-label="Carte ou besoin"
          autoFocus
        />
        <button type="submit">Rechercher</button>
      </form>
      <div className="pa-tabs" role="tablist">
        {(['prix', 'liens'] as const).map((t) => (
          <button key={t} type="button" role="tab" aria-selected={tab === t} onClick={() => setTab(t)}>
            {t === 'prix' ? 'Prix' : 'Liens'}
          </button>
        ))}
        <small>v{version}</small>
      </div>

      {tab === 'prix' ? (
        <div className="pa-body">
          <section className="pa-card" aria-live="polite">
            {!price ? <p className="pa-empty">Prix Cardmarket</p> : null}
            {price?.status === 'loading' ? <p className="pa-empty">Recherche du prix…</p> : null}
            {price?.status === 'nokey' ? <p className="pa-empty">Clé PokéWallet manquante.</p> : null}
            {price?.status === 'error' ? <p className="pa-empty">{price.message}</p> : null}
            {price?.status === 'ok' && !row ? <p className="pa-empty">Aucun prix trouvé. Ajoute le numéro.</p> : null}
            {card && row ? (
              <>
                {cards.length > 1 ? (
                  <select
                    aria-label="Carte affichée"
                    value={index}
                    onChange={(e) => {
                      setIndex(Number(e.target.value))
                      setVariant(0)
                    }}
                  >
                    {cards.map((c, i) => (
                      <option key={i} value={i}>
                        {label(c)}
                      </option>
                    ))}
                  </select>
                ) : (
                  <b>{label(card)}</b>
                )}
                <div className="pa-head">
                  <strong>{euro(row.trend)}</strong>
                  {rows.map((p, i) => (
                    <button key={i} type="button" aria-pressed={p === row} onClick={() => setVariant(i)}>
                      {p.variant_type === 'holo' ? 'Holo' : 'Normale'}
                    </button>
                  ))}
                </div>
                <dl>
                  {([['1 j', row.avg1], ['7 j', row.avg7], ['30 j', row.avg30], ['Bas', row.low]] as const).map(
                    ([title, value]) => (
                      <div key={title}>
                        <dt>{title}</dt>
                        <dd>{euro(value)}</dd>
                      </div>
                    ),
                  )}
                </dl>
                <p className="pa-foot">
                  <a href={/^https:\/\//i.test(url) ? url : 'https://pokewallet.io'} target="_blank" rel="noreferrer">
                    Fiche Cardmarket
                  </a>
                  <a href="https://pokewallet.io" target="_blank" rel="noreferrer">
                    Data by PokéWallet
                  </a>
                </p>
              </>
            ) : null}
          </section>
          <button type="button" className="pa-compare" disabled={!parsed.card || !canCompare} onClick={compare}>
            {canCompare ? 'Comparer les annonces' : 'Comparer : mets l’extension à jour'}
          </button>
          <div className="pa-shortcuts">
            {SHORTCUTS.map(({ short, action }) => (
              <a key={short} href={actionUrl(action, parsed)} target="_blank" rel="noreferrer">
                <SiteIcon name={action.site} url={action.home} />
                {short}
              </a>
            ))}
          </div>
          <button type="button" className="pa-key" onClick={() => toExtension({ openKey: true })}>
            {hasKey ? 'Clé PokéWallet' : 'Ajouter ma clé PokéWallet'}
          </button>
        </div>
      ) : (
        <div className="pa-body">
          <div className="pa-chips">
            {actions.map((a) => (
              <a key={actionName(a)} href={actionUrl(a, parsed)} title={actionName(a)} target="_blank" rel="noreferrer">
                <SiteIcon name={a.site} url={a.noIcon ? undefined : a.home} />
                <span>{a.short}</span>
              </a>
            ))}
            {shownMine.map((l) => (
              <a
                key={l.url}
                href={isSearchable(l) ? myLinkUrl(l, parsed.card) : l.url}
                title={l.name}
                target="_blank"
                rel="noreferrer"
              >
                <SiteIcon name={l.name} />
                <span>{l.name}</span>
              </a>
            ))}
          </div>
        </div>
      )}
    </main>
  )
}
