import { useDeferredValue, useEffect, useMemo, useState } from 'react'
import { createPortal } from 'react-dom'
import './Inventory.css'
import { FilterBar, FilterGroup } from './FilterBar'
import { FilterSelect } from './FilterSelect'
import { frCardValue, type FrCatalogEntry, type FrPriceLookup } from '../utils/frPrices'
import {
  buildRows,
  cleanPurchase,
  exportCsv,
  importTable,
  itemTitle,
  kindLabel,
  PURCHASE_KINDS,
  purchaseKind,
  purchaseTitle,
  type PurchaseKind,
  mergePurchases,
  nextId,
  parseCardList,
  rarityGroup,
  PLATFORMS,
  purchaseTotal,
  RESALE_RATIO,
  cardNumKey,
  CONDITIONS,
  gradeText,
  parseGrade,
  withSeries,
  hasNoReverse,
  unassignedCards,
  type OwnedCard,
  platformFee,
  readInventory,
  searchCatalog,
  summarize,
  uid,
  useInventory,
  withoutPurchase,
  withPurchases,
  type InvItem,
  type InvPurchase,
  type ItemRow,
} from '../utils/inventory'
import { fetchPsaPrices } from '../utils/advicePrice'
import { GradeChooser } from './GradeChooser'
import { useFrGraded, type FrGradedFile } from '../utils/frGraded'
import { cancelPick, startPick, usePickSession } from '../utils/inventoryPick'
import { isShareable, setShareChoice, sharePurchases, useShareChoice, type ShareResult } from '../utils/priceShare'

const euro = (v: number) =>
  v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })

const signed = (v: number) => `${v >= 0 ? '+' : '−'}${euro(Math.abs(v))}`

const pctText = (v: number | null) => (v == null ? '' : `${v >= 0 ? '+' : '−'}${Math.abs(v).toFixed(0)} %`)

const tone = (v: number | null | undefined) =>
  v == null ? undefined : v > 0.005 ? 'is-up' : v < -0.005 ? 'is-down' : undefined

