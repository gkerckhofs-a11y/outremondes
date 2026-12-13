# Les Comptoirs de l’Imperium — V6.0, première tranche

Source : cahier des charges V6.0 du 13 décembre 2026 ; branche publication-pilote-firebase après PR 88 et 90.

## Implémentation de cette tranche
- 50 références stables, 27 fabrications fondatrices, 23 composants ; prix et raretés de référence et provenances proposées dans data/comptoirs-v60.json.
- Import explicite Régie des modèles et recettes dans les registres existants, sans dotation ni stock initial automatique. Un homonyme préexistant bloque l’import : rapprochement manuel nécessaire.
- Comptoir, quantités, prix, révisions et confirmation, achat sur portefeuille existant, mouvement économique et reçus atomiques, possession créée depuis le stock impérial autorisé ; aucun réassort automatique.
- Marché personnel et commandes simples réutilisent les offres existantes, enchères réutilisées ; QR de consultation des références et des offres publiques. Pas de débit par scan.
- Ateliers : réserve d’Aura, consommation unique à l’achèvement, annulation et libération, transformation par lots de trois ; deux savoirs gratuits par personnage qualifié. Les autres acquisitions sont transmises par la Régie. Les recettes anciennes sont conservées.
- Armure conventionnelle qualifiée à l’achat/fabrication. Baume et élixir de vigueur restaurent 1 ou 2 PV hors stase, sans deuxième coût d’Aura. Les autres effets demeurent scénarisés.
- Les trois anneaux sont des emplacements de registre non attribués. Achat libre et fabrication de cette référence interdits. Avant émission : inventaire des objets préexistants, adjudication, succession/découverte et qualification Nexus à intégrer.
- Livre des Comptoirs et premiers ajouts aux livres et aux règles III/IV. Les règles ne prétendent pas que les lots non développés sont en service.

## Activation
Ne pas activer en production. Recette isolée : CAMPAIGN_KIND=test et OUTRECIEL_COMPTOIRS_V60=1, migration 150, modules possessions/ateliers et Aura ouverts, puis import explicite de la Régie. OUTRECIEL_COMPTOIRS_PRODUCTION=1 active la fabrication. Les soins dépendent également du Nexus V1. S'assurer qu'aucun chantier actif ne reste bloqué avant de désactiver les options. Les quantités du JSON sont des propositions : la Régie doit décider et enregistrer chaque stock.

## Reste à réaliser (ne pas considérer V6.0 complète)
- Inventaire et intégration des 50 illustrations originales, association aux éditions des modèles ; mise en page imprimable des cartes GN.
- Enseignes (5 C), compagnies, trésoreries/biens propres, parts, vote, mandats ; commandes partielles et contrats pluricycles, dépôt-vente, prêts et Gazette commerciale.
- Transmission marchande des recettes, personnalisation des objets, inventions, politique détaillée des établissements.
- Concessions, sites de collecte et kits GN après validation des provenances.
- Testaments confidentiels, succession, adjudication des 3 anneaux, gestion des conflits.
- Observatoire complet du marché (actuellement agrégats des achats impériaux et productions fondatrices), revue éditoriale de tous les livres et du wiki.
- Effets de l'élixir de stase et du Poison du Voile restent différés ; aucune activation. Marché noir autonome et assurance différés.
- Les effets, seuils et stocks proposés non arbitrés ne doivent pas être activés sans confirmation.

## Recette bloquante
Compilation TypeScript/Next.js, migrations sur PostgreSQL vierge et depuis version publiée, sauvegarde/restauration, tests de non-régression des anciens ateliers et échanges. Tester le dernier stock concurrent, double soumission, refus solde insuffisant ou prix périmé, absence d’objet créé en cas de refus, fabrication et annulation, deux savoirs maximum, transferts d’équipement, restriction anneau, soins à zéro PV et à PV max, expiration de la stase, QR invalides et confidentialité des offres. Vérifier l’affichage mobile et la lecture des livres. Ne pas fusionner automatiquement.
