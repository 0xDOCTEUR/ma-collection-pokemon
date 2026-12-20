const started = new Set<string>()

function loadOne(url: string): Promise<void> {
  return new Promise((resolve) => {
    const img = new Image()
    img.decoding = 'async'
    const done = () => resolve()
    img.onload = done
    img.onerror = done
    img.src = url
    if (img.complete) done()
  })
}

/** Lance le chargement des images, sans attendre la fin. */
export function preloadImages(urls: Array<string | undefined | null>): void {
  for (const url of urls) {
    if (!url || started.has(url)) continue
    started.add(url)
    const img = new Image()
    img.decoding = 'async'
    img.src = url
  }
}

/** Attend ces images, ou le délai, pour afficher la grille d’un seul coup. */
export function waitForImages(urls: Array<string | undefined | null>, timeoutMs: number): Promise<void> {
  const unique = [...new Set(urls.filter((url): url is string => Boolean(url)))]
  if (unique.length === 0) return Promise.resolve()
  return new Promise((resolve) => {
    let finished = false
    const finish = () => {
      if (finished) return
      finished = true
      resolve()
    }
    const timer = window.setTimeout(finish, timeoutMs)
    void Promise.all(unique.map(loadOne)).then(() => {
      window.clearTimeout(timer)
      finish()
    })
  })
}
