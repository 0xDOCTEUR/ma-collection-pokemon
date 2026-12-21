/**
 * Maquette locale : un seul boîtier vide pour toutes les sociétés.
 * Le choix de société change seulement le texte de l’étiquette.
 */
import { GRADING_COMPANIES } from './graded'

export interface SlabRect {
  left: string
  top: string
  width: string
  height: string
}

export interface SlabPhotoRegions {
  card: SlabRect
  mask?: SlabRect
  title: SlabRect
  texts: SlabRect
}

export interface SlabTemplate {
  companyId: string
  photoSrc: string
  /** Cadre du boîtier, fenêtre transparente, posé au-dessus de la carte. */
  frameSrc: string
  regions: SlabPhotoRegions
  missingPhotoText: string
  placeholderPhoto: boolean
}

const VIDE_PHOTO = `${import.meta.env.BASE_URL}maquette-boitier-vide.png`
const VIDE_FRAME = `${import.meta.env.BASE_URL}maquette-boitier-vide-cadre.png`

/** Boîtier transparent : étiquette blanche, dos de carte dans la fenêtre. */
const VIDE_REGIONS: SlabPhotoRegions = {
  card: { left: '13.86%', top: '27.90%', width: '70.04%', height: '61.47%' },
  title: { left: '10.8%', top: '6.0%', width: '48.5%', height: '12.4%' },
  texts: { left: '60.2%', top: '6.0%', width: '26.8%', height: '12.4%' },
}

function missingPhotoText(companyId: string): string {
  const found = GRADING_COMPANIES.find((item) => item.id === companyId)
  const name = (found?.label ?? companyId).replace(/ \(.*\)$/, '')
  return `Photo du boîtier ${name} à fournir`
}

function videTemplate(companyId: string): SlabTemplate {
  return {
    companyId,
    photoSrc: VIDE_PHOTO,
    frameSrc: VIDE_FRAME,
    regions: VIDE_REGIONS,
    missingPhotoText: missingPhotoText(companyId),
    placeholderPhoto: true,
  }
}

export const SLAB_TEMPLATES: Record<string, SlabTemplate> = Object.fromEntries(
  GRADING_COMPANIES.map((company) => [company.id, videTemplate(company.id)]),
)

export function slabTemplate(companyId: string): SlabTemplate {
  return SLAB_TEMPLATES[companyId] ?? videTemplate(companyId)
}
