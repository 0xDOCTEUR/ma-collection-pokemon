export const MINT_YOUR_CARD_URL = 'https://app.mint-your-card.com/?parrain=YlpGuVrwl5WEG8xKTSNvEpOfFM43'

const STEPS = [
  {
    title: 'Prends ta carte en photo',
    text: 'Recto et verso, bien à plat, sous une lumière franche : sans rien envoyer par la poste.',
  },
  {
    title: 'La communauté la note',
    text: 'D’autres collectionneurs examinent les coins, les bords, la surface et le centrage, et donnent leur note.',
  },
  {
    title: 'Tu décides en connaissance de cause',
    text: 'Si la note vise un 9 ou un 10, regarde dans le Marché ce que la carte vaut en PSA avant de l’envoyer.',
  },
]

/** Pré-grade : on renvoie vers Mint Your Card, spécialiste de la pré-notation par la communauté. */
export function PreGradePartner() {
  return (
    <section className="pregrade-partner">
      <div className="pregrade-partner-card">
        <h3>Fais pré-noter tes cartes sur Mint Your Card</h3>
        <p className="muted">
          Une plateforme spécialisée dans la pré-gradation : la communauté estime l’état de ta
          carte, gratuitement, avant que tu paies un envoi chez PSA.
        </p>
        <ol className="pregrade-partner-steps">
          {STEPS.map((s) => (
            <li key={s.title}>
              <strong>{s.title}</strong>
              <span className="muted">{s.text}</span>
            </li>
          ))}
        </ol>
        <a
          className="btn primary pregrade-partner-cta"
          href={MINT_YOUR_CARD_URL}
          target="_blank"
          rel="noopener noreferrer"
        >
          Ouvrir Mint Your Card ↗
        </a>
        <p className="pregrade-partner-note">
          Lien de parrainage : t’inscrire par ce lien me fait gagner des cadeaux sur leur boutique,
          que je remets en jeu pour la communauté BubbleDex sur mes réseaux. Ça ne te coûte rien.
        </p>
      </div>
    </section>
  )
}

/**
 * Encart Mint Your Card en tête de l'outil de pré-grade : l'outil donne une estimation
 * maison, Mint Your Card un avis de la communauté.
 */
export function MintYourCardBanner() {
  return (
    <aside className="pregrade-mint-banner" aria-label="Mint Your Card">
      <div>
        <strong>Un deuxième avis ? Fais pré-noter ta carte sur Mint Your Card</strong>
        <span className="muted">
          La communauté estime l’état de ta carte à partir de tes photos, gratuitement, avant que
          tu paies un envoi chez PSA.
        </span>
      </div>
      <a
        className="btn primary pregrade-partner-cta"
        href={MINT_YOUR_CARD_URL}
        target="_blank"
        rel="noopener noreferrer"
      >
        Ouvrir Mint Your Card ↗
      </a>
      <p className="pregrade-partner-note">
        Lien de parrainage : t’inscrire par ce lien me fait gagner des cadeaux sur leur boutique,
        que je remets en jeu pour la communauté BubbleDex sur mes réseaux. Ça ne te coûte rien.
      </p>
    </aside>
  )
}

/** Lien discret Mint Your Card, une ligne, sous le rapport de pré-grade. */
export function MintYourCardLink() {
  return (
    <p className="pregrade-mint-link">
      Recommandé par BubbleDex :{' '}
      <a href={MINT_YOUR_CARD_URL} target="_blank" rel="noopener noreferrer">
        Mint Your Card ↗
      </a>{' '}
      — fais noter ta carte en vidéo par la communauté, et scelle-la pour prouver son état.
      <small> Service externe · lien de parrainage</small>
    </p>
  )
}
