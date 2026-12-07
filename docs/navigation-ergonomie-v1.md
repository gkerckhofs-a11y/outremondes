# Navigation et ergonomie de l’espace joueur

Version de référence du 7 décembre 2026 · build Firebase 007 · commit `7da573940f66f3b83eb5f0be5c6b6664d01d577e`.

## Parcours et droits

| Rubrique | Entrée | Données et droits |
| --- | --- | --- |
| Aujourd’hui | `/jeu` | Personnage et siège actifs. Les votes reprennent l’électorat du scrutin. Les cartons et demandes dépendent du destinataire ou du mandat. |
| Mon personnage | `/personnage` | Consultation, édition, compétences, patrimoine, titres et famille du titulaire. La fiche publique garde ses restrictions de publication. |
| Ma Maison | `/jeu/ma-maison` | Synthèse, Conseil, membres, lignage, domaines et diplomatie. Le fondateur ou un mandataire habilité accède à la gestion correspondant à sa charge. |
| Correspondances | `/jeu/correspondances` | Réception, envoi, rédaction et blocage. Les lettres utilisent la requête privée d’origine, y compris les signatures de couverture. |
| Vie impériale | `/jeu/vie-imperiale` | Chambres, guildes, ordres, dossiers législatifs, Agora, saison et Gazette. Chaque action reste soumise à son mandat. |
| Mon métier | `/jeu/metier` | Métier et compétences de la fiche. Les comptoirs professionnels et les outils de campagne suivent les activations existantes. |
| Carte stratégique | `/carte` | Carte, systèmes, planètes et portes. La Table de guerre garde ses règles d’accès aux opérations. |
| Bibliothèque | `/bibliotheque` | Publications, règles, monde, atlas, lignages, wiki et lexique. La recherche globale utilise les éditions publiées, les fiches publiques et les mondes visibles de l’Atlas. |
| Rencontres GN | `/rencontres` | Annonces publiques et, lorsque le module est actif, calendrier et inscriptions du personnage. |

Le portail public est accessible depuis le menu personnel. La cloche ouvre les notifications du compte. Les lectures individuelles des lettres ne sont pas enregistrées. Les échanges hors jeu, l’aide et les entrées de régie se trouvent dans le menu personnel ou dans « Plus » sur mobile.

Le chemin historique des correspondances conserve l’historique combiné et ses ancres. Les liens vers un dossier du Conseil ou une invitation reprennent leur destination après connexion. Les maisons publiées utilisent directement l’arbre de la proposition 37. Les maisons privées conservent les actes auxquels le joueur a droit.

## Recette

La commande `npm run test:e2e` exerce le parcours de fondation, les fiches, les votes, les missives, les notifications, les invitations et les refus d’accès sur une base PostgreSQL temporaire. Elle vérifie aussi le menu « Plus » au clavier et la recherche en 360, 768 et 1440 pixels. La variable facultative `OUTRECIEL_NAV_VIEWS` permet d’enregistrer deux vues du tableau de bord avec les personnages de recette.

La refonte ne requiert aucune migration de données. Le contrôle de restauration tient compte des six attributions ducales de la migration 047 et refuse une cible dont le contrôle d’un de ces fiefs a changé. La version 007 reste la référence de retour pour une publication de cette branche.
