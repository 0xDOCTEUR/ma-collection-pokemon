import { toPng } from 'html-to-image'
import { jsPDF } from 'jspdf'

function safeName(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 40)
}

async function waitForImages(root: HTMLElement): Promise<void> {
  const images = Array.from(root.querySelectorAll('img'))
  await Promise.all(
    images.map(
      (img) =>
        new Promise<void>((resolve) => {
          if (img.complete && img.naturalWidth > 0) {
            resolve()
            return
          }
          const done = () => resolve()
          img.addEventListener('load', done, { once: true })
          img.addEventListener('error', done, { once: true })
        }),
    ),
  )
}

async function renderReportPng(node: HTMLElement): Promise<string> {
  if (document.fonts?.ready) {
    await document.fonts.ready
  }
  await waitForImages(node)
  // Laisse un frame pour peindre le layout A4.
  await new Promise((r) => requestAnimationFrame(() => r(undefined)))
  return toPng(node, {
    pixelRatio: 2,
    cacheBust: true,
    backgroundColor: '#0c1118',
  })
}

function downloadDataUrl(dataUrl: string, filename: string) {
  const a = document.createElement('a')
  a.href = dataUrl
  a.download = filename
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
}

export async function downloadPreGradePng(input: {
  node: HTMLElement
  name: string
  number: string
}): Promise<void> {
  const png = await renderReportPng(input.node)
  const file = `pregrade-${safeName(input.name) || 'carte'}-${safeName(input.number) || 'x'}.png`
  downloadDataUrl(png, file)
}

export async function downloadPreGradePdf(input: {
  node: HTMLElement
  name: string
  number: string
}): Promise<void> {
  // Une page PDF par page du rapport (originaux, puis détails et gros plans).
  const pages = Array.from(input.node.querySelectorAll<HTMLElement>('.pgr-page'))
  const list = pages.length ? pages : [input.node]
  const pageW = 210
  let doc: jsPDF | null = null
  for (const page of list) {
    const png = await renderReportPng(page)
    // Page plus longue qu'un A4 (beaucoup de défauts) : à la hauteur du contenu, rien de coupé.
    const ratio = page.scrollHeight / Math.max(1, page.scrollWidth)
    const pageH = Math.max(297, pageW * ratio)
    if (!doc) doc = new jsPDF({ unit: 'mm', format: [pageW, pageH], orientation: 'portrait' })
    else doc.addPage([pageW, pageH], 'portrait')
    doc.addImage(png, 'PNG', 0, 0, pageW, pageW * ratio)
  }
  const file = `pregrade-${safeName(input.name) || 'carte'}-${safeName(input.number) || 'x'}.pdf`
  doc?.save(file)
}
