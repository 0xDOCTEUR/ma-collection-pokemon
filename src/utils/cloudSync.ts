import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js'
import { cardCount, storedCount } from '../types'
import { INVENTORY_KEY, mergeInventory } from './inventory'

/**
 * Synchronisation de la collection entre appareils (PC ↔ téléphone) via Supabase.
 * Connexion par lien envoyé par e-mail. Une ligne par utilisateur dans `pokedoc_state`,
 * protégée par RLS : chacun ne lit et n'écrit que la sienne.
 */

const SUPABASE_URL = 'https://btyxhhsopgrsocbudvpf.supabase.co'
// Clé publique (publishable) : faite pour être dans le site, la sécurité vient du RLS.
const SUPABASE_KEY = 'sb_publishable_aDSCSZGfYC_H1y4wwrlZvw_oCxrumoV'
const TABLE = 'pokedoc_state'

/** Ce qui est synchronisé : collection, listes, historique de valeur du classeur. */
const LISTING_KEY = 'bubbledex-listing-prices'
const KEYS = [
  'pokemon-collection-v2',
  'pokemon-custom-lists-v1',
  'pokedoc-collection-value-v1',
  'pokedoc-graded-v1',
  INVENTORY_KEY,
  // Prix des annonces récupérés par l'extension (ordinateur) : visibles aussi sur téléphone.
  LISTING_KEY,
  // Liens personnels de l'onglet « Liens ».
  'bubbledex-links-v1',
  'bubbledex-links-picked-v2',
]
const META_KEY = 'pokedoc-sync-meta'

type Payload = Record<string, unknown>
type Meta = { lastSyncedAt: string | null; lastPushedHash: string | null }

let client: SupabaseClient | null = null
export function supabase(): SupabaseClient {
  if (!client) {
    client = createClient(SUPABASE_URL, SUPABASE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    })
  }
  return client
}

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) : null
  } catch {
    return null
  }
}

function readLocal(): Payload {
  const out: Payload = {}
  for (const key of KEYS) {
    const value = readJson(key)
    if (value != null) out[key] = value
  }
  return out
}

function writeLocal(payload: Payload) {
  for (const key of KEYS) {
    if (payload[key] == null) continue
    localStorage.setItem(key, JSON.stringify(payload[key]))
  }
}

function hash(payload: Payload): string {
  return JSON.stringify(KEYS.map((k) => payload[k] ?? null))
}

function readMeta(): Meta {
  const m = readJson(META_KEY) as Meta | null
  return m ?? { lastSyncedAt: null, lastPushedHash: null }
}

function writeMeta(meta: Meta) {
  localStorage.setItem(META_KEY, JSON.stringify(meta))
}

// ---------- Fusion (aucune carte perdue quand les deux appareils ont changé) ----------

type Collections = Record<string, Record<string, unknown>>
type List = { id: string; name: string; selected: string[]; createdAt: number }
type ValueDay = { date: string }

function mergeCollections(a: unknown, b: unknown): Collections {
  const out: Collections = {}
  for (const src of [a, b] as Array<Collections | null>) {
    for (const [setId, map] of Object.entries(src ?? {})) {
      const next = { ...(out[setId] ?? {}) }
      for (const [key, raw] of Object.entries(map ?? {})) {
        const stored = storedCount(Math.max(cardCount(next[key]), cardCount(raw)))
        if (stored == null) delete next[key]
        else next[key] = stored
      }
      out[setId] = next
    }
  }
  return out
}

function mergeLists(a: unknown, b: unknown): List[] {
  const byId = new Map<string, List>()
  for (const src of [a, b] as Array<List[] | null>) {
    for (const list of src ?? []) {
      const prev = byId.get(list.id)
      byId.set(
        list.id,
        prev ? { ...list, selected: [...new Set([...prev.selected, ...list.selected])] } : list,
      )
    }
  }
  return [...byId.values()].sort((x, y) => x.createdAt - y.createdAt)
}

function mergeValueHistory(a: unknown, b: unknown): ValueDay[] {
  const byDate = new Map<string, ValueDay>()
  for (const src of [a, b] as Array<ValueDay[] | null>) {
    if (!Array.isArray(src)) continue
    for (const day of src) if (day?.date) byDate.set(day.date, day)
  }
  return [...byDate.values()].sort((x, y) => x.date.localeCompare(y.date))
}

