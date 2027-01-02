# BubbleSearch (extension Chrome)

1. Ouvre `chrome://extensions`, active le « Mode développeur » (en haut à droite).
2. « Charger l'extension non empaquetée » → choisis ce dossier `extension`.
3. Ouvre vinted.fr et leboncoin.fr une fois dans Chrome (connecté), puis clique sur l'icône BubbleSearch.
4. Tape le nom et le numéro de la carte → « Chercher ».

Les annonces sont lues dans ton navigateur, avec tes connexions, seulement quand tu lances une recherche.

## Design System BubbleDex (v0.20.0)

Mêmes tokens que le site (`tokens.css`, voir `docs/design-system.md`) : cartes arrondies à 12 px, boutons et champs à 8 px, bordure fine unique, chiffres alignés. Barre en 2 lignes : recherche (l'appareil photo dans le champ lance la recherche par image Vinted), puis onglets à gauche et Liste / Photos, Filtres, Envoyer vers BubbleDex à droite. Les 4 plateformes, le tri et les critères avancés sont dans « Filtres ». Cardmarket tient sur une ligne. En vente et Vendues ont exactement les mêmes colonnes (Nb, Dès / Min, Prix moyen, Médiane). Recharger l'extension après la mise à jour.

## Mêmes colonnes sur les deux onglets (v0.19.0)

`En vente` ajoute la colonne « Vendu (médiane) » des ventes eBay du même état / grade.

## Vue liste en accordéon (v0.18.0)

Un seul tableau par état / grade, trié par médiane. Clic sur une ligne : ses annonces ; clic sur un en-tête : autre tri.

## Recherche gardée et vue liste (v0.17.0)

La dernière recherche (nom, numéro, prix PokéWallet) reste affichée dans le panneau et le comparateur. La vue liste sépare « En vente » et « Vendues (eBay) » et montre 5 lignes par état ou grade, avec « Voir tout ».

## Panneau compact (v0.16.0)

Une recherche et deux onglets (Prix, Liens), sans défilement. « Comparer les annonces » ouvre le comparateur sur la carte tapée. Le filtre Cardmarket du comparateur affiche le prix Cardmarket fourni par PokéWallet (les pages Cardmarket ne sont pas lues).

## Panneau mis à jour avec le site (v0.15.0)

Le panneau est une coquille : tout son affichage (liens et prix) vient de BubbleDex et suit les mises à jour du site. La clé PokéWallet se saisit dans une page de l’extension (« Clé PokéWallet » en haut du panneau) et ne passe jamais par le site. Il ne faut recharger l’extension que si ses propres fichiers changent (comparateur, lecture des annonces, onglet sur BubbleDex).

## Onglet ouvrir / fermer (v0.14.0)

L’onglet rouge « BubbleSearch » posé sur BubbleDex ouvre le panneau latéral, puis le referme au clic suivant. Après la mise à jour de l’extension, recharger aussi la page BubbleDex.

## Style BubbleDex (v0.13.0)

Panneau aux couleurs du site, bloc « holo » vide masqué, numéro de carte affiché une seule fois.

## Prix de référence (v0.12.0)

Dans le panneau : colle une clé gratuite de pokewallet.io, puis « Prix » ou « Rechercher ». La tendance Cardmarket s'affiche en haut (toutes langues et tous états). La clé reste dans l'extension.

## Panneau BubbleSearch (v0.11.0)

Sur BubbleDex (ordinateur), clique sur la languette « BubbleSearch » au bord droit : la page de recherche s'ouvre à côté du site. Les recherches lancées depuis ce panneau s'ouvrent dans de nouveaux onglets, et le panneau reste là.

## Recherche par image (v0.10.0)

Sur le comparateur : « Image de la carte » (ou Ctrl+V, ou glisser une image), puis Vinted cherche les annonces qui y ressemblent. Depuis BubbleDex, l'image de la carte est transmise toute seule ; pour une carte japonaise, la recherche part d'elle-même. Il faut être connecté à Vinted.
