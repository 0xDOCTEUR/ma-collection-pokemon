/* Fonctions pures du comparateur (testables hors navigateur). */
;(function (root) {
  const strip = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()

  /** "101/108" → { num: 101, total: 108 } ; "101" → { num: 101, total: null } */
  function parseNumber(input) {
    const s = String(input || '')
    // Promos : « XY124 », « SM210 », « SWSH020 », « SVP 044 »… (lettres collées au numéro).
    // « XY202/84 » : un total collé à une promo vient du catalogue, pas de la carte → ignoré.
    const p = s.match(/^\s*([a-z]{2,5})\s*-?\s*0*(\d{1,4})\s*(?:\/\s*\d{1,4})?\s*$/i)
    if (p) return { num: Number(p[2]), total: null, prefix: p[1].toLowerCase() }
    const m = s.match(/(\d{1,4})\s*(?:\/\s*(\d{1,4}))?/)
    if (!m) return null
    return { num: Number(m[1]), total: m[2] ? Number(m[2]) : null }
  }

  /** Suites de chiffres d'un texte, sans les points de vie (« 230 PV ») ni les années. */
  function digitRuns(t) {
    const out = []
    const re = /(?:^|[^\d])(\d{3,7})(?!\d)(\s*(?:pv|hp))?/g
    let m
    while ((m = re.exec(t))) {
      if (m[2]) continue
      if (/^(19[89]\d|20[0-3]\d)$/.test(m[1])) continue // année
      out.push(m[1])
    }
    return out
  }

  /**
   * L'annonce parle-t-elle de ce numéro ? exact = "101/108", "101-108" ou collé "101108" ;
   * partiel = "101" seul ; non = rien.
   */
  function numberMatch(text, wanted) {
    if (!wanted) return 'exact'
    const t = strip(text)
    if (wanted.prefix) {
      // Promo : « xy124 », « xy 124 », « xy-124 », « xy0124 ».
      if (new RegExp(`\\b${wanted.prefix}\\s*-?\\s*0*${wanted.num}(?!\\d)`).test(t)) return 'exact'
      if (new RegExp(`(?:^|[^\\d/])0*${wanted.num}(?![\\d/])`).test(t)) return 'partiel'
      return 'non'
    }
    const re = /(?:^|[^\d])0*(\d{1,4})\s*[/\\-]\s*0*(\d{1,4})(?!\d)/g
    let m
    while ((m = re.exec(t))) {
      const a = Number(m[1])
      const b = Number(m[2])
      if (a === wanted.num && (wanted.total == null || b === wanted.total)) return 'exact'
    }
    if (wanted.total != null && new RegExp(`(?:^|[^\\d])0*${wanted.num}0*${wanted.total}(?!\\d)`).test(t)) return 'exact'
    if (new RegExp(`(?:^|[^\\d/])0*${wanted.num}(?![\\d/])`).test(t)) return 'partiel'
    return 'non'
  }

  /**
   * Une autre carte numérotée est citée ? « 12/108 », ou collé comme sur Vinted : « 2108 »
   * (2/108), « 155132 » (155/132), « 283 » (2/83)… ou un code de série récente (m1l, sv…).
   */
  function otherNumber(text, wanted) {
    if (!wanted) return false
    const t = strip(text)
    if (wanted.prefix) {
      // Une autre promo de la même série (« xy121 ») = une autre carte.
      const pr = new RegExp(`\\b${wanted.prefix}\\s*-?\\s*0*(\\d{1,4})(?!\\d)`, 'g')
      let q
      while ((q = pr.exec(t))) if (Number(q[1]) !== wanted.num) return true
      return false
    }
    const re = /(?:^|[^\d])0*(\d{1,4})\s*[/\\-]\s*0*(\d{1,4})(?!\d)/g
    let m
    while ((m = re.exec(t))) if (Number(m[1]) !== wanted.num) return true
    for (const d of digitRuns(t)) {
      if (d.replace(/^0+/, '') === String(wanted.num)) continue
      if (wanted.total != null && new RegExp(`^0*${wanted.num}0*${wanted.total}$`).test(d)) continue
      return true
    }
    if (/\b(m\d[a-z]|sv\d+[a-z]*|me\d+)\b/.test(t)) return true
    return false
  }

  /** Les mots importants du nom (ex. "florizarre") sont-ils dans l'annonce ? */
  /** Seulement les mots principaux du nom (ex. « florizarre ») : sert à voir si l'annonce est en français. */
  function nameWords(text, name) {
    const words = strip(name)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !['pokemon', 'carte', 'card'].includes(w))
    const t = strip(text)
    return words.every((w) => t.includes(w))
  }

  function nameMatch(text, name) {
    const words = strip(name)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !['pokemon', 'carte', 'card'].includes(w))
    const t = strip(text)
    if (words.length && !words.every((w) => t.includes(w))) return false
    const n = strip(name)
    // « M Florizarre » = Méga : il faut un M ou « méga » dans l'annonce, sinon c'est un autre Florizarre.
    if (/(^|\s)(m|mega)(\s|$)/.test(n) && !/(^|[^a-z])(m|mega)(\s|-|$)/.test(t) && !/\bm[a-z]{4,}/.test(t.replace(/\bm\s*/, 'm'))) return false
    // EX / GX / V / VMAX / VSTAR : il faut la même mention.
    for (const tag of ['vmax', 'vstar', 'gx', 'ex', 'v']) {
      if (new RegExp(`(^|\\s)${tag}(\\s|$)`).test(n) && !new RegExp(`(^|[^a-z])${tag}([^a-z]|$)`).test(t)) return false
    }
    return true
  }

  const GRADERS = [
    ['PSA', /\bpsa(?![a-z])/],
    ['PCA', /\bpca(?![a-z])/],
    ['CGC', /\bcgc(?![a-z])/],
    ['BGS', /\b(?:bgs|beckett)(?![a-z])/],
    ['CCC', /\bccc(?![a-z])/],
    ['Collect Aura', /collect\s*aura/],
    ['SFG', /\bsfg(?![a-z])/],
    ['AOG', /\baog(?![a-z])/],
    ['ACE', /\bace(?![a-z])/],
    ['TAG', /\btag(?![a-z])/],
  ]

  /** "PSA 10", "PCA 9.5"… ou null */
  function detectGrade(text) {
    // « potential PSA 10 », « idéal pour PSA 10 », « pas gradée » : une brute qui vise une note.
    const t = strip(text).replace(/\b(potential|possible|candidate|ready|ideal|idéal|pour|for|vise|pret|prete|objectif)\s+(?:a\s+|for\s+|pour\s+)?(psa|pca|cgc|bgs|ccc)\s*\d+([.,]5)?/g, ' ')
    for (const [name, re] of GRADERS) {
      const m = t.match(new RegExp(re.source + '\\s*[:\\-]?\\s*(?:gem\\s*mint\\s*|mint\\s*)?(10|[1-9](?:[.,]5)?)(?!\\d|[.,]\\d)'))
      if (m) {
        const grade = Number(m[m.length - 1].replace(',', '.'))
        // PSA ne donne pas de 9,5 : faute de frappe ou autre société, note douteuse.
        if (name === 'PSA' && grade === 9.5) return { grader: 'Gradée', grade: null }
        return { grader: name, grade }
      }
    }
    if (/\b(gradee?|graded|slab)\b/.test(t)) return { grader: 'Gradée', grade: null }
    return null
  }

  /** État ramené à une échelle commune. */
  const CONDITIONS = ['Neuve / Mint', 'Near Mint', 'Excellent', 'Bon état', 'Abîmée', 'État non précisé']
  function detectCondition(text, vintedStatus) {
    const s = strip(vintedStatus)
    const t = strip(text)
    // Brute « à grader » (« potential PSA 10 », « PSA 9.5 ready », « idéal pour PSA ») : le vendeur
    // annonce une note qu'il espère, pas un état vérifié. Hors des moyennes Mint / Near Mint.
    // « AiGrading 9,5 », « pré-grade » : note estimée par une appli, pas une vraie gradation.
    if (/\b(ai\s*grading|aigrading|pre\s*-?\s*grade|pregrade|estimation de note)\b/.test(t)) return 'État non précisé'
    if (/\b(potential|possible|candidate|ready|ideal|vise|pret|prete|objectif)\b.{0,12}\b(psa|pca|cgc|bgs|ccc)\b|\b(psa|pca|cgc|bgs|ccc)\s*\d+([.,]5)?\s*(ready|potential|possible)/.test(t)) return 'État non précisé'
    if (/abime|endommag|pli|plie|deterior|damaged|poor|played/.test(t)) return 'Abîmée'
    if (/\b(near\s*mint|nm|quasi\s*neu)/.test(t)) return 'Near Mint'
    if (/\b(mint|parfait etat|etat parfait|comme neu|neuve?|sortie? (du |de )?booster|direct booster)/.test(t)) return 'Neuve / Mint'
    // « ex » seul n'est pas un état : c'est le nom de la carte (« Dracaufeu ex ») ! Seulement
    // « état : ex », « cond. ex », « (ex) »…
    if (/\b(excellent|tres bon etat|tbe)\b|\b(etat|condition|cond)\s*:?\s*ex\b|\(ex\)/.test(t)) return 'Excellent'
    if (/\b(bon etat|be\b|good)/.test(t)) return 'Bon état'
    if (s) {
      // Case « état » de Vinted / Leboncoin : pensée pour les vêtements. Pour une carte, « très bon
      // état » veut presque toujours dire Near Mint, et « bon état » plutôt Excellent.
      if (/neuf avec etiquette|neuf sans etiquette|^neuf/.test(s)) return 'Neuve / Mint'
      if (/tres bon/.test(s)) return 'Near Mint'
      if (/bon etat/.test(s)) return 'Excellent'
      if (/satisfaisant|etat correct|usage/.test(s)) return 'Bon état'
    }
    return 'État non précisé'
  }

  function detectLang(text) {
    const t = strip(text)
    if (/\b(jap|japon|japonais|japonaise|jp|jpn|japanese)\b/.test(t)) return 'JP'
    // « IT » / « iT » en code langue (mais pas « it » anglais, en minuscules).
    if (/(^|[^A-Za-z])(IT|iT)([^A-Za-z]|$)/.test(text || '')) return 'IT'
    if (/\b(ita|italien|italienne|italiano|italiana|italian|carta|versione|destino|rara segreta|rara illustrazione|scarlatto|violetto)\b/.test(t)) return 'IT'
    if (/\b(allemand|allemande|deutsch|deutsche|german|ger|karte)\b/.test(t)) return 'DE'
    if (/\b(espagnol|espagnole|espanol|espanola|spanish|esp|carta)\b/.test(t)) return 'ES'
    if (/\b(portugais|portugaise|portugues|portuguese)\b/.test(t)) return 'PT'
    if (/\b(coreen|coreenne|korean|kor)\b/.test(t)) return 'KR'
    if (/\b(chinois|chinoise|chinese|chn|simplified|traditional)\b/.test(t)) return 'CN'
    if (/\b(neerlandais|dutch|nl)\b/.test(t)) return 'NL'
    // (pas de « en » seul : c'est aussi un mot français, « en très bon état »)
    if (/\b(anglais|anglaise|english|eng|us version|version us)\b/.test(t)) return 'EN'
    if (/\b(schicksale|karmesin|purpur|entwicklungen|gewalten|deutsche?)\b/.test(t)) return 'DE'
    if (/\b(fr|francais|francaise|french|vf)\b/.test(t)) return 'FR'
    // Nom de série anglais (« Paldean Fates », « Obsidian Flames »…) : carte anglaise, même si le
    // nom du Pokémon est le même en français (Mew, Pikachu, Mewtwo…).
    if (/\b(paldean fates|paldea evolved|obsidian flames|paradox rift|temporal forces|twilight masquerade|shrouded fable|stellar crown|surging sparks|prismatic evolutions|journey together|destined rivals|black bolt|white flare|mega evolution|phantasmal flames|ascended heroes|scarlet (and|&)? ?violet|crown zenith|silver tempest|lost origin|astral radiance|brilliant stars|fusion strike|evolving skies|chilling reign|battle styles|shining fates|vivid voltage|champions path|darkness ablaze|rebel clash|sword (and|&)? ?shield|cosmic eclipse|hidden fates|unified minds|unbroken bonds|team up|lost thunder|celebrations|evolutions|pokemon tcg|paf|obf|tef|twm|sfa|ssp|jtg|dri)\b/.test(t)) return 'EN'
    if (/\b(fr|francais|francaise|french|vf)\b/.test(t)) return 'FR'
    return '?'
  }

  function isLot(text) {
    return /\b(lot|collection complete|classeur|x\s*\d{2,}|\d{2,}\s*cartes)\b/.test(strip(text))
  }

  /** Groupe d'affichage : par grade si gradée, sinon par état. */
  function groupOf(ad) {
    if (ad.grade) return ad.grade.grade != null ? `${ad.grade.grader} ${ad.grade.grade}` : 'Gradée (note ?)'
    return ad.condition
  }

  function median(values) {
    const v = values.slice().sort((a, b) => a - b)
    if (!v.length) return null
    const m = Math.floor(v.length / 2)
    return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2
  }

  /** Statistiques par groupe + écart de chaque annonce à la médiane de son groupe. */
  /** Prix sans les extrêmes : hors de [Q1 − 1,5·écart, Q3 + 1,5·écart], et hors de ÷3 / ×3 la médiane. */
  function trimmed(values) {
    const v = values.filter((x) => x > 0).sort((a, b) => a - b)
    if (v.length < 3) return v
    const q = (f) => v[Math.min(v.length - 1, Math.max(0, Math.round(f * (v.length - 1))))]
    const q1 = q(0.25)
    const q3 = q(0.75)
    const iqr = q3 - q1
    const med = median(v)
    return v.filter((x) => x >= q1 - 1.5 * iqr && x <= q3 + 1.5 * iqr && x >= med / 3 && x <= med * 3)
  }
  const mean = (v) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null)

  function analyse(ads) {
    const groups = new Map()
    for (const ad of ads) {
      const k = groupOf(ad)
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(ad)
    }
    const out = []
    for (const [key, list] of groups) {
      // Annonces en vente (les ventes conclues eBay sont à part : on ne peut plus les acheter).
      const forSale = list.filter((a) => !a.sold)
      // Moyennes calculées seulement sur les annonces au numéro confirmé (s'il y en a) :
      // une annonce « numéro à vérifier » peut être une autre version de la carte.
      const sure = forSale.filter((a) => a.match === undefined || a.match === 'exact' || a.match === 'numéro')
      const base = sure.length ? sure : forSale
      const prices = base.map((a) => a.price).filter((p) => p > 0)
      const clean = trimmed(prices)
      const med = median(clean)
      for (const a of forSale) a.vsMedian = med && clean.length >= 3 ? a.price / med - 1 : null
      const soldList = list.filter((a) => a.sold)
      const soldSure = soldList.filter((a) => a.match === undefined || a.match === 'exact' || a.match === 'numéro')
      const soldClean = trimmed((soldSure.length ? soldSure : soldList).map((a) => a.price))
      out.push({
        key,
        ads: forSale,
        sold: soldList,
        count: forSale.length,
        min: prices.length ? Math.min(...prices) : null,
        median: med,
        mean: mean(clean),
        excluded: prices.length - clean.length,
        soldCount: soldList.length,
        soldMean: mean(soldClean),
        soldMedian: median(soldClean),
        lastSold: soldList.reduce((m, a) => (a.date && (!m || a.date > m.date) ? a : m), null),
      })
    }
    const order = (k) => {
      const g = k.match(/(\d+(?:\.\d)?)$/)
      if (g) return -100 - Number(g[1])
      const i = CONDITIONS.indexOf(k)
      return i >= 0 ? i : 50
    }
    out.sort((a, b) => order(a.key) - order(b.key))
    return out
  }

  /** Annonce Vinted (API du catalogue) → format commun. */
  function fromVinted(it) {
    const price = Number(it.price?.amount ?? it.price ?? 0)
    const total = Number(it.total_item_price?.amount ?? it.total_item_price ?? 0)
    const text = `${it.title || ''} ${it.description || ''}`
    return {
      source: 'Vinted',
      id: `v${it.id}`,
      rawId: it.id,
      title: it.title || '',
      text,
      price,
      priceWithFees: total || null,
      shippingNote: 'port en plus',
      photos: [it.photo?.full_size_url || it.photo?.url].filter(Boolean),
      thumb: it.photo?.url || it.photo?.full_size_url || '',
      url: it.url?.startsWith('http') ? it.url : `https://www.vinted.fr${it.url || `/items/${it.id}`}`,
      date: it.photo?.high_resolution?.timestamp
        ? it.photo.high_resolution.timestamp * 1000
        : it.created_at_ts
          ? Date.parse(it.created_at_ts)
          : dateFromVintedPhoto(it.photo?.full_size_url || it.photo?.url),
      status: it.status || '',
      condition: detectCondition(text, it.status),
      grade: detectGrade(text),
      lang: detectLang(text),
      lot: isLot(text),
    }
  }

  /** Annonce Leboncoin (__NEXT_DATA__ de la page de recherche) → format commun. */
  function fromLbc(ad) {
    const text = `${ad.subject || ''} ${ad.body || ''}`
    const imgs = ad.images?.urls_large || ad.images?.urls || []
    const attr = (k) => (ad.attributes || []).find((a) => a.key === k)?.value_label || ''
    return {
      source: 'Leboncoin',
      id: `l${ad.list_id}`,
      rawId: ad.list_id,
      title: ad.subject || '',
      text,
      price: Number(Array.isArray(ad.price) ? ad.price[0] : ad.price_cents ? ad.price_cents / 100 : ad.price || 0),
      priceWithFees: null,
      shippingNote: attr('shipping_type') ? 'livraison possible' : 'remise en main propre ?',
      photos: imgs,
      thumb: ad.images?.thumb_url || imgs[0] || '',
      url: ad.url || `https://www.leboncoin.fr/ad/collection/${ad.list_id}`,
      date: ad.first_publication_date ? Date.parse(ad.first_publication_date.replace(' ', 'T')) : ad.index_date ? Date.parse(ad.index_date.replace(' ', 'T')) : parseFrDate(ad.date_text || ''),
      status: attr('condition'),
      condition: detectCondition(text, attr('condition')),
      grade: detectGrade(text),
      lang: detectLang(text),
      lot: isLot(text),
      place: ad.location?.city || '',
    }
  }

  /** Annonce eBay (lue dans la page de résultats) → format commun. */
  function fromEbay(it) {
    const text = `${it.title || ''} ${it.extra || ''}`
    return {
      source: it.sold ? 'eBay (vendu)' : 'eBay',
      sold: !!it.sold,
      id: `e${it.sold ? 's' : ''}${it.id}`,
      rawId: it.id,
      title: it.title || '',
      text,
      price: it.price || 0,
      priceWithFees: it.shipping != null && it.price ? it.price + it.shipping : null,
      shippingNote: it.shipping == null ? 'port ?' : it.shipping === 0 ? 'livraison gratuite' : `+ ${it.shipping.toLocaleString('fr-FR')} € de port`,
      photos: [it.image].filter(Boolean),
      thumb: it.image || '',
      url: it.url,
      date: it.soldDate ? parseFrDate(it.soldDate) : null,
      status: it.condition || '',
      condition: detectCondition(text, it.condition),
      grade: detectGrade(text),
      lang: detectLang(text),
      lot: isLot(text),
      place: it.country || '',
    }
  }

  /** Extrait les annonces du JSON caché dans la page de recherche Leboncoin. */
  function lbcAdsFromHtml(html) {
    const m = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    if (!m) return null
    const data = JSON.parse(m[1])
    const sd = data?.props?.pageProps?.searchData
    return sd?.ads || []
  }

  const MOIS = { janv: 0, jan: 0, fevr: 1, fev: 1, mars: 2, mar: 2, avr: 3, mai: 4, juin: 5, juil: 6, aout: 7, sept: 8, sep: 8, oct: 9, nov: 10, dec: 11 }
  /** Date écrite à la française dans une annonce : « Aujourd'hui, 14:02 », « Hier », « 12 déc. », « 3 mars 2023 ». */
  function parseFrDate(text, now = Date.now()) {
    const t = strip(text)
    const day = 86400000
    if (/aujourd'?hui/.test(t)) return now
    if (/\bhier\b/.test(t)) return now - day
    const ago = t.match(/il y a (\d+)\s*(minute|heure|jour|semaine|mois|an)/)
    if (ago) {
      const n = Number(ago[1])
      const unit = { minute: 60000, heure: 3600000, jour: day, semaine: 7 * day, mois: 30 * day, an: 365 * day }[ago[2]]
      return now - n * unit
    }
    const m = t.match(/\b(\d{1,2})\s+(janv|jan|fevr|fev|mars|mar|avr|mai|juin|juil|aout|sept|sep|oct|nov|dec)[a-z]*\.?(?:\s+(\d{4}))?/)
    if (m) {
      const nowD = new Date(now)
      let y = m[3] ? Number(m[3]) : nowD.getFullYear()
      let d = new Date(y, MOIS[m[2]], Number(m[1])).getTime()
      if (!m[3] && d > now + day) d = new Date(y - 1, MOIS[m[2]], Number(m[1])).getTime()
      return d
    }
    return null
  }

  /** Vinted : l'adresse des photos se termine par l'heure d'envoi (secondes depuis 1970). */
  function dateFromVintedPhoto(url) {
    const m = String(url || '').match(/\/(1[3-9]\d{8})\.(?:jpe?g|webp|png)/)
    return m ? Number(m[1]) * 1000 : null
  }

  /** « il y a 3 jours », « il y a 8 mois », « il y a 2 ans ». */
  function ageLabel(ts, now = Date.now()) {
    if (!ts) return 'date inconnue'
    const d = Math.max(0, Math.round((now - ts) / 86400000))
    if (d < 1) return "aujourd'hui"
    if (d < 2) return 'hier'
    if (d < 31) return `il y a ${d} jours`
    if (d < 365) return `il y a ${Math.round(d / 30)} mois`
    const y = Math.floor(d / 365)
    return `il y a ${y} an${y > 1 ? 's' : ''}`
  }

  const api = { trimmed, mean, fromEbay, parseFrDate, dateFromVintedPhoto, ageLabel, parseNumber, numberMatch, otherNumber, nameMatch, nameWords, detectGrade, detectCondition, detectLang, isLot, groupOf, analyse, median, fromVinted, fromLbc, lbcAdsFromHtml, CONDITIONS }
  root.BDX = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
