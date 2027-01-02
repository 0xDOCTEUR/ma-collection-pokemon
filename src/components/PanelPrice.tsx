/** Prix de référence dans le panneau BubbleSearch : l'extension cherche, le site affiche. */
import { useEffect, useState } from 'react'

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
  left?: string | null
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

export function PanelPrice() {
  const [hasKey, setHasKey] = useState(true)
  const [price, setPrice] = useState<PriceState | null>(null)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    const receive = (e: MessageEvent) => {
      if (e.source !== window.parent || !e.origin.startsWith('chrome-extension://')) return
      if (e.data?.source !== 'bubblesearch') return
      if (e.data.type === 'key') setHasKey(!!e.data.hasKey)
      if (e.data.type === 'price') {
        setPrice(e.data as PriceState)
        setIndex(0)
      }
    }
    window.addEventListener('message', receive)
    toExtension({ ready: true })
    return () => window.removeEventListener('message', receive)
  }, [])

  const cards = price?.status === 'ok' ? (price.cards ?? []) : []
  const card = cards[index]
  const url = card?.cardmarket?.product_url ?? ''

  return (
    <>
      <button type="button" className="panel-price-key" onClick={() => toExtension({ openKey: true })}>
        {hasKey ? 'Clé PokéWallet' : 'Prix de référence : ajouter ma clé PokéWallet'}
      </button>
      {price ? (
        <section className="panel panel-price" aria-live="polite">
          {price.status === 'loading' ? <p>Recherche du prix…</p> : null}
          {price.status === 'nokey' ? <p>Ajoute ta clé PokéWallet pour voir le prix.</p> : null}
          {price.status === 'error' ? <p>{price.message}</p> : null}
          {price.status === 'ok' && !card ? (
            <p>Aucun prix Cardmarket trouvé. Essaie avec le numéro (ex. 114/122).</p>
          ) : null}
          {card ? (
            <>
              {cards.length > 1 ? (
                <select aria-label="Carte affichée" value={index} onChange={(e) => setIndex(Number(e.target.value))}>
                  {cards.map((c, i) => (
                    <option key={i} value={i}>
                      {label(c)}
                    </option>
                  ))}
                </select>
              ) : (
                <b>{label(card)}</b>
              )}
              {(card.cardmarket?.prices ?? [])
                .filter((p) => [p.trend, p.avg1, p.avg7, p.avg30, p.low].some((v) => typeof v === 'number' && v > 0))
                .map((p, i) => (
                  <div key={i}>
                    <small className="panel-price-kicker">Prix Cardmarket</small>
                    <div className="panel-price-head">
                      <strong>{euro(p.trend)}</strong>
                      <span>tendance · {p.variant_type === 'holo' ? 'holo' : 'normale'}</span>
                    </div>
                    <dl>
                      {([['1 jour', p.avg1], ['7 jours', p.avg7], ['30 jours', p.avg30], ['Plus bas', p.low]] as const).map(
                        ([title, value]) => (
                          <div key={title}>
                            <dt>{title}</dt>
                            <dd>{euro(value)}</dd>
                          </div>
                        ),
                      )}
                    </dl>
                    {p.updated_at && !Number.isNaN(Date.parse(p.updated_at)) ? (
                      <small>Mis à jour le {new Date(p.updated_at).toLocaleDateString('fr-FR')}</small>
                    ) : null}
                  </div>
                ))}
              <small>Toutes langues et tous états confondus.</small>
              <a href={/^https:\/\//i.test(url) ? url : 'https://pokewallet.io'} target="_blank" rel="noreferrer">
                Voir la fiche Cardmarket
              </a>
              <small>
                <a href="https://pokewallet.io" target="_blank" rel="noreferrer">
                  Data by PokéWallet
                </a>
                {price.left != null ? ` · ${price.left} recherches restantes aujourd’hui` : ''}
              </small>
            </>
          ) : null}
        </section>
      ) : null}
    </>
  )
}
