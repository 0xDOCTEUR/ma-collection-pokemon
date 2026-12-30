/* Fonctions pures du comparateur (testables hors navigateur). */
;(function (root) {
  const strip = (s) =>
    String(s || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()

  /** "101/108" → { num: 101, total: 108 } ; "101" → { num: 101, total: null } */
  function parseNumber(input) {
    const m = String(input || '').match(/(\d{1,4})\s*(?:\/\s*(\d{1,4}))?/)
    if (!m) return null
    return { num: Number(m[1]), total: m[2] ? Number(m[2]) : null }
  }

  /**
   * L'annonce parle-t-elle de ce numéro ? exact = "101/108" (ou "101-108") trouvé ;
   * partiel = "101" seul (sans autre total) ; non = autre numéro ou rien.
   */
  function numberMatch(text, wanted) {
    if (!wanted) return 'exact'
    const t = strip(text)
    const re = /(?:^|[^\d])0*(\d{1,4})\s*[/\\-]\s*0*(\d{1,4})(?!\d)/g
    let m
    while ((m = re.exec(t))) {
      const a = Number(m[1])
      const b = Number(m[2])
      if (a === wanted.num && (wanted.total == null || b === wanted.total)) return 'exact'
    }
    // Le numéro seul (sans "/total") : peut-être la bonne carte, à vérifier.
    if (new RegExp(`(?:^|[^\\d/])0*${wanted.num}(?![\\d/])`).test(t)) return 'partiel'
    return 'non'
  }

  /** Une autre carte numérotée est citée (ex. "12/108" quand on cherche 101/108) ? */
  function otherNumber(text, wanted) {
    if (!wanted) return false
    const re = /(?:^|[^\d])0*(\d{1,4})\s*[/\\-]\s*0*(\d{1,4})(?!\d)/g
    let m
    const t = strip(text)
    while ((m = re.exec(t))) if (Number(m[1]) !== wanted.num) return true
    return false
  }

  /** Les mots importants du nom (ex. "florizarre") sont-ils dans l'annonce ? */
  function nameMatch(text, name) {
    const words = strip(name)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length >= 4 && !['pokemon', 'carte', 'card'].includes(w))
    if (!words.length) return true
    const t = strip(text)
    return words.every((w) => t.includes(w))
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
  ]

  /** "PSA 10", "PCA 9.5"… ou null */
  function detectGrade(text) {
    const t = strip(text)
    for (const [name, re] of GRADERS) {
      const m = t.match(new RegExp(re.source + '\\s*[:\\-]?\\s*(?:gem\\s*mint\\s*|mint\\s*)?(10|[1-9](?:[.,]5)?)(?![\\d.,])'))
      if (m) return { grader: name, grade: Number(m[m.length - 1].replace(',', '.')) }
    }
    if (/\b(gradee?|graded|slab)\b/.test(t)) return { grader: 'Gradée', grade: null }
    return null
  }

  /** État ramené à une échelle commune. */
  const CONDITIONS = ['Neuve / Mint', 'Near Mint', 'Excellent', 'Bon état', 'Abîmée', 'État non précisé']
  function detectCondition(text, vintedStatus) {
    const s = strip(vintedStatus)
    const t = strip(text)
    if (/abime|endommag|pli|plie|deterior|damaged|poor|played/.test(t)) return 'Abîmée'
    if (/\b(near\s*mint|nm|quasi\s*neu)/.test(t)) return 'Near Mint'
    if (/\b(mint|parfait etat|etat parfait|comme neu|neuve?|sortie? (du |de )?booster|direct booster)/.test(t)) return 'Neuve / Mint'
    if (/\b(excellent|ex\b|tres bon etat|tbe)/.test(t)) return 'Excellent'
    if (/\b(bon etat|be\b|good)/.test(t)) return 'Bon état'
    if (s) {
      if (/neuf avec etiquette|neuf sans etiquette/.test(s)) return 'Neuve / Mint'
      if (/tres bon/.test(s)) return 'Excellent'
      if (/bon etat/.test(s)) return 'Bon état'
      if (/satisfaisant/.test(s)) return 'Abîmée'
    }
    return 'État non précisé'
  }

  function detectLang(text) {
    const t = strip(text)
    if (/\b(jap|japon|japonaise|jp|jpn)\b/.test(t)) return 'JP'
    if (/\b(anglais|anglaise|english|eng|en)\b/.test(t)) return 'EN'
    if (/\b(fr|francais|francaise|vf)\b/.test(t)) return 'FR'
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
  function analyse(ads) {
    const groups = new Map()
    for (const ad of ads) {
      const k = groupOf(ad)
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k).push(ad)
    }
    const out = []
    for (const [key, list] of groups) {
      const prices = list.map((a) => a.price).filter((p) => p > 0)
      const med = median(prices)
      for (const a of list) a.vsMedian = med && list.length >= 3 ? a.price / med - 1 : null
      out.push({ key, ads: list, count: list.length, min: prices.length ? Math.min(...prices) : null, median: med })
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
      date: it.photo?.high_resolution?.timestamp ? it.photo.high_resolution.timestamp * 1000 : null,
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
      date: ad.first_publication_date ? Date.parse(ad.first_publication_date.replace(' ', 'T')) : null,
      status: attr('condition'),
      condition: detectCondition(text, attr('condition')),
      grade: detectGrade(text),
      lang: detectLang(text),
      lot: isLot(text),
      place: ad.location?.city || '',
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

  const api = { parseNumber, numberMatch, otherNumber, nameMatch, detectGrade, detectCondition, detectLang, isLot, groupOf, analyse, median, fromVinted, fromLbc, lbcAdsFromHtml, CONDITIONS }
  root.BDX = api
  if (typeof module !== 'undefined') module.exports = api
})(typeof globalThis !== 'undefined' ? globalThis : this)
