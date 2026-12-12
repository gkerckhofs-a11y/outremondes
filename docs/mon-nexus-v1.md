# Mon Nexus V1 — cahier technique et recette

## Objet
Remplacer Identité comme page d'entrée de Mon personnage par un tableau de bord personnel. Maintenir les anciennes routes d'identité vers les paramètres et conserver les dossiers Patrimoine, Carrière, Dignités, Lignage et Chroniques. Rendre accessibles les possessions, l'équipement, le métier, les compétences, l'Aura, les crédits, l'Oracle et les actions GN depuis le Nexus.

## Barème initial
- 3 PV persistants ; armure conventionnelle qualifiée équipée : 1 point maximum. La protection est dépensée avant les PV.
- Premiers soins : stabilisation gratuite, une minute ; pas de restauration de PV, pas de pause de stase. Médecine : 2 min/PV, 1 Aura du médecin par PV ; consentement, réservation et consommation à l'achèvement. Réparation par Atelier : 2 min et 1 Aura/point. Aucun kit obligatoire dans cette première version. Remboursement facultatif par transaction distincte.
- Transactions personnelles : QR opaque, identification du personnage, montants entiers positifs, confirmation du payeur, historique des registres, demandes de paiement de 24 h, aucun débit par simple scan, contrôle des soldes et réservations.
- Stase du Souffle : uniquement mission d'aventure habilitée, mortelle et consentie. 0 PV = hors combat. 5 minutes garanties, consommation d'1 Aura disponible au début de chaque minute si possible ; à partir de la sixième, 1 Aura obligatoire pour prolonger d'une minute. Maximum 10 min. Don par les compagnons avant échéance, soin valide avant expiration = fin de stase. Expiration = décès à faire reconnaître par la Régie, sans réanimation ordinaire. Correction technique motivée et tracée.
- Bouclier nobiliaire : objet rare qualifié par la Régie, détenu par un noble reconnu ; pas de dotation automatique. Activation 5 min, nouveau cycle après 10 min depuis l'activation, y compris si extinction anticipée. Verrous du personnage et de l'objet ; perte de l'objet, de la noblesse, indisponibilité, incapacité ou champ sacré actif interdisent l'usage. Signal sonore au terme si le navigateur le permet, compteur visuel et échéance serveur. Pas de cumul, pas de bonus d'armure ou stratégique, pas de coût d'Aura d'activation. Acquisition à définir ultérieurement.

## Technique
Migration additive 140 : états vitaux, équipements qualifiés, interventions et demandes de paiement, stases, règles de mission. Initialisation à la première ouverture pour les personnages actifs sans état. Réutilisation des registres d'économie, de possessions, de reconnaissance des décès et d'Aura. Les routes POST vérifient la session, les droits et les références d'action. Les chronomètres clients ne décident pas de l'issue. La migration est incluse dans les sauvegardes. QR et scanner avec solution de saisie manuelle.

## Mise en service
Branche de développement uniquement. Activer explicitement OUTRECIEL_NEXUS_V1=1 dans une campagne de test (CAMPAIGN_KIND=test), avec économie et Aura actives, après migration et recette. Ne pas couper un module avec des stases actives. Prévoir un déclenchement périodique durable de db:expire dans le déploiement, vérifier la réconciliation lors des lectures et des transactions et le traitement après interruption. Aucun bouclier distribué automatiquement. La Régie doit qualifier les objets et autoriser les missions.

## Critères de recette avant ouverture
- Installation fraîche, migration depuis la version publiée, sauvegarde/restauration ; anciennes routes et nouveaux personnages.
- Appareils mobiles : scanner, saisie manuelle, QR, visibilité et lisibilité, permission caméra refusée, audio verrouillé et écran en veille ; le son n'est pas garanti en arrière-plan.
- Transferts Aura/crédits avec solde suffisant ou insuffisant, QR révoqué, auto-transfert, double soumission et demandes refusées/expirées ; contrôles d'accès aux informations privées.
- Dégâts armure puis PV, persistance, changement et transfert d'armure, soins et réparations avec consentement, coût réel et réservations ; pas de double récompense ni de soin au-delà du maximum.
- Stase avec 0/3/5/10+ Aura, dons avant et après expiration, secours juste avant/après la limite, reconnexion, transactions concurrentes, clôture Régie et reprise des successions. Vérifier l'ensemble des routes historiques de consommation/réservation d'Aura.
- Bouclier : noble/non noble, absence de possession, champ sacré, 299/300/599/600 s, extinction manuelle, transfert pendant activation, activation concurrente depuis plusieurs appareils.
- Relire les livres du Monde, Règles et référentiels ; aucune règle de test annoncée comme disponible en production.
