/**
 * Pré-grade automatique des coins et des tranches, à partir d'une photo d'une face.
 *
 * La carte est parcourue dans son propre repère (0..1 en largeur et en hauteur) grâce
 * aux quatre coins détectés : une photo un peu de travers est donc lue correctement.
 * Défaut recherché : le blanchiment (bord usé qui laisse voir le blanc du carton),
 * c'est-à-dire des points nettement plus clairs et moins colorés que la bordure autour.
 *
 * Limites, affichées à l'utilisateur : la surface (rayures, creux) est notée au Scanner
 * (avec / sans flash), et une bordure presque blanche ne permet pas de voir le
 * blanchiment (ces zones restent « à vérifier »). Une bordure argentée est jugée avec
 * un seuil plus strict.
 */
import type { DefectMark } from './defects'
import { frameBilinear } from './centering'
import type { FrameCorners } from './types'
import type { ZoneId, ZoneScore } from './zones'

type Face = 'front' | 'back'

const FULL_FRAME: FrameCorners = {
  tl: { x: 0, y: 0 },
  tr: { x: 1, y: 0 },
  br: { x: 1, y: 1 },
  bl: { x: 0, y: 1 },
}

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Image illisible'))
    img.src = src
  })
}

interface Sampler {
  rgb(u: number, v: number): [number, number, number]
  /** Coordonnées dans la photo (0..1) d'un point de la carte. */
  photo(u: number, v: number): { x: number; y: number }
}

async function makeSampler(src: string, frame: FrameCorners): Promise<Sampler> {
  const img = await loadImage(src)
  const scale = Math.min(1, 1200 / Math.max(img.naturalWidth, img.naturalHeight))
  const w = Math.max(1, Math.round(img.naturalWidth * scale))
  const h = Math.max(1, Math.round(img.naturalHeight * scale))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas indisponible')
  ctx.drawImage(img, 0, 0, w, h)
  const data = ctx.getImageData(0, 0, w, h).data
  return {
    photo: (u, v) => frameBilinear(frame, u, v),
    rgb: (u, v) => {
      const p = frameBilinear(frame, u, v)
      const x = Math.min(w - 1, Math.max(0, Math.round(p.x * (w - 1))))
      const y = Math.min(h - 1, Math.max(0, Math.round(p.y * (h - 1))))
      const i = (y * w + x) * 4
      return [data[i], data[i + 1], data[i + 2]]
    },
  }
}

const lum = (c: [number, number, number]) => c[0] * 0.3 + c[1] * 0.59 + c[2] * 0.11
const sat = (c: [number, number, number]) => Math.max(...c) - Math.min(...c)

function median(values: number[]): number {
  const s = [...values].sort((a, b) => a - b)
  return s[Math.floor(s.length / 2)] ?? 0
}

/** Part de points blanchis → note PSA approchée de la zone. */
export function gradeFromWhitening(share: number): number {
  if (share < 0.004) return 10
  if (share < 0.012) return 9
  if (share < 0.025) return 8.5
  if (share < 0.04) return 8
  if (share < 0.07) return 7
  return 6
}

/** Une zone : rectangle dans le repère de la carte, et la bande extérieure à examiner. */
interface Region {
  id: ZoneId
  u0: number
  u1: number
  v0: number
  v1: number
}

const BAND = 0.022
const CORNER = 0.09

function regionsFor(face: Face): Region[] {
  const r = (id: string, u0: number, u1: number, v0: number, v1: number): Region => ({
    id: `${face}-${id}` as ZoneId,
    u0,
    u1,
    v0,
    v1,
  })
  const c = CORNER
  const cv = CORNER * (63 / 88)
  return [
    r('corner-tl', 0, c, 0, cv),
    r('corner-tr', 1 - c, 1, 0, cv),
    r('corner-bl', 0, c, 1 - cv, 1),
    r('corner-br', 1 - c, 1, 1 - cv, 1),
    r('edge-t', c, 1 - c, 0, BAND),
    r('edge-b', c, 1 - c, 1 - BAND, 1),
    r('edge-l', 0, BAND, cv, 1 - cv),
    r('edge-r', 1 - BAND, 1, cv, 1 - cv),
  ]
}

