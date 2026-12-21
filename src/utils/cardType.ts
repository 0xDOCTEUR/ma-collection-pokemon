/** Mécanique de la carte, lue dans son nom (Méga-EX, EX, GX, V, VMAX…). */
export const CARD_TYPES = [
  'Méga-EX',
  'EX',
  'GX',
  'V',
  'VMAX',
  'VSTAR',
  'V-UNION',
  'ex',
  'Méga ex',
  'BREAK',
  'Prisme ◇',
  'Radieux',
  'LV.X',
] as const

export type CardType = (typeof CARD_TYPES)[number]

export function cardTypeOf(name: string): CardType | null {
  // Les noms TCGdex mélangent tirets normaux et insécables (‑) : on les ramène tous à « - ».
  const n = name
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/[\u00a0\u202f]/g, ' ')
    .trim()
  if (/\bV-UNION\b/i.test(n)) return 'V-UNION'
  if (/\bVSTAR\b/i.test(n)) return 'VSTAR'
  if (/\bVMAX\b/i.test(n)) return 'VMAX'
  if (/\bLV\.?\s?X\b/i.test(n)) return 'LV.X'
  if (/\bBREAK\b/.test(n)) return 'BREAK'
  if (/[◇◊]/.test(n) || /prism star/i.test(n)) return 'Prisme ◇'
  if (/^(radieux|radiante?|radiant)\b/i.test(n)) return 'Radieux'
  if (/[- ]GX\b/.test(n)) return 'GX'
  // EX majuscule (époques EX et XY/NB) ; « M- » devant = Méga-EX.
  if (/[- ]EX\b/.test(n)) return /^(M[- ]|Méga[- ])/i.test(n) ? 'Méga-EX' : 'EX'
  // ex minuscule (depuis Écarlate et Violet, et Méga-Évolution) ; « Méga- » devant = Méga ex.
  if (/[- ]ex\b/.test(n)) return /^(Méga|Mega)[- ]/i.test(n) ? 'Méga ex' : 'ex'
  if (/[- ]V\b/.test(n)) return 'V'
  return null
}
