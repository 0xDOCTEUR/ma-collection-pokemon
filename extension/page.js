/* Comparateur BubbleDex : recherche Vinted + Leboncoin depuis ton navigateur (tes connexions). */
const $ = (id) => document.getElementById(id)
const euro = (n) => (n == null ? '—' : `${n.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} €`)
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c])

let allAds = []
/** Favoris : annonces gardées à part (enregistrées dans le navigateur, gardées entre les recherches). */
let favs = []
/** Annonces déjà ouvertes (« Voir l'annonce ») : gardées entre les recherches. La dernière est mise en avant. */
let seen = {}
let lastSeen = null
;(async () => {
  try {
    const d = await chrome.storage.local.get(['seen', 'lastSeen'])
    seen = d.seen || {}
    lastSeen = d.lastSeen || null
  } catch {}
})()
function markSeen(id) {
  seen[id] = Date.now()
  lastSeen = id
  try {
    chrome.storage.local.set({ seen, lastSeen })
  } catch {}
  document.querySelectorAll('.card.is-last, .ad.is-last').forEach((el) => el.classList.remove('is-last'))
  render()
  if (!$('favs').hidden) renderFavs()
}
const seenClass = (a) => (seen[a.id] ? ' is-seen' : '') + (lastSeen === a.id ? ' is-last' : '')
const seenTag = (a) => (seen[a.id] ? `<span class="seen-tag">${lastSeen === a.id ? '◉ dernière ouverte' : '✓ déjà vue'}</span>` : '')
const isFav = (id) => favs.some((f) => f.id === id)
async function loadFavs() {
  try {
    favs = (await chrome.storage.local.get('favs')).favs || []
  } catch {
    favs = []
  }
  updateFavTab()
}
function saveFavs() {
  try {
    chrome.storage.local.set({ favs })
  } catch {}
  updateFavTab()
}
function toggleFav(id) {
  if (isFav(id)) favs = favs.filter((f) => f.id !== id)
  else {
    const a = allAds.find((x) => x.id === id)
    if (!a) return
    favs.unshift({ ...a, favAt: Date.now(), favSearch: lastName + (wanted ? ` ${wanted.num}${wanted.total ? '/' + wanted.total : ''}` : '') })
  }
  saveFavs()
  render()
  renderFavs()
}
function updateFavTab() {
  $('tabFavs').textContent = `Favoris (${favs.length})`
}
const favBtn = (a) =>
  `<button type="button" class="fav${isFav(a.id) ? ' is-on' : ''}" data-fav="${esc(a.id)}" title="${isFav(a.id) ? 'Retirer des favoris' : 'Ajouter aux favoris'}">${isFav(a.id) ? '★' : '☆'}</button>`
let wanted = null
const selected = new Set()

// ---------- Récupération des annonces ----------

const ask = (msg) => new Promise((resolve) => chrome.runtime.sendMessage(msg, resolve))
const blockedHint = {
  Vinted: 'Un onglet Vinted vient de s\'ouvrir : connecte-toi ou valide la vérification, puis relance.',
  Leboncoin: 'Un onglet Leboncoin vient de s\'ouvrir : valide la vérification (« je ne suis pas un robot »), puis relance.',
}

async function fetchVinted(query) {
  const r = await ask({ type: 'vinted', query })
  if (!r || r.error) throw Object.assign(new Error(r?.error || 'pas de réponse'), { kept: r?.keptTab })
  return r.items.map(BDX.fromVinted)
}

// ---------- Recherche par image (Vinted) ----------
// Les résultats ressemblent à la carte sans être forcément la même : ils restent dans leur
// propre rubrique et n'entrent pas dans les prix moyens.
let cardImage = ''
let imgAds = []
function setCardImage(dataUrl) {
  cardImage = dataUrl || ''
  $('imgPreview').src = cardImage
  $('imgPreview').hidden = !cardImage
  $('imgClear').hidden = !cardImage
  $('imgSearch').hidden = !cardImage
  $('imgDrop').classList.toggle('has-img', !!cardImage)
}
const toDataUrl = (blob) =>
  new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result)
    r.onerror = reject
    r.readAsDataURL(blob)
  })
async function useImageFile(file) {
  if (!file || !/^image\/(jpeg|png|webp)$/.test(file.type)) return
  setCardImage(await toDataUrl(file))
  searchByImage()
}
async function useImageUrl(url) {
  try {
    const res = await fetch(url)
    if (!res.ok) return false
    setCardImage(await toDataUrl(await res.blob()))
    return true
  } catch {
    return false
  }
}
let imageRun = 0
async function searchByImage() {
  if (!cardImage) return
  const run = ++imageRun
  imgAds = []
  $('imgResults').hidden = false
  $('imgResults').innerHTML = '<p class="empty">Recherche par image sur Vinted…</p>'
  const r = await ask({ type: 'vintedImage', dataUrl: cardImage })
  if (run !== imageRun) return
  if (!r || r.error) {
    $('imgResults').innerHTML = `<p class="empty">Recherche par image : ${esc(r?.error || 'pas de réponse')}.</p>`
    return
  }
  imgAds = r.items.map(BDX.fromVinted).map((a) => {
    const n = BDX.numberMatch(a.text, wanted)
    const other = wanted && BDX.otherNumber(a.text, wanted)
    return { ...a, match: n === 'exact' || n === 'numéro' ? n : other ? 'non' : 'image' }
  })
  renderImage()
}
function renderImage() {
  if (!imgAds.length) return
  const lang = $('lang').value
  const shown = new Set(visibleAds().map((a) => a.id))
  const list = imgAds
    .filter(
      (a) =>
        !shown.has(a.id) &&
        a.price > 0 &&
        (a.match !== 'non' || $('showLoose').checked) &&
        ($('showLots').checked || !a.lot) &&
        (lang === 'all' || a.lang === '?' || a.lang === (lang === 'ja' ? 'JP' : lang === 'en' ? 'EN' : 'FR')),
    )
    .sort((a, b) => a.price - b.price)
  $('imgResults').hidden = false
  $('imgResults').innerHTML = `<section class="group">
    <h2>Trouvées par l'image <small>${list.length} annonce${list.length > 1 ? 's' : ''} Vinted · à vérifier à l'œil, hors des prix moyens</small></h2>
    ${list.length ? `<div class="grid">${list.map(card).join('')}</div>` : '<p class="empty">Rien de plus que les résultats ci-dessus.</p>'}
  </section>`
}
$('imgFile').addEventListener('change', (e) => {
  useImageFile(e.target.files[0])
  e.target.value = ''
})
$('imgSearch').addEventListener('click', searchByImage)
$('imgClear').addEventListener('click', () => {
  imageRun += 1
  imgAds = []
  setCardImage('')
  $('imgResults').hidden = true
})
document.addEventListener('paste', (e) => {
  const f = [...(e.clipboardData?.files || [])].find((x) => x.type.startsWith('image/'))
  if (f) useImageFile(f)
})
document.addEventListener('dragover', (e) => e.preventDefault())
document.addEventListener('drop', (e) => {
  e.preventDefault()
  useImageFile([...(e.dataTransfer?.files || [])].find((x) => x.type.startsWith('image/')))
})

async function fetchLbc(query) {
  const r = await ask({ type: 'lbc', query })
  if (!r || r.error) throw Object.assign(new Error(r?.error || 'pas de réponse'), { kept: r?.keptTab })
  return r.ads.map(BDX.fromLbc)
}

