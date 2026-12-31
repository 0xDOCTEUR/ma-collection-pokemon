import { useEffect, useMemo, useState } from 'react'
import { useBackClose } from '../utils/overlayHistory'
import { cardNumKey, readInventory } from '../utils/inventory'
import { loadFrPrices } from '../utils/frPrices'
import { fetchSharedPrices, type PriceReport } from '../utils/priceShare'
import { fetchVisitBreakdown, fetchVisits, ME_KEY, type VisitBreakdown, type VisitDay } from '../utils/visits'
import './SharedData.css'

type Row = PriceReport & { created_at?: string }

const euro = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  const m = Math.floor(s.length / 2)
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2
}

/** Note de gradation (« PSA 10 ») ou état de la carte brute (« NM »). */
function gradeKey(r: { grade: string | null; condition: string }): string {
  return r.grade ? `g:${r.grade.trim().toUpperCase()}` : `c:${(r.condition || 'nm').toLowerCase()}`
}

function gradeLabel(r: { grade: string | null; condition: string }): string {
  return r.grade ? r.grade.trim().toUpperCase() : `Brute · ${(r.condition || 'nm').toUpperCase()}`
}

/** Noms des cartes connues de l'inventaire local, pour rendre « sv03.5 · 150 » lisible. */
function localNames(): Map<string, string> {
  const m = new Map<string, string>()
  for (const p of readInventory().purchases)
    for (const it of p.items)
      if (it.ref?.name) m.set(`${it.ref.set}|${cardNumKey(it.ref.num)}`, it.ref.name)
  return m
}

function csv(rows: Row[]): string {
  const head = ['type', 'serie', 'numero', 'version', 'etat', 'note', 'prix_eur', 'plateforme', 'mois']
  const lines = rows.map((r) =>
    [r.type, r.card_set, r.card_num, r.variant, r.condition, r.grade ?? '', String(r.price_eur).replace('.', ','), r.platform, r.month]
      .map((v) => `"${String(v).replace(/"/g, '""')}"`)
      .join(';'),
  )
  return [head.join(';'), ...lines].join('\n')
}

