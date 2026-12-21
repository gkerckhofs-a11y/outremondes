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

## Complément — chapeaux des rubriques

Vérification du site public le 21 décembre 2026 : sur /regles, l'image source 1280 × 720 était présentée dans une boîte 1188 × 268 px (object-fit: cover), ne conservant qu'environ 40 % de la hauteur d'origine. Sur /bibliotheque/mondes, la source 880 × 587 était recadrée dans une boîte identique, n'affichant qu'environ 34 % de sa hauteur.

- Le composant EditorialCover conserve maintenant la composition intégrale dans toutes les rubriques qui l'utilisent, y compris les compétences, l'armorial, les lignages et la Vie impériale. Il ne modifie pas les arrière-plans décoratifs, le portail ou les images opérationnelles. Il reste volontairement centré et limité en hauteur plutôt que d'étirer l'image sur la largeur des grands écrans.
- Nouvelle illustration originale du Livre du Monde : deux historiens à la bibliothèque de Solance. Composition dédiée (1280 × 720, WebP 262 kB ; miniature 420 × 236, 30 kB), non réutilisée comme couverture de volume. L'ancien fichier atlas est conservé.
- Les dimensions intrinsèques des visuels éditoriaux sont transmises quand elles sont connues ; les dimensions absentes de l'inventaire ont été relevées sur les fichiers.
- Recette : `node --import tsx scripts/recette-chapeaux-editoriaux.ts` ; 9 chapeaux principaux à quatre tailles de fenêtre, 31 rubriques de compétences à 390 et 1366 px, soit 98 contrôles réussis, tous en ratio natif et sans débordement. Le nouveau chapeau mesure 283 × 160 px sur téléphone et 539 × 304 px à 1366 px. Tests unitaires iconographie et cadre de lecture : 7 réussis ; compilation et TypeScript réussis. Aucun déploiement.
