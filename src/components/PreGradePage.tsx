import { useMemo, useState } from 'react'
import { usePreGradeDraft } from '../hooks/usePreGradeDraft'
import { fetchPsaPrices } from '../utils/advicePrice'
import { frenchCardName } from '../utils/generations'
import { measureCentering } from '../utils/pregrade/centering'
import { downloadPreGradePdf } from '../utils/pregrade/reportPdf'
import {
  criteriaFromZones,
  finalGrade,
  formatGrade,
  potentialGrade,
} from '../utils/pregrade/scoring'
import type { CardIdentity, PreGradeLanguage } from '../utils/pregrade/types'
import { toEur, type PsaHuntData } from '../utils/psaHunt'
import type { ScanTarget } from '../utils/scanTargets'
import type { ZoneScoreMap } from '../utils/pregrade/zones'
import { CardScan } from './CardScan'
import { CardIdentityForm } from './pregrade/CardIdentityForm'
import { CenteringWorkbench } from './pregrade/CenteringWorkbench'
import { InspectionStudio } from './pregrade/InspectionStudio'
import { PhotoImport } from './pregrade/PhotoImport'
import { ProfitPanel } from './pregrade/ProfitPanel'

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
  const { draft, patch, setIdentity, setMarket, setFees, reset } = usePreGradeDraft()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)
  const [scanOpen, setScanOpen] = useState(false)

  const frontMeasure = useMemo(
    () => measureCentering(draft.frontInsets, 'front'),
    [draft.frontInsets],
  )
  const backMeasure = useMemo(
    () => measureCentering(draft.backInsets, 'back'),
    [draft.backInsets],
  )

  const centeringForFinal = Math.min(draft.centeringFront, draft.centeringBack)
  const estimatedGrade = finalGrade(
    centeringForFinal,
    draft.corners.grade,
    draft.edges.grade,
    draft.surface.grade,
  )
  const potential = potentialGrade(
    [centeringForFinal, draft.corners.grade, draft.edges.grade, draft.surface.grade],
    estimatedGrade,
  )

  function applyZones(zones: ZoneScoreMap) {
    const derived = criteriaFromZones(zones)
    patch({
      zones,
      corners: derived.corners,
      edges: derived.edges,
      surface: derived.surface,
    })
  }

  async function fillPricesFromCatalog(catalogId?: string) {
    if (!catalogId || !hunt) return
    const [setId, number] = catalogId.split(':')
    const card = hunt.cards.find(
      (row) => row.set.id === setId && String(row.number) === String(number),
    )
    if (!card) return
    const raw = toEur(card.rawUsd)
    let next = {
      ...draft.market,
      rawEur: raw != null && raw > 0 ? raw : draft.market.rawEur,
    }
    setMarket(next)
    try {
      const quote = await fetchPsaPrices(card.cardId)
      if (!quote) return
      const find = (label: string) => quote.rows.find((r) => r.label === label)?.eur ?? null
      next = {
        ...next,
        psa8Eur: find('PSA 8'),
        psa9Eur: find('PSA 9'),
        psa10Eur: find('PSA 10'),
      }
      setMarket(next)
    } catch {
      /* ignore */
    }
  }

  function applyScanResult(target: ScanTarget, previewUrl: string | null) {
    const identity = identityFromScan(target, draft.identity)
    patch({
      identity,
      ...(previewUrl && !draft.frontImage ? { frontImage: previewUrl } : {}),
    })
    setScanOpen(false)
    void fillPricesFromCatalog(identity.catalogId)
  }

  async function handleExport() {
    setExporting(true)
    setExportError(null)
    try {
      await downloadPreGradePdf({
        draft: {
          ...draft,
          centeringFront: centeringForFinal,
        },
        frontMeasure,
        backMeasure,
        estimatedGrade,
        potentialGrade: potential,
      })
    } catch {
      setExportError('Impossible de générer le PDF. Réessaie.')
    } finally {
      setExporting(false)
    }
  }

  return (
    <div className="pregrade">
      <header className="pregrade-hero panel">
        <div>
          <p className="stat-label">Pré-gradation PSA</p>
          <h1>Rapport d’expertise avant envoi</h1>
          <p className="pregrade-hero-lead">
            Centrage mesuré, inspection zone par zone, note recalculée automatiquement, rentabilité
            et PDF. Estimation indicative — pas une note officielle PSA.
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
          <button type="button" className="btn primary" onClick={handleExport} disabled={exporting}>
            {exporting ? 'PDF…' : 'Exporter le PDF'}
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
        onPickCatalog={(item) => {
          void fillPricesFromCatalog(item.catalogId)
        }}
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
        centering={centeringForFinal}
        corners={draft.corners}
        edges={draft.edges}
        surface={draft.surface}
        frontMeasure={frontMeasure}
        backMeasure={backMeasure}
        cardName={draft.identity.name}
        estimatedGrade={estimatedGrade}
      />

      <ProfitPanel
        draft={{
          ...draft,
          centeringFront: centeringForFinal,
        }}
        estimatedGrade={estimatedGrade}
        onMarketChange={setMarket}
        onFeesChange={setFees}
      />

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