async function fetchEbay(query, sold) {
  const r = await ask({ type: 'ebay', query, sold })
  if (!r || r.error) throw Object.assign(new Error(r?.error || 'pas de réponse'), { kept: r?.keptTab })
  return r.items.map(BDX.fromEbay)
}

let lastName = ''
let altName = ''
// Réédition (collection classique) : écarter l'ancienne version (2002, Aquapolis…).
let reprint = new URLSearchParams(location.search).get('reprint') === '1'
const OLD_ERA = /\b(19\d\d|200[0-9]|aquapolis|skyridge|expedition|wizards|wotc|e-?reader|1st edition|1ere edition|edition 1|set de base|base set|neo)\b/
const REPRINT_WORDS = /\b(30(e|eme)? ?(ans|anniv)|30th|anniversaire|anniversary|classique|classic|celebrations?|celebration|25 ?ans|25th|reimpression|reprint|2021|2026)\b/ // nom anglais d'une carte japonaise (« Charizard VSTAR »)
const nameOk = (t, n) => BDX.nameMatch(t, n) || (altName && BDX.nameMatch(t, altName))
/**
 * Langue voulue : française / anglaise = pas d'autre langue indiquée et le nom (dans cette
 * langue) dans l'annonce ; japonaise = indiquée japonaise (« jap », « japonaise »…).
 */
function langOk(a, lang) {
  if (lang === 'all') return true
  // Japonaise : « jap » dans l'annonce, ou langue non dite mais bon nom + bon numéro (« Dracaufeu VSTAR 212 »).
  if (lang === 'ja') return a.lang === 'JP' || (a.lang === '?' && (a.match === 'exact' || a.match === 'numéro'))
  const want = lang === 'en' ? 'EN' : 'FR'
  return (a.lang === want || a.lang === '?') && BDX.nameWords(a.text, lastName)
}
/** Groupe choisi depuis le site (ex. « Near Mint ») : on n'affiche que ces annonces. */
let groupFilter = new URLSearchParams(location.search).get('group') || ''
const cacheKey = (name, number) => `${name.trim().toLowerCase()}|${(number || '').trim()}|${$('lang').value}`
// ---------- Historique des recherches (50 dernières, gardées dans le navigateur) ----------
const LANG_LABEL = { fr: 'FR', en: 'EN', ja: 'JP', all: 'toutes langues' }
async function saveHistory(name, number) {
  try {
    const hist = (await chrome.storage.local.get('hist')).hist || []
    const groups = BDX.analyse(visibleAds(true))
      .filter((g) => g.count && g.mean)
      .sort((a, b) => b.count - a.count)
      .slice(0, 4)
      .map((g) => ({ key: g.key, mean: g.mean, count: g.count }))
    const lang = $('lang').value
    const entry = { name, number, lang, altName, at: Date.now(), found: allAds.length, kept: visibleAds(true).length, groups }
    const same = (h) => h.name.toLowerCase() === name.toLowerCase() && (h.number || '') === (number || '') && h.lang === lang
    // Une même carte : on garde ses anciens passages (petit historique des prix), 50 lignes au plus.
    hist.unshift(entry)
    const kept = []
    let perCard = 0
    for (const h of hist) {
      if (same(h)) perCard += 1
      if (same(h) && perCard > 5) continue
      kept.push(h)
    }
    await chrome.storage.local.set({ hist: kept.slice(0, 50) })
  } catch {}
}
async function renderHist() {
  const hist = (await chrome.storage.local.get('hist')).hist || []
  if (!hist.length) {
    $('hist').innerHTML = '<p class="empty">Aucune recherche pour l\'instant.</p>'
    return
  }
  $('hist').innerHTML =
    '<div class="hist-list">' +
    hist
      .map(
        (h, i) => `<div class="hist-row" data-hist="${i}">
      <b>${esc(h.name)}${h.number ? ' ' + esc(h.number) : ''}</b>
      <span class="muted">${esc(LANG_LABEL[h.lang] || h.lang)} · ${h.kept} annonce${h.kept > 1 ? 's' : ''}</span>
      <span class="prices">${(h.groups || []).map((g) => `${esc(g.key)} ${Math.round(g.mean)} € (${g.count})`).join(' · ')}</span>
      <span class="when">${esc(BDX.ageLabel(h.at))}</span>
      <button type="button" class="del" data-histdel="${i}" title="Retirer de l'historique">✕</button>
    </div>`,
      )
      .join('') +
    '</div>'
}
$('hist').addEventListener('click', async (e) => {
  const hist = (await chrome.storage.local.get('hist')).hist || []
  const del = e.target.closest('[data-histdel]')
  if (del) {
    hist.splice(Number(del.dataset.histdel), 1)
    await chrome.storage.local.set({ hist })
    renderHist()
    return
  }
  const row = e.target.closest('[data-hist]')
  if (!row) return
  const h = hist[Number(row.dataset.hist)]
  if (!h) return
  showTab('results')
  if (!(await showFromHistory(h, 2 * 3600000))) search(h.name, h.number || '')
})

/** Affiche une recherche déjà faite (gardée en mémoire), sans nouvelle requête. */
let searching = false
async function showFromHistory(h, maxAgeMs) {
  // La langue d'abord : elle fait partie de la clé de la mémoire (sinon rien n'était retrouvé).
  $('lang').value = h.lang || 'fr'
  $('name').value = h.name
  $('number').value = h.number || ''
  altName = h.altName || ''
  // Une recherche de l'historique : toutes les annonces, pas seulement l'état cliqué sur le site.
  groupFilter = ''
  renderGroupChip()
  const cached = await readCache(h.name, h.number || '', maxAgeMs)
  if (!cached) return false
  {
    lastName = h.name
    wanted = BDX.parseNumber(h.number || '')
    allAds = cached.ads
    lastNotes = cached.notes || []
    lastValo = cached.valo || null
    setStatus(`Résultats de la recherche faite ${BDX.ageLabel(cached.at)} (pas de nouvelle requête). « Chercher » pour actualiser.`)
    renderLinks(h.name, h.number || '')
    render()
    $('sendSite').disabled = false
  }
  return true
}

// Une recherche lancée depuis BubbleDex se termine : si ce comparateur est ouvert et ne fait
// rien, il l'affiche tout de suite.
const ownPage = new URLSearchParams(location.search).get('replyTab')
chrome.storage.onChanged.addListener((changes) => {
  if (ownPage || searching || !changes.hist?.newValue?.length) return
  const h = changes.hist.newValue[0]
  const prev = changes.hist.oldValue?.[0]
  if (prev && prev.at === h.at) return
  showFromHistory(h, 10 * 60000).then((ok) => {
    if (ok) setStatus(`Recherche reçue de BubbleDex (${BDX.ageLabel(h.at)}). « Chercher » pour actualiser.`)
  })
  if (!$('hist').hidden) renderHist()
})

