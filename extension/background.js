// Chrome refuse parfois de toucher aux onglets pendant que tu en déplaces un (« Tabs cannot be
// edited right now ») : on réessaie quelques fois au lieu de planter.
async function retryTabs(fn) {
  for (let i = 0; ; i += 1) {
    try {
      return await fn()
    } catch (e) {
      if (i < 20 && /cannot be edited right now|dragging/i.test(String(e?.message || e))) {
        await new Promise((r) => setTimeout(r, 300))
        continue
      }
      throw e
    }
  }
}

// Onglet « BubbleSearch » posé sur BubbleDex : ouvre le panneau latéral, ou le referme s'il est
// ouvert. Chaque panneau ouvert garde une liaison ici, ce qui dit dans quelles fenêtres il l'est.
const panels = new Map()

chrome.runtime.onConnect.addListener((port) => {
  if (port.name !== 'panel') return
  let windowId = null
  port.onMessage.addListener((msg) => {
    if (typeof msg?.windowId !== 'number') return
    windowId = msg.windowId
    panels.set(windowId, port)
  })
  port.onDisconnect.addListener(() => {
    if (panels.get(windowId) === port) panels.delete(windowId)
  })
})

chrome.runtime.onMessage.addListener((msg, sender) => {
  if (msg?.type !== 'togglePanel' || !sender.tab) return
  const port = panels.get(sender.tab.windowId)
  if (port) {
    panels.delete(sender.tab.windowId)
    port.postMessage({ type: 'close' })
  } else {
    // Sans attente avant cet appel : Chrome exige qu'il suive directement le clic.
    chrome.sidePanel.open({ windowId: sender.tab.windowId })
  }
})

// Clic sur l'icône : ouvre la page du comparateur.
chrome.action.onClicked.addListener(() => openComparator(chrome.runtime.getURL('page.html')))

/** Réutilise l'onglet du comparateur déjà ouvert (hors fenêtre de travail) au lieu d'en ouvrir un nouveau. */
async function openComparator(url) {
  const base = chrome.runtime.getURL('page.html')
  const tabs = (await chrome.tabs.query({})).filter(
    (t) => t.url?.startsWith(base) && t.windowId !== workerWin && !t.url.includes('replyTab='),
  )
  const t = tabs[0]
  if (!t) return retryTabs(() => chrome.tabs.create({ url, active: true }))
  if (url !== base) await retryTabs(() => chrome.tabs.update(t.id, { url, active: true }))
  else await retryTabs(() => chrome.tabs.update(t.id, { active: true }))
  await retryTabs(() => chrome.windows.update(t.windowId, { focused: true })).catch(() => {})
}

// Les sites bloquent les requêtes venant de l'extension (403 anti-robot). On fait donc la
// recherche dans un vrai onglet du site, ouvert en arrière-plan : c'est exactement comme si
// tu la faisais toi-même, avec tes cookies et la vérification déjà passée.

function waitLoaded(tabId, timeoutMs = 25000) {
  return new Promise((resolve) => {
    const done = () => {
      chrome.tabs.onUpdated.removeListener(listener)
      clearTimeout(timer)
      resolve()
    }
    const listener = (id, info) => {
      if (id === tabId && info.status === 'complete') done()
    }
    const timer = setTimeout(done, timeoutMs)
    chrome.tabs.onUpdated.addListener(listener)
    chrome.tabs.get(tabId).then((t) => t.status === 'complete' && done(), done)
  })
}

// ---------- Fenêtre de travail réduite ----------
// Les recherches s'ouvrent dans une deuxième fenêtre Chrome, réduite dans la barre des tâches,
// pour ne pas encombrer tes onglets. Elle se ferme toute seule quand il n'y a plus rien à faire,
// et ne s'affiche que si un site demande une vérification anti-robot.
let workerWin = null
let workerShown = false
let closeTimer = null
async function workerAlive() {
  if (workerWin == null) return false
  try {
    await chrome.windows.get(workerWin)
    return true
  } catch {
    workerWin = null
    return false
  }
}
/**
 * Onglet de recherche dans la fenêtre réduite. La fenêtre est créée directement avec la page à
 * lire (plus de page vide « about:blank ») : quand son dernier onglet se ferme, Chrome ferme la
 * fenêtre tout seul.
 */
async function hiddenTab(url) {
  clearTimeout(closeTimer)
  try {
    if (await workerAlive()) return await retryTabs(() => chrome.tabs.create({ windowId: workerWin, url, active: false }))
    const w = await retryTabs(() => chrome.windows.create({ url, state: 'minimized', focused: false }))
    workerWin = w.id
    workerShown = false
    return w.tabs[0]
  } catch {
    // Fenêtre impossible à créer : ancien comportement, onglet en arrière-plan.
    return retryTabs(() => chrome.tabs.create({ url, active: false }))
  }
}
function closeWorkerSoon() {}

