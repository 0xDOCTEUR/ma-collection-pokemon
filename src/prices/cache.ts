/** Cache sur l'appareil pour les sources à interroger à distance. */
const PREFIX = 'bubbledex-price:'
const pending = new Map<string, Promise<unknown>>()

interface Stored<T> {
  at: number
  value: T
}

function read<T>(key: string): Stored<T> | null {
  try {
    return JSON.parse(localStorage.getItem(PREFIX + key) ?? 'null') as Stored<T> | null
  } catch {
    return null
  }
}

/**
 * La valeur en cache si elle a moins de `ttlMs`, sinon `load()`. Deux demandes simultanées ne
 * font qu'un appel ; si la source échoue, on rend l'ancienne valeur.
 */
export function cached<T>(key: string, ttlMs: number, load: () => Promise<T | null>): Promise<T | null> {
  const stored = read<T>(key)
  if (stored && Date.now() - stored.at < ttlMs) return Promise.resolve(stored.value)
  let request = pending.get(key) as Promise<T | null> | undefined
  if (!request) {
    request = load()
      .catch(() => null)
      .then((value) => {
        pending.delete(key)
        if (value == null) return stored?.value ?? null
        try {
          localStorage.setItem(PREFIX + key, JSON.stringify({ at: Date.now(), value }))
        } catch {
          /* stockage plein ou absent : on rend quand même la valeur */
        }
        return value
      })
    pending.set(key, request)
  }
  return request
}