async function saveCache(name, number) {
  try {
    const cache = (await chrome.storage.local.get('cache')).cache || {}
    // Annonces allégées (texte raccourci) : la mémoire de Chrome débordait et rien n'était gardé,
    // d'où une nouvelle recherche à chaque « Voir dans le comparateur ».
    const ads = allAds.map((a) => ({ ...a, text: String(a.text || '').slice(0, 600), extra: undefined, description: undefined }))
    cache[cacheKey(name, number)] = { at: Date.now(), ads, notes: lastNotes, valo: lastValo }
    const keys = Object.keys(cache).sort((a, b) => cache[b].at - cache[a].at)
    for (const k of keys.slice(30)) delete cache[k]
    await chrome.storage.local.set({ cache })
  } catch {}
}
async function readCache(name, number, maxAgeMs) {
  try {
    const c = ((await chrome.storage.local.get('cache')).cache || {})[cacheKey(name, number)]
    return c && Date.now() - c.at < maxAgeMs ? c : null
  } catch {
    return null
  }
}
let lastNotes = []
// ---------- ValoTCG (API officielle, clé de Doc gardée dans le navigateur) ----------
let lastValo = null
const VALO = 'https://api.valotcg.com/data/v1'
async function valoKey() {
  return ((await chrome.storage.local.get('valoKey')).valoKey || '').trim()
}
async function valoGet(path, key) {
  const res = await fetch(VALO + path, { headers: { Authorization: `Bearer ${key}`, Accept: 'application/json' } })
  const left = res.headers.get('x-credits-remaining')
  if (left != null) chrome.storage.local.set({ valoCredits: Number(left) })
  if (!res.ok) {
    const body = await res.json().catch(() => null)
    throw new Error(body?.error?.message || `erreur ${res.status}`)
  }
  return res.json()
}
const foldName = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()
/**
 * Prix ValoTCG d'une carte : identification (1 crédit, gardée pour toujours) puis résumé
 * (1 crédit, gardé 24 h). Environ 1 crédit par carte déjà vue, 2 la première fois.
 */
async function fetchValo(name, number, lang) {
  const key = await valoKey()
  if (!key) return null
  const language = lang === 'ja' ? 'ja' : lang === 'en' ? 'en' : 'fr'
  const want = BDX.parseNumber(number)
  const k = `${foldName(name)}|${want?.num ?? ''}|${language}`
  const store = await chrome.storage.local.get(['valoIds', 'valoCache'])
  const ids = store.valoIds || {}
  const cache = store.valoCache || {}
  const hit = cache[k]
  if (hit && Date.now() - hit.at < 86400000) return hit
  let id = ids[k]
  if (!id) {
    // Sans le total (« XY202/84 » → « XY202 ») : les promos n'en ont pas chez ValoTCG.
    const q = `${name} ${String(number || '').split('/')[0]}`.trim()
    const r = await valoGet(`/analysis/identify?q=${encodeURIComponent(q)}&game=pokemon&language=${language}`, key)
    const words = foldName(name).split(' ').filter((w) => w.length > 2 && w !== 'ex')
    const good = (r.candidates || []).find((c) => {
      // Promos : « XY202 », « SWSH020 » → on compare les chiffres (et le préfixe s'il y en a un).
      const raw = String(c.card?.printed_number || c.card?.number || '')
      const num = raw.replace(/\D/g, '').replace(/^0+(?=\d)/, '')
      if (want?.prefix && /[a-z]/i.test(raw) && !raw.toLowerCase().startsWith(want.prefix)) return false
      const nm = foldName(`${c.card?.name} ${c.card?.name_en}`)
      return (!want || num === String(want.num)) && words.every((w) => nm.includes(w))
    })
    if (!good) throw new Error('carte introuvable chez ValoTCG')
    id = good.card.card_id
    ids[k] = id
    await chrome.storage.local.set({ valoIds: ids })
  }
  const s = await valoGet(`/analysis/cards/${id}/summary`, key)
  const v = s.valotcg_price || {}
  const out = {
    at: Date.now(),
    id,
    edition: s.card?.edition?.name || '',
    eur: v.amount ?? null,
    confidence: v.confidence || null,
    sales: v.based_on?.sales_count ?? null,
    days: v.based_on?.window_days ?? null,
    basedOn: v.based_on?.source || null,
  }
  cache[k] = out
  for (const kk of Object.keys(cache).sort((a, b) => cache[b].at - cache[a].at).slice(200)) delete cache[kk]
  await chrome.storage.local.set({ valoCache: cache })
  return out
}
const CONF_FR = { high: 'élevée', medium: 'moyenne', low: 'faible' }
function renderValo() {
  const box = $('valo')
  if (!lastValo) {
    box.hidden = true
    return
  }
  box.hidden = false
  const v = lastValo
  box.className = `valo-box is-${v.confidence || 'none'}`
  box.innerHTML =
    v.eur != null
      ? `<b>ValoTCG</b> <strong>${v.eur.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })}</strong>` +
        ` · fiabilité ${CONF_FR[v.confidence] || '?'}` +
        (v.sales != null ? ` · ${v.sales} vente${v.sales > 1 ? 's' : ''} eBay${v.days ? ` sur ${v.days} j` : ''}` : '') +
        (v.edition ? ` <small>(${v.edition})</small>` : '')
      : `<b>ValoTCG</b> pas de prix pour cette carte`
}
async function search(name, number) {
  searching = true
  try {
    return await searchInner(name, number)
  } finally {
    searching = false
  }
}
async function searchInner(name, number) {
  lastName = name
  rememberSearch(name, number)
  listOpen.clear()
  listAll.clear()
  void renderCardmarket(name, number)
  wanted = BDX.parseNumber(number)
  // Gradées : souvent titrées « M Florizarre EX PSA 9 » sans le numéro, d'où des recherches à part.
  const lang = $('lang').value
  // Japonaises : les annonces disent « japonaise » / « jap ».
  const queries =
    lang === 'ja'
      ? [number ? `${name} ${number} japonaise` : `${name} japonaise`, ...(number ? [`${name} ${number}`] : []), `${name} jap`, `${name} japonaise PSA`, ...(altName ? [`${altName} japanese`] : [])]
      : [number ? `${name} ${number}` : name, ...(number ? [name] : []), `${name} PSA`, `${name} gradée`]
  setStatus('Recherche en cours sur Vinted, Leboncoin et eBay… (des onglets s\'ouvrent et se ferment en arrière-plan, c\'est normal)')
  const notes = []
  const found = new Map()
  const run = async (site, fetcher) => {
    for (const q of queries) {
      try {
        ;(await fetcher(q)).forEach((a) => found.set(a.id, a))
      } catch (e) {
        notes.push(`${site} : ${e.message}. ${e.kept ? blockedHint[site] : 'Ouvre ' + (site === 'Vinted' ? 'vinted.fr' : 'leboncoin.fr') + ' dans un onglet, puis relance.'}`)
        return
      }
    }
  }
  // eBay : moins de recherches (le site est très large), en vente + ventes conclues (vrais prix payés).
  const ebayQueries = queries.slice(0, 2)
  // Promos japonaises : les vendeurs écrivent souvent « S-P 3 » au lieu de « 003/S-P ».
  const promo = /^0*(\d+)\s*\/\s*([a-z-]+-?p)$/i.exec(String(number || '').trim())
  if (promo) queries.push(`${name} ${promo[2].toUpperCase()} ${promo[1]}`)
  const runEbay = async (sold) => {
    for (const q of ebayQueries) {
      try {
        ;(await fetchEbay(q, sold)).forEach((a) => found.set(a.id, a))
      } catch (e) {
        notes.push(`eBay : ${e.message}.`)
        return
      }
    }
  }
  lastValo = null
  const valoTask = fetchValo(name, number, lang)
    .then((v) => (lastValo = v))
    .catch((e) => notes.push(`ValoTCG : ${e.message}.`))
  const tasks = [run('Vinted', fetchVinted), run('Leboncoin', fetchLbc), runEbay(false), runEbay(true), valoTask]
  await Promise.all(tasks)
  allAds = [...found.values()].map((a) => {
    let match = BDX.numberMatch(a.text, wanted)
    // « Dracaufeu VSTAR 212 » : bon nom + bon numéro, mais sans le total → gardée (« sans total »).
    if (match === 'partiel' && nameOk(a.text, name) && !BDX.otherNumber(a.text, wanted)) match = 'numéro'
    if (reprint && match !== 'non') {
      const t = a.text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      if (OLD_ERA.test(t) && !REPRINT_WORDS.test(t)) match = 'non'
    }
    // Carte gradée avec le bon nom mais sans numéro écrit (et sans autre numéro) : on la garde.
    if (match !== 'exact' && a.grade && nameOk(a.text, name) && !BDX.otherNumber(a.text, wanted)) match = 'gradée'
    // Bon nom, aucun autre numéro cité, mais numéro absent (titres Vinted souvent courts) :
    // affichée avec « numéro à vérifier ».
    else if (match !== 'exact' && nameOk(a.text, name) && !BDX.otherNumber(a.text, wanted)) match = 'nom'
    return { ...a, match }
  })
  const notesUnique = [...new Set(notes)]
  lastNotes = notesUnique
  const count = (src) => allAds.filter((a) => a.source === src).length
  setStatus(
    `${count('Vinted')} annonces Vinted, ${count('Leboncoin')} Leboncoin, ${count('eBay')} eBay en vente, ${count('eBay (vendu)')} ventes eBay conclues.` +
      (notesUnique.length ? `<br><span class="warn">${notesUnique.map(esc).join('<br>')}</span>` : ''),
  )
  renderLinks(name, number)
  render()
  // D'abord enregistrer (cache + historique) : lancée depuis le site, cette page se ferme
  // dès que les prix sont envoyés, et l'enregistrement était perdu.
  await saveCache(name, number)
  await saveHistory(name, number)
  sendToSite()
  chrome.storage?.local.set({ last: { name, number } })
}

