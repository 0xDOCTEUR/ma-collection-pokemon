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

function Slot({
  label,
  image,
  onChange,
}: {
  label: string
  image: string | null
  onChange: (dataUrl: string | null) => void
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
              onChange(dataUrl)
            }}
          />
        </label>
        {image && (
          <button type="button" className="btn ghost" onClick={() => onChange(null)}>
            Retirer
          </button>
        )}
      </div>
    </div>
  )
}

export function PhotoImport({ frontImage, backImage, onFront, onBack }: Props) {
  return (
    <section className="pregrade-panel">
      <header className="pregrade-panel-head">
        <h2>2. Photos recto et verso</h2>
        <p>Prends les cartes bien éclairées, à plat, sans reflet trop fort.</p>
      </header>
      <div className="pregrade-photo-grid">
        <Slot label="Recto" image={frontImage} onChange={onFront} />
        <Slot label="Verso" image={backImage} onChange={onBack} />
      </div>
    </section>
  )
}
