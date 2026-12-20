import { FRENCH_SETS } from './frenchSets'
import {
  USD_TO_EUR,
  frenchPsaAlias,
  japaneseSetFrenchEquivalent,
  type PsaHuntCard,
  type PsaHuntData,
} from './psaHunt'

export type LangCode = 'fr' | 'en' | 'ja'

export interface LanguageVersion {
  lang: LangCode
  card: PsaHuntCard
  /** Exemplaires notés par PSA. */
  total: number
  psa10: number
  /** Part des PSA 10 parmi les cartes notées (0 à 1). */
  rate: number
  rawEur: number | null
  psa10Eur: number | null
}

function nameKey(name: string): string {
  return name
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]/g, '')
}

function numKey(number: string): string {
  return String(number)
    .trim()
    .toLowerCase()
    .replace(/^([a-z]*)0+(?=\d)/, '$1')
}

/** Ligne la plus représentative : hors reverse, la plus envoyée chez PSA. */
function mainRow(rows: PsaHuntCard[]): PsaHuntCard | null {
  return (
    rows.filter((r) => !/reverse/i.test(r.printing)).sort((a, b) => b.total - a.total)[0] ?? null
  )
}

/**
 * Parmi les cartes japonaises du même nom (commune, ultra rare, illustration spéciale…),
 * celle qui correspond à la carte anglaise : même numéro s'il existe, sinon le prix le plus
 * proche (une illustration spéciale coûte bien plus que la version commune).
 */
function closestJapanese(rows: PsaHuntCard[], en: PsaHuntCard | null): PsaHuntCard | null {
  const list = rows.filter((r) => !/reverse/i.test(r.printing))
  if (list.length === 0) return null
  if (!en) return mainRow(list)
  const same = list.filter((r) => numKey(r.number) === numKey(en.number))
  if (same.length) return mainRow(same)
  if (en.rawUsd == null) return mainRow(list)
  const target = Math.log(en.rawUsd)
  return (
    list
      .filter((r) => r.rawUsd != null)
      .sort(
        (a, b) =>
          Math.abs(Math.log(a.rawUsd!) - target) - Math.abs(Math.log(b.rawUsd!) - target) ||
          b.total - a.total,
      )[0] ?? mainRow(list)
  )
}

function toVersion(lang: LangCode, card: PsaHuntCard): LanguageVersion {
  return {
    lang,
    card,
    total: card.total,
    psa10: card.psa10,
    rate: card.total > 0 ? card.psa10 / card.total : 0,
    rawEur: card.rawUsd != null ? card.rawUsd * USD_TO_EUR : null,
    psa10Eur: card.psa10Usd != null ? card.psa10Usd * USD_TO_EUR : null,
  }
}

/**
 * La même carte en français, anglais et japonais, d'après le catalogue PSA.
 * - français ↔ anglais : même série (équivalence du recensement) et même numéro ;
 * - japonais ↔ anglais : série japonaise équivalente et même nom anglais (le numéro diffère
 *   souvent) — si plusieurs versions portent ce nom, on garde la plus envoyée chez PSA.
 */
type HuntLangIndex = {
  byCardId: Map<string, PsaHuntCard>
  bySet: Map<string, PsaHuntCard[]>
  versions: Map<string, LanguageVersion[]>
}

let huntLangIndex: { hunt: PsaHuntData; index: HuntLangIndex } | null = null

function langIndexFor(hunt: PsaHuntData): HuntLangIndex {
  if (huntLangIndex?.hunt === hunt) return huntLangIndex.index
  const byCardId = new Map<string, PsaHuntCard>()
  const bySet = new Map<string, PsaHuntCard[]>()
  for (const card of hunt.cards) {
    if (!byCardId.has(card.cardId)) byCardId.set(card.cardId, card)
    const list = bySet.get(card.set.id)
    if (list) list.push(card)
    else bySet.set(card.set.id, [card])
  }
  const index = { byCardId, bySet, versions: new Map<string, LanguageVersion[]>() }
  huntLangIndex = { hunt, index }
  return index
}

export function languageVersions(hunt: PsaHuntData, cardId: string): LanguageVersion[] {
  const index = langIndexFor(hunt)
  const cached = index.versions.get(cardId)
  if (cached) return cached

  const origin = index.byCardId.get(cardId)
  if (!origin) return []

  // 1. Retrouver la carte anglaise de référence.
  let enSetId: string | null = null
  let enNumber: string | null = null
  let enName: string | null = null
  if (origin.set.language === 'en') {
    enSetId = origin.set.id
    enNumber = origin.number
    enName = origin.name
  } else if (origin.set.language === 'fr') {
    enSetId = frenchPsaAlias(origin.set.id) ?? null
    enNumber = origin.number
  } else if (origin.set.language === 'ja') {
    const frName = japaneseSetFrenchEquivalent(origin.set)
    const enSet = frName
      ? Object.entries(FRENCH_SETS).find(([, meta]) => meta.name === frName)?.[0]
      : undefined
    if (enSet) {
      enSetId = enSet
      enName = origin.name
    }
  }
  if (!enSetId) {
    const only = [toVersion(origin.set.language as LangCode, origin)]
    index.versions.set(cardId, only)
    return only
  }

  const setRows = index.bySet.get(enSetId) ?? []
  const enRows = setRows.filter((c) =>
    enNumber != null
      ? numKey(c.number) === numKey(enNumber)
      : enName != null && nameKey(c.name) === nameKey(enName),
  )
  const en = mainRow(enRows)
  if (en) {
    enNumber = en.number
    enName = en.name
  }

  // 2. Version française : même série équivalente, même numéro.
  const frRows: PsaHuntCard[] = []
  if (enNumber != null) {
    for (const rows of index.bySet.values()) {
      for (const c of rows) {
        if (
          c.set.language === 'fr' &&
          frenchPsaAlias(c.set.id) === enSetId &&
          numKey(c.number) === numKey(enNumber)
        ) {
          frRows.push(c)
        }
      }
    }
  }
  const fr = mainRow(frRows)

  // 3. Version japonaise : série équivalente, même nom anglais.
  const frSetName = FRENCH_SETS[enSetId]?.name
  const jaRows: PsaHuntCard[] = []
  if (frSetName && enName) {
    for (const rows of index.bySet.values()) {
      for (const c of rows) {
        if (
          c.set.language === 'ja' &&
          japaneseSetFrenchEquivalent(c.set) === frSetName &&
          nameKey(c.name) === nameKey(enName)
        ) {
          jaRows.push(c)
        }
      }
    }
  }
  const ja = origin.set.language === 'ja' ? origin : closestJapanese(jaRows, en)

  const out: LanguageVersion[] = []
  if (fr) out.push(toVersion('fr', fr))
  if (en) out.push(toVersion('en', en))
  if (ja) out.push(toVersion('ja', ja))
  index.versions.set(cardId, out)
  return out
}

export const LANG_LABEL: Record<LangCode, string> = {
  fr: 'Français',
  en: 'Anglais',
  ja: 'Japonais',
}
