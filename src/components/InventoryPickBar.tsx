import './Inventory.css'
import { createPortal } from 'react-dom'
import { pickCount, setPickAddToCollection, type PickSession } from '../utils/inventoryPick'

const euro = (v: number) =>
  v.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })

/** Barre fixe pendant la sélection de cartes pour un achat de l'inventaire. */
export function InventoryPickBar({
  session,
  onFinish,
  onCancel,
}: {
  session: PickSession
  onFinish: (addToCollection: boolean) => void
  onCancel: () => void
}) {
  const picks = Object.values(session.picks)
  const count = pickCount(session)
  const value = picks.reduce((v, p) => v + (p.eur ?? 0) * p.qty, 0)
  // Rendue à la racine : la page a une transformation CSS qui casserait « position: fixed ».
  return createPortal(
    <div className="inv-pickbar" role="region" aria-label="Sélection pour l’achat">
      <div className="inv-pickbar-text">
        <strong>
          Achat {session.draft.id} · {count} carte{count > 1 ? 's' : ''} sélectionnée{count > 1 ? 's' : ''}
        </strong>
        <small>
          {count
            ? `Cote totale ${euro(value)} · « Ajouter » et « Reverse » sur chaque carte`
            : 'Ouvre une série, puis clique « Ajouter » ou « Reverse » sur les cartes du lot'}
        </small>
      </div>
      <label className="inv-pickbar-check">
        <input
          type="checkbox"
          checked={session.addToCollection}
          onChange={(e) => setPickAddToCollection(e.target.checked)}
        />
        <span>Ajouter aussi à ma collection</span>
      </label>
      <div className="inv-pickbar-actions">
        <button type="button" className="inv-btn" onClick={onCancel}>
          Annuler
        </button>
        <button
          type="button"
          className="inv-btn is-main"
          disabled={!count}
          onClick={() => onFinish(session.addToCollection)}
        >
          Terminer la sélection
        </button>
      </div>
    </div>,
    document.body,
  )
}
