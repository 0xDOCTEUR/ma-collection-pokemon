import { useMemo, useRef, useState } from 'react'
import { usePreGradeDraft } from '../hooks/usePreGradeDraft'
import { frenchCardName } from '../utils/generations'
import { measureCentering } from '../utils/pregrade/centering'
import { downloadPreGradePdf, downloadPreGradePng } from '../utils/pregrade/reportPdf'
import {
  criteriaFromZones,
  finalGrade,
  formatGrade,
  potentialGrade,
} from '../utils/pregrade/scoring'
import type { CardIdentity, PreGradeLanguage } from '../utils/pregrade/types'
import type { PsaHuntData } from '../utils/psaHunt'
import type { ScanTarget } from '../utils/scanTargets'
import type { ZoneScoreMap } from '../utils/pregrade/zones'
import { CardScan } from './CardScan'
import { CardIdentityForm } from './pregrade/CardIdentityForm'
import { CenteringWorkbench } from './pregrade/CenteringWorkbench'
import { InspectionStudio } from './pregrade/InspectionStudio'
import { PhotoImport } from './pregrade/PhotoImport'
import { PreGradeReport } from './pregrade/PreGradeReport'

interface Props {
  hunt: PsaHuntData | null
  scanTargets: ScanTarget[]
  scanReady: boolean
}

function languageFromScan(value: string): PreGradeLanguage {
  if (
    value === 'fr' ||
    value === 'en' ||
    value === 'ja' ||
    value === 'de' ||
    value === 'es' ||
    value === 'it'
  ) {
    return value
  }
  return 'other'
}

function identityFromScan(target: ScanTarget, previous: CardIdentity): CardIdentity {
  const printed =
    target.printedTotal > 0 ? `${target.number}/${target.printedTotal}` : target.number
  return {
    ...previous,
    name: frenchCardName(target.name),
    number: printed,
    setName: target.setLabel,
    rarity: target.rarity || previous.rarity,
    language: languageFromScan(target.language),
    catalogId: `${target.setId}:${target.number}`,
  }
}

