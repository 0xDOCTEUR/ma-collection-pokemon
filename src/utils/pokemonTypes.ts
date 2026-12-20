import speciesTypes from '../data/pokemon-species-types.json'
import { englishCardName, mainSpecies } from './generations'

/** Couleurs du noyau, d’après le type principal du Pokémon. */
export const TYPE_CORE_RGB: Record<string, [number, number, number]> = {
  Feu: [232, 92, 42],
  Plante: [76, 175, 80],
  Eau: [56, 149, 211],
  Électrique: [240, 196, 48],
  Psy: [168, 92, 196],
  Combat: [194, 78, 52],
  Obscurité: [72, 78, 92],
  Métal: [148, 160, 176],
  Dragon: [112, 86, 196],
  Fée: [232, 140, 184],
  Incolore: [196, 188, 172],
  Poison: [156, 84, 176],
  Sol: [196, 148, 72],
  Vol: [126, 168, 220],
  Insecte: [140, 176, 52],
  Roche: [176, 148, 88],
  Spectre: [96, 84, 156],
  Glace: [120, 196, 212],
}

const TYPE_MAP = speciesTypes as Record<string, string[]>

export const NEUTRAL_CORE: [number, number, number] = [168, 176, 188]
export const TREND_UP: [number, number, number] = [74, 222, 128]
export const TREND_DOWN: [number, number, number] = [248, 113, 113]
export const TREND_FLAT: [number, number, number] = [186, 194, 206]

function speciesKey(phrase: string): string {
  return phrase.replace(/[^a-z0-9]+/gi, '').toLowerCase()
}

/** Types connus pour un nom de carte. Le premier est le type principal. */
export function typesForCardName(name: string): string[] {
  const species = mainSpecies(name) ?? mainSpecies(englishCardName(name))
  if (!species) return []
  return TYPE_MAP[speciesKey(species)] ?? []
}

/** Type principal : premier type de la fiche. Sert à colorer le noyau. */
export function primaryTypeForCardName(name: string): string | null {
  return typesForCardName(name)[0] ?? null
}

export function coreRgbForCardName(name: string): [number, number, number] {
  const type = primaryTypeForCardName(name)
  if (!type) return NEUTRAL_CORE
  return TYPE_CORE_RGB[type] ?? NEUTRAL_CORE
}

/**
 * Tendance déjà présente dans bubbles.json : 7 jours, sinon 24 h, sinon 30 jours.
 * On n’invente pas de chiffre. `null` = pas de tendance.
 */
export function trendFromBubbleRow(row: Array<string | number | null>): number | null {
  for (const index of [3, 2, 4]) {
    const value = row[index]
    if (typeof value === 'number' && Number.isFinite(value)) return value
  }
  return null
}

export function trendBorderRgb(change: number | null): [number, number, number] {
  if (change == null || change === 0) return TREND_FLAT
  return change > 0 ? TREND_UP : TREND_DOWN
}
