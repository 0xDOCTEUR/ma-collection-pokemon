const GRADED =
  /\b(psa|pca|collectora|ccc|cgc|bgs|pgs|pcg|sfg|gcc|beckett|collect ?aura|graad)\b|\b(ace|afg|mtg|aura|tag|gma|hga|ags)\s*:?\s*(\d|gem|mint|black|gold)|grad[eé]e?s?\b|graded|gem ?mint|slab/i
const NOT_THE_CARD =
  /proxy|custom|fan ?art|doujin|r[eé]pli(ca|que)|orica|sticker|poster|protection illustr|non incluse|m[eé]tal\b/i
const DAMAGED =
  /ab[iî]m|played|occas|\bTBE\b|\bEXC\b|\bGD\b|\bgood\b|\bpoor\b|us[eé]e\b|d[eé]faut|damaged/i
const FOREIGN =
  /\b(jap|jpn?|japon\w*|japan\w*|english|anglais\w*|ger|german|deutsch|allemand\w*|ita|italien\w*|italian\w*|esp|espagnol\w*|spanish|cor[eé]en\w*|korean|chinois\w*|chinese|portug\w*)\b/i
/** « EN » en majuscules pour l'anglais, pas le mot français « en ». */
const ENGLISH = /\bENG?\b(?! (live|boite|bo[iî]te))/
/** Rééditions des 30 ans : même numéro que l'original, prix sans rapport. */
const REPRINT = /reprint|r[eé][eé]dition|\b30 ?(ans|e|ème)\b|\bME0?5\.5\b/i
const LOT = /\blots?\b|playset|\bx ?[2-9]\b|\b[2-9] ?x\b|\+|\bau choix\b|unit[eé]\b|master ?set/i

/** L'annonce décrit-elle la carte seule, française, non gradée et en bon état ? */
export function isRawFrenchSale(title: string, number: string, anniversary = false): boolean {
  if (!anniversary && REPRINT.test(title)) return false
  if ([GRADED, NOT_THE_CARD, DAMAGED, FOREIGN, LOT].some((r) => r.test(title))) return false
  if (ENGLISH.test(title) && title !== title.toUpperCase()) return false
  // « TG20 », « GG69 », « SV107 » : préfixe et numéro, parfois séparés d'une espace.
  const sub = number.match(/^([A-Z]+)0*(\d+)$/)
  if (sub) return new RegExp(`\\b${sub[1]} ?0*${sub[2]}(?!\\d)`, 'i').test(title)
  return new RegExp(`(?<!\\d)0*${Number(number)}(?!\\d)`).test(title)
}
