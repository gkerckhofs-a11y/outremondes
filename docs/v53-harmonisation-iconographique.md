# OUTRECIEL — V5.3 consolidée · Harmonisation iconographique

PR 69, branche patch/v53-iconographie, à partir de la V5.2 et de la PR 68 fusionnée (métiers militaires et forces des confins). Cette consolidation ne modifie ni les droits, ni les mécanismes militaires ni les règles de campagne. Ne pas publier avant recette et validation de Guillaume.

## Visuels intégrés
37 compositions uniques (74 WebP avec les miniatures), 9 066 062 octets d'images, empreintes et dimensions consignées dans data/iconographie-v53-assets.json. Les œuvres originales sont conservées dans la conversation. Aucune planche militaire n'a été recadrée : les trois images complètes ont été converties à leur définition 1122 × 1402, les miniatures reprennent leur cadrage intégral. La fiche Légionnaire affiche apparat et expédition ; la fiche Garde présente les gardes des Maisons. Liens vers l'image entière ; object-fit:contain pour les miniatures et les planches. Les images ne constituent pas un nouvel armorial, ni des grades supplémentaires ou un règlement vestimentaire. Les portraits individuels précédents restent disponibles dans le dépôt. Les illustrations pirates de la PR 68 restent intactes.

- Bibliothèque : les trois couvertures spécifiques Règles, Encyclopédie, Oracle ; Le Monde et Archives conservent leurs couvertures.
- Compétences : les 17 nouvelles compositions spécifiques et les huit scènes historiques, soit 25 images dédiées ; les nouvelles compétences Combat conventionnel et Protection réutilisent respectivement les planches d'expédition et des gardes. Les 27 entrées ont donc un visuel. Les huit anciennes images utilisent leur fichier réel à taille réduite quand aucun dérivé n'existe.
- Vie impériale : les six rubriques illustrées ; réemploi d'une chronique pour les actualités, d'une scène de banquet pour les rencontres et d'une table stratégique pour la carte. Les bannières décoratives ne sont pas des références héraldiques officielles.
- Guides : nouveaux visuels pour les livres I à V. Les livres VI (La Lame et le Souffle) et VII (Rencontres grandeur nature) conservent provisoirement leurs fresques de référence ; les essais avec titres erronés ou scènes de conseil répétées ont été exclus.
- Portail : Crépuscule, galerie des destinées, Maisons, appel à l'aventure et fresque de la lettre d'intention. Les textes, liens, note d'intention et signature sont préservés.
- Atlas, répertoires, articles, livres, blasons et portraits : conserver l'harmonisation du premier lot de la V5.3. Les recherches et outils opérationnels restent compacts.

## Recette
L'échec précédent (run 48754693298 : 387 réussites, 1 échec, 1 ignoré) portait sur COMBAT_CONVENTIONNEL, ajouté par la PR 68. Les 2 nouvelles compétences et leurs visuels sont pris en charge. La recette vérifie les chemins, les empreintes des 74 fichiers, les dimensions intégrales des planches, les catalogues et les droits. Le parcours navigateur scripts/recette.ts vérifie les 27 miniatures, les 3 planches, leur ratio et l'absence de débordement sur ordinateur et mobile. Contrôle visuel humain et performance des images à confirmer avant publication. Les guides VI et VII pourront recevoir les couvertures personnalisées manquantes lors du prochain lot.

## Déploiement
Aucune migration supplémentaire n'est requise pour le lot graphique. Ne pas fusionner automatiquement : attendre les résultats de la recette et une validation de publication explicite.
