// Clic sur l'icône : ouvre la page du comparateur.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('page.html') })
})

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

async function inTab(url, func, args = [], { keepIfFails = false } = {}) {
  const tab = await chrome.tabs.create({ url, active: false })
  try {
    await waitLoaded(tab.id)
    // Laisse le temps au site de finir de charger (et à une éventuelle vérification).
    await new Promise((r) => setTimeout(r, 1200))
    const [res] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, world: 'MAIN', func, args })
    const value = res?.result
    if (value?.error && keepIfFails) {
      // Vérification anti-robot affichée : on laisse l'onglet ouvert et on le montre.
      await chrome.tabs.update(tab.id, { active: true })
      return { ...value, keptTab: true }
    }
    chrome.tabs.remove(tab.id).catch(() => {})
    return value
  } catch (e) {
    chrome.tabs.remove(tab.id).catch(() => {})
    return { error: String(e?.message || e) }
  }
}

// --- fonctions exécutées DANS la page du site ---

async function vintedSearchInPage(query) {
  const url = (page) =>
    `/api/v2/catalog/items?search_text=${encodeURIComponent(query)}&per_page=96&page=${page}&order=relevance`
  try {
    let res = await fetch(url(1), { credentials: 'include', headers: { accept: 'application/json' } })
    if (!res.ok) return { error: `Vinted a répondu ${res.status}` }
    let items = (await res.json()).items || []
    if (items.length >= 96) {
      res = await fetch(url(2), { credentials: 'include', headers: { accept: 'application/json' } })
      if (res.ok) items = items.concat((await res.json()).items || [])
    }
    return { items }
  } catch (e) {
    return { error: String(e) }
  }
}

async function vintedItemInPage(id) {
  try {
    const res = await fetch(`/api/v2/items/${id}`, { credentials: 'include', headers: { accept: 'application/json' } })
    if (!res.ok) return { error: `Vinted a répondu ${res.status}` }
    const item = (await res.json()).item || {}
    return { photos: (item.photos || []).map((p) => p.full_size_url || p.url).filter(Boolean), description: item.description || '' }
  } catch (e) {
    return { error: String(e) }
  }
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

chrome.runtime.onMessage.addListener((msg, _sender, reply) => {
  ;(async () => {
    if (msg.type === 'vinted') {
      reply(
        await inTab(
          `https://www.vinted.fr/catalog?search_text=${encodeURIComponent(msg.query)}`,
          vintedSearchInPage,
          [msg.query],
          { keepIfFails: true },
        ),
      )
    } else if (msg.type === 'lbc') {
      reply(await inTab(`https://www.leboncoin.fr/recherche?text=${encodeURIComponent(msg.query)}`, lbcReadInPage, [], { keepIfFails: true }))
    } else if (msg.type === 'vintedItem') {
      reply(await inTab(`https://www.vinted.fr/items/${msg.id}`, vintedItemInPage, [msg.id]))
    }
  })()
  return true // réponse asynchrone
})
