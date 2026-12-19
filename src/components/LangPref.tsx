import { createContext, useContext } from 'react'

/** Langue choisie dans la barre : filtre les séries, bulles et classements. */
export type LangPref = 'all' | 'fr' | 'en' | 'ja'

export const LANG_OPTIONS: Array<{ id: LangPref; label: string; title: string }> = [
  { id: 'all', label: 'Tout', title: 'Toutes les langues' },
  { id: 'fr', label: 'FR', title: 'Cartes françaises' },
  { id: 'en', label: 'EN', title: 'Cartes anglaises' },
  { id: 'ja', label: 'JP', title: 'Cartes japonaises' },
]

const LangContext = createContext<LangPref>('all')

export const LangProvider = LangContext.Provider

export function useLangPref(): LangPref {
  return useContext(LangContext)
}

export function readLangPref(): LangPref {
  try {
    const v = localStorage.getItem('pokedoc-lang')
    return v === 'fr' || v === 'en' || v === 'ja' ? v : 'all'
  } catch {
    return 'all'
  }
}

export function saveLangPref(value: LangPref) {
  try {
    localStorage.setItem('pokedoc-lang', value)
  } catch {
    /* stockage indisponible */
  }
}

/**
 * La carte (catalogue US/JP) correspond-elle à la langue choisie ?
 * « FR » : séries anglaises qui existent aussi en français (prix US, faute de mieux).
 */
export function matchesLangPref(
  lang: LangPref,
  set: { id: string; language: string },
  hasFrench: (setId: string) => boolean,
): boolean {
  if (lang === 'all') return true
  if (lang === 'fr') return set.language === 'fr' || (set.language === 'en' && hasFrench(set.id))
  return set.language === lang
}