// ---------- Affichage ----------

function setStatus(html) {
  $('status').innerHTML = html
}

// ---------- Dernière recherche, partagée avec le panneau latéral ----------
const sameCard = (s, name, number) =>
  !!s && `${s.name}|${s.number || ''}`.toLowerCase() === `${name}|${number || ''}`.toLowerCase()
const readLast = async () => (await chrome.storage.local.get('lastSearch')).lastSearch
let remembering = Promise.resolve()
function rememberSearch(name, number) {
  remembering = readLast().then((s) => {
    if (sameCard(s, name, number)) return
    const query = `${name} ${number || ''}`.trim()
    return chrome.storage.local.set({ lastSearch: { query, name, number: number || '', from: 'comparator', at: Date.now() } })
  })
}

// ---------- Cardmarket ----------
// Pas de lecture des pages Cardmarket (protégées contre les robots) : le prix vient de PokéWallet.
let cmTurn = 0
async function renderCardmarket(name, number) {
  const box = $('cm')
  // Lancé dès le début de la recherche : ne pas redemander le même prix à la fin.
  if (box.dataset.card === `${name}|${number}`) return
  box.dataset.card = `${name}|${number}`
  const mine = ++cmTurn
  box.dataset.ready = '1'
  const show = (html) => {
    if (mine !== cmTurn) return
    box.innerHTML = `<span class="cm-name">Cardmarket</span>${html}`
    box.hidden = !document.querySelector('.site[value="Cardmarket"]').checked
  }
  const search = `https://www.cardmarket.com/fr/Pokemon/Products/Search?searchString=${encodeURIComponent(name)}`
  const open = (url) => `<a class="cm-open" href="${esc(/^https:\/\//i.test(url || '') ? url : search)}" target="_blank" rel="noopener">ouvrir ↗</a>`
  const key = ((await chrome.storage.local.get('pwKey')).pwKey || '').trim()
  if (!key) delete box.dataset.card
  if (!key) return show(`<span class="cm-note"><a href="cle.html" target="_blank">ajoute ta clé PokéWallet</a> pour voir le prix</span>${open()}`)
  show('<span class="cm-note">recherche du prix…</span>')
  try {
    const { searchCards, pricedRows, cardLabel } = await import('./prix.js')
    const p = new URLSearchParams(location.search)
    await remembering
    const saved = await readLast()
    // Prix déjà trouvé pour cette carte (panneau ou comparateur) : aucune nouvelle requête.
    let found = sameCard(saved, name, number) && saved.price?.cards?.length ? saved.price : null
    if (!found) {
      // Nom anglais fourni par le panneau ; sinon le nom tapé, puis le numéro seul s'il est complet.
      const known = p.get('name') === name ? p.get('cmName') : ''
      found = await searchCards(`${known || name} ${number || ''}`, key)
      if (!found.cards.length && String(number).includes('/')) found = await searchCards(number, key)
      const now = await readLast()
      if (found.cards.length && sameCard(now, name, number))
        await chrome.storage.local.set({ lastSearch: { ...now, from: 'comparator', price: { status: 'ok', cards: found.cards.slice(0, 10) } } })
    }
    const card = found.cards[0]
    if (!card) return show(`<span class="cm-note">aucun prix trouvé</span>${open()}`)
    const row = pricedRows(card)[0]
    const money = (v) => (v > 0 ? euro(v) : '—')
    const stat = (label, v) => `<span class="cm-stat"><small>${label}</small>${money(v)}</span>`
    show(
      `<span class="cm-trend" title="Tendance">${money(row.trend)}</span>` +
        stat('1 j', row.avg1) +
        stat('7 j', row.avg7) +
        stat('30 j', row.avg30) +
        stat('Bas', row.low) +
        `<span class="cm-src" title="${esc(cardLabel(card))} — toutes langues et tous états">${esc(cardLabel(card))} · <a href="https://pokewallet.io" target="_blank" rel="noopener">Data by PokéWallet</a></span>` +
        open(card.cardmarket.product_url),
    )
  } catch (e) {
    delete box.dataset.card
    show(`<span class="cm-note">${esc(e.message || 'prix indisponible')}</span>${open()}`)
  }
}

