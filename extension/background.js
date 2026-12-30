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

function lbcReadInPage() {
  const el = document.getElementById('__NEXT_DATA__')
  if (!el) return { error: 'Leboncoin demande une vérification' }
  try {
    const data = JSON.parse(el.textContent)
    return { ads: data?.props?.pageProps?.searchData?.ads || [] }
  } catch (e) {
    return { error: String(e) }
  }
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
