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
  let apiError = ''
  try {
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

// Toutes les photos d'une annonce, lues sur la page de l'annonce (la recherche n'en montre qu'une).
async function photosInPage(site) {
  const uniq = (list) => {
    const seen = new Set()
    const out = []
    for (const u of list) {
      if (!u || u.startsWith('data:')) continue
      const key = u.replace(/\?.*$/, '').replace(/\/(?:f\d+|t\d+x\d+|s-l\d+)[^/]*$/, '')
      if (seen.has(key)) continue
      seen.add(key)
      out.push(u)
    }
    return out
  }
  const big = (img) =>
    img.getAttribute('data-zoom-src') ||
    (img.getAttribute('srcset') || '').split(',').map((x) => x.trim().split(' ')[0]).filter(Boolean).pop() ||
    img.currentSrc ||
    img.src
  const read = async () => {
    if (site === 'lbc') {
      // Les données de l'annonce contiennent la liste complète des grandes photos.
      for (const sc of document.querySelectorAll('script')) {
        const m = (sc.textContent || '').match(/"urls_large"\s*:\s*(\[[^\]]*\])/)
        if (m) {
          try {
            const list = JSON.parse(m[1])
            if (list.length) return list
          } catch {}
        }
      }
      return uniq([...document.querySelectorAll('[data-qa-id*="adview"] img, [data-test-id*="image"] img, picture img')].map(big).filter((u) => /leboncoin|lbc/.test(u)))
    }
    if (site === 'vinted') {
      const id = (location.pathname.match(/\/items\/(\d+)/) || [])[1]
      try {
        const res = await fetch(`/api/v2/items/${id}`, { credentials: 'include', headers: { accept: 'application/json' } })
        if (res.ok) {
          const item = (await res.json()).item || {}
          const list = (item.photos || []).map((p) => p.full_size_url || p.url).filter(Boolean)
          if (list.length) return list
        }
      } catch {}
      // Galerie de l'annonce (pas les autres articles du vendeur plus bas).
      const gallery = [...document.querySelectorAll('[data-testid^="item-photo"] img, .item-photos img, [class*="item-photo"] img, [data-testid="item-photos"] img')]
      const list = uniq(gallery.map(big).filter((u) => /vinted/.test(u)))
      if (list.length) return list
      const og = document.querySelector('meta[property="og:image"]')?.content
      return og ? [og] : []
    }
    if (site === 'ebay') {
      const imgs = [...document.querySelectorAll('.ux-image-carousel img, #PicturePanel img, .ux-image-filmstrip-carousel img, [data-testid="ux-image-carousel"] img')]
      return uniq(imgs.map(big).filter((u) => /ebayimg/.test(u)).map((u) => u.replace(/s-l\d+\./, 's-l1600.')))
    }
    return []
  }
  for (let i = 0; i < 12; i += 1) {
    const list = await read()
    if (list.length) return { photos: list }
    await new Promise((r) => setTimeout(r, 500))
  }
  return { photos: [] }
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
    } else if (msg.type === 'ebay') {
      const extra = msg.sold ? '&LH_Sold=1&LH_Complete=1' : ''
      reply(await inTab(`https://www.ebay.fr/sch/i.html?_nkw=${encodeURIComponent(msg.query)}&_ipg=120${extra}`, ebayReadInPage, [!!msg.sold], { keepIfFails: true }))
    } else if (msg.type === 'vintedItem') {
      reply(await inTab(`https://www.vinted.fr/items/${msg.id}`, photosInPage, ['vinted']))
    } else if (msg.type === 'photos') {
      reply(await inTab(msg.url, photosInPage, [msg.site]))
    }
  })()
  return true // réponse asynchrone
})
