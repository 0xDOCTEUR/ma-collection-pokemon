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
