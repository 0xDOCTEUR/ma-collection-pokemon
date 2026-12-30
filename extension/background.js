// Clic sur l'icône : ouvre la page du comparateur.
chrome.action.onClicked.addListener(() => {
  chrome.tabs.create({ url: chrome.runtime.getURL('page.html') })
})
