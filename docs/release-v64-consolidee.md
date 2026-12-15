# V6.4 consolidée — préparation à la mise en ligne

## Origine et périmètre
Version de travail fondée sur la branche publication-pilote-firebase après les Marches (PR 116). Elle rassemble les PR 115, 117, 118, 119, 120 et 121 et conserve leurs commits d'origine. Le Bureau des Passeurs est accessible depuis l'Atlas 3D, le secours accessible et le bureau professionnel. Les bureaux de l'intendant, du diplomate, du navigateur et du Gardien des Cérémonials affichent les nouveaux dossiers compatibles avec leurs droits.

## Migrations
163 (actes d'intendance), 164 (budgets, ventes, traités), 165 (créances diplomatiques et avis), 166 (cérémonials et étiquette). La PR 120 réutilise le registre civil existant. Les positions et voyages en cours ne sont pas réinitialisés. Les nouvelles tables sont intégrées à la sauvegarde et à la restauration ; les tests doivent toutefois confirmer la migration et l'intégrité de la base consolidée.

## Points de recette avant déploiement
- Suite complète des tests typecheck, unitaires, PostgreSQL, build, portail et parcours authentifiés (dont Voyages Atlas, Carrière, rencontres et commerce).
- Vérifier les droits de préparation/signature, les dossiers privés, le consentement, les avis de passage sans réservation automatique et les retours du Nexus.
- Tester la migration sur une copie de la base dans une campagne isolée : comptes, personnages, Aura, crédits, voyages/positions existants, actes et engagements. Contrôler les sauvegardes et la restauration.
- Après accord de la Régie, sauvegarde de la production, publication et contrôle de santé. Aucune mise en production à la création de cette PR.

## Décisions conservées
Moment de départ, itinéraires et tarifs sont déterminés par le moteur de voyage et les droits en vigueur. Aucune géolocalisation réelle, imposée aux joueurs. Les nouvelles règles de présence aux négociations ou rencontres et le lieu d'accueil automatique restent à arbitrer. Les avis des Passeurs ne réservent ni billets ni crédits. Les règles officielles d'étiquette sont rédigées par un Gardien habilité et publiées après relecture indépendante, aucun nouveau canon imposé.
