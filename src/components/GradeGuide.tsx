import { useEffect, useMemo, useState } from 'react'

/**
 * Guide des notes : une échelle de 1 à 10+ avec, pour chaque note, une carte dessinée qui
 * s'abîme peu à peu, ce qu'il faut regarder et l'équivalent PSA. Ouvrable de partout
 * (bouton flottant), sauf dans le Scanner.
 */

interface Grade {
  id: string
  label: string
  name: string
  care: string
  summary: string
  checks: string[]
  psa: string
}

export const GRADES: Grade[] = [
  { id: '10+', label: '10+', name: 'Pristine', care: 'Jamais sortie de sa protection', summary: 'Parfaite, même à la loupe.', checks: ['Centrage quasi parfait au recto et au verso', 'Coins pointus, bords nets, surface sans la moindre marque'], psa: 'Au-delà du PSA 10 (Black Label, Pristine 10)' },
  { id: '10', label: '10', name: 'Gem Mint', care: 'Jamais sortie de sa protection', summary: 'Impeccable, aucune trace de manipulation.', checks: ['Tolère un minuscule défaut d’impression ou de découpe', 'Centrage très bon, rien de visible à l’œil nu'], psa: 'PSA 10' },
  { id: '9', label: '9', name: 'Mint', care: 'Toujours protégée', summary: 'Comme neuve, avec seulement les petits défauts d’usine.', checks: ['Une micro-rayure visible seulement sous la lumière', 'Centrage un peu décalé accepté'], psa: 'PSA 9' },
  { id: '8', label: '8', name: 'NM-Mint', care: 'Toujours protégée', summary: 'Très bel état, presque neuve.', checks: ['Un ou deux points blancs minuscules sur un coin ou un bord', 'Légère trace de manipulation sous la lumière'], psa: 'PSA 8' },
  { id: '7', label: '7', name: 'Near Mint', care: 'Manipulée avec soin', summary: 'Bel état, usure légère mais visible.', checks: ['Quelques points blancs sur les coins', 'Fines rayures, aucun pli'], psa: 'PSA 7' },
  { id: '6', label: '6', name: 'EX-NM', care: 'Manipulée avec soin', summary: 'Bon état, usure visible mais modérée.', checks: ['Coins un peu émoussés, bords légèrement blanchis', 'Quelques rayures marquées'], psa: 'PSA 6' },
  { id: '5', label: '5', name: 'EX', care: 'Jouée', summary: 'Usure nette : la carte a servi.', checks: ['Coins émoussés, bords blanchis sur plusieurs côtés', 'Plusieurs rayures, encore présentable'], psa: 'PSA 5' },
  { id: '4', label: '4', name: 'Good', care: 'Peu protégée', summary: 'Clairement jouée, usure partout.', checks: ['Coins arrondis, bords blanchis tout autour', 'Nombreuses rayures, petits plis possibles'], psa: 'PSA 4' },
  { id: '3', label: '3', name: 'Fair', care: 'Abîmée', summary: 'Usure forte et généralisée.', checks: ['Coins très arrondis, bords abîmés', 'Rayures profondes, plis, taches possibles'], psa: 'PSA 3' },
  { id: '2', label: '2', name: 'Poor to Fair', care: 'Abîmée', summary: 'Très usée, mais complète et reconnaissable.', checks: ['Plusieurs plis et taches, marques profondes', 'Bords très abîmés'], psa: 'PSA 2' },
  { id: '1', label: '1', name: 'Poor', care: 'Très abîmée', summary: 'État très dégradé.', checks: ['Déchirure, gros plis, taches importantes', 'Couleurs passées, surface très endommagée'], psa: 'PSA 1' },
]

/** Générateur pseudo-aléatoire fixe : la même carte dessinée à chaque ouverture. */
function rng(seed: number) {
  let s = seed
  return () => {
    s = (s * 16807) % 2147483647
    return s / 2147483647
  }
}

