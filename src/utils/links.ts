import { englishCardName } from './marketplace'

/** Onglet « Liens » : sites utiles classés par besoin, plus les liens personnels. */
export interface SiteLink {
  name: string
  /** Ce qu'on y trouve, en quelques mots. */
  hint: string
  home: string
  /** Compte ou paiement nécessaire, quand on le sait. */
  access?: string
  /** Site principal de l'usage : coché au départ. */
  main?: boolean
  /** Adresse de recherche directe, « {q} » remplacé par la carte cherchée. */
  search?: string
  /** Site qui nomme les cartes en anglais : « Léviator » devient « Gyarados ». */
  english?: boolean
}

export interface LinkGroup {
  id: string
  title: string
  links: SiteLink[]
}

export interface MyLink {
  name: string
  url: string
  /** Rubrique libre (dossier de favoris). */
  group: string
}

export const MY_LINKS_KEY = 'bubbledex-links-v1'

/** Sites proposés que l'on a choisi d'afficher (clé « rubrique/nom »). */
export const PICKED_LINKS_KEY = 'bubbledex-links-picked-v2'

export function linkKey(group: LinkGroup, link: SiteLink): string {
  return `${group.id}/${link.name}`
}

export function readPicked(): string[] {
  try {
    const raw = localStorage.getItem(PICKED_LINKS_KEY)
    if (raw === null) return DEFAULT_PICKS
    const value: unknown = JSON.parse(raw)
    return Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return DEFAULT_PICKS
  }
}

export function savePicked(keys: string[]) {
  try {
    localStorage.setItem(PICKED_LINKS_KEY, JSON.stringify(keys))
  } catch {
    /* stockage plein ou bloqué */
  }
}

