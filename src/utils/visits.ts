import { supabase } from './cloudSync'

/**
 * Compteur de visites anonyme : une ligne par visite (une par session de navigation),
 * avec seulement le jour et « nouveau visiteur ou non ». Aucun identifiant, aucune
 * adresse, aucun cookie envoyé.
 */

const SESSION_KEY = 'bubbledex-visit-counted'
const SEEN_KEY = 'bubbledex-seen'
/** Appareils de l'administrateur : leurs visites ne sont pas comptées. */
export const ME_KEY = 'bubbledex-me'

/** Infos grossières, sans adresse IP ni identifiant : fuseau horaire, type d'appareil, provenance. */
function visitDetails() {
  const ua = navigator.userAgent || ''
  const bot = Boolean((navigator as Navigator & { webdriver?: boolean }).webdriver) || /bot|crawl|spider|slurp|headless|lighthouse|preview|facebookexternalhit|embedly|whatsapp|telegram|discord/i.test(ua)
  let source = 'direct'
  try {
    if (document.referrer) {
      const h = new URL(document.referrer).hostname.replace(/^www\./, '')
      if (h && h !== location.hostname) source = h
    }
  } catch {
    /* référent illisible */
  }
  return {
    tz: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    lang: (navigator.language || '').slice(0, 5) || null,
    device: /Mobi|Android|iPhone|iPad/i.test(ua) ? 'mobile' : 'ordinateur',
    source,
    bot,
  }
}

export function recordVisit() {
  try {
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) return
    if (sessionStorage.getItem(SESSION_KEY)) return
    if (localStorage.getItem(ME_KEY)) return
    sessionStorage.setItem(SESSION_KEY, '1')
    const isNew = !localStorage.getItem(SEEN_KEY)
    localStorage.setItem(SEEN_KEY, '1')
    const db = supabase()
    // Colonnes détaillées absentes (SQL pas encore lancé) : on retombe sur le comptage simple.
    void db
      .from('site_visits')
      .insert({ new_visitor: isNew, ...visitDetails() })
      .then(({ error }) => {
        if (error) void db.from('site_visits').insert({ new_visitor: isNew }).then(() => undefined)
      })
  } catch {
    /* stockage ou réseau indisponible : la visite n'est simplement pas comptée */
  }
}

export interface VisitDay {
  day: string
  visits: number
  newVisitors: number
}

/** Visites des derniers jours, par jour (administrateur seulement). */
export async function fetchVisits(days = 30): Promise<VisitDay[]> {
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10)
  const byDay = new Map<string, VisitDay>()
  for (let from = 0; from < 200000; from += 1000) {
    const { data, error } = await supabase()
      .from('site_visits')
      .select('day,new_visitor')
      .gte('day', since)
      .range(from, from + 999)
    if (error) throw new Error(`${error.code ?? ''} ${error.message}`.trim())
    for (const r of data as Array<{ day: string; new_visitor: boolean }>) {
      const d = byDay.get(r.day) ?? { day: r.day, visits: 0, newVisitors: 0 }
      d.visits += 1
      if (r.new_visitor) d.newVisitors += 1
      byDay.set(r.day, d)
    }
    if (!data || data.length < 1000) break
  }
  const out: VisitDay[] = []
  for (let i = days - 1; i >= 0; i--) {
    const day = new Date(Date.now() - i * 86400000).toISOString().slice(0, 10)
    out.push(byDay.get(day) ?? { day, visits: 0, newVisitors: 0 })
  }
  return out
}

export interface VisitBreakdown {
  total: number
  bots: number
  byRegion: Array<[string, number]>
  byDevice: Array<[string, number]>
  bySource: Array<[string, number]>
  byLang: Array<[string, number]>
  /** Faux si les colonnes détaillées n'existent pas encore. */
  available: boolean
}

const TZ_LABEL: Record<string, string> = {
  'Europe/Paris': 'France',
  'Europe/Brussels': 'Belgique',
  'Europe/Zurich': 'Suisse',
  'Europe/Luxembourg': 'Luxembourg',
  'America/Montreal': 'Québec',
  'America/Toronto': 'Canada (Est)',
  'America/New_York': 'États-Unis (Est)',
  'America/Chicago': 'États-Unis (Centre)',
  'America/Los_Angeles': 'États-Unis (Ouest)',
  'Europe/London': 'Royaume-Uni',
  'Europe/Madrid': 'Espagne',
  'Europe/Berlin': 'Allemagne',
  'Europe/Rome': 'Italie',
  'Asia/Tokyo': 'Japon',
  UTC: 'Inconnu (UTC, souvent un robot)',
}

/** Détail des visites (administrateur) : régions d'après le fuseau horaire, appareils, provenance. */
export async function fetchVisitBreakdown(days = 30): Promise<VisitBreakdown> {
  const since = new Date(Date.now() - (days - 1) * 86400000).toISOString().slice(0, 10)
  const { data, error } = await supabase()
    .from('site_visits')
    .select('tz,device,source,bot,lang')
    .gte('day', since)
    .limit(20000)
  if (error) return { total: 0, bots: 0, byRegion: [], byDevice: [], bySource: [], byLang: [], available: false }
  const rows = data as Array<{ tz: string | null; device: string | null; source: string | null; bot: boolean | null; lang: string | null }>
  const fixed = (pick: (r: (typeof rows)[number]) => string) => {
    const m = new Map<string, number>()
    for (const r of rows) {
      if (r.bot) continue
      const k = pick(r)
      m.set(k, (m.get(k) ?? 0) + 1)
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8)
  }
  return {
    total: rows.length,
    bots: rows.filter((r) => r.bot).length,
    byRegion: fixed((r) => (r.tz ? TZ_LABEL[r.tz] ?? r.tz : 'Avant le détail')),
    byDevice: fixed((r) => r.device ?? 'Avant le détail'),
    bySource: fixed((r) => r.source ?? 'Avant le détail'),
    byLang: fixed((r) => r.lang ?? 'Avant le détail'),
    available: true,
  }
}
