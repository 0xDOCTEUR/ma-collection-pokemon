/** Lecture d'une annonce eBay France de carte gradée : société et note. */

export type GradingCompany = 'PSA' | 'PCA' | 'CCC' | 'CA'
export interface GradedSale {
  company: GradingCompany
  /** « 9 », « 9.5 », « 10 », et « 10+ » pour les 10 Gold, Black, Perfect ou Collector. */
  grade: string
}

const COMPANIES: Array<[GradingCompany, RegExp]> = [
  ['PSA', /\bpsa(?=\d|\b)/i],
  ['PCA', /\bpca(?=\d|\b)/i],
  ['CCC', /\bccc(?=\d|\b)/i],
  ['CA', /\bcollect ?'?aura(?=\d|\b)|\baura(?= ?\d)/i],
]
/** Autres sociétés : une annonce qui en cite une n'est pas classée. */
const OTHER = /\b(cgc|bgs|beckett|sfg|pgs|pcg|gcc|ags|afg|collectora|pure ?grading|ace \d|tag \d)/i
const NOT_GRADED =
  /pr[eé].?grad|[àa] grader|gradable|potentiel|candidat|\bno psa|psa ?\?|vitrine|protection|artwork|proxy|custom|fan ?art|orica|r[eé]plique|\blots?\b|sticker/i
const FOREIGN =
  /\b(jap|jpn?|japon\w*|japan\w*|english|anglais\w*|german|deutsch|allemand\w*|ita|italien\w*|italian\w*|esp|espagnol\w*|spanish|cor[eé]en\w*|korean|chinois\w*|chinese|portug\w*)\b/i
const ENGLISH = /\bENG?\b(?! (live|boite|bo[iî]te))/
const REPRINT = /reprint|r[eé][eé]dition|\b30 ?(ans|e|ème)\b|\bME0?5\.5\b/i

const GRADE = '(10|[6-9](?:[.,]5)?)(?![\\d/]|[.,]\\d)'
const FILLER = '(?:\\W|grad(?:e|é|ing|ée?)|note|gem|mint|neuf|gold|black|label)*?'
const AFTER = new RegExp(`^${FILLER}${GRADE}`, 'i')
const BEFORE = new RegExp(`(?:^|[^\\d/.,])${GRADE}${FILLER}$`, 'i')
const TOP = /^\W*(\+|gold|black|perfect|collector|pristine)/i
const TOP_LABEL = /(gold|black) label|label (gold|black)/i

function hasNumber(title: string, number: string): boolean {
  const sub = number.match(/^([A-Z]+)0*(\d+)$/)
  if (sub) return new RegExp(`\\b${sub[1]} ?0*${sub[2]}(?!\\d)`, 'i').test(title)
  return new RegExp(`(?<!\\d)0*${Number(number)}(?!\\d)`).test(title)
}

/** Null si l'annonce n'est pas une carte française gradée dont la note se lit clairement. */
export function gradedFrenchSale(
  title: string,
  number: string,
  anniversary = false,
): GradedSale | null {
  if (!anniversary && REPRINT.test(title)) return null
  if (OTHER.test(title) || NOT_GRADED.test(title) || FOREIGN.test(title)) return null
  if (ENGLISH.test(title) && title !== title.toUpperCase()) return null
  if (!hasNumber(title, number)) return null
  const hits = COMPANIES.flatMap(([company, re]) => {
    const m = re.exec(title)
    return m ? [{ company, start: m.index, end: m.index + m[0].length }] : []
  })
  if (hits.length !== 1) return null
  const { company, start, end } = hits[0]
  const tail = title.slice(end)
  const after = AFTER.exec(tail)
  const before = after ? null : BEFORE.exec(title.slice(0, start))
  const raw = (after ?? before)?.[1]
  if (!raw) return null
  const grade = raw.replace(',', '.')
  if (grade !== '10' || company === 'PSA') return { company, grade }
  const around = after ? after[0] : before![0]
  const next = after ? tail.slice(after[0].length) : tail
  const top = TOP.test(next) || /gold|black/i.test(around) || TOP_LABEL.test(title)
  return { company, grade: top ? '10+' : '10' }
}
