import { useRef, useState } from 'react'
import { downloadBackup, importBackup } from '../utils/backup'

export function BackupPanel() {
  const inputRef = useRef<HTMLInputElement>(null)
  const [message, setMessage] = useState<string | null>(null)

  function onFile(file: File | undefined) {
    if (!file) return
    const reader = new FileReader()
    reader.onload = () => {
      const result = importBackup(String(reader.result ?? ''))
      if (!result.ok) {
        setMessage(result.error)
        return
      }
      setMessage('Sauvegarde restaurée. Rechargement…')
      window.setTimeout(() => window.location.reload(), 700)
    }
    reader.readAsText(file)
  }

  return (
    <section className="backup-panel backup-in-sync">
      <div className="backup-copy">
        <strong>Sauvegarde</strong>
        <span className="muted">Un fichier de secours de ta collection et de tes listes.</span>
      </div>
      <div className="backup-actions">
        <button type="button" className="btn ghost" onClick={downloadBackup}>
          Exporter
        </button>
        <button type="button" className="btn ghost" onClick={() => inputRef.current?.click()}>
          Restaurer
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/json,.json"
          hidden
          onChange={(e) => onFile(e.target.files?.[0])}
        />
      </div>
      {message && <p className="quick-msg">{message}</p>}
    </section>
  )
}