// Ménage : fenêtres réduites laissées par les anciennes versions avec seulement des pages vides.
;(async () => {
  try {
    for (const w of await chrome.windows.getAll({ populate: true })) {
      if (w.state === 'minimized' && w.tabs?.length && w.tabs.every((t) => !t.url || t.url === 'about:blank')) {
        await chrome.windows.remove(w.id).catch(() => {})
      }
    }
  } catch {}
})()
async function closeTab(id) {
  await retryTabs(() => chrome.tabs.remove(id)).catch(() => {})
  closeWorkerSoon()
}
chrome.windows.onRemoved.addListener((id) => {
  if (id === workerWin) workerWin = null
})

async function inTab(url, func, args = [], opts = {}) {
  const first = await inTabOnce(url, func, args, { ...opts, keepIfFails: false, hidden: true })
  // Rien reçu ou erreur dans la fenêtre réduite (Chrome y freine certaines pages, Leboncoin
  // surtout) : on refait une fois dans un onglet en arrière-plan de ta fenêtre.
  if (first && !first.error) return first
  return inTabOnce(url, func, args, { ...opts, hidden: false })
}

async function inTabOnce(url, func, args = [], { keepIfFails = false, hidden = true } = {}) {
  const tab = hidden ? await hiddenTab(url) : await retryTabs(() => chrome.tabs.create({ url, active: false }))
  try {
    await waitLoaded(tab.id)
    // Laisse le temps au site de finir de charger (et à une éventuelle vérification).
    await new Promise((r) => setTimeout(r, 1200))
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func, args })
    const value = res?.result
    if (value?.error && keepIfFails) {
      // Vérification anti-robot affichée : on laisse l'onglet ouvert et on le montre.
      await retryTabs(() => chrome.tabs.update(tab.id, { active: true }))
      if (tab.windowId === workerWin) {
        workerShown = true
        await retryTabs(() => chrome.windows.update(tab.windowId, { state: 'normal', focused: true })).catch(() => {})
      }
      return { ...value, keptTab: true }
    }
    closeTab(tab.id)
    return value
  } catch (e) {
    closeTab(tab.id)
    return { error: String(e?.message || e) }
  }
}

// --- fonctions exécutées DANS la page du site ---

// Recherche par image de Vinted : on dépose l'image de la carte dans son champ d'envoi, puis on
// valide le recadrage. La page se recharge ensuite avec les annonces ressemblantes.
async function vintedImageUploadInPage(dataUrl) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms))
  const input = () => document.querySelector('input[data-testid="search-by-image-upload-input"]')
  for (let i = 0; i < 20 && !input(); i += 1) {
    const btn = document.querySelector('[data-testid="search-by-image-button"]')
    if (btn && i % 5 === 0) btn.click()
    if (location.pathname.includes('/member/')) break
    await wait(500)
  }
  if (location.pathname.includes('/member/')) return { error: 'connecte-toi à Vinted (la recherche par image le demande)' }
  const el = input()
  if (!el) return { error: 'recherche par image introuvable sur la page Vinted' }
  const blob = await (await fetch(dataUrl)).blob()
  const dt = new DataTransfer()
  dt.items.add(new File([blob], `carte.${(blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg')}`, { type: blob.type || 'image/jpeg' }))
  el.files = dt.files
  el.dispatchEvent(new Event('change', { bubbles: true }))
  for (let i = 0; i < 24; i += 1) {
    await wait(500)
    const go = [...document.querySelectorAll('[role="dialog"] button')].find((b) => b.innerText.trim() === 'Rechercher' && !b.disabled)
    if (go) {
      // Un instant plus tard : le rechargement de la page ne doit pas couper cette réponse.
      setTimeout(() => go.click(), 200)
      return { ok: true }
    }
  }
  return { error: "Vinted n'a pas accepté l'image" }
}

