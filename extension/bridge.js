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

// Languette « Liens » sur le bord droit de BubbleDex : ouvre le panneau de l'extension.
function addPanelButton() {
  if (!/bubbledex|pokedoc/i.test(document.title) || document.getElementById('bubbledex-panel-btn')) return
  const button = document.createElement('button')
  button.id = 'bubbledex-panel-btn'
  button.type = 'button'
  button.title = 'Ouvrir ou fermer BubbleSearch'
  button.innerHTML =
    '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16"/></svg><span>BubbleSearch</span>'
  button.style.cssText =
    'position:fixed;right:0;top:50%;transform:translateY(-50%);z-index:2147483647;display:flex;writing-mode:vertical-rl;align-items:center;gap:4px;padding:10px 7px;border:1px solid rgba(255,255,255,.18);border-right:0;border-radius:10px 0 0 10px;background:#c92f3d;color:#fff;font:600 11px system-ui,sans-serif;cursor:pointer'
  button.addEventListener('click', () => {
    if (chrome.runtime?.id) chrome.runtime.sendMessage({ type: 'togglePanel' })
    else button.title = 'Recharge la page : l’extension a été mise à jour'
  })
  document.body.append(button)
}
document.addEventListener('DOMContentLoaded', addPanelButton)
