# Design System BubbleDex

Mêmes tokens sur le site, le panneau BubbleSearch et le Comparateur de l'extension.

- Site et panneau : `src/design-system.css` (chargé en dernier, il gagne sur les anciens styles).
- Comparateur : `extension/tokens.css` (copie des mêmes valeurs, chargée avant `page.css`).

Si une valeur change, la changer dans **les deux** fichiers.

## Tokens

| Token | Valeur | Usage |
|---|---|---|
| `--r-card` | `12px` | Cartes, blocs, tableaux, menus déroulants, encarts |
| `--r-ctl` | `8px` | Boutons, champs, menus, pastilles, badges, onglets |
| `--card-bg` | `rgba(12, 16, 24, 0.96)` | Seul fond de carte / bloc |
| `--border` | `rgba(255, 255, 255, 0.08)` | Seule bordure fine discrète |
| `--border-strong` | `rgba(255, 255, 255, 0.16)` | Bordure au survol |
| `--ctl-h` | `2.5rem` | Hauteur commune des boutons et champs de la barre |
| `--ctl-bg` / `--ctl-bg-hover` | blanc 4 % / 8 % | Champs et pastilles dans un menu |
| `--accent` | `var(--gold)` | Élément actif, bouton principal |
| `--accent-soft` | or 12 % | Fond d'un onglet ou filtre actif |
| `--accent-line` | or 45 % | Bordure d'un élément actif ou au focus |
| `--veil-bubbles` | `0.3` | Opacité des bulles d'arrière-plan sur Marché, Collection, Liens, Contrôle |

Les anciens noms suivent les tokens : `--radius` → `--r-card`, `--line` → `--border`, `--panel` / `--chip-bg` → `--card-bg`.

Chiffres : `font-variant-numeric: tabular-nums` est posé sur tout le site et l'extension (prix, %, 1 j / 7 j / 30 j, Bas).

## Barre de filtres standard

```
Ligne 1 : onglets principaux de la page      (.market-tabs, .page-tabs, .links-tabs)
Ligne 2 : <FilterBar>                        (.fbar)
          à gauche : vue, recherche, tri     (.fbar-main)
          à droite : autres boutons + Filtres (.fbar-end, .fbar-btn → menu .fbar-pop)
```

Composant : `src/components/FilterBar.tsx`.

```tsx
<FilterBar
  active={nombreDeCritèresRéglés}   // pastille sur « Filtres »
  filters={
    <>
      <FilterGroup label="Langue">…</FilterGroup>
      <FilterGroup label="Série">…</FilterGroup>
    </>
  }
  end={<button className="fbar-plain">Plein écran</button>}
>
  {vue}
  {tri}
</FilterBar>
```

Règle : rien n'est supprimé, les critères secondaires (langue, série, état, rareté, pop, cases à cocher…) vont dans le menu « Filtres ».

Pages concernées : Marché (Tendances, Opportunités, Gradation, Vintage, Bulles, Plus recherchées, Plus chères, Taux de PSA 10), Collection (Mes cartes, Inventaire), Liens, Contrôle.

## Comparateur (extension)

- Ligne 1 : champ nom (avec l'appareil photo pour la recherche par image Vinted), numéro, « Chercher ».
- Ligne 2 : à gauche Résultats / Favoris / Historique, puis En vente / Vendues (vue liste) ; à droite Liste / Photos, Comparer (si sélection), Filtres, Envoyer vers BubbleDex.
- Filtres : plateformes, tri, langue, ancienneté, critères avancés, clé ValoTCG.
- Tableau : mêmes colonnes sur En vente et Vendues (État / Grade | Nb | Dès / Min | Prix moyen | Médiane), tri par défaut Médiane décroissante.
