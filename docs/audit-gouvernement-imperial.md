# Gouvernement impérial · Audit initial des grandes charges

Référence au 9 décembre 2026 : patch V5.1.04 du Ludificateur, articles 20, 36, 37, 38 et 56 de la Charte cités dans le patch. Le code a été relu sur le commit `27a7bad7e176fa94d7f4b62f4481416624214051`. App Hosting affichait le build importé `build-2026-12-08-000` dans les déploiements du backend `outreciel-lot1`. Les données actives et les sauvegardes n'ont pas été auditées.

| Domaine | Code réutilisable | Écart à traiter |
|---|---|---|
| Couronne et fonctions | `ui/casting.tsx` affiche les figures de cour approuvées. `lib/politics.ts` lit les mandats de souverain et de chancelier et offre une gestion technique en Régie. | Raccorder le titulaire RP au mandat effectif. Introduire l'acte de nomination de l'Empereur, l'acceptation et l'historique sans déduire une autorité d'une fiche de casting. |
| Chambres et décisions | `political_seats`, `political_polls` et `lib/aura-votes.ts` fournissent les collèges et les scrutins. | La confirmation du Chancelier et du Grand Argentier doit porter sur une même nomination versionnée approuvée par les deux Chambres. Préserver les sièges et droits existants. |
| Finances impériales | `lib/economy-cycle.ts` applique déjà un module fiscal et une contribution impériale via `lib/feudal-tax.ts`. `lib/economy-ledger.ts` journalise les mouvements. | Avant les Commissariats, identifier le compte existant, les créances, l'exigibilité et la preuve de règlement. Réutiliser les mouvements et leurs identifiants. |
| Justice | Le patch conserve la Cour des Sceaux et la nomination conjointe de ses juges. Le circuit applicatif de bout en bout reste à vérifier. | Identifier le registre et les états de recours avant de relier une décision à son exécution. |
| Garde impériale | `lib/war-command.ts` vérifie les droits de commandement du Wargame existant. | Définir le propriétaire impérial des unités, leur budget et leurs affectations distinctes avant de donner un pouvoir de commandement à un ministère. |
| Autorisations et publication | `lib/db.ts` fournit les contrôles de mandat et l'audit. `lib/backup.ts` porte la sauvegarde et la restauration. | Tester une sauvegarde/restauration isolée avant toute écriture du nouveau registre. Garder les accès techniques distincts des charges RP. |

## Registre en recette

La page `/institutions/gouvernement` est accessible aux membres actifs via Vie impériale. Elle répertorie les cinq fonctions impériales déjà prévues par la Charte et indique les deux confirmations requises. Le Chancelier est rapproché du mandat existant si son titulaire est actif. Les figures de cour et autres fonctions restent à rapprocher de leurs actes avant de mettre un titulaire en exercice dans ce registre.

La tranche suivante doit enregistrer des nominations versionnées, recueillir le consentement, obtenir les confirmations exigées et traiter la fin de mandat. Les ministres pourront ensuite désigner les Commissaires par acte distinct. Les nouveaux portefeuilles du patch restent soumis à leur fondement et à leurs compétences homologuées.
