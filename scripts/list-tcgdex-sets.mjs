#!/usr/bin/env node
/** Liste toutes les séries françaises de TCGdex (bloc, id, nom, nombre de cartes, sortie). */
const API = 'https://api.tcgdex.net/v2/fr'
const get = async (u) => (await fetch(u)).json()
const series = await get(`${API}/series`)
const out = []
for (const s of series) {
  const full = await get(`${API}/series/${s.id}`)
  for (const set of full.sets ?? []) {
    out.push({
      serie: s.name,
      id: set.id,
      name: set.name,
      total: set.cardCount?.total ?? null,
      official: set.cardCount?.official ?? null,
    })
  }
}
console.log('TCGDEX_SETS ' + JSON.stringify(out))
