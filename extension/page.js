/* Comparateur BubbleDex : recherche Vinted + Leboncoin depuis ton navigateur (tes connexions). */
const $ = (id) => document.getElementById(id)
const euro = (n) => (n == null ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

let allAds = []
let wanted = null
const selected = new Set()

// ---------- Récupération des annonces ----------

async function fetchVinted(query) {
  const url = (page) =>
    `https://www.vinted.fr/api/v2/catalog/items?search_text=${encodeURIComponent(query)}&per_page=96&page=${page}&order=relevance`
  let res = await fetch(url(1), { credentials: 'include' })
  if (res.status === 401 || res.status === 403) {
    // Pas encore de jeton Vinted : une visite de la page d'accueil le crée.
    await fetch('https://www.vinted.fr/', { credentials: 'include' })
    res = await fetch(url(1), { credentials: 'include' })
  }
  if (!res.ok) throw new Error(`Vinted a répondu ${res.status}`)
  const first = await res.json()
  let items = first.items || []
  if (items.length >= 96) {
    const r2 = await fetch(url(2), { credentials: 'include' })
    if (r2.ok) items = items.concat((await r2.json()).items || [])
  }
  return items.map(BDX.fromVinted)
}

async function fetchLbc(query) {
  const res = await fetch(`https://www.leboncoin.fr/recherche?text=${encodeURIComponent(query)}`, { credentials: 'include' })
  if (!res.ok) throw new Error(`Leboncoin a répondu ${res.status}`)
  const html = await res.text()
  const ads = BDX.lbcAdsFromHtml(html)
  if (ads == null) throw new Error('Leboncoin demande une vérification')
  return ads.map(BDX.fromLbc)
}

/** Photos complètes d'une annonce Vinted (la recherche n'en donne qu'une). */
async function vintedPhotos(ad) {
  try {
    const res = await fetch(`https://www.vinted.fr/api/v2/items/${ad.rawId}`, { credentials: 'include' })
    if (!res.ok) return ad.photos
    const data = await res.json()
    const photos = (data.item?.photos || []).map((p) => p.full_size_url || p.url).filter(Boolean)
    if (data.item?.description) ad.text = `${ad.title} ${data.item.description}`
    return photos.length ? photos : ad.photos
  } catch {
    return ad.photos
  }
}

async function search(name, number) {
  wanted = BDX.parseNumber(number)
  const queries = [number ? `${name} ${number}` : name]
  if (number) queries.push(name)
  setStatus('Recherche en cours sur Vinted et Leboncoin…')
  const notes = []
  const found = new Map()
  const tasks = []
  for (const q of queries) {
    tasks.push(
      fetchVinted(q).then(
        (list) => list.forEach((a) => found.set(a.id, a)),
        (e) => notes.push(`Vinted : ${e.message}. Ouvre vinted.fr dans un onglet (connecté), puis relance.`),
      ),
    )
    tasks.push(
      fetchLbc(q).then(
        (list) => list.forEach((a) => found.set(a.id, a)),
        (e) => notes.push(`Leboncoin : ${e.message}. Ouvre leboncoin.fr dans un onglet, valide la vérification si elle s'affiche, puis relance.`),
      ),
    )
  }
  await Promise.all(tasks)
  allAds = [...found.values()].map((a) => ({ ...a, match: BDX.numberMatch(a.text, wanted) }))
  const notesUnique = [...new Set(notes)]
  const count = (src) => allAds.filter((a) => a.source === src).length
  setStatus(
    `${count('Vinted')} annonces Vinted, ${count('Leboncoin')} Leboncoin.` +
      (notesUnique.length ? `<br><span class="warn">${notesUnique.map(esc).join('<br>')}</span>` : ''),
  )
  renderLinks(name, number)
  render()
  chrome.storage?.local.set({ last: { name, number } })
}

// ---------- Affichage ----------

function setStatus(html) {
  $('status').innerHTML = html
}

function renderLinks(name, number) {
  const q = encodeURIComponent(`${name} ${number || ''}`.trim())
  const links = [
    ['eBay (ventes conclues)', `https://www.ebay.fr/sch/i.html?_nkw=${q}&LH_Sold=1&LH_Complete=1`],
    ['eBay (en vente)', `https://www.ebay.fr/sch/i.html?_nkw=${q}`],
    ['Cardmarket', `https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=${encodeURIComponent(name)}`],
    ['PriceCharting (prix par grade)', `https://www.pricecharting.com/search-products?q=${q}&type=prices`],
  ]
  $('links').innerHTML =
    'Comparer ailleurs : ' + links.map(([t, u]) => `<a href="${u}" target="_blank" rel="noopener">${esc(t)}</a>`).join(' · ')
}

function visibleAds() {
  return allAds.filter(
    (a) => (a.match === 'exact' || ($('showLoose').checked && a.match !== 'non')) && ($('showLots').checked || !a.lot) && a.price > 0,
  )
}

function render() {
  const ads = visibleAds()
  const groups = BDX.analyse(ads)
  const sort = $('sort').value
  const sorter = {
    deal: (a, b) => (a.vsMedian ?? 0) - (b.vsMedian ?? 0) || a.price - b.price,
    price: (a, b) => a.price - b.price,
    recent: (a, b) => (b.date ?? 0) - (a.date ?? 0),
  }[sort]
  if (!ads.length) {
    $('results').innerHTML = allAds.length
      ? `<p class="empty">Aucune annonce avec ce numéro. Coche « Afficher aussi les annonces sans le bon numéro » pour voir les ${allAds.length} résultats bruts.</p>`
      : ''
    return
  }
  $('results').innerHTML = groups
    .map(
      (g) => `
    <section class="group">
      <h2>${esc(g.key)} <small>${g.count} annonce${g.count > 1 ? 's' : ''} · dès ${euro(g.min)} · médiane ${euro(g.median)}</small></h2>
      <div class="grid">${g.ads.slice().sort(sorter).map(card).join('')}</div>
    </section>`,
    )
    .join('')
}

function card(a) {
  const deal =
    a.vsMedian == null
      ? ''
      : a.vsMedian <= -0.2
        ? `<span class="badge good">${Math.round(a.vsMedian * 100)} % · bonne affaire</span>`
        : a.vsMedian >= 0.25
          ? `<span class="badge bad">+${Math.round(a.vsMedian * 100)} % · cher</span>`
          : `<span class="badge">${a.vsMedian >= 0 ? '+' : ''}${Math.round(a.vsMedian * 100)} %</span>`
  return `
  <article class="card${selected.has(a.id) ? ' is-sel' : ''}" data-id="${esc(a.id)}">
    <button type="button" class="photo" data-open="${esc(a.id)}" title="Voir toutes les photos">
      <img src="${esc(a.thumb || a.photos[0] || '')}" loading="lazy" alt="" />
      <span class="nphotos">${a.photos.length > 1 ? `${a.photos.length} photos` : 'photos'} 🔍</span>
    </button>
    <div class="info">
      <div class="price">${euro(a.price)} ${deal}</div>
      <div class="meta">${esc(a.source)} · ${esc(a.grade ? (a.grade.grade != null ? `${a.grade.grader} ${a.grade.grade}` : 'Gradée') : a.condition)} · ${esc(a.lang)}${a.match === 'partiel' ? ' · <b>numéro à vérifier</b>' : ''}${a.lot ? ' · <b>lot</b>' : ''}</div>
      <div class="title">${esc(a.title)}</div>
      <div class="ship">${esc(a.shippingNote)}${a.priceWithFees ? ` · ${euro(a.priceWithFees)} avec frais Vinted` : ''}${a.place ? ` · ${esc(a.place)}` : ''}</div>
      <div class="row">
        <a href="${esc(a.url)}" target="_blank" rel="noopener">Voir l'annonce ↗</a>
        <label><input type="checkbox" data-sel="${esc(a.id)}" ${selected.has(a.id) ? 'checked' : ''}/> comparer</label>
      </div>
    </div>
  </article>`
}

async function photosOf(ad) {
  if (ad.source === 'Vinted' && !ad.fullPhotos) ad.fullPhotos = await vintedPhotos(ad)
  return ad.fullPhotos || ad.photos
}

async function openViewer(ids) {
  const ads = ids.map((id) => allAds.find((a) => a.id === id)).filter(Boolean)
  $('viewer').hidden = false
  $('viewerBody').innerHTML = '<p class="empty">Chargement des photos…</p>'
  const cols = await Promise.all(
    ads.map(async (a) => {
      const photos = await photosOf(a)
      return `<div class="vcol">
        <div class="vhead"><b>${euro(a.price)}</b> · ${esc(a.source)} · ${esc(a.grade ? `${a.grade.grader} ${a.grade.grade ?? ''}` : a.condition)}
          <a href="${esc(a.url)}" target="_blank" rel="noopener">annonce ↗</a></div>
        <div class="vtitle">${esc(a.title)}</div>
        ${photos.length < 2 ? '<div class="warn">Une seule photo : demande le verso et les coins au vendeur.</div>' : ''}
        ${photos.map((p) => `<a href="${esc(p)}" target="_blank" rel="noopener"><img src="${esc(p)}" alt="" /></a>`).join('')}
      </div>`
    }),
  )
  $('viewerBody').className = ads.length > 1 ? 'compare' : 'single'
  $('viewerBody').innerHTML = cols.join('')
}

// ---------- Évènements ----------

$('search').addEventListener('submit', (e) => {
  e.preventDefault()
  selected.clear()
  updateCompare()
  search($('name').value.trim(), $('number').value.trim())
})
;['showLoose', 'showLots', 'sort'].forEach((id) => $(id).addEventListener('change', render))
$('results').addEventListener('click', (e) => {
  const open = e.target.closest('[data-open]')
  if (open) openViewer([open.dataset.open])
})
$('results').addEventListener('change', (e) => {
  const id = e.target.dataset?.sel
  if (!id) return
  if (e.target.checked) {
    if (selected.size >= 3) {
      e.target.checked = false
      return
    }
    selected.add(id)
  } else selected.delete(id)
  e.target.closest('.card')?.classList.toggle('is-sel', e.target.checked)
  updateCompare()
})
function updateCompare() {
  $('compareBtn').textContent = `Comparer (${selected.size})`
  $('compareBtn').disabled = selected.size < 2
}
$('compareBtn').addEventListener('click', () => openViewer([...selected]))
$('viewerClose').addEventListener('click', () => ($('viewer').hidden = true))
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('viewer').hidden = true
})

// Reprend la dernière recherche ; accepte aussi ?name=…&number=… (lien depuis BubbleDex).
;(async () => {
  const p = new URLSearchParams(location.search)
  let last = p.get('name') ? { name: p.get('name'), number: p.get('number') || '' } : null
  if (!last) last = (await chrome.storage?.local.get('last'))?.last
  if (last?.name) {
    $('name').value = last.name
    $('number').value = last.number || ''
    if (p.get('name')) search(last.name, last.number || '')
  }
})()