/** Carte dessinée : les défauts s'ajoutent à mesure que la note baisse. */
function WornCard({ level }: { level: number }) {
  // level : 0 (10+) à 10 (note 1)
  const shapes = useMemo(() => {
    const r = rng(42)
    const W = 200
    const H = 280
    const scratches = Array.from({ length: Math.round([0, 0, 1, 3, 6, 9, 14, 18, 24, 28, 32][level]) }, () => {
      const x = 20 + r() * (W - 40)
      const y = 20 + r() * (H - 40)
      const a = r() * Math.PI
      const len = 14 + r() * (level > 6 ? 70 : 40)
      return { x1: x, y1: y, x2: x + Math.cos(a) * len, y2: y + Math.sin(a) * len }
    })
    const whitening = [0, 0, 0, 0.12, 0.25, 0.4, 0.55, 0.7, 0.85, 1, 1][level]
    const corner = [3, 3, 3, 4, 6, 9, 12, 16, 20, 24, 26][level]
    const offset = [0, 1, 3, 4, 5, 6, 7, 8, 9, 10, 10][level]
    const stains = level >= 8 ? Array.from({ length: level - 7 }, () => ({ x: 40 + r() * 120, y: 50 + r() * 180, rx: 16 + r() * 14, ry: 10 + r() * 8 })) : []
    const crease = level >= 7
    const tear = level >= 10
    return { scratches, whitening, corner, offset, stains, crease, tear, W, H }
  }, [level])
  const { scratches, whitening, corner, offset, stains, crease, tear, W, H } = shapes
  return (
    <svg viewBox={`-6 -6 ${W + 12} ${H + 12}`} className="gg-card" aria-hidden="true">
      <defs>
        <linearGradient id="gg-face" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#2a2f3a" />
          <stop offset="1" stopColor="#171b23" />
        </linearGradient>
        <linearGradient id="gg-foil" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f0c24b" stopOpacity={0.35 - level * 0.025} />
          <stop offset="0.5" stopColor="#7dd3fc" stopOpacity={0.2 - level * 0.015} />
          <stop offset="1" stopColor="#a78bfa" stopOpacity={0.3 - level * 0.02} />
        </linearGradient>
      </defs>
      <rect x="0" y="0" width={W} height={H} rx={corner} fill="url(#gg-face)" stroke="#f0c24b" strokeOpacity="0.55" strokeWidth="3" />
      {/* cadre intérieur, décalé quand le centrage est moins bon */}
      <rect x={14 + offset} y={14 + offset / 2} width={W - 28} height={H - 28} rx="10" fill="url(#gg-foil)" stroke="#ffffff" strokeOpacity="0.18" />
      {/* bulle BubbleDex au centre */}
      <circle cx={W / 2 + offset} cy={H / 2} r="38" fill="none" stroke="#f0c24b" strokeOpacity="0.5" strokeWidth="4" />
      <circle cx={W / 2 - 12 + offset} cy={H / 2 - 14} r="8" fill="#ffffff" fillOpacity="0.25" />
      {/* bords blanchis */}
      {whitening > 0 ? (
        <rect x="1.5" y="1.5" width={W - 3} height={H - 3} rx={corner} fill="none" stroke="#ffffff" strokeOpacity={whitening} strokeWidth={2 + whitening * 4} strokeDasharray={`${8 + whitening * 30} ${30 - whitening * 18}`} />
      ) : null}
      {scratches.map((s, i) => (
        <line key={i} {...s} stroke="#ffffff" strokeOpacity={0.35 + (i % 3) * 0.1} strokeWidth={level > 7 ? 1.6 : 1.1} strokeLinecap="round" />
      ))}
      {stains.map((s, i) => (
        <ellipse key={i} cx={s.x} cy={s.y} rx={s.rx} ry={s.ry} fill="#b08540" fillOpacity="0.45" />
      ))}
      {crease ? <path d={`M0 ${H * 0.42} Q ${W / 2} ${H * 0.38} ${W} ${H * 0.45}`} stroke="#ffffff" strokeOpacity="0.7" strokeWidth="2" fill="none" /> : null}
      {tear ? <path d={`M${W} ${H * 0.55} l-18 6 l10 8 l-16 7 l12 6`} stroke="#ffffff" strokeWidth="3" fill="none" strokeLinejoin="bevel" /> : null}
    </svg>
  )
}


