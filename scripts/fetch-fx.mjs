#!/usr/bin/env node
/** Taux dollar → euro du jour (Banque centrale européenne) → src/data/fx.json. */
import { writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const OUT = fileURLToPath(new URL('../src/data/fx.json', import.meta.url))
const res = await fetch('https://api.frankfurter.dev/v1/latest?base=USD&symbols=EUR')
if (!res.ok) throw new Error(`Taux de change : HTTP ${res.status}`)
const data = await res.json()
const rate = data.rates?.EUR
// Garde-fou : une réponse absurde ne doit pas fausser tous les prix.
if (!(rate > 0.6 && rate < 1.3)) throw new Error(`Taux de change refusé : ${rate}`)
await writeFile(OUT, `${JSON.stringify({ usdToEur: rate, date: data.date })}\n`)
console.log(`Taux de change : 1 $ = ${rate} € (${data.date})`)
