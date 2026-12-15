import { useRef, useState, type DragEvent } from 'react'
import { PhotoCropEditor } from './PhotoCropEditor'

interface Props {
  frontImage: string | null
  backImage: string | null
  onFront: (dataUrl: string | null) => void
  onBack: (dataUrl: string | null) => void
  /** Sans en-tête de panneau, zones compactes. */
  embedded?: boolean
}

function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(file)
  })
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
}: {
  label: string
  image: string | null
  onImported: (rawDataUrl: string) => void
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
    void takeFile(e.dataTransfer.files?.[0])
  }

  return (
    <div className={dragging ? 'pregrade-photo-slot is-compact is-drag' : 'pregrade-photo-slot is-compact'}>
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

export function PhotoImport({ frontImage, backImage, onFront, onBack, embedded = false }: Props) {
  const [cropJob, setCropJob] = useState<CropJob | null>(null)
  const [rawFront, setRawFront] = useState<string | null>(null)
  const [rawBack, setRawBack] = useState<string | null>(null)

  function startImport(side: 'front' | 'back', raw: string) {
    if (side === 'front') setRawFront(raw)
    else setRawBack(raw)
    setCropJob({ side, source: raw })
  }

  function startRecrop(side: 'front' | 'back') {
    const raw = side === 'front' ? rawFront || frontImage : rawBack || backImage
    if (!raw) return
    setCropJob({ side, source: raw })
  }

  const grid = (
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
      />
    </div>
  )

  const crop = cropJob ? (
    <PhotoCropEditor
      source={cropJob.source}
      title={cropJob.side === 'front' ? 'Cadrer le recto' : 'Cadrer le verso'}
      onCancel={() => setCropJob(null)}
      onConfirm={(cropped) => {
        if (cropJob.side === 'front') onFront(cropped)
        else onBack(cropped)
        setCropJob(null)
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
