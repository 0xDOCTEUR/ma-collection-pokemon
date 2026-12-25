/** Correspondance entre le catalogue et les fichiers d'historique Rarebox. */
const SET_KEY_ALIAS = {
  'sv03.5': 'sv3pt5',
  me03: 'me3',
  me04: 'me4',
  me05: 'me5',
  me06: 'me6',
  '30th': 'me55',
  '30th-c': 'me55c',
}
/** Catégories TCGplayer : 3 = Pokémon, 85 = Pokémon Japon. */
const CATEGORY = { en: '3', jp: '85' }

export function cardKey(number) {
  const raw = (String(number).trim().toLowerCase().split('/')[0] ?? '').replace(/\s+/g, '')
  const promo = raw.match(/^([a-z]+)0*(\d+)$/i)
  if (promo) return `${promo[1]}${Number.parseInt(promo[2], 10)}`
  if (/^\d+$/.test(raw)) return String(Number.parseInt(raw, 10))
  return raw
}

export function setLocation(set, groups) {
  const game = set.language === 'ja' ? 'pokemon-ja' : 'pokemon'
  const tcg = String(set.id).match(/^(en|jp)-(\d+)$/)
  if (tcg) {
    const key = groups?.[CATEGORY[tcg[1]]]?.[tcg[2]]
    return key ? { game, key } : null
  }
  return { game, key: (SET_KEY_ALIAS[set.id] ?? set.id).toLowerCase() }
}

export function pickSeries(variants, printing) {
  if (!variants) return null
  const lower = Object.fromEntries(Object.keys(variants).map((k) => [k.toLowerCase(), k]))
  const p = String(printing || '').toLowerCase()
  const order = p.includes('1st')
    ? ['1st edition holofoil', '1st edition normal', '1st edition']
    : ['holofoil', 'normal', 'unlimited holofoil', 'unlimited']
  for (const name of order) {
    const real = lower[name]
    if (real && variants[real]?.length) return variants[real]
  }
  for (const [name, series] of Object.entries(variants)) {
    if (!name.toLowerCase().includes('reverse') && series?.length) return series
  }
  return null
}
