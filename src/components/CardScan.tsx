import { useEffect, useId, useRef, useState } from 'react'
import { LOOSE_CONDITIONS } from '../utils/advicePrice'
import {
  conditionLabel,
  rankTargetsVisually,
  scanCardPhoto,
  type LooseConditionId,
  type ScanMatch,
  type VisualSignature,
} from '../utils/cardScan'
import { matchesSearchText } from '../utils/frenchNames'
import { frenchCardName } from '../utils/generations'
import type { ScanTarget } from '../utils/scanTargets'
import { ZoomViewer } from './ZoomViewer'
import { PhotoCropEditor } from './pregrade/PhotoCropEditor'

/** Version grande de la vignette TCGdex (low → high) pour le zoom. */
function largeImage(url: string): string {
  return url.replace(/\/low\.(webp|png|jpg)$/, '/high.$1')
}

interface Props {
  targets: ScanTarget[]
  /** Mode page (onglet) : pas de bouton Fermer obligatoire. */
  embedded?: boolean
  onClose?: () => void
  /** Masque le choix d’état (ex. remplissage d’identité Pré-grade). */
  hideCondition?: boolean
  /** Libellé du bouton de confirmation. */
  confirmLabel?: string
  /** Choisir une carte dans la liste la valide aussitôt (ex. remplissage Pré-grade). */
  confirmOnPick?: boolean
  /** Second bouton d'action (ex. « Pré-grader cette carte » depuis le Scanner). */
  secondaryAction?: {
    label: string
    onClick: (target: ScanTarget, meta: { previewUrl: string | null; backUrl?: string | null }) => void
  }
  onConfirm: (
    target: ScanTarget,
    conditionId: LooseConditionId,
    meta?: { previewUrl: string | null; backUrl?: string | null },
  ) => void
}

type Step = 'capture' | 'reading' | 'result' | 'error'