async function vintedImageSearch(dataUrl) {
  let last = { error: 'recherche par image impossible' }
  // D'abord dans la fenêtre réduite, puis dans un onglet en arrière-plan si Chrome l'a freinée.
  for (const hidden of [true, false]) {
    const tab = hidden ? await hiddenTab('https://www.vinted.fr/catalog') : await retryTabs(() => chrome.tabs.create({ url: 'https://www.vinted.fr/catalog', active: false }))
    let keep = false
    try {
      await waitLoaded(tab.id)
      const [up] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func: vintedImageUploadInPage, args: [dataUrl] })
      if (!up?.result?.ok) {
        last = { error: up?.result?.error || 'envoi de l\'image impossible' }
        if (/connecte-toi/.test(last.error)) {
          keep = true
          await retryTabs(() => chrome.tabs.update(tab.id, { active: true }))
          return { ...last, keptTab: true }
        }
        continue
      }
      let arrived = false
      for (let i = 0; i < 30 && !arrived; i += 1) {
        await new Promise((r) => setTimeout(r, 500))
        arrived = /search_by_image_id=/.test((await chrome.tabs.get(tab.id)).url || '')
      }
      if (!arrived) {
        last = { error: 'Vinted n\'a pas affiché de résultats pour cette image' }
        continue
      }
      await waitLoaded(tab.id)
      const [read] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, func: vintedSearchInPage, args: ['', true] })
      if (read?.result?.items) return read.result
      last = { error: read?.result?.error || 'aucune annonce lue' }
    } catch (e) {
      last = { error: String(e?.message || e) }
    } finally {
      if (!keep) closeTab(tab.id)
    }
  }
  return last
}