function renderLinks(name, number) {
  void renderCardmarket(name, number)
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

/** Annonces gardées par les filtres. allStates : sans le filtre « seulement cet état » (historique, fiche). */
function visibleAds(allStates = false) {
  const maxAge = Number($('maxAge').value) * 86400000
  // Françaises : pas marquée anglaise/japonaise, et le nom français est dans l'annonce
  // (une annonce « M Venusaur EX 100/108 » est la version anglaise).
  const lang = $('lang').value
  // Sites cochés (« eBay » couvre aussi les ventes conclues eBay).
  const sites = new Set([...document.querySelectorAll('.site:checked')].map((c) => c.value))
  return allAds.filter(
    (a) =>
      (allStates || !groupFilter || BDX.groupOf(a) === groupFilter) &&
      (!$('exactOnly').checked || $('showLoose').checked || a.match === 'exact' || a.match === 'numéro') &&
      sites.has(a.source.startsWith('eBay') ? 'eBay' : a.source) &&
      ($('showLoose').checked || langOk(a, lang)) &&
      (a.date ? !maxAge || Date.now() - a.date <= maxAge : !$('hideUndated').checked) && (a.match === 'exact' || a.match === 'numéro' || a.match === 'gradée' || a.match === 'nom' || $('showLoose').checked) && ($('showLots').checked || !a.lot) && a.price > 0,
  )
}

function showSoldSeg(html) {
  const seg = $('soldSeg')
  seg.innerHTML = html || ''
  seg.hidden = !html || !$('results').offsetParent
}
$('soldSeg').addEventListener('click', (e) => {
  const mode = e.target.closest('[data-sold]')
  if (!mode) return
  listSold = !!mode.dataset.sold
  render()
})

function render() {
  queueMicrotask(renderImage)
  showSoldSeg('')
  renderValo()
  const ads = visibleAds()
  {
    const maxAge = Number($('maxAge').value) * 86400000
    const why = { 'autre carte ou numéro': 0, lots: 0, 'trop anciennes': 0, 'sans prix': 0 }
    const sites = new Set([...document.querySelectorAll('.site:checked')].map((c) => c.value))
    for (const a of allAds) {
      if (ads.includes(a)) continue
      if (!sites.has(a.source.startsWith('eBay') ? 'eBay' : a.source)) continue
      if (!(a.price > 0)) why['sans prix'] += 1
      else if (a.lot && !$('showLots').checked) why.lots += 1
      else if (a.date && maxAge && Date.now() - a.date > maxAge) why['trop anciennes'] += 1
      else if ($('exactOnly').checked && a.match !== 'exact' && a.match !== 'numéro' && a.match !== 'non') why['numéro non confirmé'] = (why['numéro non confirmé'] || 0) + 1
      else if (a.match === 'non' || a.match === 'partiel') why['autre carte ou numéro'] += 1
      else if (!langOk(a, $('lang').value)) why['autre langue'] = (why['autre langue'] || 0) + 1
      else why['autre carte ou numéro'] += 1
    }
    const graded = ads.filter((a) => a.grade).length
    const parts = Object.entries(why).filter(([, n]) => n).map(([k, n]) => `${n} ${k}`)
    $('summary').textContent = `${ads.length} affichées (dont ${graded} gradées)${parts.length ? ` · écartées : ${parts.join(', ')}` : ''}`
  }
  const groups = BDX.analyse(ads)
  const sort = $('sort').value
  const sorter = {
    deal: (a, b) => (a.vsMedian ?? 0) - (b.vsMedian ?? 0) || a.price - b.price,
    price: (a, b) => a.price - b.price,
    recent: (a, b) => (b.date ?? 0) - (a.date ?? 0),
  }[sort]
  if (!ads.length) {
    $('results').innerHTML = !allAds.length
      ? ''
      : groupFilter
        ? `<p class="empty">Aucune annonce « ${esc(groupFilter)} » pour l'instant (la fiche se base peut-être sur une ancienne recherche : relance « Chercher »). <button type="button" class="link-btn" id="clearGroup">Voir toutes les annonces</button></p>`
        : `<p class="empty">Aucune annonce avec ce numéro. Dans « Filtres », coche « Tout afficher » pour voir les ${allAds.length} résultats bruts.</p>`
    $('clearGroup')?.addEventListener('click', () => {
      groupFilter = ''
      renderGroupChip()
      render()
    })
    return
  }
  if ($('view').value === 'list') {
    $('results').innerHTML = listView(groups, sorter)
    return
  }
  $('results').innerHTML = groups
    .filter((g) => g.ads.length)
    .map(
      (g) => `
    <section class="group">
      <h2>${esc(g.key)} <small>${g.count} annonce${g.count > 1 ? 's' : ''} · dès ${euro(g.min)} · moyenne ${euro(g.mean)} · médiane ${euro(g.median)}${g.soldCount ? ` · vendu en moyenne ${euro(g.soldMean)} sur eBay (${g.soldCount})` : ''}</small></h2>
      <div class="grid">${g.ads.slice().sort(sorter).map(card).join('')}</div>
    </section>`,
    )
    .join('')
}

/** Vue liste : un seul tableau en accordéon, une ligne par état / grade ; 5 annonces par ligne dépliée. */
const LIST_SIZE = 5
let listSold = false
let listSort = { col: 'median', dir: -1 }
const listOpen = new Set() // lignes dépliées
const listAll = new Set() // lignes dépliées en « Voir tout »

const PLATFORMS = { eBay: ['eBay', 'ebay'], Vinted: ['Vinted', 'vinted'], Leboncoin: ['LBC', 'lbc'], Cardmarket: ['Cardmarket', 'cm'] }
const platform = (source) => {
  const [name, cls] = PLATFORMS[source.startsWith('eBay') ? 'eBay' : source] || [source, '']
  return `<span class="pf ${cls}">${esc(name)}</span>`
}

function adRow(a) {
  const gap =
    a.vsMedian == null
      ? ''
      : `<span class="badge ${a.vsMedian <= -0.2 ? 'good' : a.vsMedian >= 0.25 ? 'bad' : ''}" title="Écart avec la médiane">${a.vsMedian >= 0 ? '+' : ''}${Math.round(a.vsMedian * 100)} %</span>`
  return `
  <li class="ad${a.sold ? ' is-sold' : ''}${seenClass(a)}" data-id="${esc(a.id)}">
    <div class="ad-price"><b>${euro(a.price)}</b>${gap}</div>
    <div class="ad-main">
      <div class="ad-title">${esc(a.title)}</div>
      <div class="ad-meta">${platform(a.source)}<span>${esc(a.lang)}</span><span>${esc(BDX.ageLabel(a.date))}</span>${a.match !== 'exact' ? '<b class="warn">numéro à vérifier</b>' : ''}${seenTag(a)}</div>
    </div>
    <div class="ad-actions">${a.sold ? '' : favBtn(a)}<a href="${esc(a.url)}" target="_blank" rel="noopener" data-visit="${esc(a.id)}">voir ↗</a></div>
  </li>`
}

function listView(groups, sorter) {
  const r = (n) => (n == null ? '—' : euro(Math.round(n * 100) / 100))
  const rowsOf = (g) => (listSold ? g.sold.slice().sort((a, b) => (b.date ?? 0) - (a.date ?? 0)) : g.ads.slice().sort(sorter))
  const count = (sold) => groups.reduce((n, g) => n + (sold ? g.sold : g.ads).length, 0)
  // « En vente / Vendues » : sur la ligne des onglets, une fois les résultats chargés.
  showSoldSeg(
    [
      [false, 'En vente'],
      [true, 'Vendues (eBay)'],
    ]
      .map(([sold, title]) => `<button type="button" data-sold="${sold ? 1 : ''}" aria-pressed="${sold === listSold}">${title} <small>${count(sold)}</small></button>`)
      .join(''),
  )
  const shown = groups.filter((g) => rowsOf(g).length)
  if (!shown.length) return `<p class="empty">${listSold ? 'Aucune vente trouvée.' : 'Aucune annonce en vente.'}</p>`

  // Mêmes colonnes, dans le même ordre, sur « En vente » et « Vendues » : on compare d'un coup d'œil.
  const prices = (list) => list.map((a) => a.price).filter((p) => p > 0)
  const columns = [
    ['count', 'Nb', (g) => rowsOf(g).length],
    ['min', 'Dès / Min', (g) => (prices(rowsOf(g)).length ? Math.min(...prices(rowsOf(g))) : null), r],
    ['mean', 'Prix moyen', (g) => (listSold ? g.soldMean : g.mean), r],
    ['median', 'Médiane', (g) => (listSold ? g.soldMedian : g.median), r],
  ]
  const sortColumn = columns.find(([col]) => col === listSort.col) ?? columns.find(([col]) => col === 'median')
  // Les valeurs absentes restent en bas, quel que soit le sens.
  const sorted = shown.slice().sort((x, y) => {
    const a = sortColumn[2](x)
    const b = sortColumn[2](y)
    return a == null || b == null ? (a == null) - (b == null) : (a - b) * listSort.dir
  })

  const head = columns
    .map(([col, title]) => {
      if (!col) return `<th class="c-last">${title}</th>`
      const on = col === sortColumn[0]
      return `<th class="c-${col}${on ? ' is-sorted' : ''}"${on ? ` aria-sort="${listSort.dir < 0 ? 'descending' : 'ascending'}"` : ''}><button type="button" data-col="${col}">${title}<i>${on ? (listSort.dir < 0 ? '↓' : '↑') : ''}</i></button></th>`
    })
    .join('')

  const body = sorted
    .map((g) => {
      const key = `${listSold}|${g.key}`
      const open = listOpen.has(key)
      const cells = columns.map(([col, , value, format]) => `<td class="c-${col ?? 'last'}">${format ? format(value(g), g) : value(g)}</td>`).join('')
      const row = `<tr class="grp${open ? ' is-open' : ''}" data-grp="${esc(key)}">
        <th scope="row"><button type="button" aria-expanded="${open}"><i>${open ? '▾' : '▸'}</i>${esc(g.key)}</button></th>${cells}</tr>`
      if (!open) return row
      const all = rowsOf(g)
      const full = listAll.has(key)
      return `${row}<tr class="detail"><td colspan="${columns.length + 1}">
        <ul class="ads">${(full ? all : all.slice(0, LIST_SIZE)).map(adRow).join('')}</ul>
        ${all.length > LIST_SIZE ? `<button type="button" class="more-rows" data-more="${esc(key)}">${full ? 'Réduire' : `Voir tout (${all.length})`}</button>` : ''}
      </td></tr>`
    })
    .join('')

  return `<div class="acc"><table>
    <colgroup><col class="w-key" /><col /><col /><col /><col /></colgroup>
    <thead><tr><th>État / grade</th>${head}</tr></thead>
    <tbody>${body}</tbody>
  </table></div>
  <p class="empty">${listSold ? 'Prix réellement payés, hors valeurs extrêmes.' : 'Moyennes et médianes sans les prix extrêmes.'} Clique sur une ligne pour voir ses annonces.</p>`
}

const toggleIn = (set, key) => {
  if (!set.delete(key)) set.add(key)
}

$('results').addEventListener('click', (e) => {
  const mode = e.target.closest('[data-sold]')
  const col = e.target.closest('[data-col]')
  const more = e.target.closest('[data-more]')
  const grp = e.target.closest('[data-grp]')
  let focus = ''
  if (mode) listSold = !!mode.dataset.sold
  else if (col) {
    const name = col.dataset.col
    // Même colonne : on inverse. Nouvelle colonne : décroissant, sauf « Dès » (le moins cher d'abord).
    listSort = { col: name, dir: listSort.col === name ? -listSort.dir : name === 'min' ? 1 : -1 }
    focus = `[data-col="${name}"]`
  } else if (more) toggleIn(listAll, more.dataset.more)
  else if (grp) {
    toggleIn(listOpen, grp.dataset.grp)
    focus = `[data-grp="${CSS.escape(grp.dataset.grp)}"] button`
  } else return
  render()
  if (focus) $('results').querySelector(focus)?.focus()
})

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
  <article class="card${selected.has(a.id) ? ' is-sel' : ''}${seenClass(a)}" data-id="${esc(a.id)}">
    <button type="button" class="photo" data-open="${esc(a.id)}" title="Voir toutes les photos">
      <img src="${esc(a.thumb || a.photos[0] || '')}" loading="lazy" alt="" />
      <span class="nphotos">${a.photos.length > 1 ? `${a.photos.length} photos` : 'photos'} 🔍</span>
    </button>
    <div class="info">
      ${seenTag(a)}
      <div class="price">${euro(a.price)} ${deal} ${favBtn(a)}</div>
      <div class="meta">${esc(a.source)} · ${esc(a.grade ? (a.grade.grade != null ? `${a.grade.grader} ${a.grade.grade}` : 'Gradée') : a.condition)} · ${esc(a.lang)}${a.match === 'non' || a.match === 'partiel' ? ' · <b class="warn">autre carte ?</b>' : a.match === 'numéro' ? ' · numéro sans total' : a.match !== 'exact' ? ' · <b>numéro à vérifier</b>' : ''}${a.lot ? ' · <b>lot</b>' : ''}</div>
      <div class="title">${esc(a.title)}</div>
      <div class="date${a.date && Date.now() - a.date > 365 * 86400000 ? ' old' : ''}">🕒 ${esc(BDX.ageLabel(a.date))}${a.date ? ` · ${new Date(a.date).toLocaleDateString('fr-FR')}` : ''}</div>
      <div class="ship">${esc(a.shippingNote)}${a.priceWithFees ? ` · ${euro(a.priceWithFees)} avec frais Vinted` : ''}${a.place ? ` · ${esc(a.place)}` : ''}</div>
      <div class="row">
        <a href="${esc(a.url)}" target="_blank" rel="noopener" data-visit="${esc(a.id)}">Voir l'annonce ↗</a>
        <label><input type="checkbox" data-sel="${esc(a.id)}" ${selected.has(a.id) ? 'checked' : ''}/> comparer</label>
      </div>
    </div>
  </article>`
}

/** Photos déjà connues (celles de la recherche). Plus aucune page d'annonce ouverte en arrière-plan. */
async function photosOf(ad) {
  return ad.fullPhotos || ad.photos
}

async function openViewer(ids) {
  const ads = ids.map((id) => adById(id)).filter(Boolean)
  $('viewer').hidden = false
  $('viewerBody').innerHTML = '<p class="empty">Chargement des photos…</p>'
  const cols = await Promise.all(
    ads.map(async (a) => {
      const photos = await photosOf(a)
      return `<div class="vcol">
        <div class="vhead"><b>${euro(a.price)}</b> · ${esc(a.source)} · ${esc(a.grade ? `${a.grade.grader} ${a.grade.grade ?? ''}` : a.condition)}
          <a href="${esc(a.url)}" target="_blank" rel="noopener" data-visit="${esc(a.id)}">annonce ↗</a></div>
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
  if ($('name').value.trim() !== lastName) {
    altName = ''
    reprint = false
  }
  groupFilter = ''
  renderGroupChip()
  // Autre carte que la précédente : son image ne vaut plus.
  if (cardImage && lastName && $('name').value.trim() !== lastName) $('imgClear').click()
  search($('name').value.trim(), $('number').value.trim())
})
;['showLoose', 'showLots', 'sort', 'maxAge', 'hideUndated', 'view', 'lang', 'exactOnly'].forEach((id) =>
  $(id).addEventListener('change', () => {
    render()
    renderImage()
  }),
)
const onAdClick = (e) => {
  const fav = e.target.closest('[data-fav]')
  if (fav) return toggleFav(fav.dataset.fav)
  const open = e.target.closest('[data-open]')
  if (open) openViewer([open.dataset.open])
}
;['results', 'imgResults'].forEach((id) => $(id).addEventListener('click', onAdClick))

