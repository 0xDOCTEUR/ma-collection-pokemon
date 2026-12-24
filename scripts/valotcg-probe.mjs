#!/usr/bin/env node
/**
 * Essai de l'API ValoTCG (clé dans le secret VALOTCG_API_KEY, jamais affichée).
 * Usage : node scripts/valotcg-probe.mjs <chemin> [<chemin>…]
 *   « openapi » : liste des routes (0 crédit). Sinon, chemins relatifs à /data/v1.
 */
const BASE = 'https://api.valotcg.com/data/v1'
const KEY = process.env.VALOTCG_API_KEY
if (!KEY) {
  console.error('Secret VALOTCG_API_KEY absent')
  process.exit(1)
}
const headers = { Authorization: `Bearer ${KEY}`, Accept: 'application/json' }

async function get(path) {
  const url = path.startsWith('/developer/') ? `https://api.valotcg.com${path}` : `${BASE}${path}`
  const res = await fetch(url, { headers })
  const text = await res.text()
  let body
  try {
    body = JSON.parse(text)
  } catch {
    body = text
  }
  return { status: res.status, headers: Object.fromEntries(res.headers), body }
}

const args = process.argv.slice(2).length
  ? process.argv.slice(2)
  : (process.env.PROBE_PATHS ?? '').split(/\s+/).filter(Boolean)
for (const arg of args) {
  if (arg.startsWith('schema:')) {
    // Schéma de la requête et de la réponse d'une route (0 crédit).
    const route = arg.slice(7)
    const { body } = await get('/openapi.json')
    const op = body.paths?.[`/data/v1${route}`]
    const deref = (x, depth = 0) => {
      if (depth > 6 || x == null || typeof x !== 'object') return x
      if (x.$ref) return deref(x.$ref.split('/').slice(1).reduce((o, k) => o?.[k], body), depth + 1)
      if (Array.isArray(x)) return x.map((v) => deref(v, depth + 1))
      return Object.fromEntries(Object.entries(x).map(([k, v]) => [k, deref(v, depth + 1)]))
    }
    console.log(`=== schema ${route}`)
    console.log(JSON.stringify(deref(op)).slice(0, 6000))
    continue
  }
  if (arg.startsWith('batch-edition:')) {
    // Liste une page de cartes d'une édition puis demande leurs prix en lot.
    const edition = arg.split(':')[1]
    const list = await get(`/cards?game=pokemon&edition_id=${edition}&page_size=100`)
    const ids = (list.body.items ?? []).map((c) => c.card_id)
    console.log(`=== liste édition ${edition} (${list.status}) ${ids.length} cartes, crédits restants ${list.headers['x-credits-remaining']}`)
    const res = await fetch(`${BASE}/cards/batch`, {
      method: 'POST',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ items: ids.map((id) => ({ card_id: id })) }),
    })
    const text = await res.text()
    console.log(`=== batch (${res.status}) crédits utilisés ${res.headers.get('x-credits-used')} restants ${res.headers.get('x-credits-remaining')}`)
    console.log(text.slice(0, 4000))
    continue
  }
  if (arg === 'openapi') {
    const { status, body } = await get('/openapi.json')
    console.log(`=== openapi (${status})`)
    if (body?.paths) {
      for (const [path, ops] of Object.entries(body.paths)) {
        for (const [method, op] of Object.entries(ops)) {
          const params = (op.parameters ?? [])
            .map((p) => (p.$ref ? p.$ref.split('/').pop() : `${p.name}${p.required ? '*' : ''}`))
            .join(', ')
          console.log(`${method.toUpperCase()} ${path} — ${op.summary ?? ''} [${params}]`)
        }
      }
    } else console.log(JSON.stringify(body).slice(0, 2000))
    continue
  }
  const { status, headers: h, body } = await get(arg)
  const credits = Object.entries(h)
    .filter(([k]) => /credit|ratelimit|usage|remaining/i.test(k))
    .map(([k, v]) => `${k}=${v}`)
    .join(' ')
  console.log(`=== ${arg} (${status}) ${credits}`)
  console.log(JSON.stringify(body).slice(0, 7000))
}
