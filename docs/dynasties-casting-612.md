# Dynasties et casting de l’an 612

Le dossier éditorial du Ludificateur du 7 décembre 2026 complète le cahier maître V3.1, sections F1.1–F1.4 et F5. La version 1.0 fournit deux annexes distinctes. Les conserver dans un répertoire privé hors du dépôt et du serveur de fichiers publics.

## Préparer une édition

1. Contrôler hors ligne les deux annexes avec `npm run dynasties:612 -- controler /chemin/public.json /chemin/regie.json`.
2. Connecter la commande à la campagne choisie et exécuter `npm run dynasties:612 -- audit /chemin/public.json /chemin/regie.json`. Cette lecture compare les identifiants, noms, titulaires et relations. Archiver la sortie dans le dossier privé de régie.
3. Sur la base de recette migrée, utiliser `preparer` avec les mêmes chemins. La transaction crée un brouillon privé et peut être rejouée. La migration seule laisse les tables de casting vides.
4. Dans **Régie → Casting**, examiner les notices, dates, unions, filiations et la relation de cour. Proposer le rapprochement des fiches existantes. Pour une fiche jouée, son titulaire voit la proposition et les liens concernés dans **Mon casting** et peut y consentir. La fiche conserve son identifiant, son texte enregistré, sa visibilité et ses droits.
5. Pour corriger le dossier avant son approbation, modifier les annexes dans l’espace éditorial puis utiliser `corriger /chemin/public.json /chemin/regie.json EMPREINTE_DU_BROUILLON`. La commande remplace le brouillon désigné et déclenche une nouvelle revue des rapprochements et des accords.
6. La régie authentifiée approuve la version relue. Les liens sont inscrits dans le registre familial existant. Les textes réservés demeurent côté serveur. Les rumeurs retenues suivent séparément la procédure éditoriale du Livre des Rumeurs. Les portraits facultatifs utilisent les médias validés du registre.

## Distribuer un rôle

La liste publique se trouve dans `/casting`. Le candidat soumet sa motivation, ses disponibilités et le type de jeu souhaité depuis `/jeu/casting`. La régie peut réserver, ouvrir, attribuer ou reprendre le rôle. Une attribution confirmée donne accès au tempérament et à l’objectif du rôle. L’espace personnel du titulaire reflète son attribution. La passation clôt cet accès et replace le rôle en réserve. Les actes, biens et relations conservent leurs identifiants.

Le statut d’interprète est indépendant des titres, sièges, métiers, patrimoines et mandats. Pour un titulaire rapproché dont la fiche est privée, l’ouverture du casting est visible uniquement dans son espace privé. La Grande Bibliothèque, les cartes d’arbre et la Couronne suivent les visibilités du registre.

## Recette et publication

`npm test` comprend les contrôles de données, l’import rejouable, la conservation de l’historique, les attributions concurrentes et la restauration dans deux bases neuves. Après `npm run build` et l’installation de Chromium, exécuter `DYNASTIES_BROWSER=1 node --import tsx --test tests/dynasties-612.test.ts` pour la navigation mobile et bureau et les accès public, joueur et régie. Pour répéter ces contrôles avec les annexes locales, fournir leurs chemins avec `DYNASTIES_PUBLIC` et `DYNASTIES_REGIE`. La recette crée toujours sa propre base éphémère.

Avant toute diffusion, obtenir la validation éditoriale de la famille impériale, des six dirigeants et des notices. Refaire l’audit sur la campagne cible, archiver le commit et les correspondances approuvées, puis exporter une sauvegarde privée avec `npm run db:backup -- export /chemin/sauvegarde-avant.json`. La sauvegarde opérationnelle contient des données de compte et de casting. En cas de retour arrière, restaurer cette copie dans une base neuve migrée du même type via `npm run db:backup -- restore /chemin/sauvegarde-avant.json`, vérifier les effectifs et les droits, puis basculer le service sur la base validée. Coordonner cette bascule avec la régie pour préserver les actes enregistrés depuis la sauvegarde. Vérifier la révision effectivement servie et les parcours publics et privés après la publication.

## Correctif de lecture V1.2

L’arbre d’une Maison rassemble les enfants communs d’une union reconnue même si leurs fiches appartiennent à une troisième Maison. Les filiations, adoptions et relations de cour suivent chacune leurs actes. La navigation ascendante et descendante utilise les seuls liens reconnus dont les deux fiches sont visibles, avec une profondeur maximale de quatre générations par consultation.

La migration 111 ajoute trois champs facultatifs aux actes familiaux. La date RP et la convention de transmission passent par la proposition et la reconnaissance du registre. La migration ne remplit aucune date, ne renomme aucun personnage et ne change aucun acte. Les trois renommages et les clauses proposées dans le dossier V1.2 demandent une validation éditoriale sur le registre de référence. Les commandes de recherche et les pistes de Régie relèvent des lots complémentaires de l’Atelier.
