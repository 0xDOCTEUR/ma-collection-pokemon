import { searchKey, searchNeedles, normalizeCardNumberKey } from '../utils/frenchNames'
import type { HuntSearchEntry } from '../utils/huntSearchIndex'

interface Row {
  entry: HuntSearchEntry
  /** « dracaufeu ex » : sans accents ni ponctuation. */
  name: string
  /** Nom français, nom anglais et série, encadrés d'espaces pour chercher des débuts de mots. */
  hay: string
  set: string
  number: string
}

/** Index construit une seule fois par catalogue (gardé tant que le tableau existe). */
const INDEXES = new WeakMap<HuntSearchEntry[], { rows: Row[]; names: Map<string, string> }>()

function indexOf(entries: HuntSearchEntry[], setNames: Map<string, string>): Row[] {
  const known = INDEXES.get(entries)
  // Reconstruit seulement si des noms de séries différents sont fournis.
  if (known && (!setNames.size || known.names === setNames)) return known.rows
  const rows = entries.map((entry) => {
      const name = searchKey(entry.name)
      const set = ` ${searchKey(`${entry.setName} ${setNames.get(entry.collectionSetId) ?? ''}`)} `
      const extra = entry.searchKey ? ` ${entry.searchKey} ` : ' '
      return { entry, name, set, hay: ` ${name} ${searchKey(entry.englishName ?? '')}${set}${extra}`, number: entry.numberKey }
  })
  INDEXES.set(entries, { rows, names: setNames })
  return rows
}

const NUMBER = /^[a-z]{0,5}\d{1,4}$/

/**
 * Cartes contenant TOUS les mots tapés. « 199 » ou « 199/165 » désigne le numéro (« 4 » trouve
 * 004), un nombre présent dans le nom de la série (« 151 ») compte aussi.
 * Classement : nom + numéro exacts, puis début du nom, puis le reste.
 */
export function rankCards(
  entries: HuntSearchEntry[],
  query: string,
  setNames: Map<string, string> = new Map(),
  limit = 8,
): HuntSearchEntry[] {
  // Le total d'un « 199/165 » n'est pas dans le catalogue : seul le numéro est comparé.
  const tokens = searchKey(query.replace(/(\d)\s*\/\s*[a-z]*\d+/gi, '$1')).split(' ').filter(Boolean)
  if (!tokens.length || searchKey(query).length < 2) return []
  const words = tokens.map((t) => ({
    raw: t,
    number: NUMBER.test(t) ? normalizeCardNumberKey(t) : '',
    alts: [...new Set([t, ...searchNeedles(t)])],
  }))
  const text = words.filter((w) => !w.number)
  const found: { row: Row; score: number }[] = []
  for (const row of indexOf(entries, setNames)) {
    let numberHit = false
    const all = words.every((w) => {
      if (!w.number) return w.alts.some((a) => row.hay.includes(` ${a}`))
      if (row.number === w.number || (/^\d+$/.test(w.number) && row.number.replace(/^[a-z]+/, '') === w.number)) {
        numberHit = true
        return true
      }
      return row.set.includes(` ${w.raw} `)
    })
    if (!all) continue
    const typed = text.map((w) => w.raw).join(' ')
    const startsName = Boolean(typed) && row.name.startsWith(typed)
    const exactName = Boolean(typed) && (row.name === typed || row.name === `${typed} ex`)
    const score = (numberHit && (exactName || startsName) ? 300 : startsName ? 200 : 100) + (exactName ? 20 : 0) + (numberHit ? 10 : 0) - (row.entry.language === 'ja' ? 5 : 0) - (/ (divers|blister|exclusivites) /.test(row.set) ? 30 : 0)
    found.push({ row, score })
  }
  found.sort((a, b) => b.score - a.score || a.row.name.length - b.row.name.length || a.row.name.localeCompare(b.row.name, 'fr'))
  return found.slice(0, limit).map((f) => f.row.entry)
}