export function CardScan({
  targets,
  embedded = false,
  onClose,
  hideCondition = false,
  confirmLabel,
  confirmOnPick = false,
  secondaryAction,
  onConfirm,
}: Props) {
  const titleId = useId()
  const videoRef = useRef<HTMLVideoElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const signatureRef = useRef<VisualSignature | null>(null)
  const [step, setStep] = useState<Step>('capture')
  const [zoom, setZoom] = useState<{
    src: string
    fallback?: string
    title: string
  } | null>(null)
  const [readingStatus, setReadingStatus] = useState('Lecture du nom et du numéro…')
  const [message, setMessage] = useState<string | null>(null)
  const [manualBusy, setManualBusy] = useState(false)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  /** Verso choisi en même temps que le recto (sert au pré-grade). */
  const [backUrl, setBackUrl] = useState<string | null>(null)
  const [matches, setMatches] = useState<ScanMatch[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [conditionId, setConditionId] = useState<LooseConditionId>('nm')
  const [conditionReason, setConditionReason] = useState('')
  const [cameraReady, setCameraReady] = useState(false)
  const [manualNumber, setManualNumber] = useState('')
  const [manualName, setManualName] = useState('')
  /** Photo importée en attente de recadrage (cadre placé automatiquement, ajustable). */
  const [cropSrc, setCropSrc] = useState<string | null>(null)

  useEffect(() => {
    if (!onClose) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let cancelled = false
    ;(async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setMessage('Cet appareil n’a pas de caméra utilisable. Choisis une photo à la place.')
          return
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: 'environment' },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
        })
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop())
          return
        }
        streamRef.current = stream
        if (videoRef.current) {
          videoRef.current.srcObject = stream
          await videoRef.current.play()
          setCameraReady(true)
        }
      } catch {
        if (!cancelled) {
          setMessage('Caméra refusée ou indisponible. Choisis une photo à la place.')
        }
      }
    })()
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach((track) => track.stop())
      streamRef.current = null
    }
  }, [])

  async function analyze(blob: Blob) {
    setStep('reading')
    setReadingStatus('Recadrage de la carte…')
    setMessage(null)
    setManualNumber('')
    setManualName('')
    signatureRef.current = null
    try {
      const result = await scanCardPhoto(blob, targets, setReadingStatus)
      signatureRef.current = result.visualSignature
      setPreviewUrl(result.previewUrl)
      setMatches(result.matches)
      setSelectedId(result.matches[0]?.target.id ?? null)
      setConditionId(result.condition.id)
      setConditionReason(result.condition.reason)
      if (result.numbers[0]) setManualNumber(result.numbers[0])
      if (result.names[0]) setManualName(result.names[0])
      if (result.matches.length === 0) {
        const lu = [
          result.names[0] ? `nom « ${result.names[0]} »` : '',
          result.numbers[0] ? `n° ${result.numbers[0]}` : '',
        ]
          .filter(Boolean)
          .join(', ')
        setMessage(
          lu
            ? `Pas de carte assez sûre (lu : ${lu}). Tape juste le nom du Pokémon ci-dessous : la photo aidera à retrouver la bonne carte.`
            : 'Le texte de cette photo est trop flou ou trop brillant. Tape juste le nom du Pokémon ci-dessous (ex. Maganon ou Mewtwo) : on compare ensuite visuellement avec ta photo.',
        )
      }
      setStep('result')
    } catch (error) {
      setStep('error')
      setMessage(error instanceof Error ? error.message : 'Le scan a échoué.')
    }
  }

  async function captureFrame() {
    const video = videoRef.current
    if (!video || !cameraReady) return
    const sourceW = video.videoWidth || 960
    const sourceH = video.videoHeight || 1280
    // Même proportion que le cadre jaune à l’écran (inset 8% / 12 %).
    const sx = sourceW * 0.12
    const sy = sourceH * 0.08
    const sw = sourceW * 0.76
    const sh = sourceH * 0.84
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(sw)
    canvas.height = Math.round(sh)
    const context = canvas.getContext('2d')
    if (!context) return
    context.drawImage(video, sx, sy, sw, sh, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/jpeg', 0.92),
    )
    if (blob) await analyze(blob)
  }

  function onFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
      .filter((f) => f.type.startsWith('image/'))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    if (!files[0]) return
    setBackUrl(null)
    // Deux photos : la 1re (par nom) = recto, analysée ; la 2e = verso, gardée.
    if (files[1]) {
      const reader = new FileReader()
      reader.onload = () => setBackUrl(String(reader.result))
      reader.readAsDataURL(files[1])
    }
    // Recadrage d'abord : la carte est repérée et cadrée automatiquement, on ajuste si besoin,
    // puis le scan lit une carte bien droite et sans décor.
    const reader = new FileReader()
    reader.onload = () => setCropSrc(String(reader.result))
    reader.onerror = () => void analyze(files[0])
    reader.readAsDataURL(files[0])
  }

  async function analyzeCropped(dataUrl: string) {
    setCropSrc(null)
    const blob = await (await fetch(dataUrl)).blob()
    await analyze(blob)
  }

  async function applyManual() {
    // « 212/172 » ou « 212 » : on garde le numéro, le total sert à départager.
    const [rawNumber = '', rawTotal = ''] = manualNumber
      .trim()
      .split('/')
      .map((p) => p.trim())
    const number = /^\d+$/.test(rawNumber)
      ? String(Number.parseInt(rawNumber, 10))
      : rawNumber.toUpperCase()
    const total = /^\d+$/.test(rawTotal) ? String(Number.parseInt(rawTotal, 10)) : ''
    const nameNeedle = manualName.trim().toLowerCase()
    let list = targets
    if (number) list = list.filter((target) => target.number === number)
    if (nameNeedle) {
      list = list.filter((target) =>
        matchesSearchText(
          `${frenchCardName(target.name)} ${target.name} ${target.setLabel}`,
          manualName,
        ),
      )
    }
    if (total) {
      // Le total imprimé passe devant, sans exclure les autres (totaux parfois approximatifs).
      list = [...list].sort(
        (a, b) =>
          Number(String(b.printedTotal) === total) - Number(String(a.printedTotal) === total),
      )
    }
    if (list.length === 0) {
      setMessage('Aucune carte trouvée avec ce numéro / ce nom.')
      return
    }
    setMessage(null)
    if (signatureRef.current && list.length > 1) {
      setManualBusy(true)
      try {
        const ranked = await rankTargetsVisually(list, signatureRef.current)
        const next = ranked.slice(0, 12)
        setMatches(next)
        setSelectedId(next[0]?.target.id ?? null)
      } finally {
        setManualBusy(false)
      }
    } else {
      const next = list.slice(0, 12).map((target) => ({
        target,
        number: target.number,
        score: 100,
        why: 'Recherche à la main',
      }))
      setMatches(next)
      setSelectedId(next[0]?.target.id ?? null)
    }
    setStep('result')
  }

  const selected = matches.find((match) => match.target.id === selectedId)?.target ?? null

  const body = (
    <>
      <header className="card-sheet-head">
        <div>
          <p className="card-sheet-num">Scan</p>
          <h2 id={titleId}>Reconnaître une carte</h2>
          <p className="muted">
            Toutes les séries du catalogue. Cadre la carte (nom en haut, numéro en bas à gauche ou à
            droite) : l’appli lit le texte puis compare visuellement la carte. La photo reste sur
            ton appareil.
          </p>
        </div>
        {onClose && (
          <button type="button" className="btn ghost" onClick={onClose}>
            Fermer
          </button>
        )}
      </header>

      {zoom ? (
        <ZoomViewer
          src={zoom.src}
          fallbackSrc={zoom.fallback}
          title={zoom.title}
          onClose={() => setZoom(null)}
        />
      ) : null}
      <div className="scan-body">
        {step === 'capture' && (
          <>
            <div className="scan-camera">
              <video ref={videoRef} playsInline muted autoPlay />
              <div className="scan-frame" aria-hidden="true" />
            </div>
            <div className="scan-actions">
              <button
                type="button"
                className="btn primary"
                disabled={!cameraReady}
                onClick={() => void captureFrame()}
              >
                Prendre la photo
              </button>
              <button type="button" className="btn ghost" onClick={() => fileRef.current?.click()}>
                Choisir recto (+ verso)
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                multiple
                hidden
                onChange={(event) => {
                  const files = event.target.files
                  onFiles(files)
                  event.target.value = ''
                }}
              />
            </div>
            {message && <p className="state-msg">{message}</p>}
          </>
        )}

        {step === 'reading' && <p className="state-msg">{readingStatus}</p>}

        {(step === 'result' || step === 'error') && (
          <>
            {previewUrl && (
              <button
                type="button"
                className="scan-preview-btn"
                onClick={() => setZoom({ src: previewUrl, title: 'Ta photo' })}
                aria-label="Agrandir ta photo pour lire le numéro"
              >
                <img className="scan-preview" src={previewUrl} alt="Photo scannée" />
                <span className="scan-zoom-tag">🔍 Agrandir</span>
              </button>
            )}
            {backUrl && (
              <button
                type="button"
                className="scan-back-thumb"
                onClick={() => setZoom({ src: backUrl, title: 'Verso' })}
                aria-label="Agrandir le verso"
              >
                <img src={backUrl} alt="Verso" />
                <span>Verso joint</span>
              </button>
            )}
            {message && <p className="state-msg">{message}</p>}

            {matches.length > 0 ? (
              <div className="scan-matches">
                <p className="stat-label">Carte reconnue</p>
                {matches.slice(0, 8).map((match) => (
                  <label key={match.target.id} className="scan-match">
                    <input
                      type="radio"
                      name="scan-card"
                      checked={selectedId === match.target.id}
                      onChange={() => {
                        setSelectedId(match.target.id)
                        if (confirmOnPick) onConfirm(match.target, conditionId, { previewUrl, backUrl })
                      }}
                    />
                    {match.target.imageSmall ? (
                      <img
                        src={match.target.imageSmall}
                        alt=""
                        width={48}
                        height={68}
                        onError={(e) => {
                          const img = e.currentTarget
                          if (match.target.imageFallback && img.dataset.fallbackTried !== '1') {
                            img.dataset.fallbackTried = '1'
                            img.src = match.target.imageFallback
                          }
                        }}
                      />
                    ) : (
                      <span className="scan-match-fallback" aria-hidden="true" />
                    )}
                    {match.target.imageSmall ? (
                      <button
                        type="button"
                        className="btn ghost scan-match-zoom"
                        aria-label={`Agrandir ${frenchCardName(match.target.name)}`}
                        onClick={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          setZoom({
                            src: largeImage(match.target.imageSmall),
                            fallback: match.target.imageFallback || match.target.imageSmall,
                            title: `#${match.target.number} · ${frenchCardName(match.target.name)} · ${match.target.setLabel}`,
                          })
                        }}
                      >
                        🔍
                      </button>
                    ) : null}
                    <span>
                      <strong>
                        #{match.target.number} · {frenchCardName(match.target.name)}
                      </strong>
                      <small>
                        {match.target.setLabel} · {match.why}
                      </small>
                    </span>
                  </label>
                ))}
              </div>
            ) : !message ? (
              <p className="state-msg">
                Aucune carte assez sûre. Tape le nom du Pokémon ci-dessous ou reprends une photo.
              </p>
            ) : null}

            <p className="stat-label scan-manual-t">
              Pas la bonne carte ? Cherche-la à la main (numéro, nom, ou les deux)
            </p>
            <div className="scan-manual">
              <label>
                Numéro
                <input
                  value={manualNumber}
                  onChange={(event) => setManualNumber(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void applyManual()
                  }}
                  placeholder="212/172"
                />
              </label>
              <label>
                Nom
                <input
                  value={manualName}
                  onChange={(event) => setManualName(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') void applyManual()
                  }}
                  placeholder="Dracaufeu VSTAR"
                />
              </label>
              <button
                type="button"
                className="btn ghost"
                disabled={manualBusy}
                onClick={() => void applyManual()}
              >
                {manualBusy ? 'Comparaison…' : 'Chercher'}
              </button>
            </div>

            {!hideCondition && (
              <div className="scan-condition">
                <p className="stat-label">État estimé — à confirmer</p>
                {conditionReason && <p className="muted">{conditionReason}</p>}
                <div className="scan-condition-list">
                  {LOOSE_CONDITIONS.map((condition) => (
                    <button
                      key={condition.id}
                      type="button"
                      className={conditionId === condition.id ? 'chip active-owned' : 'chip'}
                      onClick={() => setConditionId(condition.id)}
                    >
                      {condition.label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="scan-actions">
              <button
                type="button"
                className="btn primary"
                disabled={!selected}
                onClick={() =>
                  selected && onConfirm(selected, conditionId, { previewUrl, backUrl })
                }
              >
                {confirmLabel ?? `Voir le prix pour ${conditionLabel(conditionId)}`}
              </button>
              {secondaryAction ? (
                <button
                  type="button"
                  className="btn"
                  disabled={!selected}
                  onClick={() => selected && secondaryAction.onClick(selected, { previewUrl, backUrl })}
                >
                  {secondaryAction.label}
                </button>
              ) : null}
              <button
                type="button"
                className="btn ghost"
                onClick={() => {
                  setStep('capture')
                  setMatches([])
                  setSelectedId(null)
                  setPreviewUrl(null)
                  setBackUrl(null)
                  setMessage(null)
                }}
              >
                Reprendre une photo
              </button>
            </div>
          </>
        )}
      </div>
    </>
  )

  const cropper = cropSrc ? (
    // Les clics dans le recadrage ne doivent pas fermer la fenêtre du scan derrière.
    <div onClick={(e) => e.stopPropagation()} role="presentation">
    <PhotoCropEditor
      source={cropSrc}
      title="Cadre la carte pour le scan"
      onConfirm={(cropped) => void analyzeCropped(cropped)}
      onCancel={() => setCropSrc(null)}
    />
    </div>
  ) : null

  if (embedded) {
    return (
      <section className="scan-page" aria-labelledby={titleId}>
        <div className="panel scan-sheet is-embedded">{body}</div>
        {cropper}
      </section>
    )
  }

  return (
    <div className="card-sheet-backdrop" onClick={onClose} role="presentation">
      <aside
        className="card-sheet scan-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onClick={(event) => event.stopPropagation()}
      >
        {body}
      </aside>
      {cropper}
    </div>
  )
}