// ---------- Onglet Favoris : tri par prix, date ajoutée, date de l'annonce, carte ----------
function renderFavs() {
  if (!favs.length) {
    $('favs').innerHTML = '<p class="empty">Aucun favori. Clique sur ☆ à côté du prix d\'une annonce pour la garder ici.</p>'
    return
  }
  const sort = $('favSort')?.value || 'added'
  const by = {
    added: (a, b) => b.favAt - a.favAt,
    price: (a, b) => a.price - b.price,
    priceDesc: (a, b) => b.price - a.price,
    date: (a, b) => (b.date ?? 0) - (a.date ?? 0),
  }[sort] || ((a, b) => b.favAt - a.favAt)
  const grouped = ($('favGroup')?.value || 'card') === 'card'
  const groups = new Map()
  for (const f of favs.slice().sort(by)) {
    const k = grouped ? f.favSearch || 'Autres' : 'Tous les favoris'
    if (!groups.has(k)) groups.set(k, [])
    groups.get(k).push(f)
  }
  const tools = `<div class="favtools">
    <label>Trier par
      <select id="favSort">
        <option value="added"${sort === 'added' ? ' selected' : ''}>Ajout aux favoris (récent d'abord)</option>
        <option value="price"${sort === 'price' ? ' selected' : ''}>Prix croissant</option>
        <option value="priceDesc"${sort === 'priceDesc' ? ' selected' : ''}>Prix décroissant</option>
        <option value="date"${sort === 'date' ? ' selected' : ''}>Annonce la plus récente</option>
      </select>
    </label>
    <label>Regrouper
      <select id="favGroup">
        <option value="card"${grouped ? ' selected' : ''}>Par carte</option>
        <option value="none"${grouped ? '' : ' selected'}>Tout ensemble</option>
      </select>
    </label>
    <button type="button" id="favCompare" ${selected.size >= 2 ? '' : 'disabled'}>Comparer la sélection (${selected.size})</button>
  </div>`
  $('favs').innerHTML =
    tools +
    [...groups]
      .map(
        ([k, list]) => `<section class="group">
      <h2>${esc(k)} <small>${list.length} favori${list.length > 1 ? 's' : ''} · dès ${euro(Math.min(...list.map((f) => f.price)))}</small></h2>
      <div class="grid">${list.map((f) => card(f).replace('class="card', 'class="card fav-card')).join('')}</div>
    </section>`,
      )
      .join('')
}
$('favs').addEventListener('click', (e) => {
  const fav = e.target.closest('[data-fav]')
  if (fav) {
    favs = favs.filter((f) => f.id !== fav.dataset.fav)
    saveFavs()
    renderFavs()
    render()
    return
  }
  const open = e.target.closest('[data-open]')
  if (open) return openViewer([open.dataset.open])
  if (e.target.id === 'favCompare') openViewer([...selected])
})
$('favs').addEventListener('change', (e) => {
  if (e.target.id === 'favSort' || e.target.id === 'favGroup') return renderFavs()
  const id = e.target.dataset?.sel
  if (!id) return
  if (e.target.checked && selected.size < 3) selected.add(id)
  else {
    e.target.checked = false
    selected.delete(id)
  }
  updateCompare()
  renderFavs()
})
function showTab(which) {
  $('results').hidden = which !== 'results'
  $('favs').hidden = which !== 'favs'
  $('hist').hidden = which !== 'hist'
  $('imgResults').classList.toggle('off-tab', which !== 'results')
  $('tabResults').classList.toggle('is-on', which === 'results')
  $('tabFavs').classList.toggle('is-on', which === 'favs')
  $('tabHist').classList.toggle('is-on', which === 'hist')
  $('soldSeg').hidden = which !== 'results' || !$('soldSeg').innerHTML
  if (which === 'favs') renderFavs()
  if (which === 'hist') renderHist()
}
$('tabResults').addEventListener('click', () => showTab('results'))
$('tabFavs').addEventListener('click', () => showTab('favs'))
$('tabHist').addEventListener('click', () => showTab('hist'))
loadFavs()
const onAdSelect = (e) => {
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
}
;['results', 'imgResults'].forEach((id) => $(id).addEventListener('change', onAdSelect))
function updateCompare() {
  $('compareBtn').textContent = `Comparer (${selected.size})`
  $('compareBtn').disabled = selected.size < 2
  $('compareBtn').hidden = selected.size === 0
}
$('compareBtn').addEventListener('click', () => openViewer([...selected]))
$('viewerClose').addEventListener('click', () => ($('viewer').hidden = true))
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('viewer').hidden = true
})