/** Contenu du guide (carte dessinée, échelle, critères), réutilisé à côté du Pré-grade. */
export function GradeGuidePanel({ idx, setIdx, compact = false }: { idx: number; setIdx: (i: number) => void; compact?: boolean }) {
  const g = GRADES[idx]
  return (
            <div className={compact ? "gg-body is-compact" : "gg-body"}>
              <div className="gg-visual">
                <WornCard level={idx} />
                <div className="gg-grade">
                  <div className="gg-stepper">
                    <button
                      type="button"
                      className="gg-arrow"
                      aria-label="Note plus basse"
                      disabled={idx >= GRADES.length - 1}
                      onClick={() => setIdx(Math.min(GRADES.length - 1, idx + 1))}
                    >
                      ‹
                    </button>
                    <b aria-live="polite">{g.label}</b>
                    <button
                      type="button"
                      className="gg-arrow"
                      aria-label="Note plus haute"
                      disabled={idx <= 0}
                      onClick={() => setIdx(Math.max(0, idx - 1))}
                    >
                      ›
                    </button>
                  </div>
                  <strong>{g.name}</strong>
                  <small>{g.care}</small>
                </div>
              </div>
              <p className="gg-summary">{g.summary}</p>
              <ul className="gg-checks">
                {g.checks.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
              <p className="gg-psa">Équivalent : <b>{g.psa}</b></p>
              <details className="gg-all">
                <summary>Toutes les notes, de 10+ à 1</summary>
                <ul>
                  {GRADES.map((x, i) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => setIdx(i)} className={i === idx ? 'is-on' : undefined}>
                        <b>{x.label}</b>
                        <span>
                          <strong>{x.name}</strong>
                          <small>{x.summary}</small>
                        </span>
                      </button>
                    </li>
                  ))}
                </ul>
              </details>
              <p className="gg-tip">
                À vérifier dans l’ordre : centrage (recto et verso), coins, bords, puis surface sous une lampe en inclinant la
                carte. Le moindre défaut sur un des quatre fait baisser la note.
              </p>
            </div>
  )
}

/** Note PSA d'une entrée du guide (« 10+ » compte comme 10). */
export function gradeFromId(id: string): number {
  const n = parseFloat(id)
  return Number.isFinite(n) ? n : 10
}

/** Index dans l'échelle d'une note PSA (10 → « 10 », 9,5 → « 9 »…). */
export function gradeIndex(grade: number | null | undefined): number {
  if (grade == null) return 1
  const n = Math.max(1, Math.min(10, Math.floor(grade)))
  return GRADES.findIndex((x) => x.id === String(n))
}

export function GradeGuide({ hidden = false }: { hidden?: boolean }) {
  const [open, setOpen] = useState(false)
  const [idx, setIdx] = useState(1) // 10 par défaut
  // Ouvert depuis le menu (bouton « Notes »), sans onglet à part.
  useEffect(() => {
    const op = () => setOpen(true)
    window.addEventListener('bubbledex:grade-guide', op)
    return () => window.removeEventListener('bubbledex:grade-guide', op)
  }, [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
      if (e.key === 'ArrowLeft') setIdx((i) => Math.min(GRADES.length - 1, i + 1))
      if (e.key === 'ArrowRight') setIdx((i) => Math.max(0, i - 1))
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  if (hidden && !open) return null
  return (
    <>
      {open ? (
        <div className="gg-overlay" role="dialog" aria-modal="true" aria-label="Guide des notes" onClick={() => setOpen(false)}>
          <div className="gg-panel" onClick={(e) => e.stopPropagation()}>
            <header className="gg-head">
              <h2>Guide de notation</h2>
              <button type="button" className="gg-close" onClick={() => setOpen(false)} aria-label="Fermer">✕</button>
            </header>
            <GradeGuidePanel idx={idx} setIdx={setIdx} />
          </div>
        </div>
      ) : null}
    </>
  )
}
