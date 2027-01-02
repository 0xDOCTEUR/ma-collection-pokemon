import { englishCardName } from './marketplace'

/** Onglet « Liens » : des actions précises (liens directs), filtrées par intention, plus les liens personnels. */
export const CATEGORIES = [
  { id: 'prix', title: 'Prix' },
  { id: 'acheter', title: 'Acheter' },
  { id: 'gradation', title: 'Gradation' },
  { id: 'verifier', title: 'Vérifier' },
  { id: 'japon', title: 'Japon' },
  { id: 'actu', title: 'Actu' },
  { id: 'outils', title: 'Outils' },
] as const

export type CategoryId = (typeof CATEGORIES)[number]['id']

export interface LinkAction {
  site: string
  action: string
  /** Nom en puce, dans le panneau latéral. */
  short: string
  cats: CategoryId[]
  /** Mots qui font ressortir l'action dans la recherche (sans accents, au singulier). */
  tags: string[]
  home: string
  /** Adresse de recherche directe, « {query} » remplacé par la carte cherchée. */
  search?: string
  /** Vérification d'un boîtier : « {query} » est le numéro de certificat. */
  cert?: boolean
  /** Site qui nomme les cartes en anglais : « Léviator » devient « Gyarados ». */
  english?: boolean
  /** Ventes gradées : ajoute « PSA » si la recherche ne précise pas de note. */
  graded?: boolean
  /** Ouvert par le bouton « Rechercher ». */
  main?: boolean
  /** Icône du site illisible : on garde ses initiales. */
  noIcon?: boolean
}

export interface MyLink {
  name: string
  url: string
  /** Rubrique libre (dossier de favoris). */
  group: string
}

export const MY_LINKS_KEY = 'bubbledex-links-v1'

