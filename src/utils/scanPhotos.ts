/**
 * Photos des cartes gardées dans « Cartes scannées » (pour les envoyer ensuite au Pré-grade).
 * Rangées dans IndexedDB : trop lourdes pour le localStorage, et elles restent sur l'appareil.
 */
const DB_NAME = 'bubbledex-scan'
const STORE = 'photos'

export interface ScanPhoto {
  front: string
  back?: string | null
  /** Surface mesurée avec / sans flash (positions en fraction de la photo). */
  surface?: {
    front?: { grade: number; share: number; spots?: { x: number; y: number }[]; creases?: { x: number; y: number }[] }
    back?: { grade: number; share: number; spots?: { x: number; y: number }[]; creases?: { x: number; y: number }[] }
    corners?: Record<string, { grade: number; share: number }>
  } | null
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 1)
    request.onupgradeneeded = () => request.result.createObjectStore(STORE)
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const request = run(db.transaction(STORE, mode).objectStore(STORE))
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
  } finally {
    db.close()
  }
}

/** Réduit la photo (1600 px max) pour garder une bonne qualité sans remplir l'appareil. */
export async function shrinkPhoto(dataUrl: string, max = 1600): Promise<string> {
  const img = new Image()
  img.src = dataUrl
  await img.decode()
  const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight))
  if (scale >= 1) return dataUrl
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvas.toDataURL('image/jpeg', 0.9)
}

export async function saveScanPhoto(key: string, photo: ScanPhoto): Promise<void> {
  try {
    await withStore('readwrite', (store) => store.put(photo, key))
  } catch {
    /* IndexedDB indisponible (navigation privée) : la carte reste, sans photo */
  }
}

export async function loadScanPhoto(key: string): Promise<ScanPhoto | null> {
  try {
    return ((await withStore('readonly', (store) => store.get(key))) as ScanPhoto | undefined) ?? null
  } catch {
    return null
  }
}

export async function deleteScanPhotos(keys: string[]): Promise<void> {
  for (const key of keys) {
    try {
      await withStore('readwrite', (store) => store.delete(key))
    } catch {
      /* rien à effacer */
    }
  }
}
