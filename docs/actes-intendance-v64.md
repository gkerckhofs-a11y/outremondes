# Les actes d’intendance — V6.4

## Périmètre
Première tranche distincte de la PR 115 : propositions structurées d'ouvrages et de convois locaux. Accès depuis Ma Maison → Intendance → Actes à signer, et depuis Carrière selon la compétence ou l'autorité. Gestion ou Ingénierie permet de préparer une construction ou une réparation ; Logistique permet de préparer un convoi. Aucun droit de gestion, de lecture des comptes ou de commandement n'est conféré.

## Circuit
Un brouillon appartient au personnage actif qui le prépare dans sa Maison et à son compte. Il ne devient visible aux titulaires et intendants en exercice qu'après transmission. Un refus est terminal ; une demande de correction permet à l'auteur de reprendre sa proposition et de transmettre une nouvelle version. Un brouillon non signé peut être retiré, même après clôture. L'auteur et le mandataire doivent toujours relever de la même Maison ; les compétences et droits sont recontrôlés à la signature. Un auteur possédant déjà le mandat peut signer lui-même : il ne reçoit pas de pouvoir supplémentaire. Les versions, actes, auteur et signataire sont consignés. Aucune signature automatique et aucune reconduction automatique au prochain cycle.

## Moteur conservé
La proposition ne réserve pas de fonds, de matières ni de créneau. La signature appelle supplyOrProject ou freightOrder avec les seuls paramètres enregistrés, une référence d'exécution créée par le serveur et l'identité du signataire. Toute erreur annule la transaction. Un double envoi de la même signature est sans effet. Les constructions sont inscrites au cycle et restent soumises au contrôle du financement et des mandats à la clôture ; la signature ne garantit pas la construction. Le fret est soumis aux conditions de route, de stock et de solvabilité de son moteur ; son coût est réservé à la signature. Les ordres antérieurs et la voie directe des mandataires restent inchangés.

Ne sont pas inclus : recrutements de légions/escadres, établissement professionnel à trois accords, prévisions budgétaires, offres de marché, ordres militaires, traités, autres actes et transports inter-systèmes. La préparation des budgets constitue une tranche suivante. Le dossier ne donne aucune visibilité sur les soldes confidentiels, et le motif d'un échec du moteur reste visible aux seuls gestionnaires.

## Persistance et recette
Migration additive 162 : deux tables, l'une pour les dossiers, l'autre pour leur historique. Les deux figurent dans le registre de sauvegarde. Recette PostgreSQL prévue pour compétences, interdiction d'un fief extérieur, confidentialité du brouillon, refus d'accès entre Maisons, révocation, correction, signature concurrente, échec et rollback du moteur, cycle clos et présence des données dans la sauvegarde. Recette navigateur et restauration complète restent à valider avant publication. Aucune opération en production.