// Reprend la dernière recherche ; accepte aussi ?name=…&number=… (lien depuis BubbleDex).
;(async () => {
  const p = new URLSearchParams(location.search)
  if (p.get('lang') && ['fr', 'en', 'ja', 'all'].includes(p.get('lang'))) $('lang').value = p.get('lang')
  altName = p.get('altName') || ''
  // Image de la carte envoyée par BubbleDex : prête à servir ; lancée d'office pour une japonaise.
  const imgUrl = p.get('img') || ''
  const imageReady = /^https:\/\//.test(imgUrl) ? useImageUrl(imgUrl) : Promise.resolve(false)
  const replyTab = p.get('replyTab')
  imageReady.then((ok) => {
    // Pas pour une recherche de prix en arrière-plan : la page se ferme dès l'envoi.
    if (ok && !replyTab && p.get('lang') === 'ja') {
      wanted = BDX.parseNumber(p.get('number') || '')
      searchByImage()
    }
  })
  let last = p.get('name') ? { name: p.get('name'), number: p.get('number') || '' } : null
  if (!last) {
    // Ouvert à la main : on affiche tout de suite la dernière recherche (même lancée depuis le site).
    const h = ((await chrome.storage.local.get('hist')).hist || [])[0]
    // Recherche plus récente faite dans le panneau : c'est elle qu'on garde affichée.
    const s = await readLast()
    if (s?.name && (!h || s.at > h.at)) {
      if (!(await showFromHistory({ name: s.name, number: s.number }, 7 * 86400000))) renderLinks(s.name, s.number || '')
      return
    }
    if (h && (await showFromHistory(h, 7 * 86400000))) return
    last = (await chrome.storage?.local.get('last'))?.last
  }
  if (last?.name) {
    $('name').value = last.name
    $('number').value = last.number || ''
    if (p.get('name')) {
      // Ouvert depuis un prix de la fiche BubbleDex : on réutilise la recherche faite il y a
      // moins de 2 h (aucune nouvelle requête), sinon on relance.
      // Même recherche que celle affichée sur la fiche (jusqu'à 7 jours) : pas de nouvelle recherche,
      // donc immédiat et sans fenêtre qui s'ouvre.
      const cached = p.get('group') ? await readCache(last.name, last.number || '', 7 * 86400000) : null
      if (cached) {
        lastName = last.name
        wanted = BDX.parseNumber(last.number || '')
        allAds = cached.ads
        lastNotes = cached.notes || []
        lastValo = cached.valo || null
    lastValo = cached.valo || null
        setStatus(`Résultats de la recherche faite ${BDX.ageLabel(cached.at)} (pas de nouvelle requête). « Chercher » pour actualiser.`)
        renderLinks(last.name, last.number || '')
        render()
      } else search(last.name, last.number || '')
    }
    renderGroupChip()
  }
})()

// Numéro de version en haut à droite : pour voir d'un coup d'œil si la mise à jour est faite.
try {
  $('version').textContent = `v${chrome.runtime.getManifest().version}`
} catch {}

