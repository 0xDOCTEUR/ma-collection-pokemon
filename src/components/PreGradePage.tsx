import { useMemo, useState } from 'react'
import { usePreGradeDraft } from '../hooks/usePreGradeDraft'
import { fetchPsaPrices } from '../utils/advicePrice'
import { measureCentering } from '../utils/pregrade/centering'
import { downloadPreGradePdf } from '../utils/pregrade/reportPdf'
import { finalGrade } from '../utils/pregrade/scoring'
import { toEur, type PsaHuntData } from '../utils/psaHunt'
import { CardIdentityForm } from './pregrade/CardIdentityForm'
import { CenteringWorkbench } from './pregrade/CenteringWorkbench'
import { CriteriaPanel } from './pregrade/CriteriaPanel'
import { PhotoImport } from './pregrade/PhotoImport'
import { ProfitPanel } from './pregrade/ProfitPanel'

interface Props {
  hunt: PsaHuntData | null
}

export function PreGradePage({ hunt }: Props) {
  const {
    draft,
    patch,
    setIdentity,
    setCriterion,
    setMarket,
    setFees,
    reset,
  } = usePreGradeDraft()
  const [exporting, setExporting] = useState(false)
  const [exportError, setExportError] = useState<string | null>(null)

  const frontMeasure = useMemo(
    () => measureCentering(draft.frontInsets, 'front'),
    [draft.frontInsets],
  )
  const backMeasure = useMemo(
    () => measureCentering(draft.backInsets, 'back'),
    [draft.backInsets],
  )

  /** Centrage retenu pour la note finale = pire entre recto et verso. */
  const centeringForFinal = Math.min(draft.centeringFront, draft.centeringBack)
  const estimatedGrade = finalGrade(
    centeringForFinal,
    draft.corners.grade,
    draft.edges.grade,
    draft.surface.grade,
  )

  async function fillPricesFromCatalog(catalogId?: string) {
    if (!catalogId || !hunt) return
    // catalogId format from suggestions: `${set.id}:${number}:${name}`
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

  async function handleExport() {
    setExporting(true)
    setExportError(null)
    try {
      const draftForPdf = {
        ...draft,
        centeringFront: centeringForFinal,
      }
      await downloadPreGradePdf({
        draft: draftForPdf,
        frontMeasure,
        backMeasure,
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
            Photos recto/verso, centrage manuel au zoom, 4 critères, rentabilité nette et PDF.
            Estimation indicative — ce n’est pas une note officielle PSA.
          </p>
        </div>
        <div className="pregrade-hero-actions">
          <div className="pregrade-hero-grade">
            <span className="stat-label">Note estimée</span>
            <strong>{estimatedGrade}/10</strong>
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
        grade={draft.centeringFront}
        onInsetsChange={(frontInsets) => {
          const m = measureCentering(frontInsets, 'front')
          patch({ frontInsets, centeringFront: m.suggestedGrade })
        }}
        onGradeChange={(centeringFront) => patch({ centeringFront })}
      />

      <CenteringWorkbench
        side="back"
        title="3b. Centrage verso"
        image={draft.backImage}
        insets={draft.backInsets}
        grade={draft.centeringBack}
        onInsetsChange={(backInsets) => {
          const m = measureCentering(backInsets, 'back')
          patch({ backInsets, centeringBack: m.suggestedGrade })
        }}
        onGradeChange={(centeringBack) => patch({ centeringBack })}
      />

      <CriteriaPanel
        corners={draft.corners}
        edges={draft.edges}
        surface={draft.surface}
        onChange={setCriterion}
      />

      <ProfitPanel
        draft={{
          ...draft,
          centeringFront: centeringForFinal,
        }}
        onMarketChange={setMarket}
        onFeesChange={setFees}
      />
    </div>
  )
}
