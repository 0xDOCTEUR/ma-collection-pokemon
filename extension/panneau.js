// Panneau latéral : affiche la page « Liens » de BubbleDex et ouvre les recherches en onglets.
const SITE = 'https://0xdocteur.github.io'
const frame = document.getElementById('liens')
frame.src = `${SITE}/ma-collection-pokemon/?panneau=${chrome.runtime.getManifest().version}`

window.addEventListener('message', (e) => {
  if (e.origin !== SITE || e.source !== frame.contentWindow || e.data?.source !== 'bubbledex-panel') return
  const urls = (Array.isArray(e.data.urls) ? e.data.urls : []).filter((u) => /^https?:\/\//i.test(u)).slice(0, 12)
  urls.forEach((url, i) => chrome.tabs.create({ url, active: i === 0 }))
})