// ---------- Survol (Leboncoin seulement) ----------
// Leboncoin donne toutes les photos dès la recherche : le survol les affiche sans aucune
// requête de plus. Vinted et eBay n'en donnent qu'une : pas de survol pour eux.
let hoverId = null
function adById(id) {
  return allAds.find((a) => a.id === id) || imgAds.find((a) => a.id === id) || favs.find((a) => a.id === id)
}
function placeHover(el) {
  const box = $('hover')
  const r = el.getBoundingClientRect()
  const w = box.offsetWidth
  const left = r.right + 12 + w < window.innerWidth ? r.right + 12 : Math.max(8, r.left - 12 - w)
  const top = Math.min(Math.max(8, r.top), Math.max(8, window.innerHeight - box.offsetHeight - 8))
  box.style.left = `${left}px`
  box.style.top = `${top}px`
}
function hoverIn(el) {
  const ad = adById(el.dataset.open)
  if (!ad || ad.source !== 'Leboncoin') return
  hoverId = ad.id
  const photos = ad.photos
  const n = photos.length
  const box = $('hover')
  box.className = `hoverbox n${Math.min(n, 6)}`
  box.innerHTML =
    `<div class="hhead"><b>${euro(ad.price)}</b> · Leboncoin · ${n} photo${n > 1 ? 's' : ''}</div>` +
    `<div class="hgrid">${photos.slice(0, 12).map((p) => `<img src="${esc(p)}" alt="" />`).join('')}</div>`
  box.hidden = false
  placeHover(el)
  box.querySelectorAll('img').forEach((img) => img.addEventListener('load', () => placeHover(el), { once: true }))
}
function hoverOut() {
  hoverId = null
  $('hover').hidden = true
}
for (const root of ['results', 'favs']) {
  $(root).addEventListener('mouseover', (e) => {
    const el = e.target.closest('.photo[data-open]')
    if (el && el.dataset.open !== hoverId) hoverIn(el)
  })
  $(root).addEventListener('mouseout', (e) => {
    const el = e.target.closest('.photo[data-open]')
    if (el && !el.contains(e.relatedTarget)) hoverOut()
  })
}

// Clic sur « Voir l'annonce » (ou le lien de la grande vue) : l'annonce est marquée comme vue.
document.addEventListener('click', (e) => {
  const a = e.target.closest('[data-visit]')
  if (a) markSeen(a.dataset.visit)
}, true)
document.addEventListener('auxclick', (e) => {
  const a = e.target.closest('[data-visit]')
  if (a) markSeen(a.dataset.visit)
}, true)

document.querySelectorAll('.site').forEach((c) =>
  c.addEventListener('change', () => {
    if (c.value === 'Cardmarket') $('cm').hidden = !c.checked || !$('cm').dataset.ready
    else render()
  }),
)

// ---------- Renvoi des moyennes au site BubbleDex (quand la recherche vient du site) ----------
function buildResult() {
  const groups = BDX.analyse(visibleAds(true)).map((g) => ({
    key: g.key,
    count: g.count,
    min: g.min,
    mean: g.mean,
    median: g.median,
    soldCount: g.soldCount,
    soldMean: g.soldMean,
    // Les annonces elles-mêmes (prix, site, lien), pour les voir sur la fiche, triées par prix.
    ads: [...(g.ads || []), ...(g.sold || [])]
      .filter((a) => a.price > 0)
      .sort((x, y) => (x.priceWithFees || x.price) - (y.priceWithFees || y.price))
      .slice(0, 15)
      .map((a) => ({ p: Math.round((a.priceWithFees || a.price) * 100) / 100, s: a.source, t: String(a.title || '').slice(0, 80), u: a.url, v: !!a.sold })),
  }))
  const bySite = {}
  for (const a of visibleAds(true)) bySite[a.source] = (bySite[a.source] || 0) + 1
  const result = { at: Date.now(), manual: !new URLSearchParams(location.search).get('replyTab'), found: allAds.length, kept: visibleAds(true).length, why: $('summary').textContent, lang: $('lang').value, notes: lastNotes, name: lastName, number: $('number').value.trim(), groups, bySite, valo: lastValo, version: chrome.runtime.getManifest().version }
  return result
}

/** Garde chaque résultat (50 derniers) : le site les récupère au rechargement s'il les a ratés. */
async function keepForSite(reqId, result) {
  try {
    const list = (await chrome.storage.local.get('siteResults')).siteResults || []
    list.unshift({ reqId, result })
    await chrome.storage.local.set({ siteResults: list.slice(0, 50) })
  } catch {}
}

function sendToSite() {
  const p = new URLSearchParams(location.search)
  const tabId = p.get('replyTab')
  if (allAds.length) $('sendSite').disabled = false
  if (allAds.length && p.get('reqId')) keepForSite(p.get('reqId'), buildResult())
  if (!tabId) return
  chrome.runtime.sendMessage({ type: 'siteResult', tabId, reqId: p.get('reqId') || '', result: buildResult() })
}

// Recherche faite à la main : envoie les moyennes aux onglets BubbleDex ouverts. Le site les
// range sur la fiche qui a le même nom, le même numéro et la même langue.
$('sendSite').addEventListener('click', async () => {
  const r = await ask({ type: 'siteBroadcast', result: buildResult() })
  setStatus(
    r?.sent
      ? `Envoyé à BubbleDex (${r.sent} onglet${r.sent > 1 ? 's' : ''}). Ouvre la fiche de la carte : la colonne « Annonces » est remplie.`
      : 'Aucun onglet BubbleDex ouvert : ouvre le site, puis clique à nouveau.',
  )
})

// Filtre « seulement cet état / ce grade » (venu du site), avec une croix pour l'enlever.
function renderGroupChip() {
  let chip = $('groupChip')
  if (!groupFilter) {
    chip?.remove()
    return
  }
  if (!chip) {
    chip = document.createElement('button')
    chip.type = 'button'
    chip.id = 'groupChip'
    chip.className = 'group-chip'
    chip.addEventListener('click', () => {
      groupFilter = ''
      renderGroupChip()
      render()
    })
    $('barLeft').append(chip)
  }
  chip.textContent = `Seulement : ${groupFilter} ✕`
}

// Clé API ValoTCG : gardée seulement dans ce navigateur (jamais envoyée ailleurs qu'à ValoTCG).
;(async () => {
  const input = $('valoKey')
  const state = $('valoKeyState')
  const show = async () => {
    const { valoKey: k, valoCredits: c } = await chrome.storage.local.get(['valoKey', 'valoCredits'])
    state.textContent = k ? `enregistrée${c != null ? ` · ${c} crédits restants` : ''}` : 'aucune clé : ValoTCG désactivé'
  }
  input.value = await valoKey()
  input.addEventListener('change', async () => {
    await chrome.storage.local.set({ valoKey: input.value.trim() })
    show()
  })
  show()
})()

// ---------- Ligne 2 : vue Liste / Photos et menu « Filtres » ----------
function syncViewSeg() {
  document.querySelectorAll('#viewSeg [data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === $('view').value)))
}
$('viewSeg').addEventListener('click', (e) => {
  const b = e.target.closest('[data-view]')
  if (!b || $('view').value === b.dataset.view) return
  $('view').value = b.dataset.view
  syncViewSeg()
  $('view').dispatchEvent(new Event('change'))
})
syncViewSeg()
// Un clic ailleurs ou Échap referme le menu « Filtres ».
document.addEventListener('pointerdown', (e) => {
  const menu = $('filtersMenu')
  if (menu.open && !menu.contains(e.target)) menu.open = false
})
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') $('filtersMenu').open = false
})
