import { useEffect, useState } from 'react'

/**
 * Prix des annonces françaises (Vinted, Leboncoin, eBay), récupérés par l'extension
 * « BubbleDex – Comparateur » installée dans Chrome sur l'ordinateur. Affichés à côté des
 * cotes des API, sans les remplacer. Gardés sur cet appareil.
 */

interface Group {
  key: string
  count: number
  min: number | null
  mean: number | null
  median: number | null
  soldCount: number
  soldMean: number | null
}
interface Result {
  at: number
  name: string
  number: string
  groups: Group[]
  bySite: Record<string, number>
  notes?: string[]
  version?: string
}

const STORE = 'bubbledex-listing-prices'

function loadAll(): Record<string, Result> {
  try {
    return JSON.parse(localStorage.getItem(STORE) || '{}') as Record<string, Result>
  } catch {
    return {}
  }
}

function extensionVersion(): string | null {
  return document.documentElement.dataset.bubbledexExt || null
}

const euro = (n: number | null) =>
  n == null ? '—' : `${(Math.round(n * 100) / 100).toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`

function ago(ts: number) {
  const d = Math.round((Date.now() - ts) / 86400000)
  if (d < 1) return "aujourd'hui"
  if (d < 2) return 'hier'
  if (d < 31) return `il y a ${d} jours`
  return `il y a ${Math.round(d / 30)} mois`
}

export function ListingPrices({ cardKey, name, number }: { cardKey: string; name: string; number: string }) {
  const [result, setResult] = useState<Result | null>(() => loadAll()[cardKey] ?? null)
  const [ext, setExt] = useState<string | null>(() => extensionVersion())
  const [waiting, setWaiting] = useState(false)

  useEffect(() => {
    setResult(loadAll()[cardKey] ?? null)
  }, [cardKey])

  // L'extension se signale au chargement de la page ; on revérifie un peu après au cas où.
  useEffect(() => {
    if (ext) return
    const t = window.setTimeout(() => setExt(extensionVersion()), 800)
    return () => window.clearTimeout(t)
  }, [ext])

  useEffect(() => {
    const onMsg = (e: MessageEvent) => {
      const d = e.data as { source?: string; type?: string; reqId?: string; result?: Result }
      if (e.source !== window || d?.source !== 'bubbledex-ext' || d.type !== 'result' || d.reqId !== cardKey || !d.result) return
      const all = loadAll()
      all[cardKey] = d.result
      try {
        localStorage.setItem(STORE, JSON.stringify(all))
      } catch {
        /* stockage plein : on affiche quand même */
      }
      setResult(d.result)
      setWaiting(false)
    }
    window.addEventListener('message', onMsg)
    return () => window.removeEventListener('message', onMsg)
  }, [cardKey])

  if (!ext && !result) return null

  const launch = () => {
    setWaiting(true)
    // Sans réponse au bout de 3 minutes (site bloqué, onglet fermé…), on rend la main.
    window.setTimeout(() => setWaiting(false), 180000)
    window.postMessage({ source: 'bubbledex-site', type: 'search', name, number, reqId: cardKey }, '*')
  }

  // Clic sur une ligne : le comparateur s'ouvre sur les annonces de cet état / grade
  // (il réutilise la dernière recherche s'il l'a faite il y a moins de 2 h).
  const openGroup = (group: string) => {
    window.postMessage({ source: 'bubbledex-site', type: 'open', name, number, group }, '*')
  }

  const groups = (result?.groups ?? []).filter((g) => g.count > 0 || g.soldCount > 0)
  return (
    <div className="listing-prices">
      <div className="listing-prices-head">
        <strong>Prix des annonces FR</strong>
        <span className="muted">Vinted · Leboncoin · eBay</span>
        {ext ? (
          <button type="button" className="btn ghost listing-prices-btn" onClick={launch} disabled={waiting}>
            {waiting ? 'Recherche en cours…' : result ? '↻ Mettre à jour' : 'Chercher les prix'}
          </button>
        ) : null}
      </div>
      {waiting ? (
        <p className="muted listing-prices-note">
          Recherche en cours sur Vinted, Leboncoin et eBay (des onglets s'ouvrent et se ferment en arrière-plan). Les moyennes arrivent ici dans une trentaine de secondes.
        </p>
      ) : null}
      {result?.notes?.length ? (
        <p className="listing-prices-note listing-prices-warn">
          {result.notes.map((n) => (
            <span key={n}>
              {n}
              <br />
            </span>
          ))}
        </p>
      ) : null}
      {result ? (
        groups.length ? (
          <>
            <table className="listing-prices-table">
              <thead>
                <tr>
                  <th>État / grade</th>
                  <th>Annonces</th>
                  <th>Prix moyen</th>
                  <th>Médiane</th>
                  <th>Dès</th>
                  <th>Vendu eBay</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <tr
                    key={g.key}
                    className={ext ? 'is-link' : undefined}
                    title={ext ? `Voir les annonces « ${g.key} » dans le comparateur` : undefined}
                    onClick={() => ext && openGroup(g.key)}
                  >
                    <td>{g.key}</td>
                    <td>{g.count || '—'}</td>
                    <td>
                      <b>{euro(g.mean)}</b>
                    </td>
                    <td>{euro(g.median)}</td>
                    <td>{euro(g.min)}</td>
                    <td>{g.soldCount ? `${euro(g.soldMean)} (${g.soldCount})` : '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="muted listing-prices-note">
              {ext ? 'Clique sur une ligne pour voir ces annonces avec leurs photos · ' : ''}Prix demandés (hors prix extrêmes), cartes françaises, annonces de moins de 2 ans · « Vendu eBay » = prix
              réellement payés · mis à jour {ago(result.at)}
              {Object.keys(result.bySite).length
                ? ` · ${Object.entries(result.bySite)
                    .map(([k, v]) => `${v} ${k}`)
                    .join(', ')}`
                : ''}
            </p>
          </>
        ) : (
          <p className="muted listing-prices-note">Aucune annonce française trouvée pour cette carte ({ago(result.at)}).</p>
        )
      ) : !waiting ? (
        <p className="muted listing-prices-note">
          Clique sur « Chercher les prix » : l'extension cherche les annonces et renvoie la moyenne par état et par grade.
        </p>
      ) : null}
    </div>
  )
}