export const LINK_ACTIONS: LinkAction[] = [
  { site: 'eBay', action: 'Ventes réussies', short: 'eBay vendus', cats: ['prix'], tags: ['ebay', 'prix', 'cote', 'vendu', 'vente'], main: true, home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon&LH_Sold=1&LH_Complete=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={query}&LH_Sold=1&LH_Complete=1' },
  { site: 'Cardmarket', action: 'Cote et annonces', short: 'Cardmarket', cats: ['prix', 'acheter'], tags: ['cardmarket', 'prix', 'cote', 'acheter', 'achat', 'annonce'], main: true, english: true, home: 'https://www.cardmarket.com/fr/Pokemon', search: 'https://www.cardmarket.com/fr/Pokemon/Products/Search?category=-1&searchMode=v2&searchString={query}' },
  { site: 'eBay', action: 'Ventes gradées', short: 'eBay PSA vendus', cats: ['prix', 'gradation'], tags: ['ebay', 'psa', 'grade', 'vendu', 'vente', 'prix'], main: true, graded: true, home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon+PSA&LH_Sold=1&LH_Complete=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={query}&LH_Sold=1&LH_Complete=1' },
  { site: 'PriceCharting', action: 'Brutes, gradées, japonaises', short: 'PriceCharting', cats: ['prix', 'japon'], tags: ['pricecharting', 'prix', 'cote', 'jp', 'japon', 'japonais', 'japonaise', 'grade'], main: true, english: true, home: 'https://www.pricecharting.com/category/pokemon-cards', search: 'https://www.pricecharting.com/search-products?type=prices&q={query}' },
  { site: 'Market VF', action: 'Cotes françaises', short: 'Market VF', cats: ['prix'], tags: ['marketvf', 'prix', 'cote', 'fr', 'francais'], home: 'https://maptcg.com/market' },

  { site: 'Vinted', action: 'Annonces', short: 'Vinted', cats: ['acheter'], tags: ['vinted', 'acheter', 'achat', 'annonce'], main: true, home: 'https://www.vinted.fr/catalog?catalog[]=4874', search: 'https://www.vinted.fr/catalog?search_text={query}&catalog[]=4874' },
  { site: 'Leboncoin', action: 'Annonces', short: 'Leboncoin', cats: ['acheter'], tags: ['leboncoin', 'lbc', 'acheter', 'achat', 'annonce'], main: true, home: 'https://www.leboncoin.fr/recherche?category=40&text=pokemon', search: 'https://www.leboncoin.fr/recherche?category=40&text={query}' },
  { site: 'eBay', action: 'Achat immédiat', short: 'eBay achat', cats: ['acheter'], tags: ['ebay', 'acheter', 'achat', 'annonce'], main: true, home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon&_sop=15&LH_BIN=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={query}&_sop=15&LH_BIN=1' },
  { site: 'GCC', action: 'Cartes gradées', short: 'GCC gradées', cats: ['acheter'], tags: ['gcc', 'acheter', 'achat', 'grade'], home: 'https://gradedcardcenter.com/' },

  { site: 'PSA', action: 'Populations', short: 'PSA pop', cats: ['gradation'], tags: ['psa', 'pop', 'population'], noIcon: true, home: 'https://www.psacard.com/pop' },
  { site: 'GemRate', action: 'Populations et taux de 10', short: 'GemRate', cats: ['gradation'], tags: ['gemrate', 'pop', 'population', 'taux', 'grade'], home: 'https://www.gemrate.com/' },
  { site: 'Mint Your Card', action: 'Avis avant gradation', short: 'Mint Your Card', cats: ['gradation'], tags: ['mint', 'gradation', 'grader', 'avis'], home: 'https://app.mint-your-card.com/app' },
  { site: 'GCC', action: 'Envoyer à PSA', short: 'Envoi PSA', cats: ['gradation'], tags: ['gcc', 'psa', 'gradation', 'grader', 'envoi'], home: 'https://gradedcardcenter.com/grade' },

  { site: 'PSA', action: 'Vérifier un certificat', short: 'PSA certif', cats: ['verifier', 'gradation'], tags: ['psa', 'certif', 'certificat', 'cert', 'verifier', 'arnaque'], cert: true, noIcon: true, home: 'https://www.psacard.com/cert', search: 'https://www.psacard.com/cert/{query}' },
  { site: 'CGC', action: 'Vérifier un certificat', short: 'CGC certif', cats: ['verifier', 'gradation'], tags: ['cgc', 'certif', 'certificat', 'cert', 'verifier', 'arnaque'], cert: true, home: 'https://www.cgccards.com/certlookup/', search: 'https://www.cgccards.com/certlookup/{query}/' },
  { site: 'Pokescam', action: 'Vérifier une boutique', short: 'Pokescam', cats: ['verifier'], tags: ['pokescam', 'arnaque', 'verifier', 'boutique'], home: 'https://pokescam.com/verifier/' },

  { site: 'Pokémon Card Japon', action: 'Base officielle', short: 'Base Japon', cats: ['japon'], tags: ['jp', 'japon', 'japonais', 'japonaise', 'officiel', 'identifier'], home: 'https://www.pokemon-card.com/card-search/' },

  { site: 'PepitaCards', action: 'Indice et tendances', short: 'PepitaCards', cats: ['actu', 'prix'], tags: ['pepitacards', 'marche', 'tendance', 'indice'], home: 'https://www.pepitacards.com/marche-pokemon' },
  { site: 'UniversTCG', action: 'Actualité en français', short: 'UniversTCG', cats: ['actu'], tags: ['universtcg', 'actu', 'news', 'sortie'], home: 'https://universtcg.fr/category/actualite/' },
  { site: 'PokeBeach', action: 'Prochaines extensions', short: 'PokeBeach', cats: ['actu'], tags: ['pokebeach', 'actu', 'news', 'sortie', 'extension'], home: 'https://www.pokebeach.com/' },

  { site: 'Poképédia', action: 'Identifier une carte', short: 'Poképédia', cats: ['outils'], tags: ['pokepedia', 'identifier', 'numero', 'serie', 'illustrateur'], home: 'https://www.pokepedia.fr/', search: 'https://www.pokepedia.fr/index.php?search={query}' },
  { site: 'Pokécardex', action: 'Séries en images', short: 'Pokécardex', cats: ['outils'], tags: ['pokecardex', 'collection', 'serie', 'identifier'], home: 'https://www.pokecardex.com/' },
  { site: 'Amazon', action: 'Classeurs et protections', short: 'Classeurs', cats: ['outils'], tags: ['amazon', 'materiel', 'classeur', 'protection'], home: 'https://www.amazon.fr/s?k=classeur+cartes+pokemon' },
]

export const actionName = (a: LinkAction) => `${a.site} — ${a.action}`

const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

const ALL_TAGS = [...new Set(LINK_ACTIONS.flatMap((a) => a.tags))]

/** Le mot désigne-t-il un besoin ? Exact (pluriel compris), ou début d'au moins 4 lettres. */
function tagsFor(word: string): string[] {
  const w = fold(word)
  const single = w.replace(/s$/, '')
  const exact = ALL_TAGS.filter((t) => t === w || t === single)
  if (exact.length) return exact
  return w.length >= 4 ? ALL_TAGS.filter((t) => t.startsWith(w)) : []
}

export interface ParsedQuery {
  /** Ce qui reste pour pré-remplir les adresses. */
  card: string
  /** Mots de besoin, chacun avec les étiquettes qu'il désigne. */
  needs: { word: string; tags: string[] }[]
  /** Numéro de certificat saisi seul. */
  cert: string | null
}

export function parseLinkQuery(input: string): ParsedQuery {
  const needs: ParsedQuery['needs'] = []
  // Une note (« PSA 10 ») décrit la carte, ce n'est pas un besoin.
  const grades: string[] = []
  const rest = input.replace(/\b(psa|cgc|pca)\s?(10|[1-9](?:[.,]5)?)(?!\S)/gi, (g) => {
    grades.push(g)
    return ' '
  })
  const words: string[] = []
  for (const word of rest.split(/\s+/).filter(Boolean)) {
    const tags = tagsFor(word)
    if (tags.length) needs.push({ word, tags })
    else words.push(word)
  }
  const card = [...words, ...grades].join(' ')
  const cert = /^\d{7,10}$/.test(card) ? card : null
  return { card: cert ? '' : card, needs, cert }
}

/** Nom anglais (PokéWallet cherche en anglais), numéros laissés tels quels. */
export function priceQuery(query: string): string {
  const words = query.trim().split(/\s+/)
  const numbers = words.filter((w) => /\d/.test(w))
  const name = words.filter((w) => !/\d/.test(w)).join(' ')
  return [name ? englishCardName(name) : '', ...numbers].filter(Boolean).join(' ')
}

/** Nom, numéro et langue pour le comparateur, qui les demande séparément. */
export function splitCard(card: string): { name: string; number: string; lang: 'fr' | 'ja' } {
  let words = card.trim().split(/\s+/).filter(Boolean)
  const japanese = /^(jp|jap|japon|japonais|japonaise)$/i
  const lang = words.some((w) => japanese.test(w)) ? 'ja' : 'fr'
  words = words.filter((w) => !japanese.test(w))
  let at = words.findIndex((w) => /^[a-z]{0,4}\d{1,3}\/[a-z-]{0,4}\d{0,3}[a-z-]{0,2}$|^(xy|sm|swsh|svp|tg|gg)\d{1,3}$/i.test(w))
  // « dracaufeu 199 » : un nombre en dernier est le numéro (« 151 » est le nom d'une série).
  const last = words.length - 1
  if (at < 0 && last > 0 && /^\d{1,3}$/.test(words[last]) && words[last] !== '151') at = last
  const number = at >= 0 ? words[at] : ''
  return { name: words.filter((_, i) => i !== at).join(' '), number, lang }
}

/** Actions affichées : par besoin tapé (toutes catégories), sinon celles de l'onglet choisi. */
export function visibleActions(parsed: ParsedQuery, category: CategoryId): LinkAction[] {
  if (parsed.needs.length) {
    const hit = (a: LinkAction, n: ParsedQuery['needs'][number]) => n.tags.some((t) => a.tags.includes(t))
    const every = LINK_ACTIONS.filter((a) => parsed.needs.every((n) => hit(a, n)))
    return every.length ? every : LINK_ACTIONS.filter((a) => parsed.needs.some((n) => hit(a, n)))
  }
  if (parsed.cert) return LINK_ACTIONS.filter((a) => a.cert)
  return LINK_ACTIONS.filter((a) => a.cats.includes(category))
}

/** L'adresse est-elle pré-remplie avec ce qui est tapé ? */
export function isPrefilled(a: LinkAction, parsed: ParsedQuery): boolean {
  return !!a.search && !!(a.cert ? parsed.cert : parsed.card)
}

export function actionUrl(a: LinkAction, parsed: ParsedQuery): string {
  if (!isPrefilled(a, parsed)) return a.home
  let q = a.cert ? parsed.cert! : parsed.card
  // Les sites anglais ne connaissent pas le total de la série (« 114/122 » devient « 114 »).
  if (a.english) q = englishCardName(q).replace(/(\d+)\/\d+/, '$1')
  if (a.graded && !/\b(psa|cgc|pca)\b/i.test(q)) q = `${q} PSA`
  return a.search!.replace('{query}', encodeURIComponent(q))
}

/** Mot à chercher sur un site pour obtenir une adresse réutilisable. */
export const SAMPLE_WORD = 'pikachu'

/** Remplace le mot témoin de l'adresse (après le nom du site) par « {q} ». */
export function toTemplate(url: string): string {
  const parsed = new URL(url)
  const rest = url.slice(parsed.origin.length)
  return parsed.origin + rest.replace(new RegExp(SAMPLE_WORD, 'i'), '{q}')
}

export function isSearchable(link: MyLink): boolean {
  return link.url.includes('{q}')
}

export function myLinkUrl(link: MyLink, query: string): string {
  if (!isSearchable(link)) return link.url
  const q = query.trim()
  return q ? link.url.replace('{q}', encodeURIComponent(q)) : new URL(link.url).origin
}

/** Adresse web valide, ou null (on refuse javascript:, file:, etc.). */
export function safeUrl(raw: string): string | null {
  const text = raw.trim()
  if (!text) return null
  try {
    const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null
    return url.hostname.includes('.') ? url.href : null
  } catch {
    return null
  }
}

export function readMyLinks(): MyLink[] {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(MY_LINKS_KEY) ?? '[]')
    if (!Array.isArray(value)) return []
    return value.filter(
      (l): l is MyLink =>
        !!l && typeof l.name === 'string' && typeof l.group === 'string' && typeof l.url === 'string' && safeUrl(l.url) !== null,
    )
  } catch {
    return []
  }
}

export function saveMyLinks(links: MyLink[]) {
  try {
    localStorage.setItem(MY_LINKS_KEY, JSON.stringify(links))
  } catch {
    /* stockage plein ou bloqué */
  }
}

/** Ajoute sans doublon d'adresse. */
export function mergeLinks(current: MyLink[], added: MyLink[]): MyLink[] {
  const seen = new Set(current.map((l) => l.url))
  const out = [...current]
  for (const link of added) {
    if (seen.has(link.url)) continue
    seen.add(link.url)
    out.push(link)
  }
  return out
}

/** Lit un fichier de favoris exporté par Chrome : chaque lien avec le nom de son dossier. */
export function parseBookmarks(html: string): MyLink[] {
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const out: MyLink[] = []
  for (const a of Array.from(doc.querySelectorAll('a[href]'))) {
    const url = safeUrl(a.getAttribute('href') ?? '')
    if (!url) continue
    // Le titre du dossier (H3) précède la liste <DL> qui contient le lien.
    let group = 'Favoris'
    const list = a.closest('dl')
    let node: Element | null = list
    while (node) {
      let prev: Element | null = node.previousElementSibling
      while (prev && prev.tagName !== 'H3') prev = prev.previousElementSibling
      if (prev) {
        group = prev.textContent?.trim() || group
        break
      }
      // Selon l'analyse HTML, le H3 est à côté du DL dans le <DT> parent.
      node = node.parentElement?.tagName === 'DT' ? node.parentElement : null
    }
    out.push({ name: a.textContent?.trim() || new URL(url).hostname, url, group })
  }
  return out
}