/** Le point (u, v) est-il dans la bande extérieure de la carte (là où l'usure apparaît) ? */
function inOuterBand(u: number, v: number): boolean {
  const bu = BAND
  const bv = BAND * (63 / 88)
  return u < bu || u > 1 - bu || v < bv || v > 1 - bv
}

export interface FaceAutoGrade {
  zones: Partial<Record<ZoneId, ZoneScore>>
  /** Explication courte pour l'utilisateur. */
  summary: string
}

/**
 * Analyse une face. `frame` : contour de la carte détecté sur la photo (null = la photo
 * est déjà recadrée sur la carte, comme celles du Scanner).
 */
export async function autoGradeFace(
  src: string,
  frame: FrameCorners | null,
  face: Face,
): Promise<FaceAutoGrade> {
  const sampler = await makeSampler(src, frame ?? FULL_FRAME)

  // Couleur de référence de la bordure : un peu à l'intérieur du bord, au milieu des côtés
  // (là où l'usure est rare), pour savoir ce qu'est un point « plus blanc que la bordure ».
  const ref: [number, number, number][] = []
  for (let t = 0.3; t <= 0.7; t += 0.02) {
    ref.push(sampler.rgb(t, 0.028), sampler.rgb(t, 0.972))
    ref.push(sampler.rgb(0.035, t), sampler.rgb(0.965, t))
  }
  const refLum = median(ref.map(lum))
  const refSat = median(ref.map(sat))

  const zones: Partial<Record<ZoneId, ZoneScore>> = {}
  // Bordure peu colorée (argent, grise, blanche — toutes les cartes récentes au recto) :
  // le blanchiment ne se distingue pas de la bordure elle-même.
  // Bordure argentée ou grise : le carton blanc ressort quand même, mais nettement plus
  // clair que la bordure ; on exige alors un écart plus franc. Seule une bordure
  // presque blanche (ou brûlée par un reflet) reste impossible à juger.
  const pale = refSat < 28 || (refLum > 190 && refSat < 35)
  if (pale && refLum > 200) {
    return {
      zones,
      summary:
        face === 'front'
          ? 'Recto : bordure claire, blanchiment non mesurable automatiquement (à vérifier à la loupe).'
          : 'Verso : bordure trop claire sur la photo (reflet ?), à vérifier à la loupe.',
    }
  }

  const step = 0.004
  const shares: number[] = []
  const glareZones: string[] = []
  for (const region of regionsFor(face)) {
    // Reflet sur ce bord (zone très claire et sans couleur qui s'étend vers l'intérieur) :
    // on ne juge pas le blanchiment dessous, il serait faux. Zone laissée « à vérifier ».
    {
      let g = 0
      let n = 0
      const iu0 = Math.max(0, region.u0 - 0.0)
      const iu1 = Math.min(1, region.u1)
      const iv0 = Math.max(0, region.v0)
      const iv1 = Math.min(1, region.v1)
      // Zone élargie vers l'intérieur de la carte.
      const grow = 0.08
      const gu0 = region.u0 <= 0.001 ? 0 : region.u1 >= 0.999 ? Math.max(0, iu0 - grow) : iu0
      const gu1 = region.u1 >= 0.999 ? 1 : region.u0 <= 0.001 ? Math.min(1, iu1 + grow) : iu1
      const gv0 = region.v0 <= 0.001 ? 0 : region.v1 >= 0.999 ? Math.max(0, iv0 - grow) : iv0
      const gv1 = region.v1 >= 0.999 ? 1 : region.v0 <= 0.001 ? Math.min(1, iv1 + grow) : iv1
      let gb = 0
      let nb = 0
      for (let v = gv0 + 0.005; v < gv1; v += 0.012) {
        for (let u = gu0 + 0.005; u < gu1; u += 0.012) {
          const c = sampler.rgb(u, v)
          const bright = lum(c) > Math.max(205, refLum + 40) && sat(c) < 32
          if (inOuterBand(u, v)) {
            nb += 1
            if (bright) gb += 1
          } else {
            n += 1
            if (bright) g += 1
          }
        }
      }
      // Reflet = clair à la fois sur la bordure ET vers l'intérieur. Des éclats blancs seulement
      // sur la tranche (verso abîmé), ou un dessin clair seulement à l'intérieur (tourbillon
      // du verso), ce n'est pas un reflet : on juge le bord normalement.
      if (n > 0 && nb > 0 && g / n > 0.15 && gb / nb > 0.15) {
        glareZones.push(region.id)
        continue
      }
    }
    let total = 0
    let white = 0
    let sx = 0
    let sy = 0
    // On commence un peu à l'intérieur : le contour détecté peut mordre sur la sleeve.
    // Jusqu'au tout dernier pixel : un éclat sur la tranche ne fait souvent que 1 ou 2 px de
    // large (le point de contrôle « fond juste à l'extérieur » évite de prendre le fond).
    for (let v = Math.max(region.v0, 0.001); v <= Math.min(region.v1, 0.999); v += step * (63 / 88)) {
      for (let u = Math.max(region.u0, 0.001); u <= Math.min(region.u1, 0.999); u += step) {
        if (!inOuterBand(u, v)) continue
        const c = sampler.rgb(u, v)
        // Point qui ressemble au fond juste à l'extérieur de la carte : le contour mord un
        // peu sur le fond (souvent clair à cause d'un reflet), ce n'est pas du blanchiment.
        const ou = u < BAND ? u - 0.03 : u > 1 - BAND ? u + 0.03 : u
        const ov = v < BAND * (63 / 88) ? v - 0.025 : v > 1 - BAND * (63 / 88) ? v + 0.025 : v
        if (ou !== u || ov !== v) {
          const out = sampler.rgb(ou, ov)
          if (Math.abs(c[0] - out[0]) + Math.abs(c[1] - out[1]) + Math.abs(c[2] - out[2]) < 45) continue
        }
        total += 1
        const whitish = (k: [number, number, number]) =>
          lum(k) > refLum + (pale ? 55 : 38) && sat(k) < Math.max(pale ? 14 : 20, refSat * 0.55)
        if (whitish(c)) {
          // Un reflet déborde vers l'intérieur de la carte ; le blanchiment, lui, reste collé
          // au bord. Si le point un peu plus à l'intérieur est aussi blanc, c'est un reflet.
          // Juste un peu plus à l'intérieur, en restant dans la bordure (plus loin, on tombait
          // sur un dessin clair, comme le tourbillon blanc du verso, et on ratait l'usure).
          const iu = u + (u < 0.5 ? 0.025 : -0.025)
          const iv = v + (v < 0.5 ? 0.02 : -0.02)
          const inward = sampler.rgb(
            u < BAND || u > 1 - BAND ? iu : u,
            v < BAND * (63 / 88) || v > 1 - BAND * (63 / 88) ? iv : v,
          )
          if (whitish(inward)) continue
        }
        if (whitish(c)) {
          white += 1
          sx += u
          sy += v
        }
      }
    }
    if (total < 10) continue
    const share = white / total
    // Plus de 12 % du bord « blanchi » : c'est un reflet ou la lumière, pas de l'usure
    // (un vrai blanchiment reste localisé). Zone laissée « à vérifier ».
    if (share > 0.12) {
      glareZones.push(region.id)
      continue
    }
    shares.push(share)
    // Sur une photo de téléphone, un reflet ou la sleeve peut ressembler à du blanchiment :
    // l'automatique ne descend pas sous 8. Plus bas, c'est à confirmer à la loupe.
    const grade = Math.max(8, gradeFromWhitening(share))
    const marks: DefectMark[] = []
    if (grade < 10 && white > 0) {
      const p = sampler.photo(sx / white, sy / white)
      marks.push({
        x: p.x,
        y: p.y,
        r: 0.04,
        type: 'Blanchiment',
        severity: grade >= 9 ? 'light' : grade >= 8 ? 'medium' : 'strong',
      })
    }
    zones[region.id] = {
      grade,
      inspected: true,
      note:
        grade >= 10
          ? 'Auto : aucun blanchiment visible'
          : `Auto : blanchiment probable (~${(share * 100).toFixed(1)} % du bord), à confirmer à la loupe`,
      marks,
    }
  }
  const worst = shares.length ? Math.max(...shares) : 0
  return {
    zones,
    summary: `${face === 'front' ? 'Recto' : 'Verso'} : coins et tranches analysés automatiquement (${
      worst < 0.004 ? 'aucun blanchiment visible' : `blanchiment jusqu'à ~${(worst * 100).toFixed(1)} %`
    })${glareZones.length ? ` ; ${glareZones.length} zone${glareZones.length > 1 ? 's' : ''} sous un reflet, à vérifier à la loupe` : ''}.`,
  }
}
