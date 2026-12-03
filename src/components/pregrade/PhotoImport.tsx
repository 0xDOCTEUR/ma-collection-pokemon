import { useState } from 'react'
import { PhotoCropEditor } from './PhotoCropEditor'

interface Props {
  frontImage: string | null
  backImage: string | null
  onFront: (dataUrl: string | null) => void
  onBack: (dataUrl: string | null) => void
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
  return (
    <div className="pregrade-photo-slot">
      <div className="pregrade-photo-frame">
        {image ? (
          <img src={image} alt={label} />
        ) : (
          <span className="pregrade-photo-empty">Aucune photo</span>
        )}
      </div>
      <div className="pregrade-photo-actions">
        <strong>{label}</strong>
        <label className="btn ghost pregrade-file-btn">
          Importer
          <input
            type="file"
            accept="image/*"
            hidden
            onChange={async (e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const dataUrl = await readFile(file)
              onImported(dataUrl)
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

export function PhotoImport({ frontImage, backImage, onFront, onBack }: Props) {
  const [cropJob, setCropJob] = useState<CropJob | null>(null)
  /** Source brute avant recadrage (pour pouvoir re-recadrer). */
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

  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <div>
          <h2>2. Photos recto et verso</h2>
          <p>
            Importe puis recadre chaque face dans le cadre (comme une vraie carte). Tu pourras
            recommencer avec « Recadrer ».
          </p>
        </div>
      </header>
      <div className="pregrade-photo-grid">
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

      {cropJob ? (
        <PhotoCropEditor
          source={cropJob.source}
          title={cropJob.side === 'front' ? 'Cadrer le recto' : 'Cadrer le verso'}
          onCancel={() => {
            // Si c’était un nouvel import sans image validée, on n’écrit rien.
            setCropJob(null)
          }}
          onConfirm={(cropped) => {
            if (cropJob.side === 'front') onFront(cropped)
            else onBack(cropped)
            setCropJob(null)
          }}
        />
      ) : null}
    </section>
  )
}