async function vintedSearchInPage(query, pageOnly) {
  const url = (page) =>
    `/api/v2/catalog/items?search_text=${encodeURIComponent(query)}&per_page=96&page=${page}&order=relevance`
  let apiError = ''
  // Résultats d'une recherche par image : l'API par texte ne les donne pas, on lit la page.
  if (!pageOnly) try {
    const res = await fetch(url(1), { credentials: 'include', headers: { accept: 'application/json' } })
    if (res.ok) {
      const items = (await res.json()).items || []
      if (items.length) return { items }
    } else apiError = `API ${res.status}`
  } catch (e) {
    apiError = String(e)
  }
  // L'API ne répond pas : on lit les annonces affichées dans la page de recherche.
  const fromDom = () => {
    const byId = new Map()
    for (const a of document.querySelectorAll('a[href*="/items/"]')) {
      const m = a.href.match(/\/items\/(\d+)/)
      if (!m || byId.has(m[1])) continue
      const box = a.closest('[data-testid*="grid-item"], .feed-grid__item, .new-item-box__container') || a.parentElement || a
      // Le titre du lien contient souvent tout : « titre, marque : …, état : …, 25,00 €, 26,95 € inclus »
      const img0 = box.querySelector('img')
      const label = [a.getAttribute('title'), a.getAttribute('aria-label'), img0?.getAttribute('alt')].filter(Boolean).join(' · ')
      // L'adresse de l'annonce contient le titre : /items/123-m-florizarre-ex-100-108
      const slug = decodeURIComponent((a.pathname.match(/\/items\/\d+-([^/?#]+)/) || [])[1] || '').replace(/-/g, ' ')
      const text = `${slug} ${label} ${box.innerText || ''}`
      const prices = [...text.matchAll(/(\d[\d\s\u202f.]*,\d{2})\s*€/g)].map((x) => Number(x[1].replace(/[\s\u202f.]/g, '').replace(',', '.')))
      const status = (label.match(/[ée]tat\s*:\s*([^,]+)/i) || [])[1] || ''
      const img = box.querySelector('img')
      byId.set(m[1], {
        id: Number(m[1]),
        title: label.split(',')[0] || slug || (box.innerText || '').split('\n')[0],
        description: text,
        price: { amount: prices[0] || 0 },
        total_item_price: prices[1] ? { amount: prices[1] } : null,
        // srcset contient l'adresse complète (avec l'heure d'envoi, qui donne la date de l'annonce).
        photo: {
          url: img?.currentSrc || img?.src || '',
          full_size_url: (img?.getAttribute('srcset') || '').split(',').map((x) => x.trim().split(' ')[0]).filter(Boolean).pop() || img?.currentSrc || img?.src || '',
        },
        url: a.href,
        status,
      })
    }
    return [...byId.values()]
  }
  for (let i = 0; i < 20; i += 1) {
    const items = fromDom()
    if (items.length >= 8 || (items.length && i > 6)) {
      // Fait défiler pour charger un peu plus d'annonces.
      window.scrollTo(0, document.body.scrollHeight)
      await new Promise((r) => setTimeout(r, 1200))
      return { items: fromDom(), via: 'page' }
    }
    if (/aucun r[ée]sultat|pas de r[ée]sultat/i.test(document.body?.innerText || '') && i > 3) return { items: [] }
    await new Promise((r) => setTimeout(r, 600))
  }
  return { error: `aucune annonce lue (${apiError || 'page vide'})` }
}

async function lbcReadInPage() {
  // Cherche n'importe où dans les données de la page un tableau d'annonces (list_id + subject) :
  // Leboncoin change souvent l'organisation de ses données.
  const findAds = (root) => {
    const seen = new Set()
    const stack = [root]
    while (stack.length) {
      const o = stack.pop()
      if (!o || typeof o !== 'object' || seen.has(o)) continue
      seen.add(o)
      if (Array.isArray(o) && o.length && o[0] && typeof o[0] === 'object' && 'list_id' in o[0] && 'subject' in o[0]) return o
      for (const v of Object.values(o)) if (v && typeof v === 'object') stack.push(v)
    }
    return null
  }
  // Annonces visibles dans la page (si les données ne sont pas trouvées).
  const fromDom = () => {
    const byId = new Map()
    for (const a of document.querySelectorAll('a[href*="/ad/"]')) {
      const m = a.href.match(/\/(\d{6,})(?:[/?#.]|$)/)
      if (!m || byId.has(m[1])) continue
      const box = a.closest('article, li, [data-qa-id="aditem_container"]') || a
      const text = box.innerText || ''
      const price = (text.match(/(\d[\d\s\u202f.]*(?:,\d+)?)\s*€/) || [])[1]
      const imgs = [...box.querySelectorAll('img')].map((i) => i.currentSrc || i.src).filter((u) => u && !u.startsWith('data:'))
      byId.set(m[1], {
        list_id: m[1],
        subject: a.getAttribute('title') || box.querySelector('[data-qa-id="aditem_title"], p, h2, h3')?.textContent?.trim() || text.split('\n')[0],
        body: text,
        price: price ? [Number(price.replace(/[\s\u202f.]/g, '').replace(',', '.'))] : [],
        images: { urls_large: imgs, thumb_url: imgs[0] },
        url: a.href,
        // Date affichée sur la vignette (« Aujourd'hui, 14:02 », « 12 déc. »…).
        date_text: (text.match(/(aujourd'hui[^\n]*|hier[^\n]*|\d{1,2}\s+(?:janv|févr|fevr|mars|avr|mai|juin|juil|août|aout|sept|oct|nov|déc|dec)[^\n]*)/i) || [])[1] || '',
      })
    }
    return [...byId.values()]
  }
  for (let i = 0; i < 20; i += 1) {
    const el = document.getElementById('__NEXT_DATA__')
    if (el) {
      try {
        const ads = findAds(JSON.parse(el.textContent))
        if (ads && ads.length) return { ads, via: 'données' }
      } catch {}
    }
    const dom = fromDom()
    if (dom.length) return { ads: dom, via: 'page' }
    // Page « aucun résultat » : on n'insiste pas.
    if (/aucune annonce|aucun résultat|0 annonce/i.test(document.body?.innerText || '') && i > 3) return { ads: [], via: 'vide' }
    await new Promise((r) => setTimeout(r, 600))
  }
  return { error: 'aucune annonce lue dans la page (vérification anti-robot ?)' }
}

async function ebayReadInPage(sold) {
  const num = (t) => {
    const m = String(t || '').replace(/\u202f|\u00a0/g, ' ').match(/(\d[\d\s.]*,\d{2}|\d+(?:\.\d{2})?)\s*(?:EUR|€)/)
    return m ? Number(m[1].replace(/[\s.]/g, '').replace(',', '.')) : null
  }
  const read = () => {
    const out = []
    const seen = new Set()
    for (const li of document.querySelectorAll('li.s-item, li.s-card, li[data-listingid], .srp-results li')) {
      const a = li.querySelector('a[href*="/itm/"]')
      if (!a) continue
      const id = (a.href.match(/\/itm\/(?:[^/]+\/)?(\d{9,})/) || [])[1]
      if (!id || seen.has(id)) continue
      seen.add(id)
      const text = li.innerText || ''
      const title = (li.querySelector('.s-item__title, .s-card__title, [role="heading"]')?.innerText || text.split('\n')[0] || '').replace(/^Nouvelle annonce\s*/i, '').replace(/La page s'ouvre.*$/i, '').trim()
      if (/^Achetez sur eBay/i.test(title)) continue
      const priceEl = li.querySelector('.s-item__price, .s-card__price')
      const price = num(priceEl?.innerText || text)
      const shipText = (text.match(/(?:\+\s*)?([\d.,\s]+(?:EUR|€))\s*(?:de\s*)?(?:livraison|frais de port)/i) || [])[0] || ''
      const shipping = /livraison gratuite/i.test(text) ? 0 : shipText ? num(shipText) : null
      const img = li.querySelector('img')
      const image = img?.getAttribute('data-src') || img?.currentSrc || img?.src || ''
      const soldDate = (text.match(/Vendu le\s+([^\n]+)/i) || [])[1] || ''
      out.push({
        id,
        title,
        extra: text,
        price,
        shipping,
        image: image.replace(/s-l\d+\./, 's-l1600.'),
        url: a.href.split('?')[0],
        sold,
        soldDate,
        condition: li.querySelector('.SECONDARY_INFO, .s-card__subtitle')?.innerText || '',
      })
    }
    return out
  }
  for (let i = 0; i < 15; i += 1) {
    const items = read()
    if (items.length) return { items }
    if (/aucun objet trouvé|0 résultat/i.test(document.body?.innerText || '') && i > 2) return { items: [] }
    await new Promise((r) => setTimeout(r, 600))
  }
  return { error: 'aucune annonce lue dans la page eBay' }
}

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  ;(async () => {
    try {
    if (msg.type === 'vinted') {
      reply(
        await inTab(
          `https://www.vinted.fr/catalog?search_text=${encodeURIComponent(msg.query)}`,
          vintedSearchInPage,
          [msg.query],
          { keepIfFails: true },
        ),
      )
    } else if (msg.type === 'vintedImage') {
      reply(await vintedImageSearch(msg.dataUrl))
    } else if (msg.type === 'lbc') {
      reply(await inTab(`https://www.leboncoin.fr/recherche?text=${encodeURIComponent(msg.query)}`, lbcReadInPage, [], { keepIfFails: true }))
    } else if (msg.type === 'ebay') {
      // En vente : « Achat immédiat » seulement. Une enchère en cours affiche l'offre du moment
      // (souvent très basse), ce n'est pas un prix. Les ventes conclues, elles, gardent les enchères.
      const extra = msg.sold ? '&LH_Sold=1&LH_Complete=1' : '&LH_BIN=1'
      reply(await inTab(`https://www.ebay.fr/sch/i.html?_nkw=${encodeURIComponent(msg.query)}&_ipg=120${extra}`, ebayReadInPage, [!!msg.sold], { keepIfFails: true }))
    } else if (msg.type === 'siteSearch') {
      // Demande venant du site BubbleDex : on ouvre le comparateur avec la recherche lancée ;
      // il renverra les moyennes à l'onglet du site.
      const q = new URLSearchParams({ name: msg.name || '', altName: msg.altName || '', number: msg.number || '', lang: msg.lang || 'fr', reprint: msg.reprint ? '1' : '', img: msg.image || '', replyTab: String(_sender.tab?.id ?? ''), reqId: msg.reqId || '' })
      hiddenTab(chrome.runtime.getURL(`page.html?${q}`))
      reply({ ok: true })
    } else if (msg.type === 'siteOpen') {
      const q = new URLSearchParams({ name: msg.name || '', altName: msg.altName || '', number: msg.number || '', lang: msg.lang || 'fr', reprint: msg.reprint ? '1' : '', img: msg.image || '', group: msg.group || '', cmName: msg.cmName || '' })
      await openComparator(chrome.runtime.getURL(`page.html?${q}`))
      reply({ ok: true })
    } else if (msg.type === 'siteSync') {
      // Le site vient de (re)charger : il récupère les résultats arrivés pendant qu'il était fermé.
      const list = (await chrome.storage.local.get('siteResults')).siteResults || []
      reply({ results: list.filter((x) => (x.result?.at ?? 0) > (msg.since || 0)) })
    } else if (msg.type === 'siteBroadcast') {
      const tabs = await chrome.tabs.query({ url: ['https://0xdocteur.github.io/*', 'http://localhost/*', 'http://127.0.0.1/*'] })
      let sent = 0
      for (const t of tabs) {
        try {
          await chrome.tabs.sendMessage(t.id, { type: 'siteResult', reqId: '', result: msg.result })
          sent++
        } catch {
          /* onglet sans le pont (pas rechargé depuis l'installation) */
        }
      }
      reply({ sent })
    } else if (msg.type === 'siteResult') {
      if (msg.tabId) chrome.tabs.sendMessage(Number(msg.tabId), { type: 'siteResult', reqId: msg.reqId, result: msg.result }).catch(() => {})
      // Recherche lancée depuis le site : l'extension ne sert qu'à collecter, on referme son onglet.
      if (_sender.tab?.id) closeTab(_sender.tab.id)
      reply({ ok: true })
    }
    } catch (e) {
      // Toujours répondre, sinon la page attend pour rien (« message channel closed »).
      try {
        reply({ error: String(e?.message || e) })
      } catch {}
    }
  })()
  return true // réponse asynchrone
})