export function PreGradePage({ hunt, scanTargets, scanReady }: Props) {
  const { draft, patch, setIdentity, reset } = usePreGradeDraft()
  const [exporting, setExporting] = useState<'png' | 'pdf' | null>(null)
  const [exportError, setExportError] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)
  const reportRef = useRef<HTMLDivElement>(null)
  const offscreenRef = useRef<HTMLDivElement>(null)

  const frontMeasure = useMemo(
    () => measureCentering(draft.frontInsets, 'front'),
    [draft.frontInsets],
  )
  const backMeasure = useMemo(
    () => measureCentering(draft.backInsets, 'back'),
    [draft.backInsets],
  )

  const centeringGrade = Math.min(
    frontMeasure.suggestedGrade,
    backMeasure.suggestedGrade,
    draft.centeringFront,
    draft.centeringBack,
  )

  const estimatedGrade = finalGrade(
    frontMeasure.suggestedGrade,
    backMeasure.suggestedGrade,
    draft.corners.grade,
    draft.edges.grade,
    draft.surface.grade,
  )

  const potential = potentialGrade({
    estimated: estimatedGrade,
    front: frontMeasure,
    back: backMeasure,
    corners: draft.corners.grade,
    edges: draft.edges.grade,
    surface: draft.surface.grade,
  })

  function applyZones(zones: ZoneScoreMap) {
    const derived = criteriaFromZones(zones)
    patch({
      zones,
      corners: derived.corners,
      edges: derived.edges,
      surface: derived.surface,
    })
  }

  function applyScanResult(target: ScanTarget, previewUrl: string | null) {
    const identity = identityFromScan(target, draft.identity)
    patch({
      identity,
      ...(previewUrl && !draft.frontImage ? { frontImage: previewUrl } : {}),
    })
    setScanOpen(false)
  }

  async function handleExport(kind: 'png' | 'pdf') {
    const node = offscreenRef.current ?? reportRef.current
    if (!node) {
      setExportError('Aperçu du rapport introuvable.')
      return
    }
    setExporting(kind)
    setExportError(null)
    try {
      const payload = {
        node,
        name: draft.identity.name,
        number: draft.identity.number,
      }
      if (kind === 'png') await downloadPreGradePng(payload)
      else await downloadPreGradePdf(payload)
    } catch {
      setExportError('Impossible d’exporter le rapport. Réessaie.')
    } finally {
      setExporting(null)
    }
  }

  const reportProps = {
    draft,
    frontMeasure,
    backMeasure,
    estimatedGrade,
    potentialGrade: potential,
    centeringGrade,
  }

  return (
    <div className="pregrade">
      <header className="pregrade-hero panel">
        <div>
          <p className="stat-label">Pré-gradation PSA</p>
          <h1>Rapport d’expertise avant envoi</h1>
          <p className="pregrade-hero-lead">
            Téléverse recto et verso, mesure le centrage, note les défauts, puis exporte le rapport.
            Estimation indicative — pas une note officielle PSA.
          </p>
        </div>
        <div className="pregrade-hero-actions">
          <div className="pregrade-hero-grade">
            <span className="stat-label">Note estimée</span>
            <strong>
              {formatGrade(estimatedGrade)}
              {potential ? (
                <small className="pregrade-hero-pot"> · pot. {formatGrade(potential)}</small>
              ) : null}
            </strong>
          </div>
          <button
            type="button"
            className="btn primary"
            onClick={() => void handleExport('png')}
            disabled={exporting != null}
          >
            {exporting === 'png' ? 'PNG…' : 'Télécharger en PNG'}
          </button>
          <button
            type="button"
            className="btn ghost"
            onClick={() => void handleExport('pdf')}
            disabled={exporting != null}
          >
            {exporting === 'pdf' ? 'PDF…' : 'Télécharger en PDF'}
          </button>
          <button type="button" className="btn ghost" onClick={reset}>
            Nouveau dossier
          </button>
        </div>
      </header>

      {exportError && <p className="state-msg error">{exportError}</p>}

      <CardIdentityForm
        value={draft.identity}
        hunt={hunt}
        onChange={setIdentity}
        onOpenScan={scanReady ? () => setScanOpen(true) : undefined}
      />

      <PhotoImport
        frontImage={draft.frontImage}
        backImage={draft.backImage}
        onFront={(frontImage) => patch({ frontImage })}
        onBack={(backImage) => patch({ backImage })}
      />

      <CenteringWorkbench
        side="front"
        title="3a. Centrage recto"
        image={draft.frontImage}
        insets={draft.frontInsets}
        frame={draft.frontFrame}
        grade={draft.centeringFront}
        onInsetsChange={(frontInsets) => {
          const m = measureCentering(frontInsets, 'front')
          patch({ frontInsets, centeringFront: m.suggestedGrade })
        }}
        onFrameChange={(frontFrame) => patch({ frontFrame })}
        onGradeChange={(centeringFront) => patch({ centeringFront })}
      />

      <CenteringWorkbench
        side="back"
        title="3b. Centrage verso"
        image={draft.backImage}
        insets={draft.backInsets}
        frame={draft.backFrame}
        grade={draft.centeringBack}
        onInsetsChange={(backInsets) => {
          const m = measureCentering(backInsets, 'back')
          patch({ backInsets, centeringBack: m.suggestedGrade })
        }}
        onFrameChange={(backFrame) => patch({ backFrame })}
        onGradeChange={(centeringBack) => patch({ centeringBack })}
      />

      <InspectionStudio
        frontImage={draft.frontImage}
        backImage={draft.backImage}
        frontFrame={draft.frontFrame}
        backFrame={draft.backFrame}
        zones={draft.zones}
        onZonesChange={applyZones}
        centering={centeringGrade}
        corners={draft.corners}
        edges={draft.edges}
        surface={draft.surface}
        frontMeasure={frontMeasure}
        backMeasure={backMeasure}
        cardName={draft.identity.name}
        estimatedGrade={estimatedGrade}
      />

      <section className="pregrade-panel">
        <header className="pregrade-panel-head">
          <div>
            <h2>5. Aperçu du rapport</h2>
            <p>Mise en page A4 prête à exporter (PNG ou PDF).</p>
          </div>
        </header>
        <div className="pregrade-report-preview">
          <PreGradeReport ref={reportRef} {...reportProps} />
        </div>
      </section>

      {/* Rendu hors écran pour un export net à taille A4 fixe */}
      <div className="pregrade-report-offscreen" aria-hidden="true">
        <PreGradeReport ref={offscreenRef} {...reportProps} />
      </div>

      {scanOpen ? (
        <CardScan
          targets={scanTargets}
          hideCondition
          confirmLabel="Remplir l’identité"
          onClose={() => setScanOpen(false)}
          onConfirm={(target, _condition, meta) => {
            applyScanResult(target, meta?.previewUrl ?? null)
          }}
        />
      ) : null}
    </div>
  )
}
