# V6.3 — Le Palais seigneurial

## Périmètre
Cette refonte prolonge l’Atlas et la Salle de guerre (PR 105 et 106). Les huit espaces et les routes historiques restent accessibles. Aucune migration, modification des barèmes, règle de résolution, écriture de jeu ou modification des mandats n’est introduite par cette PR. Les composants continuent de s’appuyer sur les contrôles d’autorité et d’accès existants.

| Espace | Évolution |
|---|---|
| Accueil | Galerie héraldique avec identité, rang, fief ancestral, membres, cycle, scrutins personnels ouverts, dossiers visibles et responsabilités. |
| Navigation | Identité persistante, retour à l’accueil, niveaux 2 et 3, menus repliables sur mobile. |
| Intendance | Tableau de bord, prévisions, trésorerie et stocks, constructions, fiscalité, Bourse des matières, convois, journal filtrable. Bureau de l’Argentier sous les conditions existantes. |
| Conseil | Sous-salle conservée dans les dossiers et les retours, échéances et participation personnelle, mise additionnelle compatible avec le choix déjà scellé. |
| Administration | Membres, mandats, recrutement, casting, préférences et journal; portraits publiés, statuts et opérations sensibles séparées. |
| Domaines | Filtres nom/système/statut, dossiers illustrés, liens vers Atlas, dépôt et carte militaire. |
| Vassalité | Hiérarchie de serments, rang, vassaux directs, actions sensibles identifiées. |
| Lignage | Navigation dans le palais pour sa propre Maison, branches externes publiques et accès existants. |
| Archives privées | Couverture, sommaire de chapitres, repère de lecture par session, sous le contrôle existant des Six Sceaux. |
| Salle de guerre | État-major, logistique et ordres séparés, ordres terrestres et orbitaux regroupés, reprise des formulaires d’embarquement, périmètre des cibles de campagne conservé. |

## Validation
- Tests unitaires de navigation V6.3 et compatibilité des routes historiques.
- Adaptation des recettes Playwright des huit espaces à 360, 768 et 1440 px, des ordres et de l’intendance mobile.
- Réexécuter les suites existantes concernant votes, droits, casting, économie, guerre, atlas, archives et confidentialité avant fusion.
- Contrôler visuellement les écrans avec plusieurs profils réels (membre, dirigeant, conseiller, intendant, mandat de casting, commandement) ; vérifier les contrastes, la lisibilité et les retours sur mobile et ordinateur.

## Limites de cette tranche
Les illustrations et livrées existantes sont réutilisées. Le tableau de bord n’introduit pas de nouveau moteur de tâches. Le casting conserve le formulaire d’attribution existant. Les filtres de domaines portent sur le nom, le système et le statut ; les filtres détaillés par production et infrastructure sont à compléter. Le repère des archives reste dans la session du navigateur, sans stockage du texte privé. Aucune validation visuelle en session de production n’est revendiquée. Les tests ajoutés doivent être exécutés par la CI.

## Complément — Atlas et revendications territoriales
- Ma Maison > Domaines > Revendications territoriales : consultation des déclarations publiées, actes du titulaire selon les droits existants, retours de formulaires vers le palais. Les cibles confidentielles restent filtrées par les conditions existantes. Le bureau des Explorateurs ne conserve qu'un raccourci.
- Atlas : déclarations publiques sur les fiches des mondes et dans le registre des découvertes. Les introductions RP des cartes, du catalogue, des voyages et des découvertes ne contiennent plus de décompte de mondes. Les chiffres des résultats filtrés restent dynamiques.
- Les galeries présentent en priorité les planches orbitales homologuées, avec leurs proportions originales. En l’absence de planche publiée, une vue de surface explicitement légendée ou un emplacement neutre. Les vignettes réduites utilisent les mêmes contrôles de publication. Les textes sont sur des fonds opaques contrastés.
- Recette ajoutée pour la navigation, la présence de l’introduction RP, le rendu des planches et la confidentialité des vignettes. Le nombre de planches orbitales effectivement publiées et le rendu visuel en production restent à vérifier.