/** Page réservée à l'administrateur : les prix partagés pour la cote communautaire. */
export function SharedData({ onClose }: { onClose: () => void }) {
  useBackClose(onClose)
  const [rows, setRows] = useState<Row[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useState<'cartes' | 'prix'>('cartes')
  const [visits, setVisits] = useState<VisitDay[] | null>(null)
  const [visitError, setVisitError] = useState<string | null>(null)
  const [detail, setDetail] = useState<VisitBreakdown | null>(null)
  const [meOn, setMeOn] = useState(() => {
    try {
      return Boolean(localStorage.getItem(ME_KEY))
    } catch {
      return false
    }
  })
  useEffect(() => {
    void fetchVisitBreakdown().then(setDetail)
    // L'administrateur ouvre cette page : cet appareil ne compte plus dans les visites.
    try {
      localStorage.setItem(ME_KEY, '1')
      setMeOn(true)
    } catch {
      /* stockage indisponible */
    }
  }, [])
  const local = useMemo(() => localNames(), [])
  const [catalogNames, setCatalogNames] = useState<Map<string, string>>(new Map())
  const names = useMemo(() => new Map([...catalogNames, ...local]), [catalogNames, local])

  useEffect(() => {
    fetchSharedPrices().then(
      (r) => setRows(r),
      (e: unknown) => setError(e instanceof Error ? e.message : String(e)),
    )
    // Noms des cartes depuis le catalogue français du site (« sv03.5 · 200 » → « Tortank-ex 200 »).
    void loadFrPrices().then((lookup) => {
      const m = new Map<string, string>()
      for (const c of lookup?.catalog ?? []) {
        m.set(`${c.set}|${cardNumKey(c.num)}`, c.name)
      }
      setCatalogNames(m)
    })
    fetchVisits(30).then(
      (v) => setVisits(v),
      (e: unknown) => setVisitError(e instanceof Error ? e.message : String(e)),
    )
  }, [])

  const sumVisits = (n: number) =>
    (visits ?? []).slice(-n).reduce((s, d) => s + d.visits, 0)
  const maxDay = Math.max(1, ...(visits ?? []).map((d) => d.visits))

  const label = (r: { card_set: string; card_num: string; variant: string }) => {
    const name = names.get(`${r.card_set}|${cardNumKey(r.card_num)}`)
    const rev = r.variant === 'reverse' ? ' reverse' : ''
    return name ? `${name} ${r.card_num}${rev}` : `${r.card_set} · ${r.card_num}${rev}`
  }

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of rows ?? []) {
      // Une carte gradée et la même carte brute n'ont pas le même prix : groupes séparés
      // par note (gradée) ou par état (brute).
      const k = `${r.card_set}|${r.card_num}|${r.variant}|${r.type}|${gradeKey(r)}`
      m.set(k, [...(m.get(k) ?? []), r])
    }
    return [...m.values()]
      .map((list) => {
        const prices = list.map((r) => Number(r.price_eur))
        return {
          first: list[0],
          count: list.length,
          median: median(prices),
          min: Math.min(...prices),
          max: Math.max(...prices),
          last: list.map((r) => r.month).sort().at(-1) ?? '',
        }
      })
      .sort((a, b) => b.count - a.count || b.median - a.median)
  }, [rows])

  const download = () => {
    if (!rows) return
    const blob = new Blob(['\ufeff' + csv(rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `prix-partages-bubbledex-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const cards = groups.length
  const sales = (rows ?? []).filter((r) => r.type === 'vente').length

  return (
    <div className="shared-data" role="dialog" aria-label="Données partagées">
      <header className="shared-data-head">
        <div>
          <h2>Données partagées</h2>
          <p className="muted">Cote communautaire · visible par toi seul</p>
        </div>
        <button type="button" className="shared-data-close" onClick={onClose} aria-label="Fermer">
          ✕
        </button>
      </header>

      <section className="shared-data-section">
        <h3>Visites</h3>
        {visitError ? <p className="shared-data-err">Lecture impossible : {visitError}</p> : null}
        {!visits && !visitError ? <p className="muted">Chargement…</p> : null}
        {visits ? (
          <>
            <div className="shared-data-tiles">
              <div>
                <b>{sumVisits(1)}</b>
                <span>aujourd’hui</span>
              </div>
              <div>
                <b>{sumVisits(7)}</b>
                <span>7 jours</span>
              </div>
              <div>
                <b>{sumVisits(30)}</b>
                <span>30 jours</span>
              </div>
            </div>
            <p className="muted">
              {(() => {
                const n = visits.reduce((s, d) => s + d.newVisitors, 0)
                return `Dont ${n} nouveau${n > 1 ? 'x' : ''} visiteur${n > 1 ? 's' : ''} sur 30 jours.`
              })()} Une
              visite = une ouverture du site (les rechargements ne comptent pas).
            </p>
            {detail?.available ? (
              <div className="shared-visit-detail">
                <p className="muted">
                  Détail sur 30 jours ({detail.total - detail.bots} visites, {detail.bots} robot{detail.bots > 1 ? 's' : ''} écarté{detail.bots > 1 ? 's' : ''}). La région vient du fuseau horaire du
                  navigateur, sans adresse IP.
                </p>
                {(
                  [
                    ['Régions', detail.byRegion],
                    ['Provenance', detail.bySource],
                    ['Appareils', detail.byDevice],
                    ['Langue', detail.byLang],
                  ] as const
                ).map(([title, list]) => (
                  <div key={title}>
                    <b>{title}</b>
                    <ul>
                      {list.map(([k, n]) => (
                        <li key={k}>
                          <span>{k}</span>
                          <em>{n}</em>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            ) : detail ? (
              <p className="muted">
                Détail des visites (région, provenance, appareil, robots) : lance une fois le fichier docs/supabase-visites-detail.sql dans le SQL Editor de
                Supabase.
              </p>
            ) : null}
            <p className="muted">{meOn ? 'Cet appareil est reconnu comme le tien : tes visites ne sont plus comptées.' : null}</p>
            <div className="shared-data-chart" aria-label="Visites par jour, 30 derniers jours">
              {visits.map((d) => (
                <span
                  key={d.day}
                  style={{ height: `${Math.max(4, (d.visits / maxDay) * 100)}%` }}
                  title={`${new Date(d.day).toLocaleDateString('fr-FR')} : ${d.visits} visite(s)`}
                />
              ))}
            </div>
          </>
        ) : null}
      </section>

      <h3>Prix partagés</h3>
      {error ? <p className="shared-data-err">Lecture impossible : {error}</p> : null}
      {!rows && !error ? <p className="muted">Chargement…</p> : null}

      {rows ? (
        <>
          <div className="shared-data-tiles">
            <div>
              <b>{rows.length}</b>
              <span>prix</span>
            </div>
            <div>
              <b>{cards}</b>
              <span>cartes</span>
            </div>
            <div>
              <b>{sales}</b>
              <span>ventes</span>
            </div>
          </div>

          <div className="shared-data-bar">
            <div className="bubbles-seg" role="group" aria-label="Vue">
              <button type="button" className={view === 'cartes' ? 'is-on' : undefined} onClick={() => setView('cartes')}>
                Par carte
              </button>
              <button type="button" className={view === 'prix' ? 'is-on' : undefined} onClick={() => setView('prix')}>
                Tous les prix
              </button>
            </div>
            <button type="button" className="inv-btn" onClick={download} disabled={!rows.length}>
              Exporter CSV
            </button>
          </div>

          {!rows.length ? <p className="muted">Aucun prix partagé pour l’instant.</p> : null}

          {view === 'cartes' ? (
            <ul className="shared-data-list">
              {groups.map((g) => (
                <li key={`${g.first.card_set}|${g.first.card_num}|${g.first.variant}|${g.first.type}|${gradeKey(g.first)}`}>
                  <div className="shared-data-main">
                    <span className="shared-data-name">
                      {label(g.first)}
                      <span className={g.first.grade ? 'shared-data-tag is-graded' : 'shared-data-tag'}>
                        {gradeLabel(g.first)}
                      </span>
                    </span>
                    <span className="muted">
                      {g.first.type === 'vente' ? 'Vente' : 'Achat'} · {g.count} prix · {g.last}
                    </span>
                  </div>
                  <div className="shared-data-price">
                    <b>{euro(g.median)}</b>
                    <span className="muted">
                      {g.count > 1 ? `médiane · ${euro(g.min)} – ${euro(g.max)}` : 'prix unique'}
                    </span>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <ul className="shared-data-list">
              {rows.map((r) => (
                <li key={r.id}>
                  <div className="shared-data-main">
                    <span className="shared-data-name">{label(r)}</span>
                    <span className="muted">
                      {r.type === 'vente' ? 'Vente' : 'Achat'} · {r.platform} · {r.month}
                      {` · ${gradeLabel(r)}`}
                    </span>
                  </div>
                  <div className="shared-data-price">
                    <b>{euro(Number(r.price_eur))}</b>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}
    </div>
  )
}
