# Outreciel V5.1.11 · Mon personnage et son Nexus

Recette du 10 décembre 2026 à partir de `publication-pilote-firebase`, version
`build-2026-12-10-003` (`a003911880673cd9f8217024b3fba62eb0fe1c00`).
Les personnages, comptes, actes et souvenirs de recette sont fictifs et
créés sur des bases PostgreSQL isolées. La branche locale
`patch/v5.1.11-personnage` est livrée sous forme de diff. La mise en
service attend la validation.

## Les sept onglets

| Onglet | Sources et actions |
| --- | --- |
| Identité | Fiche et portrait existants, aperçu de la fiche publique avec le même filtre que l’annuaire, demandes de cycle de vie et clôture. L’édition et les mises à jour partielles préservent la publication tant que le formulaire ne demande pas explicitement un changement de visibilité. |
| Nexus | Portefeuille, historique, engagements et transferts du registre d’Aura, accès existants à l’Oracle, au recueil et à la Bibliothèque. |
| Patrimoine | Crédits personnels, comptes et inventaires existants, transactions et accès aux échanges selon les droits. Les comptes de Maison restent dans leurs espaces collectifs. |
| Carrière | Métier, compétences acquises et apprentissages existants, ateliers, professions, voyages et exploration. |
| Dignités | Titres féodaux reliés à leur acte, nominations et commissions impériales, charges du Souffle et chevalerie. Le rang précis apparaît quand sa source l’établit. |
| Lignage | Cercle familial issu des liens reconnus, démarches de consentement et de reconnaissance existantes. |
| Chroniques | Récit privé, frise des actes reconnus et journal. La frise lit les registres d’activation, de reconnaissance, des fonctions impériales, récompenses, rencontres et liens familiaux. |

Le journal reste accessible au titulaire. Il devient consultable en lecture
seule après clôture du Nexus. Le partage transmet une copie par missive à un
correspondant autorisé, après confirmation. L’original et l’association à un
acte restent dans le journal. Les souvenirs restent hors de l’index de
l’Oracle.

## Anciens liens et retours

| Ancien lien ou dossier | Destination et retour |
| --- | --- |
| `/personnage`, `?onglet=fiche` | Identité |
| `/personnage?onglet=modifier` | Identité → édition. Après enregistrement ou conflit de révision, retour à l’édition. |
| `/personnage?onglet=competences`, `/jeu/metier` | Carrière |
| `/personnage?onglet=titres` | Dignités |
| `/personnage?onglet=famille` | Lignage. Les actions familiales proposées ici reviennent à Lignage. |
| `/personnage?onglet=patrimoine` | Patrimoine |
| `/jeu/patrimoine` | Nexus lorsque l’Aura est active, Patrimoine autrement pour le personnage actif. |
| Possessions, intendance personnelle | Contexte Patrimoine. |
| Ateliers, professions, voyages, exploration ouverts depuis Carrière | Contexte Carrière par `origine=personnage`, y compris au retour des formulaires du même dossier. |
| Santé ouverte depuis Identité | Contexte Identité. |
| Oracle, Révélations et Livre du Souffle ouverts depuis Nexus | Accès existants avec lien de retour vers Nexus. |

## Captures de recette

