# Bibliothèque — Lot 5 : harmonisation de la présentation

Périmètre : présentation des écus, fresques, portraits et paysages dans le lecteur et ses annexes, avec priorité smartphone. Le catalogue et les associations des lots 1 à 4 restent inchangés.

## Choix de lecture

- Un cadre de lecture commun (`BookMediaFrame`) conserve le rapport d'origine des images, le filet doré, la légende et un seul lien par image. L'action visible distingue « Agrandir », « Voir dans l’Atlas » et « Voir dans l’Armorial ». Les liens existants et les légendes sont conservés.
- Les portraits ne s'étirent plus sur toute la largeur du téléphone : limite de 14 rem sur mobile (et 74 % de la colonne si elle est étroite), 19 rem au-delà. Les fresques, paysages et planches conservent une largeur maximale de 43 rem, ou la largeur native si elle est inférieure. Les sources originales restent accessibles.
- Les écus institutionnels sont alignés à côté du titre ; sur téléphone, les destinations utilisent toute la largeur de la rubrique. Les deux liens institutionnels disposent de cibles de 44 px minimum, avec indication d'accès public ou réservé inchangée. Les écus ducaux et impérial adoptent un espacement compact, sans changer l'armorial.
- Les couvertures et miniatures du catalogue de la Bibliothèque privilégient la composition entière ; le style des bannières des autres espaces du jeu n'est pas modifié.
- Le Codex médical, les portraits des Confins et les vaisseaux amiraux utilisent aussi le cadre de lecture. Les visuels opérationnels des corsaires et du jeu ne changent pas.
- Aucun fichier d'image créé, supprimé ou agrandi artificiellement. Les variantes responsives, attributs de dimensions, chargement différé et textes alternatifs sont conservés. Les images des contributions wiki ne sont pas modifiées.

## Mesures de recette

Sur le même chapitre du Livre des Lames (p114), à 390 px de largeur, le portrait affiché passait de 323 × 403 px avant correction à 222 × 278 px après correction, soit environ 31 % de hauteur d'image en moins. La fresque du Ballet des Lames et le paysage de Meros restent presque sur toute la largeur disponible (321 px), avec leur cadrage intact. Les liens de l'ancien en-tête institutionnel mesuraient environ 20 px de hauteur ; ils sont désormais d'au moins 44 px.

Recette reproductible sur PostgreSQL isolé :
```sh
npm run build
node --import tsx scripts/recette-presentation-bibliotheque.ts
node --import tsx scripts/recette-illustrations-bibliotheque.ts
```

La recette de présentation vérifie 320, 390, 768 et 1366 px, les ratios d'affichage, les destinations et le chargement effectif des images, les cibles des écus, la navigation publique, le catalogue et les couvertures. Le contrôle de non-régression des 17 livres/guides est celui des lots précédents. Aucun déploiement Firebase.