/** Prix d'annonces : pour chaque carte, la recherche la plus récente ; 400 cartes au plus. */
function mergeListingPrices(a: unknown, b: unknown): Record<string, { at?: number }> {
  const out: Record<string, { at?: number }> = {}
  for (const src of [a, b] as Array<Record<string, { at?: number }> | null>) {
    for (const [key, r] of Object.entries(src ?? {})) {
      if (!r) continue
      if (!out[key] || (r.at ?? 0) > (out[key].at ?? 0)) out[key] = r
    }
  }
  const keys = Object.keys(out).sort((x, y) => (out[y].at ?? 0) - (out[x].at ?? 0))
  for (const k of keys.slice(400)) delete out[k]
  return out
}

function merge(local: Payload, remote: Payload): Payload {
  const [c, l, v, g, inv, lp] = KEYS
  return {
    [c]: mergeCollections(remote[c], local[c]),
    [l]: mergeLists(remote[l], local[l]),
    [v]: mergeValueHistory(remote[v], local[v]),
    [g]: { ...((remote[g] as object) ?? {}), ...((local[g] as object) ?? {}) },
    [inv]: mergeInventory(remote[inv], local[inv]),
    [lp]: mergeListingPrices(remote[lp], local[lp]),
  }
}

// ---------- Échanges avec Supabase ----------

async function fetchRemote(userId: string): Promise<{ data: Payload; updatedAt: string } | null> {
  const { data, error } = await supabase()
    .from(TABLE)
    .select('data, updated_at')
    .eq('user_id', userId)
    .maybeSingle()
  if (error) throw error
  return data ? { data: (data.data ?? {}) as Payload, updatedAt: data.updated_at as string } : null
}

async function pushRemote(userId: string, payload: Payload): Promise<string> {
  const updatedAt = new Date().toISOString()
  const { error } = await supabase()
    .from(TABLE)
    .upsert({ user_id: userId, data: payload, updated_at: updatedAt })
  if (error) throw error
  return updatedAt
}

export type SyncStatus =
  | { state: 'off' }
  | { state: 'syncing' }
  | { state: 'ok'; at: string }
  | { state: 'error'; message: string }

/**
 * Synchronise une fois. Renvoie true si les données locales ont été remplacées
 * (il faut alors recharger la page pour que l'appli les relise).
 */
export async function syncOnce(session: Session): Promise<{ changedLocal: boolean; at: string }> {
  const userId = session.user.id
  const meta = readMeta()
  const local = readLocal()
  const localHash = hash(local)
  const localChanged = meta.lastPushedHash !== localHash
  const remote = await fetchRemote(userId)

  if (!remote) {
    const at = await pushRemote(userId, local)
    writeMeta({ lastSyncedAt: at, lastPushedHash: localHash })
    return { changedLocal: false, at }
  }

  const remoteNewer = !meta.lastSyncedAt || remote.updatedAt > meta.lastSyncedAt
  if (!remoteNewer) {
    if (!localChanged) return { changedLocal: false, at: meta.lastSyncedAt ?? remote.updatedAt }
    const at = await pushRemote(userId, local)
    writeMeta({ lastSyncedAt: at, lastPushedHash: localHash })
    return { changedLocal: false, at }
  }

  // L'autre appareil a modifié : on prend sa version, fusionnée si on a aussi changé ici
  // (ou si c'est la première synchro de cet appareil).
  const next = localChanged || !meta.lastSyncedAt ? merge(local, remote.data) : remote.data
  const nextHash = hash(next)
  writeLocal(next)
  let at = remote.updatedAt
  if (nextHash !== hash(remote.data)) at = await pushRemote(userId, next)
  writeMeta({ lastSyncedAt: at, lastPushedHash: nextHash })
  // Seuls les prix d'annonces ont changé : pas besoin de recharger la page, les fiches se
  // mettent à jour toutes seules.
  const core = (p: Payload) => JSON.stringify(KEYS.filter((k) => k !== LISTING_KEY).map((k) => p[k] ?? null))
  if (JSON.stringify(next[LISTING_KEY] ?? null) !== JSON.stringify(local[LISTING_KEY] ?? null))
    window.dispatchEvent(new CustomEvent('bubbledex-listing-update', { detail: '*' }))
  return { changedLocal: core(next) !== core(local), at }
}

export async function sendLoginLink(email: string): Promise<void> {
  const redirect = `${window.location.origin}${window.location.pathname}`
  const { error } = await supabase().auth.signInWithOtp({
    email,
    options: { emailRedirectTo: redirect },
  })
  if (error) throw error
}

export async function signInWithGoogle(): Promise<void> {
  const redirect = `${window.location.origin}${window.location.pathname}`
  const { error } = await supabase().auth.signInWithOAuth({
    provider: 'google',
    options: { redirectTo: redirect },
  })
  if (error) throw error
}

export async function signOut(): Promise<void> {
  await supabase().auth.signOut()
  localStorage.removeItem(META_KEY)
}
