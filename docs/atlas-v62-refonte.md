# V6.2 — Atlas impérial, première phase

## Navigation
Dans Vie impériale, Atlas remplace Carte stratégique. Six entrées fixes : Carte stellaire, Les Mondes, Voyages, Astrolabe, Expéditions, Découvertes. Les liens depuis la Bibliothèque, Mon Nexus et les Comptoirs restent des raccourcis ; le contexte impérial s’affiche dans les pages de l’Atlas. Les échoppes demeurent commerciales. Les URL historiques, les formulaires et les autorisations métier restent en service.

## Cartographie et fiches
- Réemploi de la carte des Portes du Ciel, sélection d’un système et aperçu de ses mondes ; panneau latéral sur grand écran, empilement sur tablette et mobile. Les projections n’indiquent pas des distances astronomiques réelles.
- Catalogue séparé, illustré, recherche par nom, ancien nom, système, biome, ressources et Maison ; filtres de statut et titulaire, distinction avec bannière d’accueil.
- Fiches planétaires : données territoriales, ressources, culture, accès, liens vers voyages, carnets et chroniques existants. L’exploration de sites reste liée à la position et aux habilitations. Un lien par identifiant de système et de monde ouvre la Salle de guerre de Ma Maison.
- Registre des découvertes : uniquement les notices et revendications publiées dont le monde est présent dans le registre visible. Localisations et carnets privés restent dans les outils authentifiés. Aucune nouvelle donnée secrète n’est intégrée.

## Référentiel et limites
Les deux espaces continuent de lire les mêmes fiefs, systèmes et Portes du Ciel, via les registres existants ; les titres et contrôles publics des mondes répertoriés sans dossier éditorial complet sont désormais lus dans le registre vivant. La visibilité des mondes et les règles de publication sont préservées. Aucun changement de schéma, aucun mouvement de troupe, aucune découverte activée, aucun changement de droits, de prix ou d’Aura. Les routes /carte et /carte/manoeuvres conservent leurs fonctions historiques et rejoignent le contexte Maison ; les ordres restent dans la Salle de guerre.

La topologie et les coordonnées graphiques des systèmes restent statiques dans cette tranche. Les mondes officiellement répertoriés dans un système sans tracé sont consultables dans le catalogue et signalés sans inventer de liaison ou position. L’intégration dynamique d’un nouveau système aux deux cartes et la revue du brouillard de guerre sont à traiter lors de la deuxième phase. Aucune garantie nouvelle de synchronisation des forces militaires : la carte de guerre n’a pas été refondue.

## Recette
- Tests de navigation, confidentialité des routes, liens réciproques et anciens raccourcis.
- Recette Playwright étendue aux largeurs 360, 768, 1440 : navigation N2/N3, sélection, retour, fiche, catalogue, voyages et découvertes.
- Conserver les tests historiques du portail anonyme et de non-divulgation des réserves.
- Vérifier en session avec module Secrets ouvert : Astrolabe, demande de mission, localisation privée, absence de fuite vers catalogue, fiche ou autre compte. Vérifier également l’affichage des titres après une conquête et l’apparition d’une découverte publiée dans les deux espaces.
- Revoir le contraste et les dimensions avec captures réelles avant fusion.
