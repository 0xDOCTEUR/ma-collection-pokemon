import { supabase } from './cloudSync'

/**
 * Compteur de visites anonyme : une ligne par visite (une par session de navigation),
 * avec seulement le jour et « nouveau visiteur ou non ». Aucun identifiant, aucune
 * adresse, aucun cookie envoyé.
 */

const SESSION_KEY = 'bubbledex-visit-counted'
const SEEN_KEY = 'bubbledex-seen'

export function recordVisit() {
  try {
    if (/^(localhost|127\.|\[::1\])/.test(location.hostname)) return
    if (sessionStorage.getItem(SESSION_KEY)) return
    sessionStorage.setItem(SESSION_KEY, '1')
    const isNew = !localStorage.getItem(SEEN_KEY)
    localStorage.setItem(SEEN_KEY, '1')
    void supabase().from('site_visits').insert({ new_visitor: isNew }).then(() => undefined)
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