function parseNum(v: string): number {
  const n = Number.parseFloat(v.replace(/\s|€/g, '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

const showNum = (n: number | null | undefined) => (n ? String(n).replace('.', ',') : '')

function imageUrl(image: string | null | undefined): string | null {
  if (!image) return null
  return /\.(png|jpe?g|webp)$/i.test(image) ? image : `${image}/low.webp`
}

type View = 'achats' | 'cartes' | 'series'
type Filter = 'all' | 'up' | 'down' | 'unvalued' | 'sold'

/** Onglet « Mon inventaire » : achats, coût de revient réel et plus-value à la cote du jour. */
export function Inventory({
  frPrices: frOnly,
  extraCatalog,
  fallbackCatalog,
  isOwned,
  ownedCards,
  onPickInSeries,
  onOpenCard,
  cardValue,
  cardId,
}: {
  frPrices: FrPriceLookup | null
  /** Cartes hors fichier FR (japonaises…), ajoutées à la recherche « Relier à une carte ». */
  extraCatalog?: FrCatalogEntry[]
  /** Cartes proposées seulement quand la recherche ne trouve rien (versions anglaises…). */
  fallbackCatalog?: FrCatalogEntry[]
  /** Carte présente dans « Mes cartes ». */
  isOwned?: (c: FrCatalogEntry) => boolean
  /** Toutes les cartes de « Mes cartes », pour retrouver le contenu d'un lot. */
  ownedCards?: OwnedCard[]
  /** Identifiant de la carte dans le site, pour les cotes PSA américaines. */
  cardId?: (set: string, num: string) => string | null
  /** Cote d'une carte selon les séries chargées dans le site (repli du fichier des prix). */
  cardValue?: (set: string, num: string, variant: 'normal' | 'reverse') => number | null
  /** Ouvre la fiche d'une carte française (série TCGdex + numéro). */
  onOpenCard?: (set: string, num: string) => void
  /** Ouvre l'onglet Séries pour cocher les cartes d'un achat. */
  onPickInSeries?: () => void
}) {
  // Catalogue de recherche : cartes françaises + japonaises du site.
  const frPrices = useMemo<FrPriceLookup | null>(() => {
    if (!extraCatalog?.length && !fallbackCatalog?.length && !isOwned) return frOnly
    const catalog = [...(frOnly?.catalog ?? []), ...(extraCatalog ?? [])]
    const base = frOnly ?? {
      updated: '',
      bySetNumber: new Map(),
      logos: new Map(),
      counts: new Map(),
      setValues: new Map(),
    }
    return { ...base, catalog, fallback: fallbackCatalog, owned: isOwned }
  }, [frOnly, extraCatalog, fallbackCatalog, isOwned])
  const [data, save] = useInventory()
  const pick = usePickSession()
  const share = useShareChoice()
  const [shareStatus, setShareStatus] = useState<ShareResult | null>(null)
  const sharedCount = useMemo(() => data.purchases.filter(isShareable).length, [data.purchases])
  const runShare = (purchases: InvPurchase[]) =>
    void sharePurchases(purchases).then((r) => setShareStatus(r))

  // À chaque ouverture : on renvoie tout (les doublons sont ignorés côté serveur),
  // pour rattraper les envois qui auraient échoué.
  useEffect(() => {
    if (share === 'yes') runShare(readInventory().purchases)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [share])
  const [view, setView] = useState<View>('achats')
  const [filter, setFilter] = useState<Filter>('all')
  const [editing, setEditing] = useState<InvPurchase | null>(null)
  const [importing, setImporting] = useState(false)
  const [open, setOpen] = useState<Record<string, boolean>>({})

  // Retour des séries : on rouvre l'achat avec les cartes choisies.
  useEffect(() => {
    if (!pick?.done) return
    const added: InvItem[] = Object.values(pick.picks).map((p) => ({
      id: uid(),
      label: `${p.ref.name ?? 'Carte'} ${p.ref.num}${p.variant === 'reverse' ? ' reverse' : ''}`,
      qty: p.qty,
      ref: p.ref,
      valueAtPurchase: p.eur,
    }))
    const draft = pick.draft
    const kept = draft.items.filter((it) => it.ref || it.label.trim())
    // Une seule ligne non détaillée (« Lot 90 cartes ») : remplacée par les cartes choisies.
    const free = kept.filter((it) => !it.ref)
    const base = added.length && free.length === 1 ? kept.filter((it) => it.ref) : kept
    setEditing({ ...draft, items: [...base, ...added] })
    cancelPick()
  }, [pick])

  const bySetNum = useMemo(() => {
    const m = new Map<string, FrCatalogEntry>()
    for (const c of frPrices?.catalog ?? []) m.set(`${c.set}|${cardNumKey(c.num)}`, c)
    return m
  }, [frPrices])

  const entryOf = (item: InvItem) =>
    item.ref ? (bySetNum.get(`${item.ref.set}|${cardNumKey(item.ref.num)}`) ?? null) : null

  const openCardOf = (item: InvItem) =>
    item.ref && onOpenCard ? () => onOpenCard(item.ref!.set, item.ref!.num) : undefined

  /** Cote du jour : fichier des prix FR, sinon la cote affichée par la fiche de la carte. */
  const liveValue = (item: InvItem) =>
    item.ref
      ? (frCardValue(frPrices, item.ref.set, item.ref.num, item.ref.variant) ??
        cardValue?.(item.ref.set, item.ref.num, item.ref.variant) ??
        (item.ref.variant === 'normal' ? entryOf(item)?.eur : entryOf(item)?.reverseEur) ??
        null)
      : null

  const graded = useFrGraded()

  // Cotes PSA américaines (même source que la fiche), chargées pour les cartes gradées PSA.
  const [usPsa, setUsPsa] = useState<Record<string, Record<string, number>>>({})
  const psaIds = useMemo(() => {
    const ids = new Set<string>()
    for (const p of data.purchases)
      for (const it of p.items) {
        const id =
          it.ref && parseGrade(it.grade)?.company === 'PSA'
            ? (entryOf(it)?.cardId ?? cardId?.(it.ref.set, it.ref.num))
            : null
        if (id) ids.add(id)
      }
    return [...ids]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, cardId, frPrices])
  useEffect(() => {
    let alive = true
    for (const id of psaIds) {
      if (usPsa[id]) continue
      fetchPsaPrices(id)
        .then((q) => {
          if (!alive) return
          const byNote: Record<string, number> = {}
          for (const r of q?.rows ?? []) byNote[r.label.replace('PSA ', '')] = r.eur
          setUsPsa((m) => ({ ...m, [id]: byNote }))
        })
        .catch(() => {})
    }
    return () => {
      alive = false
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [psaIds])

  /** Carte gradée : ventes françaises de cette note, sinon estimation depuis la cote brute. */
  const gradedOf = (item: InvItem) => {
    const g = parseGrade(item.grade)
    if (!g || !item.ref) return null
    const raw = liveValue({ ...item, ref: { ...item.ref, variant: 'normal' } })
    const fr = gradedQuote(graded, item.ref.set, item.ref.num, g.company, g.note, raw ?? item.valueAtPurchase ?? null)
    if (fr?.sales) return { ...fr, source: `${fr.sales} ventes FR` }
    // PSA sans ventes françaises : prix américain de la fiche, plus fiable qu'une estimation.
    const id = g.company === 'PSA' ? (entryOf(item)?.cardId ?? cardId?.(item.ref.set, item.ref.num)) : null
    const us = id ? usPsa[id]?.[g.note] : undefined
    if (us) return { eur: us, sales: 0, source: 'ventes US' }
    return fr ? { ...fr, source: 'estimée' } : null
  }

  /** « Reverse » d'une carte qui n'existe pas en reverse (ex, full art…) : c'est la normale. */
  const reverseIsNormal = (item: InvItem) =>
    item.ref?.variant === 'reverse' && hasNoReverse(entryOf(item)?.rarity) && liveValue(item) == null
  const valueOf = (item: InvItem) =>
    reverseIsNormal(item) ? liveValue({ ...item, ref: { ...item.ref!, variant: 'normal' } }) : liveValue(item)

  /** Sans cote du jour, on garde celle relevée au moment de l'achat. */
  const siteValue = (item: InvItem) =>
    item.grade ? (gradedOf(item)?.eur ?? null) : (valueOf(item) ?? item.valueAtPurchase ?? null)

  const valueNoteOf = (item: InvItem) => {
    if (item.manualValue) return 'cote saisie'
    if (item.grade) {
      const q = gradedOf(item)
      return q?.source
    }
    if (reverseIsNormal(item) && valueOf(item) != null) return 'pas de reverse : cote normale'
    return liveValue(item) != null ? 'cote du jour' : "cote à l'achat"
  }

  const rows = useMemo(
    () => buildRows(data.purchases, siteValue),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data, frPrices, cardValue, graded, usPsa],
  )
  const summary = useMemo(() => summarize(rows), [rows])

  const keep = (r: ItemRow) =>
    filter === 'all' ||
    (filter === 'sold' && !!r.item.sold) ||
    (filter === 'unvalued' && !r.item.sold && r.value == null) ||
    (filter === 'up' && (r.gain ?? 0) > 0) ||
    (filter === 'down' && (r.gain ?? 0) < 0)

  const titleOf = (item: InvItem) => {
    const e = entryOf(item)
    if (e && !item.ref?.name) {
      return itemTitle({ ...item, ref: { ...item.ref!, name: e.name } })
    }
    return itemTitle(item)
  }

  const savePurchase = (p: InvPurchase) => {
    const others = data.purchases.filter((x) => x.id !== p.id && x.id !== editing?.id)
    const clean = cleanPurchase(p)
    save(withPurchases(data, mergePurchases(others, [clean])))
    setEditing(null)
    runShare([clean])
  }

  const acceptShare = (yes: boolean) => {
    setShareChoice(yes ? 'yes' : 'no')
    if (!yes) setShareStatus(null)
  }

  const removePurchase = (id: string) => {
    if (!window.confirm(`Supprimer l’achat ${id} de ton inventaire ?`)) return
    save(withoutPurchase(data, id))
    setEditing(null)
  }

  const downloadCsv = () => {
    const blob = new Blob(['\ufeff' + exportCsv(rows)], { type: 'text/csv;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `inventaire-bubbledex-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
    URL.revokeObjectURL(url)
  }

  const newPurchase = () =>
    setEditing(
      cleanPurchase({
        id: nextId(data.purchases),
        kind: 'carte',
        platform: 'Vinted',
        items: [{ id: uid(), label: '', qty: 1 }],
      }),
    )

  const empty = data.purchases.length === 0

  return (
    <section className="inventory">
      <header className="inv-head">
        <div>
          <h2>Mon inventaire</h2>
          <p className="inv-sub">
            Tes achats avec port et frais de plateforme, comparés à la cote du jour
            {frPrices?.updated ? ` (${new Date(frPrices.updated).toLocaleDateString('fr-FR')})` : ''}.
          </p>
        </div>
        <div className="inv-actions">
          <button type="button" className="inv-btn is-main" onClick={newPurchase}>
            + Nouvel achat
          </button>
          <button type="button" className="inv-btn" onClick={() => setImporting(true)}>
            Importer mon tableau
          </button>
          {!empty ? (
            <button type="button" className="inv-btn" onClick={downloadCsv}>
              Exporter CSV
            </button>
          ) : null}
        </div>
      </header>

      {share === null ? (
        <div className="inv-share" role="region" aria-label="Cote communautaire">
          <p>
            <strong>Aide à construire la cote française.</strong> Partage anonymement le prix de tes
            achats et ventes d’une seule carte : carte, prix (hors port et frais), plateforme, état et mois. Jamais ton
            nom, le vendeur ni le lien de l’annonce.
          </p>
          <div className="inv-share-actions">
            <button type="button" className="inv-btn is-main" onClick={() => acceptShare(true)}>
              Je partage
            </button>
            <button type="button" className="inv-btn" onClick={() => acceptShare(false)}>
              Non merci
            </button>
          </div>
        </div>
      ) : null}

      {empty ? (
        <div className="inv-empty">
          <p>
            Ajoute tes achats un par un, ou colle directement ton tableau Google Sheets : chaque
            ligne devient un achat, et les cartes 151 avec un numéro sont reconnues toutes seules.
          </p>
        </div>
      ) : (
        <>
          <div className="inv-tiles">
            <Tile label="Investi" value={euro(summary.invested)} hint={`${summary.cards} cartes en main`} />
            <Tile
              label="Valeur à la cote"
              value={euro(summary.value)}
              hint={summary.unvalued ? `${summary.unvalued} carte(s) sans cote` : 'toutes cotées'}
            />
            <Tile
              label="Revente réaliste"
              value={euro(summary.resale)}
              hint={`${Math.round(RESALE_RATIO * 100)} % de la cote`}
            />
            <Tile
              label="Plus-value latente"
              value={signed(summary.gain)}
              hint={pctText(summary.pct) || '—'}
              cls={tone(summary.gain)}
            />
            {summary.soldCount ? (
              <Tile
                label="Gain réalisé"
                value={signed(summary.realized)}
                hint={`${summary.soldCount} carte(s) vendue(s)`}
                cls={tone(summary.realized)}
              />
            ) : null}
          </div>

          <FilterBar
            active={filter !== 'all' ? 1 : 0}
            filters={
              <FilterGroup label="Résultat">
                <FilterSelect value={filter} onChange={(e) => setFilter(e.target.value as Filter)} aria-label="Filtrer">
                  <option value="all">Toutes</option>
                  <option value="up">En bénéfice</option>
                  <option value="down">En perte</option>
                  <option value="unvalued">Sans cote</option>
                  <option value="sold">Vendues</option>
                </FilterSelect>
              </FilterGroup>
            }
          >
            <div className="bubbles-seg" role="group" aria-label="Affichage">
              {(
                [
                  ['achats', 'Par achat'],
                  ['cartes', 'Par carte'],
                  ['series', 'Par série'],
                ] as const
              ).map(([v, label]) => (
                <button key={v} type="button" className={view === v ? 'is-on' : undefined} onClick={() => setView(v)}>
                  {label}
                </button>
              ))}
            </div>
          </FilterBar>

          {view === 'series' ? (
            <SeriesView rows={rows.filter(keep)} />
          ) : view === 'cartes' ? (
            <div className="inv-list">
              <ColumnsHead />
              {rows
                .filter(keep)
                .sort((a, b) => (b.gain ?? -1e9) - (a.gain ?? -1e9))
                .map((r) => (
                  <ItemLine
                    key={r.item.id}
                    row={r}
                    title={titleOf(r.item)}
                    image={imageUrl(entryOf(r.item)?.image ?? r.item.ref?.image)}
                    sub={`${r.purchase.id} · ${r.purchase.platform}${r.purchase.seller ? ` · ${r.purchase.seller}` : ''}`}
                    onEdit={() => setEditing(r.purchase)}
                    onOpenCard={openCardOf(r.item)}
                    valueNote={valueNoteOf(r.item)}
                  />
                ))}
            </div>
          ) : (
            <div className="inv-list">
              <ColumnsHead withId />
              {[...data.purchases]
                .sort((a, b) => b.date.localeCompare(a.date) || b.id.localeCompare(a.id))
                .map((p) => {
                  const pr = rows.filter((r) => r.purchase.id === p.id)
                  if (!pr.some(keep)) return null
                  const s = summarize(pr)
                  const isOpen = open[p.id]
                  return (
                    <article key={p.id} className="inv-purchase">
                      <button
                        type="button"
                        className="inv-purchase-head"
                        onClick={() => setOpen((o) => ({ ...o, [p.id]: !o[p.id] }))}
                        aria-expanded={!!isOpen}
                      >
                        <span className="inv-id">{p.id}</span>
                        <span className="inv-desc">
                          <strong>{purchaseTitle(p, titleOf)}</strong>
                          <small>
                            <span className="inv-kind">{kindLabel(purchaseKind(p))}</span>
                            {new Date(p.date).toLocaleDateString('fr-FR')} · {p.platform || '—'}
                            {p.seller ? ` · ${p.seller}` : ''}
                            {p.received === false ? ' · pas encore reçu' : ''}
                          </small>
                        </span>
                        <span className="inv-num inv-col-cost">
                          <strong>{euro(purchaseTotal(p))}</strong>
                          <small>{p.shipping + p.fees > 0 ? `dont ${euro(p.shipping + p.fees)} frais` : 'payé'}</small>
                        </span>
                        <span className="inv-num inv-col-value">
                          <strong>{s.valuedCost > 0 ? euro(s.value) : '—'}</strong>
                          <small>
                            {s.valuedCost > 0
                              ? s.valuedCost < purchaseTotal(p) - 0.01
                                ? 'cote partielle'
                                : 'cote'
                              : s.soldCount
                                ? 'vendu'
                                : 'sans cote'}
                          </small>
                        </span>
                        <span className={`inv-gain ${tone(s.valuedCost > 0 ? s.gain : s.soldCount ? s.realized : null) ?? ''}`}>
                          {s.valuedCost > 0 ? (
                            <>
                              {signed(s.gain)}
                              <small>{pctText(s.pct)}</small>
                            </>
                          ) : s.soldCount ? (
                            signed(s.realized)
                          ) : (
                            '—'
                          )}
                        </span>
                      </button>
                      {isOpen ? (
                        <div className="inv-purchase-body">
                          <p className="inv-fees">
                            Prix {euro(p.price)} · port {euro(p.shipping)} · frais {euro(p.fees)}
                            {p.price > 0 ? ` (frais = ${(((p.shipping + p.fees) / p.price) * 100).toFixed(0)} % du prix)` : ''}
                          </p>
                          <DealLine rows={pr} date={p.date} sealed={['bundle', 'etb', 'display', 'coffret', 'booster'].includes(purchaseKind(p))} />
                          {pr.map((r) => (
                            <ItemLine
                              key={r.item.id}
                              row={r}
                              title={titleOf(r.item)}
                              image={imageUrl(entryOf(r.item)?.image ?? r.item.ref?.image)}
                              onOpenCard={openCardOf(r.item)}
                              valueNote={valueNoteOf(r.item)}
                            />
                          ))}
                          <div className="inv-row-actions">
                            <button type="button" className="inv-btn" onClick={() => setEditing(p)}>
                              Modifier
                            </button>
                            {p.link ? (
                              <a className="inv-btn" href={p.link} target="_blank" rel="noreferrer">
                                Annonce
                              </a>
                            ) : null}
                          </div>
                        </div>
                      ) : null}
                    </article>
                  )
                })}
            </div>
          )}
          <p className="inv-note">
            Coût d’un lot réparti entre ses cartes au prorata de leur cote. Cartes gradées et
            japonaises : saisis leur cote à la main dans l’achat.
          </p>
        </>
      )}

      {share !== null ? (
        <aside className="inv-share-card" aria-label="Cote communautaire">
          <div className="inv-share-card-head">
            <strong>Cote communautaire française</strong>
            <label className="inv-switch">
              <input
                type="checkbox"
                role="switch"
                checked={share === 'yes'}
                onChange={(e) => acceptShare(e.target.checked)}
                aria-label="Partager mes prix anonymement"
              />
              <span className="inv-switch-track" aria-hidden="true" />
            </label>
          </div>
          <p>
            Tes prix d’achat, partagés anonymement, servent à construire une cote française fiable,
            tirée de vraies ventes. C’est aussi ce qui permet de garder BubbleDex gratuit pour tout le
            monde.
          </p>
          <p
            className={
              share === 'yes' && shareStatus?.error ? 'inv-share-status is-error' : 'inv-share-status'
            }
          >
            {share !== 'yes'
              ? 'Partage désactivé : tes prix restent sur ton appareil.'
              : shareStatus?.error
                ? `Envoi impossible pour le moment (${shareStatus.error}).`
                : sharedCount === 0
                  ? 'Rien à partager pour l’instant : seuls les achats d’une seule carte reliée comptent.'
                  : `✓ ${sharedCount} achat${sharedCount > 1 ? 's' : ''} partagé${sharedCount > 1 ? 's' : ''} · jamais ton nom, le vendeur ni le lien de l’annonce.`}
          </p>
        </aside>
      ) : null}

      {editing ? (
        <PurchaseDialog
          purchase={editing}
          isNew={!data.purchases.some((p) => p.id === editing.id)}
          frPrices={frPrices}
          entryOf={entryOf}
          siteValue={siteValue}
          onSave={savePurchase}
          onDelete={removePurchase}
          onClose={() => setEditing(null)}
          ownedCards={ownedCards}
          allPurchases={data.purchases}
          onPickInSeries={
            onPickInSeries
              ? (draft) => {
                  startPick(draft)
                  setEditing(null)
                  onPickInSeries()
                }
              : undefined
          }
        />
      ) : null}
      {importing ? (
        <ImportDialog
          existing={data.purchases.length}
          onClose={() => setImporting(false)}
          onImport={(incoming) => {
            const withSnapshot = incoming.map((p) => ({
              ...p,
              items: p.items.map((it) => ({ ...it, valueAtPurchase: null })),
            }))
            save(withPurchases(data, mergePurchases(data.purchases, withSnapshot)))
            setImporting(false)
            runShare(withSnapshot)
          }}
        />
      ) : null}
    </section>
  )
}

const TODAY = new Date().toISOString().slice(0, 10)

/** Bien acheté ? Coût total comparé à la cote relevée à la saisie (achat entier, pas carte par carte). */
function DealLine({ rows, date, sealed = false }: { rows: ItemRow[]; date: string; sealed?: boolean }) {
  const withRef = rows.filter((r) => r.dealGain != null)
  if (!withRef.length) return null
  const cost = withRef.reduce((s, r) => s + r.cost, 0)
  const ref = withRef.reduce((s, r) => s + r.cost + (r.dealGain ?? 0), 0)
  if (ref <= 0) return null
  const pct = ((ref - cost) / ref) * 100
  const when = date === TODAY ? 'aujourd’hui' : 'au moment de l’achat'
  const verdict =
    Math.abs(pct) < 1
      ? 'au prix de la cote'
      : `${Math.abs(pct).toFixed(0)} % ${pct > 0 ? 'sous' : 'au-dessus de'} la cote`
  if (sealed) {
    // Produit scellé ouvert : ce que valent les cartes tirées, rapporté au prix payé.
    const share = cost > 0 ? (ref / cost) * 100 : 0
    return (
      <p className={`inv-fees inv-deal ${tone(ref - cost) ?? ''}`}>
        Ouverture : les cartes obtenues valaient {euro(ref)} {when}, pour {euro(cost)} payés, soit{' '}
        {share.toFixed(0)} % du prix{withRef.length < rows.length ? ' (cartes reliées uniquement)' : ''}.
      </p>
    )
  }
  return (
    <p className={`inv-fees inv-deal ${tone(pct) ?? ''}`}>
      Bien acheté ? Payé {euro(cost)} pour une cote de {euro(ref)} {when} : {verdict}
      {withRef.length < rows.length ? ' (cartes reliées uniquement)' : ''}.
    </p>
  )
}

function Tile({ label, value, hint, cls }: { label: string; value: string; hint?: string; cls?: string }) {
  return (
    <div className={`inv-tile ${cls ?? ''}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {hint ? <small>{hint}</small> : null}
    </div>
  )
}

/** Cote d'une carte gradée : ventes françaises de la note, sinon multiple moyen de la cote brute. */
function gradedQuote(
  file: FrGradedFile | null,
  set: string,
  num: string,
  company: string,
  note: string,
  rawEur: number | null,
): { eur: number; sales: number } | null {
  if (!file) return null
  const id = `${set}-${/^\d+$/.test(num) ? num.padStart(3, '0') : num}`
  type Co = keyof FrGradedFile['multiples']
  // Le fichier des ventes FR nomme Collect Aura « CA » et regroupe les 10 au-dessus du Gem Mint en « 10+ ».
  if (company === 'CollectAura') company = 'CA'
  if (/^10[A-Z]+$/.test(note)) note = '10+'
  const cell = file.cards[id]?.[company as Co]?.[note]
  if (cell?.[0]) return { eur: cell[0] / 100, sales: cell[1] }
  const ratio = file.multiples[company as Co]?.[note]?.[0]
  // Sous 20 €, les frais de gradation faussent le rapport : pas d'estimation.
  if (!ratio || rawEur == null || rawEur < 20) return null
  return { eur: Math.round(ratio * rawEur * 100) / 100, sales: 0 }
}

/** Titres des colonnes : prix payé (frais compris), cote, écart. */
function ColumnsHead({ withId }: { withId?: boolean }) {
  return (
    <div className={`inv-cols-head${withId ? ' with-id' : ''}`} aria-hidden="true">
      {withId ? <span /> : null}
      <span />
      <span>
        Payé<span className="inv-cols-long"> (+ frais)</span>
      </span>
      <span>Cote</span>
      <span>Écart</span>
    </div>
  )
}

function ItemLine({
  row,
  title,
  image,
  sub,
  onEdit,
  onOpenCard,
  valueNote,
}: {
  row: ItemRow
  valueNote?: string
  title: string
  image: string | null
  sub?: string
  /** Ouvre l'achat (vue « Par carte »). */
  onEdit?: () => void
  /** Ouvre la fiche de la carte : aperçu, cotes, historique. */
  onOpenCard?: () => void
}) {
  const { item } = row
  const head = (
    <>
      {image ? <img src={image} alt="" loading="lazy" className="inv-thumb" /> : <span className="inv-thumb is-empty" />}
      <span className="inv-desc">
        <strong>
          {item.qty > 1 ? `${item.qty} × ` : ''}
          {title}
        </strong>
        {sub ? <small>{sub}</small> : null}
      </span>
    </>
  )
  return (
    <div className="inv-item">
      {onOpenCard ? (
        <button type="button" className="inv-item-open" onClick={onOpenCard} title="Voir la carte et ses cotes">
          {head}
        </button>
      ) : (
        <span className="inv-item-open is-static">{head}</span>
      )}
      <span className="inv-num inv-col-cost">
        <strong>{euro(row.cost)}</strong>
        <small>{item.qty > 1 ? `${euro(row.unitCost)}/carte` : 'payé'}</small>
      </span>
      <span className="inv-num inv-col-value">
        {item.sold ? (
          <>
            <strong>{euro(item.sold.price)}</strong>
            <small>vendue {item.sold.date ? new Date(item.sold.date).toLocaleDateString('fr-FR') : ''}</small>
          </>
        ) : row.value != null ? (
          <>
            <strong>{euro(row.value)}</strong>
            <small>{valueNote ?? (item.manualValue ? 'cote saisie' : 'cote du jour')}</small>
          </>
        ) : (
          <>
            <strong>—</strong>
            <small>{item.grade ? 'pas de cote pour cette note' : item.ref ? 'pas de cote' : 'carte non reliée'}</small>
          </>
        )}
      </span>
      <span className={`inv-gain ${tone(item.sold ? row.realized : row.gain) ?? ''}`}>
        {item.sold && row.realized != null
          ? signed(row.realized)
          : row.gain != null
            ? (
                <>
                  {signed(row.gain)}
                  <small>{pctText(row.pct)}</small>
                </>
              )
            : '—'}
        {onEdit ? (
          <button type="button" className="inv-link-btn" onClick={onEdit}>
            modifier
          </button>
        ) : null}
      </span>
    </div>
  )
}

function SeriesView({ rows }: { rows: ItemRow[] }) {
  const groups = new Map<string, ItemRow[]>()
  for (const r of rows) {
    const k = r.purchase.series || r.item.ref?.setName || 'Sans série'
    groups.set(k, [...(groups.get(k) ?? []), r])
  }
  return (
    <div className="inv-list">
      {[...groups.entries()]
        .map(([name, rs]) => ({ name, s: summarize(rs) }))
        .sort((a, b) => b.s.invested - a.s.invested)
        .map(({ name, s }) => (
          <div key={name} className="inv-item">
            <span className="inv-desc">
              <strong>{name}</strong>
              <small>
                {s.cards} carte(s) en main{s.soldCount ? ` · ${s.soldCount} vendue(s)` : ''}
                {s.unvalued ? ` · ${s.unvalued} sans cote` : ''}
              </small>
            </span>
            <span className="inv-num">
              <strong>{euro(s.invested)}</strong>
              <small>investi{s.valuedCost > 0 ? ` · cote ${euro(s.value)}` : ''}</small>
            </span>
            {s.valuedCost > 0 ? (
              <span className={`inv-gain ${tone(s.gain) ?? ''}`}>
                {signed(s.gain)}
                <small>{pctText(s.pct)}</small>
              </span>
            ) : (
              <span className="inv-gain">—</span>
            )}
          </div>
        ))}
    </div>
  )
}

// ---------- Saisie d'un achat ----------

function PurchaseDialog({
  purchase,
  isNew,
  frPrices,
  entryOf,
  siteValue,
  onSave,
  onDelete,
  onClose,
  onPickInSeries,
  ownedCards,
  allPurchases,
}: {
  ownedCards?: OwnedCard[]
  allPurchases: InvPurchase[]
  onPickInSeries?: (draft: InvPurchase) => void
  purchase: InvPurchase
  isNew: boolean
  frPrices: FrPriceLookup | null
  entryOf: (item: InvItem) => FrCatalogEntry | null
  siteValue: (item: InvItem) => number | null
  onSave: (p: InvPurchase) => void
  onDelete: (id: string) => void
  onClose: () => void
}) {
  const [p, setRawP] = useState<InvPurchase>(() => withSeries(purchase, true))
  // Série vide : remplie avec celle des cartes choisies.
  // Tant qu'il n'a pas été tapé à la main (sinon l'effacer le remplirait aussitôt).
  const [seriesTyped, setSeriesTyped] = useState(false)
  const setP = (update: (x: InvPurchase) => InvPurchase) =>
    setRawP((x) => (seriesTyped ? update(x) : withSeries(update(x), true)))
  const [bulk, setBulk] = useState(false)
  const [fromCollection, setFromCollection] = useState(false)
  const set = <K extends keyof InvPurchase>(k: K, v: InvPurchase[K]) => setP((x) => ({ ...x, [k]: v }))
  const setItem = (id: string, patch: Partial<InvItem>) =>
    setP((x) => ({ ...x, items: x.items.map((it) => (it.id === id ? { ...it, ...patch } : it)) }))
  const preview = buildRows([cleanPurchase(p)], siteValue)

  return createPortal(
    <div className="inv-dialog-backdrop" onClick={onClose}>
      <div className="inv-dialog" role="dialog" aria-label="Achat" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>{isNew ? 'Nouvel achat' : `Achat ${purchase.id}`}</h3>
          <button type="button" className="inv-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </header>
        <h4>Infos de base</h4>
        <div className="inv-form">
          <label>
            <span>N°</span>
            <input value={p.id} onChange={(e) => set('id', e.target.value.toUpperCase())} />
          </label>
          <label>
            <span>Type</span>
            <select
              value={purchaseKind(p)}
              onChange={(e) => set('kind', e.target.value as PurchaseKind)}
            >
              {PURCHASE_KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>Date</span>
            <input type="date" value={p.date} onChange={(e) => set('date', e.target.value)} />
          </label>
          <label>
            <span>Série</span>
            <input value={p.series} placeholder="151, XY…" onChange={(e) => {
              setSeriesTyped(true)
              const series = e.target.value
              setRawP((x) => ({ ...x, series }))
            }} />
          </label>
          <label>
            <span>Plateforme</span>
            <select value={p.platform} onChange={(e) => set('platform', e.target.value)}>
              {[...new Set([...PLATFORMS, p.platform].filter(Boolean))].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          </label>
          <label>
            <span>Vendeur</span>
            <input value={p.seller} onChange={(e) => set('seller', e.target.value)} />
          </label>
          <MoneyField label="Prix payé" value={p.price} onChange={(v) => set('price', v)} />
          <label className="inv-check">
            <input type="checkbox" checked={p.received !== false} onChange={(e) => set('received', e.target.checked)} />
            <span>Reçu</span>
          </label>
        </div>
        <details className="inv-options">
          <summary>
            Options
            <small>
              port {euro(p.shipping)} · frais {euro(p.fees)}
              {p.link ? ' · lien ajouté' : ''}
            </small>
          </summary>
          <div className="inv-form">
            <MoneyField label="Frais de port" value={p.shipping} onChange={(v) => set('shipping', v)} />
            <MoneyField label="Frais plateforme" value={p.fees} onChange={(v) => set('fees', v)} />
            <FeeHelper p={p} onApply={(patch) => setP((x) => ({ ...x, ...patch }))} />
            <label className="is-wide">
              <span>Nom de l’achat (facultatif)</span>
              <input
                value={p.title ?? ''}
                placeholder={purchaseTitle({ ...p, title: undefined }, (it) => itemTitle(it))}
                onChange={(e) => set('title', e.target.value || undefined)}
              />
            </label>
            <label className="is-wide">
              <span>Lien de l’annonce</span>
              <input value={p.link ?? ''} onChange={(e) => set('link', e.target.value)} />
            </label>
          </div>
        </details>
        <p className="inv-total">
          Coût total : <strong>{euro(purchaseTotal(p))}</strong>
        </p>

        <h4>Cartes de l’achat</h4>
        {onPickInSeries ? (
          <div className="inv-pick-cta">
            <span>
              Lot de plusieurs cartes ? Choisis-les directement dans les séries, puis clique
              « Terminer la sélection » pour revenir ici.
            </span>
            <button type="button" className="inv-btn is-main" onClick={() => onPickInSeries(p)}>
              Choisir dans les séries
            </button>
          </div>
        ) : null}
        {p.items.map((it, i) => (
          <ItemEditor
            key={it.id}
            item={it}
            row={preview[i]}
            frPrices={frPrices}
            entry={entryOf(it)}
            onChange={(patch) => setItem(it.id, patch)}
            onRemove={
              p.items.length > 1 ? () => setP((x) => ({ ...x, items: x.items.filter((y) => y.id !== it.id) })) : undefined
            }
          />
        ))}
        <div className="inv-add-row">
          <button
            type="button"
            className="inv-btn"
            onClick={() => setP((x) => ({ ...x, items: [...x.items, { id: uid(), label: '', qty: 1 }] }))}
          >
            + Ajouter une carte
          </button>
          <button type="button" className="inv-btn" onClick={() => setBulk((b) => !b)}>
            + Ajouter une liste de cartes
          </button>
          {ownedCards?.length ? (
            <button
              type="button"
              className="inv-btn"
              onClick={() => {
                setFromCollection((b) => !b)
                setBulk(false)
              }}
            >
              Retrouver dans ma collection
            </button>
          ) : null}
        </div>
        {fromCollection && ownedCards ? (
          <FromCollection
            frPrices={frPrices}
            purchase={p}
            unassigned={unassignedCards(ownedCards, allPurchases, purchase.id)}
            onCancel={() => setFromCollection(false)}
            onAdd={(items, replaceFree) => {
              setP((x) => ({
                ...x,
                items: [...x.items.filter((it) => it.ref || (!replaceFree && it.label.trim())), ...items],
              }))
              setFromCollection(false)
            }}
          />
        ) : null}
        {bulk ? (
          <BulkAdd
            frPrices={frPrices}
            defaultSet={p.items.find((it) => it.ref)?.ref?.set ?? (/151/.test(p.series) ? 'sv03.5' : '')}
            freeLines={p.items.filter((it) => !it.ref && it.label.trim())}
            onCancel={() => setBulk(false)}
            onAdd={(items, replaceFree) => {
              setP((x) => ({
                ...x,
                items: [
                  // Les lignes vides (nouvel achat) disparaissent toujours.
                  ...x.items.filter((it) => it.ref || (!replaceFree && it.label.trim())),
                  ...items,
                ],
              }))
              setBulk(false)
            }}
          />
        ) : null}

        <footer>
          {!isNew ? (
            <button type="button" className="inv-btn is-danger" onClick={() => onDelete(purchase.id)}>
              Supprimer
            </button>
          ) : null}
          <span className="inv-spacer" />
          <button type="button" className="inv-btn" onClick={onClose}>
            Annuler
          </button>
          <button type="button" className="inv-btn is-main" onClick={() => onSave(p)}>
            Enregistrer
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}

function MoneyField({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const [text, setText] = useState(showNum(value))
  // Montant changé de l'extérieur (bouton « appliquer ») : on affiche la nouvelle valeur.
  if (Math.round(parseNum(text) * 100) !== Math.round((value || 0) * 100)) setText(showNum(value))
  return (
    <label>
      <span>{label}</span>
      <input
        inputMode="decimal"
        placeholder="0,00 €"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          onChange(parseNum(e.target.value))
        }}
      />
    </label>
  )
}

/** Société puis note d'une carte gradée. */
function GradePicker({ grade, onChange }: { grade: string; onChange: (grade: string) => void }) {
  const g = parseGrade(grade) ?? { company: 'PSA', note: '10' }
  return (
    <div className="inv-grade-picker">
      <GradeChooser company={g.company} grade={g.note} onChange={(company, note) => onChange(gradeText(company, note))} />
    </div>
  )
}

/** Note de gradation écrite dans un texte libre (« … PSA10 », « pca 9,5 »). */
function gradeInText(text: string | undefined): { grade: string; condition: undefined } | Record<string, never> {
  const m = (text ?? '').match(
    /\b(psa|pca|ccc|cgc|bgs|sgc|tag|collect\s*aura)\s*((?:black\s*label|pristine|perfect)\s*10|10\+|\d{1,2}(?:[.,]5)?(?:\s*(?:black\s*label|pristine|perfect))?)(?!\d)/i,
  )
  const g = m ? parseGrade(`${m[1]} ${m[2]}`) : null
  return g ? { grade: gradeText(g.company, g.note), condition: undefined } : {}
}

type Lang = 'all' | 'fr' | 'ja' | 'en'
const langOf = (c: FrCatalogEntry) => c.lang ?? 'fr'
const LANGS: Array<[Lang, string]> = [
  ['all', 'Toutes'],
  ['fr', 'FR'],
  ['ja', 'JP'],
  ['en', 'EN'],
]

/**
 * Recherche dans toutes les langues à la fois, les cartes les plus proches des mots en premier.
 * Les cartes de « Mes cartes » passent devant. Une version anglaise identique à une carte
 * française (même nom, même numéro) n'est pas répétée.
 */
function searchAllLanguages(lookup: FrPriceLookup | null, query: string, limit: number, lang: Lang) {
  const base = [...(lookup?.catalog ?? [])]
  const frKeys = new Set(
    base.filter((c) => langOf(c) === 'fr').map((c) => `${cardNumKey(c.num)}|${plainName(c.name)}`),
  )
  const en = (lookup?.fallback ?? []).filter((c) => !frKeys.has(`${cardNumKey(c.num)}|${plainName(c.name)}`))
  const pool = [...base, ...en].filter((c) => lang === 'all' || langOf(c) === lang)
  const owned = lookup?.owned ? searchCatalog(pool.filter(lookup.owned), query, limit) : []
  const found = searchCatalog(pool, query, limit * 2)
  // Une même carte peut figurer deux fois (deux impressions) : on n'en garde qu'une.
  const seen = new Set<string>()
  return [...owned, ...found]
    .filter((c) => {
      const k = `${c.set}|${cardNumKey(c.num)}|${plainName(c.name)}`
      if (seen.has(k)) return false
      seen.add(k)
      return true
    })
    .slice(0, limit)
}

const plainName = (s: string) =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')

function ItemEditor({
  item,
  row,
  frPrices,
  entry,
  onChange,
  onRemove,
}: {
  item: InvItem
  row: ItemRow | undefined
  frPrices: FrPriceLookup | null
  entry: FrCatalogEntry | null
  onChange: (patch: Partial<InvItem>) => void
  onRemove?: () => void
}) {
  const [query, setQuery] = useState('')
  const [lang, setLang] = useState<Lang>('all')
  // La saisie reste fluide : la recherche (tout le catalogue) suit juste après.
  const deferredQuery = useDeferredValue(query)
  const [more, setMore] = useState(!!(item.manualValue || item.costOverride || item.sold))
  // Ligne pas encore reliée : on propose directement les cartes qui collent à sa description.
  const results = useMemo(
    () =>
      searchAllLanguages(frPrices, deferredQuery || (item.ref ? '' : item.label), deferredQuery ? 12 : 5, lang),
    [frPrices, deferredQuery, item.ref, item.label, lang],
  )
  const linked = item.ref
  const pick = (c: FrCatalogEntry) => {
    const variant = linked?.variant ?? 'normal'
    const v = variant === 'reverse' ? c.reverseEur : c.eur
    onChange({
      ref: { set: c.set, num: c.num, variant, name: c.name, setName: c.setName, image: c.image },
      label: item.label || `${c.name} ${c.num}`,
      valueAtPurchase: item.valueAtPurchase ?? v ?? null,
      // « Mimikyu #341 PSA10 » : la note écrite dans la description devient l'état.
      ...(!item.grade ? gradeInText(item.label) : {}),
    })
    setQuery('')
  }
  const name = linked?.name ?? entry?.name

  return (
    <div className="inv-edit-item">
      <div className="inv-edit-top">
        {imageUrl(entry?.image ?? linked?.image) ? (
          <img src={imageUrl(entry?.image ?? linked?.image)!} alt="" className="inv-thumb" />
        ) : (
          <span className="inv-thumb is-empty" />
        )}
        <div className="inv-edit-main">
          {linked ? (
            <p className="inv-linked">
              <strong>
                {name ?? 'Carte'} {linked.num}
              </strong>{' '}
              <small>{linked.setName ?? entry?.setName ?? linked.set}</small>
              <button type="button" className="inv-link-btn" onClick={() => onChange({ ref: null })}>
                changer
              </button>
            </p>
          ) : (
            <>
              <input
                value={item.label}
                placeholder="Description (ex. Lot 90 communes)"
                onChange={(e) => onChange({ label: e.target.value })}
              />
              <input
                className="inv-search"
                value={query}
                placeholder={frPrices?.catalog ? 'Relier à une carte : nom ou numéro (ex. Dracaufeu 199, Mimiqui 341)' : 'Catalogue de prix indisponible'}
                onChange={(e) => setQuery(e.target.value)}
                disabled={!frPrices?.catalog}
              />
              {query || (!item.ref && item.label) ? (
                <div className="inv-lang" role="group" aria-label="Langue">
                  <small>{query ? 'Résultats' : 'Suggestions d’après la description'} :</small>
                  <div className="bubbles-seg">
                    {LANGS.map(([id, label]) => (
                      <button
                        key={id}
                        type="button"
                        className={lang === id ? 'is-on' : undefined}
                        onClick={() => setLang(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ) : null}
              {results.length ? (
                <ul className="inv-results">
                  {results.map((c) => (
                    <li key={`${c.set}|${c.num}`}>
                      <button type="button" onClick={() => pick(c)}>
                        {imageUrl(c.image) ? (
                          <img src={imageUrl(c.image)!} alt="" loading="lazy" />
                        ) : (
                          <span className="inv-result-noimg" />
                        )}
                        <span>
                          <strong>
                            {c.name} {c.num} <i className={`inv-lang-tag is-${langOf(c)}`}>{langOf(c) === 'ja' ? 'JP' : langOf(c).toUpperCase()}</i>
                          </strong>
                          <small>
                            {c.setName}
                            {frPrices?.owned?.(c) ? <b className="inv-owned"> · dans tes cartes</b> : null}
                          </small>
                        </span>
                        <em>{c.eur != null ? euro(c.eur) : '—'}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              ) : query && frPrices?.catalog ? (
                <small className="inv-noresult">Aucune carte trouvée{lang !== 'all' ? ' dans cette langue' : ''}. Essaie le nom seul, ou le numéro.</small>
              ) : null}
            </>
          )}
          <div className="inv-edit-row">
            {linked && !entry?.cardId ? (
              <div className="bubbles-seg" role="group" aria-label="Version">
                {(['normal', 'reverse'] as const).map((v) => (
                  <button
                    key={v}
                    type="button"
                    className={linked.variant === v ? 'is-on' : undefined}
                    onClick={() => onChange({ ref: { ...linked, variant: v } })}
                  >
                    {v === 'normal' ? 'Normale' : 'Reverse'}
                  </button>
                ))}
              </div>
            ) : null}
            <label className="inv-qty inv-cond">
              <span>État</span>
              <select
                value={item.grade ? 'graded' : (item.condition ?? 'nm')}
                onChange={(e) =>
                  e.target.value === 'graded'
                    ? onChange({ grade: item.grade || 'PSA 10', condition: undefined })
                    : onChange({ grade: undefined, condition: e.target.value === 'nm' ? undefined : e.target.value })
                }
                title="État Cardmarket ou carte gradée : la cote suit"
              >
                {CONDITIONS.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.abbr} · {c.label}
                  </option>
                ))}
                <option value="graded">Gradée…</option>
              </select>
            </label>
            {item.grade ? <GradePicker grade={item.grade} onChange={(grade) => onChange({ grade })} /> : null}
            <label className="inv-qty">
              <span>Qté</span>
              <input
                type="number"
                min={1}
                value={item.qty}
                onChange={(e) => onChange({ qty: Math.max(1, Number(e.target.value) || 1) })}
              />
            </label>
            <button type="button" className="inv-link-btn" onClick={() => setMore((m) => !m)}>
              {more ? 'moins d’options' : 'cote, vente…'}
            </button>
            {onRemove ? (
              <button type="button" className="inv-link-btn is-danger" onClick={onRemove}>
                retirer
              </button>
            ) : null}
          </div>
          {more ? (
            <div className="inv-edit-more">
              <NumberField
                label="Cote manuelle (€/carte)"
                value={item.manualValue}
                onChange={(v) => onChange({ manualValue: v })}
              />
              <NumberField
                label="Cote à l’achat (€/carte)"
                value={item.valueAtPurchase}
                onChange={(v) => onChange({ valueAtPurchase: v })}
              />
              <NumberField
                label="Part du coût imposée (€)"
                value={item.costOverride}
                onChange={(v) => onChange({ costOverride: v })}
              />
              <label>
                <span>Vendue le</span>
                <input
                  type="date"
                  value={item.sold?.date ?? ''}
                  onChange={(e) =>
                    onChange({
                      sold: e.target.value
                        ? { date: e.target.value, price: item.sold?.price ?? 0, fees: item.sold?.fees ?? 0 }
                        : null,
                    })
                  }
                />
              </label>
              {item.sold ? (
                <>
                  <NumberField
                    label="Prix de vente (€)"
                    value={item.sold.price}
                    onChange={(v) => onChange({ sold: { ...item.sold!, price: v ?? 0 } })}
                  />
                  <NumberField
                    label="Frais de vente (€)"
                    value={item.sold.fees}
                    onChange={(v) => onChange({ sold: { ...item.sold!, fees: v ?? 0 } })}
                  />
                </>
              ) : null}
            </div>
          ) : null}
          {row ? (
            <p className={`inv-edit-result ${tone(row.gain) ?? ''}`}>
              Coût réparti {euro(row.cost)}
              {row.unit != null ? ` · cote ${euro(row.unit)}${item.qty > 1 ? '/carte' : ''}` : ''}
              {row.gain != null ? ` → ${signed(row.gain)} (${pctText(row.pct)})` : ''}
            </p>
          ) : null}
        </div>
      </div>
    </div>
  )
}

/**
 * Contrôle des frais : récapitule prix + port + frais, compare les frais à la règle de la
 * plateforme et propose une correction. Rien n'est changé sans clic (confirmation).
 * Le port se déduit du total débité quand on l'a sous les yeux.
 */
function FeeHelper({
  p,
  onApply,
}: {
  p: InvPurchase
  onApply: (patch: Partial<InvPurchase>) => void
}) {
  const [total, setTotal] = useState<number | null>(null)
  const [askTotal, setAskTotal] = useState(false)
  if (!(p.price > 0)) return null
  const rule = platformFee(p.platform, p.price)
  const cents = (n: number) => Math.round(n * 100)
  const r2 = (n: number) => cents(n) / 100
  const sum = r2(p.price + p.shipping + p.fees)
  // Un centime d'écart toléré : l'arrondi exact varie selon la plateforme.
  const feeOk = rule != null && Math.abs(cents(rule.fee) - cents(p.fees)) <= 1
  // Frais saisis au-dessus de la règle, sans port : l'écart est souvent le port compté dedans.
  const extra = rule && !feeOk && p.fees > rule.fee && !p.shipping ? r2(p.fees - rule.fee) : 0

  // Total débité : port = total − prix − frais (ceux de la règle s'ils sont connus).
  const fee = feeOk || !rule ? p.fees : rule.fee
  const fromTotal = total != null ? r2(total - p.price - fee) : null
  const totalOk = total != null && cents(total) === cents(sum)
  const totalPatch =
    fromTotal != null && fromTotal >= 0 && !totalOk ? { shipping: fromTotal, fees: fee } : null

  const tone = !rule ? 'is-info' : feeOk && (total == null || totalOk) ? 'is-ok' : 'is-warn'
  return (
    <div className={`inv-fee-help is-wide ${tone}`}>
      <div className="inv-fee-sum">
        <span>
          {euro(p.price)} <small>prix</small>
        </span>
        <span>+</span>
        <span>
          {euro(p.shipping)} <small>port</small>
        </span>
        <span>+</span>
        <span className={rule && !feeOk ? 'is-off' : undefined}>
          {euro(p.fees)} <small>frais</small>
        </span>
        <span>=</span>
        <strong>{euro(sum)}</strong>
      </div>

      <div className="inv-fee-line">
        {!rule ? (
          <span>Pas de règle connue pour {p.platform} : reprends les frais affichés à la commande.</span>
        ) : feeOk ? (
          <span>
            ✓ Frais {p.platform} conformes ({rule.rule}).
          </span>
        ) : (
          <>
            <span>
              Frais {p.platform} attendus : <strong>{euro(rule.fee)}</strong> ({rule.rule})
              {extra ? ` · les ${euro(extra)} en plus ressemblent au port` : ''}.
            </span>
            <span className="inv-fee-actions">
              {extra ? (
                <button type="button" className="inv-btn is-main" onClick={() => onApply({ fees: rule.fee, shipping: extra })}>
                  Corriger : {euro(rule.fee)} de frais + {euro(extra)} de port
                </button>
              ) : null}
              <button
                type="button"
                className={`inv-btn${extra ? '' : ' is-main'}`}
                onClick={() => onApply({ fees: rule.fee })}
              >
                Mettre {euro(rule.fee)} de frais
              </button>
            </span>
          </>
        )}
      </div>

      {askTotal || !p.shipping ? (
        <div className="inv-fee-line">
          <MoneyField
            label="Total débité sur ta commande"
            value={total ?? 0}
            onChange={(v) => setTotal(v || null)}
          />
          {total == null ? (
            <small>Le port se calcule tout seul : total − prix − frais.</small>
          ) : totalOk ? (
            <span className="inv-fee-good">✓ Le total correspond.</span>
          ) : fromTotal != null && fromTotal < 0 ? (
            <small className="inv-fee-bad">Total plus bas que prix + frais : vérifie le montant.</small>
          ) : totalPatch ? (
            <button type="button" className="inv-btn is-main" onClick={() => onApply(totalPatch)}>
              Appliquer : port {euro(totalPatch.shipping)} · frais {euro(totalPatch.fees)}
            </button>
          ) : null}
        </div>
      ) : (
        <button type="button" className="inv-link-btn" onClick={() => setAskTotal(true)}>
          Vérifier avec le total débité
        </button>
      )}
    </div>
  )
}

function NumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | null | undefined
  onChange: (v: number | null) => void
}) {
  const [text, setText] = useState(showNum(value))
  return (
    <label>
      <span>{label}</span>
      <input
        inputMode="decimal"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          const n = parseNum(e.target.value)
          onChange(e.target.value.trim() === '' ? null : n)
        }}
      />
    </label>
  )
}


/** Ajout en masse : une série + une liste de numéros collée. */
/**
 * Retrouver le contenu d'un lot dont on n'a plus le détail : les cartes de « Mes cartes »
 * qui ne sont dans aucun autre achat, filtrées par série, version et rareté. Tout est coché
 * au départ ; on décoche ce qui n'en fait pas partie, puis on ajoute.
 */
function FromCollection({
  frPrices,
  purchase,
  unassigned,
  onAdd,
  onCancel,
}: {
  frPrices: FrPriceLookup | null
  purchase: InvPurchase
  unassigned: OwnedCard[]
  onAdd: (items: InvItem[], replaceFree: boolean) => void
  onCancel: () => void
}) {
  const catalog = useMemo(() => {
    const m = new Map<string, FrCatalogEntry>()
    for (const c of frPrices?.catalog ?? []) m.set(`${c.set}|${cardNumKey(c.num)}`, c)
    return m
  }, [frPrices])
  const entry = (c: OwnedCard) => catalog.get(`${c.set}|${cardNumKey(c.num)}`) ?? null

  const freeLines = purchase.items.filter((it) => !it.ref && it.label.trim())
  const hint = `${purchase.series} ${purchase.title ?? ''} ${freeLines.map((l) => l.label).join(' ')}`.toLowerCase()
  // Nombre de cartes attendu : quantité de la ligne non détaillée, sinon « 90 cartes » dans le texte.
  const expected =
    freeLines.reduce((n, l) => n + (l.qty > 1 ? l.qty : 0), 0) ||
    Number(hint.match(/(\d{2,4})\s*cartes?/)?.[1] ?? 0)

  const sets = useMemo(() => {
    const m = new Map<string, { name: string; n: number }>()
    for (const c of unassigned) {
      const cur = m.get(c.set) ?? { name: entry(c)?.setName ?? c.set, n: 0 }
      cur.n += c.qty
      m.set(c.set, cur)
    }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [unassigned, catalog])
  const guessSet =
    sets.find(([, v]) => hint.includes(plainName(v.name).slice(0, 6)) || (/151/.test(hint) && /151/.test(v.name)))?.[0] ??
    sets[0]?.[0] ??
    ''
  const [set, setSet] = useState(guessSet)
  const [variant, setVariant] = useState<'normal' | 'reverse' | 'all'>(/reverse/.test(hint) ? 'reverse' : 'normal')
  // « CO / UNCO » : communes et peu communes ; sinon tout.
  const coUnco = /\b(co|unco|communes?|peu communes?)\b/.test(hint)
  const [rarities, setRarities] = useState<Record<string, boolean>>({
    commune: true,
    'peu-commune': true,
    holo: !coUnco,
    autre: !coUnco,
  })
  const [off, setOff] = useState<Set<string>>(new Set())
  const [replaceFree, setReplaceFree] = useState(freeLines.length === 1)

  const kOf = (c: OwnedCard) => `${c.set}|${c.num}|${c.variant}`
  const shown = unassigned
    .filter((c) => c.set === set)
    .filter((c) => variant === 'all' || c.variant === variant)
    .filter((c) => rarities[rarityGroup(entry(c)?.rarity) ?? 'autre'])
    .sort((a, b) => Number.parseInt(a.num, 10) - Number.parseInt(b.num, 10) || a.variant.localeCompare(b.variant))
  const chosen = shown.filter((c) => !off.has(kOf(c)))
  const count = chosen.reduce((n, c) => n + c.qty, 0)
  const toggle = (c: OwnedCard) =>
    setOff((o) => {
      const n = new Set(o)
      if (n.has(kOf(c))) n.delete(kOf(c))
      else n.add(kOf(c))
      return n
    })

  const add = () =>
    onAdd(
      chosen.map((c) => {
        const e = entry(c)
        const name = e?.name ?? c.num
        return {
          id: uid(),
          label: `${name} ${c.num}${c.variant === 'reverse' ? ' reverse' : ''}`,
          qty: c.qty,
          ref: { set: c.set, num: c.num, variant: c.variant, name, setName: e?.setName, image: e?.image ?? null },
          valueAtPurchase: (c.variant === 'reverse' ? e?.reverseEur : e?.eur) ?? null,
        }
      }),
      replaceFree,
    )

  const RARITY_LABELS: Array<[string, string]> = [
    ['commune', 'Communes'],
    ['peu-commune', 'Peu communes'],
    ['holo', 'Holo / rares'],
    ['autre', 'Autres'],
  ]
  const total = unassigned.reduce((n, c) => n + c.qty, 0)

  return (
    <div className="inv-bulk inv-fromcol">
      <p className="inv-bulk-hint">
        {total} carte(s) de ta collection ne sont dans aucun autre achat. Choisis les filtres, puis
        décoche celles qui ne viennent pas de cette commande.
      </p>
      <div className="inv-edit-row">
        <label className="inv-bulk-set">
          <span>Série</span>
          <select value={set} onChange={(e) => setSet(e.target.value)}>
            {sets.map(([id, v]) => (
              <option key={id} value={id}>
                {v.name} ({v.n})
              </option>
            ))}
          </select>
        </label>
        <div className="bubbles-seg" role="group" aria-label="Version">
          {(
            [
              ['normal', 'Normales'],
              ['reverse', 'Reverses'],
              ['all', 'Les deux'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} type="button" className={variant === id ? 'is-on' : undefined} onClick={() => setVariant(id)}>
              {label}
            </button>
          ))}
        </div>
        <div className="bubbles-seg" role="group" aria-label="Rareté">
          {RARITY_LABELS.map(([id, label]) => (
            <button
              key={id}
              type="button"
              className={rarities[id] ? 'is-on' : undefined}
              onClick={() => setRarities((r) => ({ ...r, [id]: !r[id] }))}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <p className={`inv-total ${expected && count === expected ? 'is-match' : ''}`}>
        <strong>{count}</strong> carte(s) cochée(s)
        {expected ? (count === expected ? ` : pile les ${expected} du lot ✓` : ` · le lot en compte ${expected}`) : ''}
        {' · '}
        <button type="button" className="inv-link-btn" onClick={() => setOff(new Set())}>
          tout cocher
        </button>{' '}
        <button type="button" className="inv-link-btn" onClick={() => setOff(new Set(shown.map(kOf)))}>
          tout décocher
        </button>
      </p>
      {shown.length ? (
        <ul className="inv-fromcol-grid">
          {shown.map((c) => {
            const e = entry(c)
            const on = !off.has(kOf(c))
            return (
              <li key={kOf(c)}>
                <button type="button" className={on ? "is-on" : undefined} onClick={() => toggle(c)} title={`${e?.name ?? ""} ${c.num}`}>
                  {imageUrl(e?.image) ? <img src={imageUrl(e?.image)!} alt="" loading="lazy" /> : <span className="inv-result-noimg" />}
                  <small>
                    {c.num}
                    {c.variant === 'reverse' ? ' R' : ''}
                    {c.qty > 1 ? ` ×${c.qty}` : ''}
                  </small>
                </button>
              </li>
            )
          })}
        </ul>
      ) : (
        <p className="inv-noresult">Aucune carte avec ces filtres.</p>
      )}
      {freeLines.length ? (
        <label className="inv-check">
          <input type="checkbox" checked={replaceFree} onChange={(e) => setReplaceFree(e.target.checked)} />
          <span>
            {freeLines.length === 1
              ? `Remplacer la ligne « ${freeLines[0].label} » par ces cartes`
              : 'Remplacer les lignes non détaillées par ces cartes'}
          </span>
        </label>
      ) : null}
      <div className="inv-add-row">
        <button type="button" className="inv-btn" onClick={onCancel}>
          Annuler
        </button>
        <button type="button" className="inv-btn is-main" disabled={!count} onClick={add}>
          Ajouter {count || ''} carte(s)
        </button>
      </div>
    </div>
  )
}

function BulkAdd({
  frPrices,
  defaultSet,
  freeLines,
  onAdd,
  onCancel,
}: {
  frPrices: FrPriceLookup | null
  defaultSet: string
  freeLines: InvItem[]
  onAdd: (items: InvItem[], replaceFree: boolean) => void
  onCancel: () => void
}) {
  const sets = useMemo(() => {
    const m = new Map<string, string>()
    for (const c of frPrices?.catalog ?? []) if (!m.has(c.set)) m.set(c.set, c.setName)
    return [...m.entries()].sort((a, b) => a[1].localeCompare(b[1], 'fr'))
  }, [frPrices])
  const [chosenSet, setSet] = useState(defaultSet || 'sv03.5')
  // Série par défaut absente du catalogue : on prend la première proposée (celle affichée).
  const set = sets.some(([id]) => id === chosenSet) ? chosenSet : (sets[0]?.[0] ?? chosenSet)
  const [condition, setCondition] = useState('nm')
  const [text, setText] = useState('')
  const [replaceFree, setReplaceFree] = useState(freeLines.length === 1)

  const bySetNum = useMemo(() => {
    const m = new Map<string, FrCatalogEntry>()
    for (const c of frPrices?.catalog ?? []) if (c.set === set) m.set(cardNumKey(c.num), c)
    return m
  }, [frPrices, set])

  // Une « reverse » d'une carte qui n'en a pas (Arbok-ex…) est ajoutée en normale.
  const listed = useMemo(
    () =>
      parseCardList(text).map((l) =>
        l.variant === 'reverse' && hasNoReverse(bySetNum.get(l.num)?.rarity)
          ? { ...l, variant: 'normal' as const, noReverse: true }
          : l,
      ),
    [text, bySetNum],
  )
  const noReverse = listed.filter((l) => 'noReverse' in l).map((l) => bySetNum.get(l.num)?.name ?? l.num)
  const found = listed.filter((l) => bySetNum.has(l.num))
  const missing = listed.filter((l) => !bySetNum.has(l.num))
  const count = found.reduce((n, l) => n + l.qty, 0)
  const value = found.reduce((v, l) => {
    const c = bySetNum.get(l.num)!
    return v + ((l.variant === 'reverse' ? c.reverseEur : c.eur) ?? 0) * l.qty
  }, 0)

  const breakdown = (() => {
    const n = { commune: 0, 'peu-commune': 0, holo: 0, autre: 0, reverse: 0 }
    for (const l of found) {
      if (l.variant === 'reverse') n.reverse += l.qty
      else n[rarityGroup(bySetNum.get(l.num)?.rarity) ?? 'autre'] += l.qty
    }
    const parts = [
      n.commune ? `${n.commune} commune${n.commune > 1 ? 's' : ''}` : '',
      n['peu-commune'] ? `${n['peu-commune']} peu commune${n['peu-commune'] > 1 ? 's' : ''}` : '',
      n.holo ? `${n.holo} holo / rare${n.holo > 1 ? 's' : ''}` : '',
      n.autre ? `${n.autre} normale${n.autre > 1 ? 's' : ''}` : '',
      n.reverse ? `${n.reverse} reverse${n.reverse > 1 ? 's' : ''}` : '',
    ].filter(Boolean)
    return parts.length > 1 ? parts.join(' · ') : ''
  })()

  const add = () => {
    const items: InvItem[] = found.map((l) => {
      const c = bySetNum.get(l.num)!
      const v = l.variant === 'reverse' ? c.reverseEur : c.eur
      return {
        id: uid(),
        label: `${c.name} ${c.num}${l.variant === 'reverse' ? ' reverse' : ''}`,
        qty: l.qty,
        ref: { set: c.set, num: c.num, variant: l.variant, name: c.name, setName: c.setName, image: c.image },
        condition: condition === 'nm' ? undefined : condition,
        valueAtPurchase: v ?? null,
      }
    })
    onAdd(items, replaceFree)
  }

  return (
    <div className="inv-bulk">
      <div className="inv-edit-row">
        <label className="inv-bulk-set">
          <span>Série</span>
          <select value={set} onChange={(e) => setSet(e.target.value)}>
            {sets.length ? null : <option value={set}>{set}</option>}
            {sets.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <label className="inv-bulk-set">
          <span>État</span>
          <select value={condition} onChange={(e) => setCondition(e.target.value)}>
            {CONDITIONS.map((c) => (
              <option key={c.id} value={c.id}>
                {c.abbr} · {c.label}
              </option>
            ))}
          </select>
        </label>
        <p className="inv-bulk-hint">Normale par défaut · ajoute « R » pour une reverse (ex. 15R)</p>
      </div>
      <textarea
        className="inv-paste"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={'Colle les numéros, par exemple :\n2, 5, 8, 15R, 17 (R = reverse)\n1-30\n25x2\n4 — Salamèche (reverse)\nUne ligne « Reverses » fait passer la suite en reverse.'}
      />
      {listed.length ? (
        <p className="inv-total">
          <strong>{count}</strong> carte(s) reconnue(s)
          {breakdown ? ` : ${breakdown}` : ''}
          {value > 0 ? ` · cote totale ${euro(value)}` : ''}
          {missing.length ? ` · introuvables dans cette série : ${missing.map((m) => m.num).join(', ')}` : ''}
          {noReverse.length
            ? ` · pas de version reverse pour ${noReverse.join(', ')} : ajoutée(s) en normale`
            : ''}
        </p>
      ) : null}
      {freeLines.length ? (
        <label className="inv-check">
          <input type="checkbox" checked={replaceFree} onChange={(e) => setReplaceFree(e.target.checked)} />
          <span>
            {freeLines.length === 1
              ? `Remplacer la ligne « ${freeLines[0].label} » par ces cartes`
              : 'Remplacer les lignes non détaillées par ces cartes'}{' '}
            <small>(sinon elle reste en plus et le coût est partagé avec elle)</small>
          </span>
        </label>
      ) : null}
      <div className="inv-add-row">
        <button type="button" className="inv-btn" onClick={onCancel}>
          Annuler
        </button>
        <button type="button" className="inv-btn is-main" disabled={!found.length} onClick={add}>
          Ajouter {count || ''} carte(s)
        </button>
      </div>
    </div>
  )
}

// ---------- Import ----------

function ImportDialog({
  existing,
  onClose,
  onImport,
}: {
  existing: number
  onClose: () => void
  onImport: (purchases: InvPurchase[]) => void
}) {
  const [text, setText] = useState('')
  const result = useMemo(() => (text.trim() ? importTable(text) : null), [text])
  const detailed = result?.purchases.reduce((n, p) => n + p.items.filter((i) => i.ref).length, 0) ?? 0

  return createPortal(
    <div className="inv-dialog-backdrop" onClick={onClose}>
      <div className="inv-dialog" role="dialog" aria-label="Importer" onClick={(e) => e.stopPropagation()}>
        <header>
          <h3>Importer mon tableau</h3>
          <button type="button" className="inv-close" onClick={onClose} aria-label="Fermer">
            ×
          </button>
        </header>
        <p className="inv-sub">
          Dans Google Sheets, sélectionne ton tableau <strong>avec la ligne d’en-tête</strong>, copie-le
          et colle-le ici. Un fichier CSV fonctionne aussi. Un achat qui a le même numéro (A001…) est
          remplacé.
        </p>
        <textarea
          className="inv-paste"
          value={text}
          placeholder="Colle ton tableau ici"
          onChange={(e) => setText(e.target.value)}
        />
        <label className="inv-btn inv-file">
          Choisir un fichier CSV
          <input
            type="file"
            accept=".csv,.tsv,.txt"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) f.text().then(setText)
            }}
          />
        </label>
        {result ? (
          <p className="inv-total">
            {result.purchases.length} achat(s) reconnu(s), dont {detailed} carte(s) reliée(s)
            automatiquement.
            {existing ? ' Les achats déjà présents avec le même numéro seront remplacés.' : ''}
          </p>
        ) : null}
        <footer>
          <span className="inv-spacer" />
          <button type="button" className="inv-btn" onClick={onClose}>
            Annuler
          </button>
          <button
            type="button"
            className="inv-btn is-main"
            disabled={!result?.purchases.length}
            onClick={() => result && onImport(result.purchases)}
          >
            Importer
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  )
}
