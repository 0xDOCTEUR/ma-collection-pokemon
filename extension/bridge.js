// Pont entre le site BubbleDex et l'extension (aucune donnée ne sort de ton ordinateur).
// 1. Signale au site que l'extension est là (le bouton « Prix des annonces » s'affiche).
// 2. Transmet la demande de recherche à l'extension, puis renvoie les moyennes au site.
document.documentElement.dataset.bubbledexExt = chrome.runtime.getManifest().version
window.addEventListener('message', (e) => {
  if (e.source !== window || e.data?.source !== 'bubbledex-site') return
  // Extension mise à jour depuis l'ouverture de la page : ce pont ne marche plus, on le dit au site.
  const stale = () => window.postMessage({ source: 'bubbledex-ext', type: 'stale' }, '*')
  if (!chrome.runtime?.id) return stale()
  try {
  if (e.data.type === 'sync')
    chrome.runtime.sendMessage({ type: 'siteSync', since: e.data.since || 0 }, (r) => {
      for (const x of r?.results || []) window.postMessage({ source: 'bubbledex-ext', type: 'result', reqId: x.reqId, result: x.result }, '*')
    })
  if (e.data.type === 'search') chrome.runtime.sendMessage({ type: 'siteSearch', name: e.data.name, altName: e.data.altName, number: e.data.number, lang: e.data.lang, reprint: e.data.reprint, image: e.data.image, reqId: e.data.reqId })
  // Clic sur un prix de la fiche : ouvre le comparateur sur les annonces de cet état / grade.
  if (e.data.type === 'open') chrome.runtime.sendMessage({ type: 'siteOpen', name: e.data.name, altName: e.data.altName, number: e.data.number, lang: e.data.lang, reprint: e.data.reprint, group: e.data.group, image: e.data.image })
  } catch {
    stale()
  }
})
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'siteResult') window.postMessage({ source: 'bubbledex-ext', type: 'result', reqId: msg.reqId, result: msg.result }, '*')
})