| Vue | Ordinateur, 1 440 px | Mobile, 390 px |
| --- | --- | --- |
| Fiche avant le patch | [Avant](personnage-v511/avant-1440.webp) | [Avant](personnage-v511/avant-390.webp) |
| Identité | [Ordinateur](personnage-v511/identite-1440.webp) | [Mobile](personnage-v511/identite-390.webp) |
| Nexus | [Ordinateur](personnage-v511/nexus-1440.webp) | [Mobile](personnage-v511/nexus-390.webp) |
| Patrimoine | [Ordinateur](personnage-v511/patrimoine-1440.webp) | [Mobile](personnage-v511/patrimoine-390.webp) |
| Carrière | [Ordinateur](personnage-v511/carriere-1440.webp) | [Mobile](personnage-v511/carriere-390.webp) |
| Dignités | [Ordinateur](personnage-v511/dignites-1440.webp) | [Mobile](personnage-v511/dignites-390.webp) |
| Lignage | [Ordinateur](personnage-v511/lignage-1440.webp) | [Mobile](personnage-v511/lignage-390.webp) |
| Chroniques et frise | [Ordinateur](personnage-v511/chroniques-1440.webp) | [Mobile](personnage-v511/chroniques-390.webp) |
| Journal | [Ordinateur](personnage-v511/journal-1440.webp) | [Mobile](personnage-v511/journal-390.webp) |
| Édition de l’identité | [Ordinateur](personnage-v511/modifier-1440.webp) | [Mobile](personnage-v511/modifier-390.webp) |

## Vérifications et limites

- `npm run typecheck` et `npm run build` réussis.
- `npm test` a validé 377 tests sur 378, avec un test navigateur de l’Atelier
  désactivé par défaut et relancé séparément avec succès. Une dernière
  vérification ciblée a également testé le partage d’un souvenir portant
  un titre de 120 caractères.
- `node --import tsx scripts/recette-personnage.ts` réussi sous Chromium.
  Sept onglets à 360, 390, 768, 1 280 et 1 440 px sans débordement horizontal,
  vérification du passage entre onglets au clavier, d’un titre long à 360 px,
  de l’onglet actif, des anciens liens, du retour navigateur,
  du rechargement, de l’édition et de la publication partielle, du journal,
  de l’échappement HTML, de l’isolement entre joueurs, de l’envoi à un
  correspondant et du retrait d’une demande de décès.
- `npm run test:e2e` réussi, 32 parcours, dont la fondation, la fiche publique,
  les échanges et la persistance après redémarrage.
- `npm run test:professions` et `npm run test:commerce` réussis, avec
  neuf et quatre parcours respectivement. L’atelier des lignages a aussi
  passé sa vérification navigateur activée par `DYNASTIES_BROWSER=1`.
- Les 21 tests ciblés couvrent aussi les révisions obsolètes, la répétition
  d’une requête, le refus d’un accès tiers et d’un destinataire non admissible,
  l’absence d’opération économique et la sauvegarde/restauration du journal.
- Avec 1 200 souvenirs fictifs, les pages 1, 2 et 100 présentent les entrées
  attendues et la page 101 est vide. En local, sur la même base de recette
  et 16 requêtes alternées par route après quatre requêtes de chauffe,
  la médiane de réponse avec lecture du HTML est passée de 23 à 20 ms sur
  `/personnage` (90e percentile de 35 à 32 ms). La page 100 du journal
  répond en 31 ms en médiane (90e percentile de 38 ms). Ces durées sont des
  mesures locales, sans estimation pour la production.
- La recette a utilisé Chromium et l’état sémantique de la navigation
  (`aria-current`). Un essai avec un lecteur d’écran reste à faire.
  Le rendu dans la session privée du concepteur n’a pas été inspecté.

## Sauvegarde et repli

La migration additive [127](../migrations/127-journal-personnage.sql) ajoute
la table du journal et son index. Elle a été exécutée deux fois sur la même
base isolée et le journal a été restauré sur une autre base de recette.
Une sauvegarde antérieure à la migration a aussi été restaurée sur le
schéma migré. La visibilité publique de la fiche a été conservée et le
journal a été initialisé vide.

Après validation, relever le build actif et produire une sauvegarde avec
la procédure habituelle avant le déploiement. Si un repli est nécessaire,
repointer Firebase App Hosting sur le build précédent, vérifié ici comme
`build-2026-12-10-003`. Conserver la table du journal et la sauvegarde du
nouveau schéma pour que les souvenirs saisis entre les deux bascules
restent récupérables. Le code précédent ignore cette table supplémentaire.
Vérifier ensuite le build servi et l’intégrité des comptes, des fiches et
des parcours personnels.
