import speciesTypes from '../data/pokemon-species-types.json'
import { pokemonSpeciesForCardName } from './pokemonSprites'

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

/** Forme par défaut quand la fiche n'a que des formes (Mimiqui, Giratina…). */
const DEFAULT_FORM_KEY: Record<string, string> = {
  nidoran: 'nidoranf',
  deoxys: 'deoxysnormal',
  giratina: 'giratinaaltered',
  wormadam: 'wormadamplant',
  shaymin: 'shayminland',
  darmanitan: 'darmanitanstandard',
  jellicent: 'jellicentmale',
  thundurus: 'thundurusincarnate',
  basculin: 'basculinredstriped',
  frillish: 'frillishmale',
  landorus: 'landorusincarnate',
  meloetta: 'meloettaaria',
  tornadus: 'tornadusincarnate',
  keldeo: 'keldeoordinary',
  aegislash: 'aegislashshield',
  gourgeist: 'gourgeistaverage',
  pumpkaboo: 'pumpkabooaverage',
  meowstic: 'meowsticmale',
  zygarde: 'zygarde50',
  pyroar: 'pyroarmale',
  wishiwashi: 'wishiwashisolo',
  lycanroc: 'lycanrocmidday',
  oricorio: 'oricoriobaile',
  mimikyu: 'mimikyudisguised',
  minior: 'miniorredmeteor',
  basculegion: 'basculegionmale',
  toxtricity: 'toxtricityamped',
  enamorus: 'enamorusincarnate',
  indeedee: 'indeedeemale',
  morpeko: 'morpekofullbelly',
  urshifu: 'urshifusinglestrike',
  eiscue: 'eiscueice',
  squawkabilly: 'squawkabillygreenplumage',
  dudunsparce: 'dudunsparcetwosegment',
  oinkologne: 'oinkolognemale',
  tatsugiri: 'tatsugiricurly',
  maushold: 'mausholdfamilyoffour',
  palafin: 'palafinzero',
}

export const NEUTRAL_CORE: [number, number, number] = [168, 176, 188]
/** Vert un peu plus profond, pour que la lueur de hausse s’éloigne du type. */
export const TREND_UP: [number, number, number] = [34, 148, 78]
/** Rouge de baisse, assez net pour se distinguer d’un noyau feu. */
export const TREND_DOWN: [number, number, number] = [214, 52, 64]

function speciesKey(phrase: string): string {
  return phrase.replace(/[^a-z0-9]+/gi, '').toLowerCase()
}

function formKeyForCard(species: string, name: string): string {
  const base = speciesKey(species)
  if (TYPE_MAP[base]) return base
  const text = name.toLowerCase()
  if (base === 'urshifu' && /rapid|poing final|mille poings/.test(text)) return 'urshifurapidstrike'
  if (base === 'oricorio') {
    if (/pom-?pom|pom pom/.test(text)) return 'oricoriopompom'
    if (/\bpau\b/.test(text)) return 'oricoriopau'
    if (/sensu/.test(text)) return 'oricoriosensu'
  }
  if (base === 'lycanroc') {
    if (/midnight|nocturne/.test(text)) return 'lycanrocmidnight'
    if (/dusk|crépuscule|crepuscule/.test(text)) return 'lycanrocdusk'
  }
  if (base === 'shaymin' && /sky|céleste|celeste/.test(text)) return 'shayminsky'
  if (base === 'giratina' && /origin|originelle/.test(text)) return 'giratinaorigin'
  if (base === 'nidoran') {
    if (species === 'nidoran m') return 'nidoranm'
    return 'nidoranf'
  }
  return DEFAULT_FORM_KEY[base] ?? base
}

/** Types connus pour un nom de carte. Le premier est le type principal. */
export function typesForCardName(name: string): string[] {
  const species = pokemonSpeciesForCardName(name)
  if (!species) return []
  return TYPE_MAP[formKeyForCard(species, name)] ?? []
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
 * La ligne est [id, prix, 24 h, 7 jours, 30 jours, …].
 */
export function trendPeriodFromBubbleRow(
  row: Array<string | number | null>,
): { change: number; days: number } | null {
  const picks: Array<{ index: number; days: number }> = [
    { index: 3, days: 7 },
    { index: 2, days: 1 },
    { index: 4, days: 30 },
  ]
  for (const pick of picks) {
    const value = row[pick.index]
    if (typeof value === 'number' && Number.isFinite(value)) {
      return { change: value, days: pick.days }
    }
  }
  return null
}

export function trendFromBubbleRow(row: Array<string | number | null>): number | null {
  return trendPeriodFromBubbleRow(row)?.change ?? null
}

export function mixRgb(
  from: [number, number, number],
  to: [number, number, number],
  t: number,
): [number, number, number] {
  const k = Math.min(1, Math.max(0, t))
  return [
    Math.round(from[0] + (to[0] - from[0]) * k),
    Math.round(from[1] + (to[1] - from[1]) * k),
    Math.round(from[2] + (to[2] - from[2]) * k),
  ]
}

/** Couleur vers laquelle la lueur fond : vert en hausse, rouge en baisse, type sinon. */
export function trendGlowRgb(
  change: number | null,
  core: [number, number, number],
): [number, number, number] {
  if (change == null || change === 0) return core
  return change > 0 ? TREND_UP : TREND_DOWN
}
