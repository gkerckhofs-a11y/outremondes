# Les Secrets d'Outreciel — V6.1 (chantier de recette)
Référence : cahier des charges et registre confidentiel du 13 décembre 2026.

## Dépendance
PR 92 empilée sur feature/comptoirs-imperium-v60 (PR 91). Ne pas fusionner dans la production avant stabilisation de la V6.0 et de la V6.1. Après fusion de 91, rebaser ou retargeter 92 sur publication-pilote-firebase et vérifier sa recette. Migrations 160–161 additives, sans solutions, imports, dotations ou stock automatique. Les drapeaux OUTRECIEL_COMPTOIRS_V60=1 et OUTRECIEL_SECRETS_V61=1, ainsi que CAMPAIGN_KIND=test et une base réellement test, sont requis. Le serveur ne donne pas accès à la V6.1 dans une campagne production.

## Fonctions implémentées
- Registre confidentiel : import JSON de nouveaux dossiers, identités opaques pour l'application, destinations reliées aux fiefs canoniques, coordonnées normalisées, orbites uniques par système, préflight à l'activation ; aucune modification de l'Atlas. Mystères liés aux indices versionnés et modèles indépendants, validations manuelles séparées.
- Échoppes PNJ : identité éditoriale, lots, achats atomiques à prix confirmé, un achat par référence/personnage/arrivage dans toutes les échoppes, plafonds de copies et réserve, journal de crédits et possessions existants. Émission non autorisée via registre ordinaire bloquée. Revente par marché existant.
- L'Astrolabe : saisie gratuite, aucune validation partielle, aucune attribution d'Aura, aucune révélation automatique du monde. Limitation technique provisoire de 12 tentatives valides de format par compte / 10 min. Localisations indépendantes, occultation des destinations non publiées et réponses globales. Pas de coordonnées dans les logs applicatifs ou ressources publiques.
- Carnets : inscriptions exactes consultables par détenteur, copie personnelle conservée après cession, notes libres ; proposition de transmission avec contenu figé, acceptation et versement atomique ou don. Aucune lecture des documents avant consentement. Cercles sur invitation, documents explicitement partagés avec les membres actuels et futurs, copies personnelles persistantes, archivage.
- Gazette : annonces RP volontaires des personnages et notices d'arrivage ; modération Régie. Secours/analyses attestés : copie du contenu ou expertise individuelle, attribution motivée. Pas d'attribution automatique d'Aura ou de compétences.
- Expédition : invitation à un explorateur qualifié, consentement, préparation supervisée d'une piste dans le registre canonique pro_leads ; la mission et sa reconnaissance suivent le mécanisme collectif existant, cible cohérente imposée à l'autorisation de mission.
- Arrivages programmés : autorisation explicite, date ISO avec décalage, exécution lors de db:expire dans le contexte de test. L'autorisation est revérifiée (mandat, compte, destination, référence). L'échec conserve le brouillon. Aucune planification cloud créée par la PR.
- Sauvegarde/restauration étendue : conserver dans un espace Régie avec les protections et accès de la base. Les solutions restent sensibles même dans un export de sauvegarde.
- Encart public des douze marques des messagers dans Le Livre des Guildes (sans décaler les ancres existantes).

## Import privé
Utiliser /regie/secrets?vue=import et le fichier JSON confidentiel OUTRECIEL_V6.1_Import_confidentiel_collection_I.json fourni séparément, jamais le committer. Le format est un objet schema=outreciel-secrets-v61, listes destinations, shops, indices, mysteries, objects et arrivals (toutes facultatives pour les imports suivants). Voir les types/contrôles dans lib/secrets-import.ts. Les identifiants ref du fichier sont privés ; les identifiants publics des modèles sont des UUID aléatoires. Import de nouveaux dossiers uniquement, les versions d'indices existants peuvent être ajoutées de façon séquentielle. Rien ne s'active par l'import. Toute modification ou réaffectation d'un indice déjà distribué doit faire l'objet d'une procédure éditoriale dédiée, pas d'un remplacement silencieux.

Procédure : vérifier 72 candidats dans la base vivante, exclure tout conflit, valider les 5 mystères et leurs voies alternatives, valider les 25 références, activer les 5 destinations si éligibles, libérer les deux arrivages explicitement. Les réserves restent privées. 70 chasses sont l'objectif, seules 5 ont un contenu pilote.

## Recette
Tests synthétiques, sans données réelles : normalisation, plafonds, transaction d'achat répétée, contrôle du prix et limite PNJ, séparation public/privé, conservation de l'information après revente, vente de copie, invitations et départ de cercle, localisation indépendante et limitation, refus d'accès, contrôle de l'Atlas et demande d'expédition. Vérifier compilation, tests PostgreSQL, restauration, E2E/mobile, accès anonymes et via rôle non autorisé, absence de fuite en RSC/HTML, cache, médias et fichiers statiques. Ne pas importer le pilote réel dans une recette CI.

## Limites / décisions provisoires
- 16 visuels commerciaux d'origine intégrés : 6/25 objets et 10/10 intérieurs. Les 19 autres objets, 10 portraits et 2 bannières restent à récupérer ; voir docs/secrets-illustrations.md. Les visuels privés restent à intégrer avec une route d'accès authentifiée ; les transcriptions textuelles exactes sont déjà gérées.
- Edition avancée des dossiers et interface graphique de création unitaire, import/édition des annonces PNJ individuelles et retour d'invendus en réserve à compléter. Le registre d'import append-only permet d'ajouter des collections sans changement de code.
- Pas de mission, transport, colonie, récompense ni titre automatique. Les kits d'aventure définitifs et les attributions de destinations nécessitent la validation en jeu de la Régie.
- La durée de 7 jours pour les offres de document, la limite de tentatives, les modalités d'archivage des cercles et le rythme de maintenance sont des paramètres d'essai non arbitrés.
- Les 325 références restantes, leurs solutions et leurs illustrations ne sont pas créées ici. Aucun secret réel ni fichier confidentiel dans GitHub.
