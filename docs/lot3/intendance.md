# Lot 3 · Les Mondes et l’économie

## Première version d’essai, 2 décembre 2026

Depuis **Ma Maison**, ouvrir **Intendance et dépôts**. Le personnage retrouve sa bourse. Le titulaire du titre de Maison et les intendants mandatés accèdent au trésor, aux stocks de chaque fief, à la production reçue et aux charges. Les conseillers disposent d’un accès en lecture. La régie peut accorder ou révoquer un mandat d’intendance à un membre actif.

| Espace | Opérations disponibles |
| --- | --- |
| Intendance | Consulter la production effectivement inscrite, les pertes de surplus, les capacités et les stocks disponibles ou réservés. Acheter jusqu’à 2 V et 2 A par Maison et par cycle, à 3 C l’unité. Préparer une réparation à 2 C et 1 A, ou un entrepôt à 3 C et 2 A en Expansion. |
| Comptoirs | Négocier par missive, proposer un lot entier à prix libre, réserver son stock, acheter ou retirer l’offre. Une vente au même dépôt règle les crédits et change la propriété des matières en une transaction. Une offre collective requiert un mandat et Négoce. Les offres du pilote concernent les dépôts publics. |
| Convois | Sur deux fiefs titrés et contrôlés par la même Maison dans un système, réserver jusqu’à 8 unités de matières et 1 C pour le transport. Le mouvement se résout à la clôture. Un dépôt plein fait attendre le lot entier en transit. La remise reprend à une clôture ultérieure et les frais sont prélevés une seule fois. |
| Régie économique | Simuler l’ouverture, examiner les recettes et les excédents, ouvrir un cycle de 14 jours, geler les ordres, simuler la clôture puis publier le résultat correspondant. Le pilote accepte une clôture anticipée pour rejouer plusieurs cycles. |

La simulation utilise le même calcul que la publication dans une transaction annulée. La validation recalcule et compare l’empreinte du bilan. Le journal conserve les deux parties de chaque mouvement de crédits ou de matières. Une opération soumise deux fois avec des paramètres différents est refusée.

Les dotations sont reprises depuis les actes du lot 1. À l’investiture tardive d’une Maison, le volet physique est livré une fois au fief figurant sur l’acte. Le personnage, la Maison, les autres propriétaires du dépôt, les fonds séquestrés et le fret en transit gardent des soldes distincts. Les mondes historiques attendent leurs profils et titres datés avant toute production.

## Parcours vérifiés

Dans Chromium, la fondation existante des Veilleurs a reçu Aulnève. À la première ouverture, le trésor affichait 10 C et la bourse personnelle de la titulaire 3 C. Elle a acheté 1 V à 3 C sur son téléphone de test. L’intendance a affiché 7 C pour la Maison et 3 C pour le personnage. Le scénario poursuit avec une vente à un membre, une réparation effective à l’ouverture suivante et un convoi local vers un second fief accordé pour l’essai. Les comptes d’essai et les actes supplémentaires appartiennent exclusivement à la base temporaire.

[Écran mobile complet](intendance-mobile.webp) · [Vue sur ordinateur](intendance-ordinateur.webp)

La suite comprend 68 tests automatisés réussis et 25 vérifications de parcours dans Chromium. Les cas économiques portent notamment sur les doubles commandes, les offres concurrentes, la révocation d’un mandat, la confidentialité vis-à-vis d’un membre ordinaire, le gel du cycle, les plafonds de dépôt, le financement d’un ouvrage, son activation différée et la reprise d’une livraison après saturation. Une sauvegarde contenant cycles, écritures, offres, chantiers et convois a été restaurée sur une seconde base et comparée à l’original.

## Simulation sur 26 cycles

La simulation emploie une base PostgreSQL temporaire, 100 Maisons fictives, 100 personnages et 20 fiefs pour chacun des cinq profils. Chaque Maison possède un fief de référence. Aucun ordre de commerce, chantier ou mouvement de fret n’est injecté dans cette mesure de production. Les cas de concurrence et de transport sont exercés séparément. Chaque ouverture et clôture est simulée puis publiée.

| Ressource | Solde cumulé des propriétaires au terme des 26 cycles |
| --- | ---: |
| Crédits | 9 220 |
| Vivres | 1 040 |
| Alliages | 920 |
| Nacre noire | 280 |

Le contrôle indépendant des crédits donne 900 C de dotations et 8 320 C de production, soit 9 220 C. Les 40 fiefs produisant des vivres terminent à leur capacité de 20 V. Les 60 autres conservent leurs 4 V de départ, soit 1 040 V. Le calcul du scénario vérifie aussi les deux autres matières. Le journal compte 2 952 opérations et 5 240 lignes de mouvement. Sur cet environnement local, les 26 cycles ont pris 11,50 secondes, avec une médiane de 445 ms par cycle et un maximum de 553 ms. Cette mesure inclut simulations, gels et publications.

## Reproduire et restaurer

Exécuter depuis la racine du dépôt, avec les dépendances installées. Les tests et la simulation annuelle démarrent et suppriment leurs propres bases.

```sh
npm run typecheck
npm test
npm run build
npm run test:e2e
node --import tsx scripts/simuler-intendance.ts
```

Pour une campagne de test déjà configurée, appliquer la migration avec `npm run db:migrate`. Ouvrir `/regie/economie` avec un compte habilité en session de régie. Pour sauvegarder, utiliser `npm run db:backup -- export chemin.json`. Pour restaurer, cibler une base neuve migrée du même type et utiliser `npm run db:backup -- restore chemin.json`.

## Suite du lot

Les parcours ci-dessus sont disponibles en campagne de test. Les convois entre systèmes, le séquestre des ventes à distance, la consommation de Nacre des Passeurs, le commerce des dossiers des Explorateurs, les contrats de financement et les prélèvements votés restent à développer. Le transport local de cette version concerne les cargaisons d’une seule Maison. Les comptes des guildes, leurs budgets d’ouverture et les profils historiques seront configurés sur actes validés. Les échanges d’essai n’appliquent aucune taxe sur les ventes. L’ouverture aux joueurs fera l’objet de la recette du lot entier.

Source · Le Ludificateur, [« Lot 3 — Les Mondes et l’économie », cahier des charges opérationnel V0.1, 30 novembre 2026](https://docs.google.com/document/d/17Q2YR5xR4zp6XNeOLGfrwocjntdE6_I8H-EHcT3MjhY/edit). Règles joueurs · [Livre IV — L’Économie des Mondes, édition du 30 novembre 2026](../../data/books/regles-iv.json).
