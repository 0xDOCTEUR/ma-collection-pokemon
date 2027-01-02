const $ = (id) => document.getElementById(id)

async function showState() {
  const { pwKey } = await chrome.storage.local.get('pwKey')
  $('keyState').textContent = (pwKey || '').trim() ? 'Clé enregistrée.' : 'Aucune clé enregistrée.'
}
$('keyForm').addEventListener('submit', async (e) => {
  e.preventDefault()
  await chrome.storage.local.set({ pwKey: $('key').value.trim() })
  $('key').value = ''
  await showState()
})
void showState()
