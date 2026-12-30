// Pont entre le site BubbleDex et l'extension (aucune donnée ne sort de ton ordinateur).
// 1. Signale au site que l'extension est là (le bouton « Prix des annonces » s'affiche).
// 2. Transmet la demande de recherche à l'extension, puis renvoie les moyennes au site.
document.documentElement.dataset.bubbledexExt = chrome.runtime.getManifest().version
window.addEventListener('message', (e) => {
  if (e.source !== window || e.data?.source !== 'bubbledex-site' || e.data.type !== 'search') return
  chrome.runtime.sendMessage({ type: 'siteSearch', name: e.data.name, number: e.data.number, reqId: e.data.reqId })
})
chrome.runtime.onMessage.addListener((msg) => {
  if (msg?.type === 'siteResult') window.postMessage({ source: 'bubbledex-ext', type: 'result', reqId: msg.reqId, result: msg.result }, '*')
})