export const LINK_GROUPS: LinkGroup[] = [
  {
    id: 'prix',
    title: 'Connaître le prix',
    links: [
      { name: 'eBay, ventes réussies', hint: 'Prix réellement payés', access: 'Consultation libre', main: true, home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon&LH_Sold=1&LH_Complete=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={q}&LH_Sold=1&LH_Complete=1' },
      { name: 'Cardmarket', hint: 'Référence européenne : filtrer langue et état', access: 'Compte pour acheter', main: true, english: true, home: 'https://www.cardmarket.com/fr/Pokemon', search: 'https://www.cardmarket.com/fr/Pokemon/Products/Search?category=-1&searchMode=v2&searchString={q}' },
      { name: 'Market VF', hint: 'Cotes des cartes françaises', access: 'Libre ; compte gratuit pour le suivi', home: 'https://maptcg.com/market' },
      { name: 'PepitaCards', hint: 'Cote, historique et outils', access: 'Outils annoncés gratuits', home: 'https://pepitacards.com/' },
      { name: 'Collectionniste', hint: 'Cote par langue', access: 'Formule Premium en plus', home: 'https://www.collectionniste.fr/recherche/' },
      { name: 'Pokescam', hint: 'Cote du jour', access: 'Sans compte ; estimation photo limitée', home: 'https://pokescam.com/rechercher/' },
    ],
  },
  {
    id: 'acheter',
    title: 'Acheter',
    links: [
      { name: 'Vinted', hint: 'Cartes à collectionner', access: 'Compte pour acheter', main: true, home: 'https://www.vinted.fr/catalog?catalog[]=4874', search: 'https://www.vinted.fr/catalog?search_text={q}&catalog[]=4874' },
      { name: 'Leboncoin', hint: 'Rubrique Collection', access: 'Compte pour contacter', main: true, home: 'https://www.leboncoin.fr/recherche?category=40&text=pokemon', search: 'https://www.leboncoin.fr/recherche?category=40&text={q}' },
      { name: 'Cardmarket, acheter', hint: 'Marché européen des cartes', access: 'Compte pour acheter', main: true, english: true, home: 'https://www.cardmarket.com/fr/Pokemon', search: 'https://www.cardmarket.com/fr/Pokemon/Products/Search?category=-1&searchMode=v2&searchString={q}' },
      { name: 'eBay, achat immédiat', hint: 'Du moins cher au plus cher', home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon&_sop=15&LH_BIN=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={q}&_sop=15&LH_BIN=1' },
      { name: 'GCC', hint: 'Cartes gradées et coffre', access: 'Compte pour l’historique des ventes', home: 'https://gradedcardcenter.com/' },
    ],
  },
  {
    id: 'gradees',
    title: 'Gradées et japonaises',
    links: [
      { name: 'eBay, ventes PSA', hint: 'Cartes gradées PSA déjà vendues', access: 'Consultation libre', main: true, home: 'https://www.ebay.fr/sch/i.html?_nkw=carte+pokemon+PSA&LH_Sold=1&LH_Complete=1', search: 'https://www.ebay.fr/sch/i.html?_nkw={q}%20PSA&LH_Sold=1&LH_Complete=1' },
      { name: 'PriceCharting', hint: 'Anglaises et japonaises, brutes et gradées (dollars)', access: 'Gratuit ; option payante', main: true, english: true, home: 'https://www.pricecharting.com/category/pokemon-cards', search: 'https://www.pricecharting.com/search-products?type=prices&q={q}' },
      { name: 'GemRate', hint: 'Populations et taux de 10', main: true, home: 'https://www.gemrate.com/' },
      { name: 'PSA, vérifier un certificat', hint: 'Avant d’acheter un boîtier', access: 'Sans compte', main: true, home: 'https://www.psacard.com/cert' },
      { name: 'Mint Your Card', hint: 'Avis avant gradation', home: 'https://app.mint-your-card.com/app' },
      { name: 'BetterPop', hint: 'Populations PSA en images', access: 'Sans connexion', home: 'https://better-pop.com/' },
      { name: 'Card Ladder', hint: 'Ventes de cartes gradées (anglais)', access: 'Gratuit limité ; Pro payant', home: 'https://app.cardladder.com/' },
      { name: 'GCC, gradation', hint: 'Envoyer des cartes à PSA', access: 'Service payant', home: 'https://gradedcardcenter.com/grade' },
      { name: 'PSA, populations', hint: 'Nombre de cartes par note', access: 'Connexion demandée', home: 'https://www.psacard.com/pop' },
      { name: 'CGC, vérifier un certificat', hint: 'Boîtiers CGC', home: 'https://www.cgccards.com/certlookup/' },
    ],
  },
  {
    id: 'marche',
    title: 'Marché et actu',
    links: [
      { name: 'PepitaCards, marché', hint: 'Indice et tendances', main: true, home: 'https://www.pepitacards.com/marche-pokemon' },
      { name: 'UniversTCG', hint: 'Actualité des cartes en français', main: true, home: 'https://universtcg.fr/category/actualite/' },
      { name: 'PepitaCards, top cartes', hint: 'Hausses, baisses et plus chères', home: 'https://www.pepitacards.com/cartes/les-plus-cheres' },
      { name: 'PokéViews', hint: 'Classements (anglais)', home: 'https://www.pokeviews.com/' },
      { name: 'Pokescam, arnaques', hint: 'Vérifier une boutique avant de payer', home: 'https://pokescam.com/verifier/' },
      { name: 'Project151, indice', hint: 'Indice des cartes françaises', home: 'https://project151.fr/evaluer-prix-carte-pokemon' },
      { name: 'Pokécote', hint: 'Cote Cardmarket du jour', home: 'https://pokecote.fr/valeur-carte-pokemon' },
      { name: 'PokeBeach', hint: 'Prochaines extensions (anglais)', home: 'https://www.pokebeach.com/' },
      { name: 'Pokémon-France', hint: 'Sorties et annonces', home: 'https://www.pokemon-france.com/' },
    ],
  },
  {
    id: 'collection',
    title: 'Ma collection',
    links: [
      { name: 'Pokécardex', hint: 'Séries françaises en images', access: 'Compte pour sa collection ; Plus payant', main: true, home: 'https://www.pokecardex.com/' },
      { name: 'Pokdex', hint: 'Suivi des cartes et du scellé', access: 'Option Pro payante', home: 'https://www.pokdex.com/' },
    ],
  },
  {
    id: 'infos',
    title: 'Identifier une carte',
    links: [
      { name: 'Poképédia', hint: 'Extensions, numéros, illustrateurs', access: 'Libre', main: true, home: 'https://www.pokepedia.fr/', search: 'https://www.pokepedia.fr/index.php?search={q}' },
      { name: 'Cartes japonaises (officiel)', hint: 'Recherche en japonais', home: 'https://www.pokemon-card.com/card-search/' },
    ],
  },
  {
    id: 'materiel',
    title: 'Matériel',
    links: [
      { name: 'Amazon, classeurs', hint: 'Classeurs et protections', main: true, home: 'https://www.amazon.fr/s?k=classeur+cartes+pokemon' },
    ],
  },
]

/** Sélection de départ : seulement les sites principaux de chaque usage. */
export const DEFAULT_PICKS = LINK_GROUPS.flatMap((g) => g.links.filter((l) => l.main).map((l) => linkKey(g, l)))

export function linkUrl(link: SiteLink, query: string): string {
  let q = query.trim()
  if (!q || !link.search) return link.home
  // Les sites anglais ne connaissent pas le total de la série (« 114/122 » devient « 114 »).
  if (link.english) q = englishCardName(q).replace(/(\d+)\/\d+/, '$1')
  return link.search.replace('{q}', encodeURIComponent(q))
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
