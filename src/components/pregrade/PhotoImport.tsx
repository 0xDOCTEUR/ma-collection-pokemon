import { useEffect, useRef, useState, type DragEvent } from 'react'
import { PhotoCropEditor } from './PhotoCropEditor'

interface Props {
  frontImage: string | null
  backImage: string | null
  onFront: (dataUrl: string | null) => void
  onBack: (dataUrl: string | null) => void
  /** Sans en-tête de panneau, zones compactes. */
  embedded?: boolean
  /** Photos déjà choisies (écran d'accueil du pré-grade) : recadrage lancé tout de suite. */
  initialFiles?: File[] | null
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
}

/** Images seulement, triées par nom (IMG_0001 avant IMG_0002) : la 1re = recto. */
function imageFiles(list: FileList | null | undefined): File[] {
  return Array.from(list ?? [])
    .filter((f) => f.type.startsWith('image/'))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
}

type CropJob = {
  side: 'front' | 'back'
  source: string
}

function Slot({
  label,
  image,
  onImported,
  onClear,
  onRecrop,
  onPair,
}: {
  label: string
  image: string | null
  onImported: (rawDataUrl: string) => void
  /** Deux photos déposées d'un coup : recto + verso. */
  onPair: (files: File[]) => void
  onClear: () => void
  onRecrop: () => void
}) {
  const [dragging, setDragging] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  async function takeFile(file: File | undefined | null) {
    if (!file || !file.type.startsWith('image/')) return
    const dataUrl = await readFile(file)
    onImported(dataUrl)
  }

  function onDrop(e: DragEvent) {
    e.preventDefault()
    setDragging(false)
    const files = imageFiles(e.dataTransfer.files)
    if (files.length >= 2) onPair(files)
    else void takeFile(files[0])
  }

  return (
    <div
      className={
        dragging ? 'pregrade-photo-slot is-compact is-drag' : 'pregrade-photo-slot is-compact'
      }
    >
      <div
        className="pregrade-photo-frame is-compact"
        onDragEnter={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
      >
        {image ? (
          <img src={image} alt={label} />
        ) : (
          <button
            type="button"
            className="pregrade-photo-drop"
            onClick={() => inputRef.current?.click()}
          >
            <strong>{label}</strong>
            <span>Glisser-déposer ou cliquer</span>
          </button>
        )}
      </div>
      <div className="pregrade-photo-actions">
        <strong>{label}</strong>
        <label className="btn ghost pregrade-file-btn">
          {image ? 'Remplacer' : 'Importer'}
          <input
            ref={inputRef}
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              await takeFile(file)
            }}
          />
        </label>
        {image ? (
          <>
            <button type="button" className="btn ghost" onClick={onRecrop}>
              Recadrer
            </button>
            <button type="button" className="btn ghost" onClick={onClear}>
              Retirer
            </button>
          </>
        ) : null}
      </div>
    </div>
  )
}

