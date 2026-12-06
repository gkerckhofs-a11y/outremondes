# Outreciel · pilote du cahier maître V3.0

Le pilote réunit le jeu personnel, la Table de guerre et la fiscalité dans la même campagne PostgreSQL. La régie ouvre un cycle, les joueurs prennent leurs décisions, puis la régie gèle les ordres, prévisualise les écritures et publie le résultat. Cette branche est destinée aux essais de conception.

Source fonctionnelle · [Le Ludificateur, cahier des charges maître V3.0, 6 décembre 2026](https://chatgpt.com/library?file_id=libfile_fde3_f-2f9db5037cf081918e782d7d11d77743_2ff0b48d75e88191bfbf80812f1744e2&account_id=personal). [Demande d’intégration du pilote](https://github.com/gkerckhofs-a11y/outremondes/pull/24).

## Voir les flottes et les légions

Depuis **Carte stratégique**, ouvrir **Voir les flottes et les légions en exercice**. Dans `/carte/manoeuvres`, choisir Valdrenn, Ordan ou Sereïm et toucher une formation pour la localiser. **Après la manœuvre** suit cette même formation après le passage des Portes et la résolution du combat sur Ronce. Les six formations et leurs effectifs appartiennent à cette simulation publique en lecture seule.

## Jouer la campagne de Ronce

Depuis **Découvrir**, ouvrir **Suivre la campagne fictive de Ronce** pour accompagner les Verrières d’Ilyne à Sélas sur trois cycles. L’exercice est accessible sans compte.

Pour essayer aussi le commandement et la publication d’un véritable cycle sur une base d’essai, utiliser une copie du dépôt avec Node 24 et exécuter les commandes suivantes. Le scénario crée sa propre base, ouvre l’application sur une adresse locale et affiche les identifiants temporaires du commandant. Il se ferme avec Ctrl+C.

```sh
npm ci
npm run build
npm run essai:cahier-v3
```

1. Se connecter avec le compte de l’essai. Ouvrir la **Table de guerre**, choisir **Meros**, puis **Ronce**. Le rapport du cycle 1 raconte l’arrivée de la Légion des Verrières de Valdrenn face aux Veilleurs de Ronce d’Ordan.
2. Choisir **Situation actuelle** pour inspecter les étendards, l’illustration de la planète et le commandement du cycle 2. Le commandant ouvre **Préparer et sceller un ordre**. La vue de projection affiche les informations publiques.
3. Dans **Archives de campagne**, choisir **Cycle 1**, puis **Relire le cycle**. Parcourir **Départ**, **Engagement** et **Bilan** pour suivre les formations, le contrôle du fief et le repli consigné. Ouvrir le **Guide du pilote** depuis la Table pour retrouver les autres bureaux.

Captures de l’application rendue par Chromium pendant la recette du 6 décembre 2026 · [Table de guerre sur ordinateur](recette-v3/table-de-ronce.webp) · [Bilan du cycle sur téléphone](recette-v3/bataille-ronce-mobile.webp) · [Repli de la légion dans l’exercice](recette-v3/ronce-repli.webp).

## Périmètre des essais

| Domaine du cahier | Accès et mécanismes raccordés |
| --- | --- |
| A · Argentier et inventaire | Comptes individuels et collectifs avec journal, distributions à plusieurs bénéficiaires, PA, lettres de crédit, possessions et provenances, marchés et échanges, missions, commandes et QR révocables. Le personnage agit sur sa bourse ou avec un mandat explicite. |
| A · Voyage et métiers | Présence civile, devis de trajet, prospection et composants. Plans et recettes versionnés, savoir individuel, apprentissage et transmission selon métier, réservation et restitution des composants, fabrication d’un objet traçable. Modèles de scènes de santé par édition, aperçus par rôle, publication programmée et consentements successifs. Le Calice individuel suit les signatures du chapitre et la dépense de Nacre stratégique lors de la communion. |
| A · Corsaires | Mandat d’une Maison à une compagnie PNJ, exposition par trajet, choix explicite avant le départ, tirage et capacité par mission, négociation, contribution en crédits, libération ou échéance avec remboursement. Les conditions sont affichées au voyageur. |
| B · Forces et économie | Cohortes et escadres identifiées, entretien, dissolution, recrutement et chantier, mandats et ordres secrets. Les unités se réorganisent avec capacité, stationnement et consentement du groupe d’accueil. Siège du bastion, combat simultané, repli, transport concordant, passage payé sur service effectif, blocus et occupation. |
| B · Diplomatie et renseignement | Traités bilatéraux, dons et prêts avec écritures, convois locaux ou entre deux systèmes adjacents, visa des Passeurs et remboursement réel, appui, prêt de commandement en station et cession de groupe. Rapport exact, contre-espionnage, pli privé sous couverture et Livre des Gloires. |
| C · Atlas | Neuf systèmes, douze correspondances actives. Sélection, zoom, vue liste, projection, ordre depuis le fief et lecture des mouvements publiés. Le serveur filtre les mondes réservés, les effectifs terrestres, les ordres et les informations du greffe selon le lecteur. |
| D · Fiscalité | Hommage direct signé, plafond de la clause, politique applicable par cycle, exemption et révocation. L’assiette tient compte des frais et de la contribution impériale effectivement due. Prévision du prochain cycle par fief au Conseil féodal et au Bureau de l’Argentier. Reçu pour les deux Maisons. Un tribut qui couvre la même obligation déduit le forfait déjà acquitté. |
| E · Recette | Migrations successives, contrôles d’accès et de rejeu, sauvegarde et restauration sur une deuxième base, campagne jouable avec illustrations réelles, mesures sur 26 cycles. |

[Parcours de vérification des archives et de la prévision féodale](recette-archives-et-fiscalite-v3.md).

### Paramètres de campagne

La régie prépare les paramètres dans `/regie/economie-individuelle` avant d’ouvrir le cycle. Le moteur en prend une copie versionnée à l’ouverture. Un formulaire rouvert avec un ancien mandat, cycle ou numéro de révision est contrôlé au moment de l’action. Les consultations des reçus et les remboursements déjà engagés suivent leur propre échéance.

| Activation | Effet dans le pilote |
| --- | --- |
| `distribution`, `pa`, `lettres` | Distribution de la trésorerie, points d’activité et lettres d’Argentier. |
| `possessions`, `exploration`, `voyages` | Registre des objets, sites de prospection et déplacements civils. |
| `ateliers`, `santé`, `corsaires` | Fabrication, dossiers fictionnels privés et rencontres de voyage volontaires. |
| `fiscalité` | Forfait plafonné à 0 ou 1 crédit par fief éligible. Une loi impériale publiée peut fixer une contribution distincte. |
| `cohortes`, `orbite` | Règles militaires du pilote et bureau des flottilles. Plafond de renforts réglable de 1 à 3 par fief, réglage d’essai de 2. |
| `assistance`, `renseignement`, `gloire` | Contrats entre Maisons, missions d’espionnage et prestige militaire. |

La variante de carte reste une étude au greffe. Avec 12 correspondances, la plus longue distance minimale entre systèmes est de 4 passages et la moyenne de 1,94. Avec 16, ces valeurs passent à 3 et 1,67. L’étude locale propose 179 liaisons et un degré maximal de 4, contre 1 048 paires possibles si toute planète d’un système est directement accessible. La carte officielle `/carte` s’ouvre sans connexion. Elle recense 145 emplacements dans neuf systèmes. Les 25 mondes historiques et les 96 mondes d’accueil ouverts y portent leur nom, y compris sans illustration. Les 24 réserves restent des signaux anonymes jusqu’à leur ouverture. Les possessions suivent les titres. Des hachures signalent un contrôle différent du titulaire ou un statu quo au dernier cycle publié. [Graphe de l’étude](../data/etude-adjacences-v3.json) · [Test de topologie](../tests/topologie-v3.test.ts).

## Résultats économiques sur 26 cycles

Chaque ligne compare deux campagnes créées avec les mêmes conditions. Cinq profils de fief, arbre féodal asymétrique avec une chaîne de douze Maisons, alternance des modes Expansion et Conservation et plafond d’essai de 96 premiers fiefs. Cinq titulaires versent 1 C par cycle s’ils peuvent conserver 2 C. Les ouvertures et publications des cycles 1 et 26 sont rejouées. Le bilan ressources, dépôts et séquestres est vérifié à chaque cycle. Les colonnes de soldes et de distributions indiquent **avec / sans impôt**.

| Maisons | Fiefs / attente | Impôts perçus et reversés | Trésors finaux (C) | Bourses finales (C) | Distributions effectuées | Cohortes finales |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 30 | 30 / 0 | 592 C | 1 898 / 1 922 | 220 / 196 | 130 / 106 | 24 / 24 |
| 60 | 60 / 0 | 1 210 C | 3 926 / 3 950 | 310 / 286 | 130 / 106 | 48 / 48 |
| 96 | 96 / 0 | 1 956 C | 6 376 / 6 400 | 418 / 394 | 130 / 106 | 77 / 77 |
| 120 | 96 / 24 | 1 956 C | 6 664 / 6 688 | 490 / 466 | 130 / 106 | 77 / 77 |

Dans le scénario de 120 Maisons, 6 664 + 490 et 6 688 + 466 donnent le même solde de **7 154 C**. Les 24 C de différence entre les bourses viennent de 24 distributions supplémentaires faites par les cinq titulaires selon la règle ci-dessus. Chaque crédit fiscal a rejoint le trésor du suzerain direct. Les 24 Maisons en attente de fief ont conservé leur place. Ces montants mesurent un scénario programmé. Ils ne mesurent ni les choix de 120 groupes de joueurs ni les prix qu’ils négocieraient. [Mesures PostgreSQL](recette-v3/simulations.json) · [Générateur des campagnes](../scripts/simuler-cahier-v3.ts).

## Contrôles de non-régression

Les 194 tests de départ et les 17 nouveaux essais militaires, financiers et de métiers ont réussi avant la réunion avec les archives de campagne. La branche commune couvre également les trois verdicts de Ronce et la prévision féodale. Les essais supplémentaires portent notamment sur l’absence de double facturation, les sièges, la réorganisation dans les deux domaines, le retour d’une escadre, les prêts bilatéraux, le visa d’un convoi rappelé, le secret d’un rapport d’espionnage et l’édition de santé attachée à une scène en cours. Les contrôles existants couvrent également les profils, les droits Wiki, les QR de possessions, les mandats et les restaurations antérieures. [Suites automatisées du dépôt](../tests).

La recette professionnelle de 100 Maisons sur 26 cycles a traité 312 commandes, dont 286 réglées et 26 remboursées. Le solde final des séquestres contrôlés est nul en crédits, alliages et Nacre. Sur les 25 mondes historiques, les neuf systèmes relient les 600 trajets civils orientés. Avec une bourse de 3 C et le tarif d’essai de 1 C par Porte, 576 de ces trajets (96 %) sont finançables dans le modèle à destinations équiprobables. [Charge des professions](../scripts/charge-professions.ts) · [Calcul des trajets](../scripts/simuler-voyages-civils.ts).

## Vérifier et restaurer

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:cahier-v3
npm run simuler:cahier-v3 -- 120
npm run simuler:cahier-v3 -- 120 --sans-impot
```

Remplacer 120 par 30, 60 ou 96 pour reproduire les autres lignes. Les tests de navigateur vérifient les ressources réellement servies, le panneau de Ronce, les ordres enregistrés dans la base, la projection à 390 pixels et la confidentialité du rôle spectateur. Les tests PostgreSQL rejouent les opérations financières et distinguent autorisation technique des Passeurs et accord de la Maison.

Pour sauvegarder une campagne d’essai, définir `CAMPAIGN_KIND=test` et `DATABASE_URL` vers la **base source**, puis exécuter la première commande. Pour restaurer, changer `DATABASE_URL` pour une **deuxième base vide** du même type et de la même version de règles, puis exécuter les deux dernières commandes. Choisir un chemin de sauvegarde neuf. L’export crée un fichier privé.

```sh
npm run db:backup -- export /chemin/prive/outreciel-v3.json
npm run db:migrate
npm run db:backup -- restore /chemin/prive/outreciel-v3.json
```

Le test de restauration compare les réservations de passage, le solde de Nacre et la position de la flottille après restitution. [Procédure exécutée en test](../tests/operations-orbitales.test.ts) · [Registre des tables et compatibilité](../lib/backup.ts).

## Points restant à valider ou à étendre

- **Décisions du concepteur** · fixer le forfait fiscal, les tarifs de traversée, le nombre de renforts, les durées, les risques corsaires et les effets extraordinaires après essai avec les joueurs. Décider séparément de quatre Portes supplémentaires et des routes locales.
- **Diplomatie** · les contrats de troupe portent sur un groupe entier. Le prêt porte sur des ordres en station. Les cessions partielles et le prêt itinérant avec choix contractuel du payeur restent à étendre.
- **Logistique** · les convois de ressources entre Maisons utilisent le fret local dans cette version. Le groupage commercial multi-contrats, les escales et l’allocation commune des passages civils et militaires demandent encore une recette dédiée.
- **Contenu de jeu** · la régie peut publier des plans et recettes et paramétrer des compagnies et écrire ses propres scènes de santé versionnées. Les quatre états de départ, le catalogue de contenus de chaque métier et leur équilibrage en GN restent à éprouver. Les pirates joueurs et indépendants appartiennent à une phase ultérieure selon A14.1.
- **Édition** · le Guide du pilote accompagne les nouveaux parcours. L’intégration des barèmes choisis dans les livres canoniques suit le circuit de publication éditoriale. Les chiffres ci-dessus proviennent de bases d’essai.