export function PhotoImport({ frontImage, backImage, onFront, onBack, embedded = false, initialFiles = null }: Props) {
  const [cropJob, setCropJob] = useState<CropJob | null>(null)
  const [rawFront, setRawFront] = useState<string | null>(null)
  const [rawBack, setRawBack] = useState<string | null>(null)
  /** Recadrages en attente (import recto + verso d'un coup). */
  const [queue, setQueue] = useState<CropJob[]>([])
  const pairInputRef = useRef<HTMLInputElement>(null)

  async function importPair(files: File[]) {
    const [front, back] = await Promise.all(files.slice(0, 2).map(readFile))
    if (!front || !back) return
    setRawFront(front)
    setRawBack(back)
    setCropJob({ side: 'front', source: front })
    setQueue([{ side: 'back', source: back }])
  }

  const initDone = useRef(false)
  useEffect(() => {
    if (initDone.current || !initialFiles?.length) return
    initDone.current = true
    const files = initialFiles
      .filter((f) => f.type.startsWith('image/'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (files.length >= 2) void importPair(files)
    else if (files[0]) void readFile(files[0]).then((raw) => startImport('front', raw))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialFiles])

  function nextJob() {
    const [next, ...rest] = queue
    setCropJob(next ?? null)
    setQueue(rest)
  }

  function swapFaces() {
    const f = frontImage
    const b = backImage
    const rf = rawFront
    setRawFront(rawBack)
    setRawBack(rf)
    onFront(b)
    onBack(f)
  }

  function startImport(side: 'front' | 'back', raw: string) {
    if (side === 'front') setRawFront(raw)
    else setRawBack(raw)
    setCropJob({ side, source: raw })
  }

  // Coller une image (Ctrl+V) : comme le glisser-déposer, ça n'ouvre pas la fenêtre de
  // fichiers du navigateur, donc le plein écran reste actif.
  const pasteRef = useRef<(files: File[]) => void>(() => {})
  pasteRef.current = (files) => {
    if (files.length >= 2) void importPair(files)
    else if (files[0]) {
      const side = !frontImage ? 'front' : !backImage ? 'back' : null
      if (side) void readFile(files[0]).then((raw) => startImport(side, raw))
    }
  }
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const files = Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'))
      if (!files.length) return
      const t = e.target as HTMLElement | null
      if (t && /^(INPUT|TEXTAREA)$/.test(t.tagName) && (t as HTMLInputElement).type !== 'file') return
      e.preventDefault()
      pasteRef.current(files)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [])

  function startRecrop(side: 'front' | 'back') {
    const raw = side === 'front' ? rawFront || frontImage : rawBack || backImage
    if (!raw) return
    setCropJob({ side, source: raw })
  }

  const grid = (
    <>
      <div className="pregrade-photo-pair">
        {frontImage && backImage ? null : (
          <>
        <label className="btn primary pregrade-file-btn">
            Importer recto + verso
            <input
              ref={pairInputRef}
              type="file"
              accept="image/*"
              multiple
              hidden
              onChange={(e) => {
                const files = imageFiles(e.target.files)
                e.target.value = ''
                if (files.length >= 2) void importPair(files)
                else if (files[0])
                  void readFile(files[0]).then((raw) =>
                    startImport(frontImage ? 'back' : 'front', raw),
                  )
              }}
            />
          </label>
          <span>
            Sélectionne les 2 photos d’un coup : la première (par nom) devient le recto. En plein
            écran, glisse-les dans les cases ou colle-les (Ctrl+V) : ça ne quitte pas le plein écran.
          </span>
          </>
        )}
        {frontImage && backImage ? (
          <button type="button" className="btn ghost" onClick={swapFaces}>
            Inverser recto / verso
          </button>
        ) : null}
      </div>
      <div className="pregrade-photo-grid is-compact">
        <Slot
          label="Recto"
          image={frontImage}
          onImported={(raw) => startImport('front', raw)}
          onClear={() => {
            setRawFront(null)
            onFront(null)
          }}
          onRecrop={() => startRecrop('front')}
          onPair={(files) => void importPair(files)}
        />
        <Slot
          label="Verso"
          image={backImage}
          onImported={(raw) => startImport('back', raw)}
          onClear={() => {
            setRawBack(null)
            onBack(null)
          }}
          onRecrop={() => startRecrop('back')}
          onPair={(files) => void importPair(files)}
        />
      </div>
    </>
  )

  const crop = cropJob ? (
    <PhotoCropEditor
      key={`${cropJob.side}-${cropJob.source.length}`}
      source={cropJob.source}
      title={cropJob.side === 'front' ? 'Cadrer le recto' : 'Cadrer le verso'}
      onCancel={nextJob}
      onConfirm={(cropped) => {
        if (cropJob.side === 'front') onFront(cropped)
        else onBack(cropped)
        nextJob()
      }}
    />
  ) : null

  if (embedded) {
    return (
      <div className="pregrade-photos-embedded">
        {grid}
        {crop}
      </div>
    )
  }

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>Photos recto et verso</h2>
          <p>Importe puis recadre chaque face.</p>
        </div>
      </header>
      {grid}
      {crop}
    </section>
  )
}
