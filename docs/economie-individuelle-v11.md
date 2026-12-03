# Outreciel · audit et simulation de l’économie individuelle V1.1

Audit du 3 décembre 2026 pour le cahier des charges du Ludificateur. Le périmètre de la simulation est le lot A. Les résultats décrivent des scénarios déterministes, avec des paramètres d’essai, sur une campagne fictive. [Cahier des charges V1.1](economie-individuelle-v11/cahier-des-charges.md)

## État de départ vérifié

Les révisions GitHub `main` `4d19864` et `apercu-firebase-lot-1` `45ce878` contiennent les mêmes migrations Wiki 018 et 019 et le même graphe public des Portes. Les moteurs `economy-ledger.ts` et `professional-exploration.ts` sont absents de ces deux révisions. La branche historique du pilote diverge de `main` de 14 commits d’un côté et 7 de l’autre. Le travail part de l’intégration des lots historiques et du Wiki au commit `201e372`. La présence d’une migration dans GitHub ne renseigne pas sur son application en hébergement. [Main](https://github.com/gkerckhofs-a11y/outremondes/commit/4d19864aa7d2ce55c4b940b16827f22c02a6c655) · [Aperçu](https://github.com/gkerckhofs-a11y/outremondes/commit/45ce878a1f5bef926ad522437cdb83507cde1aee) · [Comparaison du pilote historique](https://github.com/gkerckhofs-a11y/outremondes/compare/main...pilote-transversal-quatre-cycles) · [Base intégrée](https://github.com/gkerckhofs-a11y/outremondes/commit/201e372e1faaca4e9c86980d6d2e50aadaccf443)

L’application utilise PostgreSQL. L’aperçu App Hosting examiné démarre une base embarquée temporaire. Le pilote historique permet la clôture manuelle des cycles. Une commande d’expiration traite les réservations de mondes. Une campagne qui garantit des arrivées et libérations sans connexion a besoin d’une base persistante et d’un ordonnanceur vérifié. [Démarrage de l’aperçu](https://github.com/gkerckhofs-a11y/outremondes/blob/45ce878a1f5bef926ad522437cdb83507cde1aee/scripts/apercu.ts) · [Guide du pilote](pilote.md)

## Matrice des écarts

| Lot V1.1 | Code réutilisable dans le pilote intégré | Écart V1.1 | Risque ou dépendance à vérifier |
| --- | --- | --- | --- |
| A · Comptes et redistribution | `eco_operations` et `eco_moves` tiennent les crédits par propriétaire. Le moteur crédite les fiefs au cycle et enregistre la dotation unique de 3 C par personnage. L’autorité d’intendance existe. | Distribution personnalisée par Lord/Lady ou Argentier mandaté, exclusivité métier pour les lettres de crédit, vérification ciblée de la couverture, budget PA et épreuves de seuil. | Conserver `BANQUIER_COURTIER`, les dotations historiques et les écritures. Distinguer vérification, engagement et paiement. Figer les règles du cycle et préserver les paiements déjà engagés. [Registre](../lib/economy-ledger.ts) · [Cycle](../lib/economy-cycle.ts) · [Activation](../lib/characters.ts) |
| A · Métiers et Wiki | 18 métiers et 25 rubriques, dont neuf ouvertes selon le métier. Coauteurs, relectures indépendantes, mandat `illustrer` de scope `arts` et images rattachées aux éditions. | Synchroniser libellés, fiches, lectures et renvois pour les parcours livrés. Le Novice reste dans `DESSERVANT`. | Tester l’écriture directe, la révocation, la confidentialité et les sauvegardes. Une compétence commune ou la propriété d’un objet ne donne aucun droit éditorial. [Droits Wiki](../lib/wiki.ts) · [Signatures](../lib/wiki-editorial.ts) · [Tests Wiki](../tests/wiki.test.ts) |
| B · Possessions, échanges et QR | Commandes professionnelles, séquestres et remise. Missives privées. Supports QR par rencontre, lectures distinctes selon les droits. | Instances et lots transversaux, propriété et provenance, cadeaux, ventes, trocs et QR de consultation d’un objet. | Un seul propriétaire par instance. Refus et expiration libèrent les fonds. Réemployer les transports et la confidentialité des missives. [Commandes](../lib/professional-contracts.ts) · [Missives](../lib/politics.ts) · [QR](../lib/encounter-qr.ts) |
| C · Voyages et exploration | Calcul des routes, Atlas public et IDs existants. Fret stratégique local. Pistes privées, études à deux, reconnaissance et cessions de dossiers. | Localisation du personnage, réservation du voyage civil et règlement, sites interactifs, tirages stables et collecte. | La localisation initiale, les durées, autorisations, tarifs et la consommation de Nacre restent à cadrer. Préserver le fret et les mouvements militaires. [Atlas](../lib/atlas.ts) · [Réseau](../lib/gate-network.ts) · [Fret](../lib/economy-freight.ts) · [Exploration](../lib/professional-exploration.ts) |
| D · Santé et Alchimie | Les rencontres permettent des soins de jeu confirmés. Les chapitres gèrent la garde, la communion et la Nacre dans leur périmètre. | États persistants entre rencontres, spécialisation réservée au Médecin, recettes, fabrication et partage consenti. | Confidentialité de la santé, validation des effets et règles de Nacre. Aucun droit Wiki médical implicite. [Soins](../lib/encounter-treatment.ts) · [Chapitres](../lib/professional-chapters.ts) |
| E · Artisanat et Sciences | Laboratoires, droits d’accès, recherches, modèles documentaires et séquestres. | Plans versionnés, ressources et objets individuels, fabrication et entretien. | Conserver le modèle facturé à l’engagement. Évaluer les coûts et capacités avant ouverture. [Sciences](../lib/professional-sciences.ts) |
| F · Cour et établissements | Établissements, œuvres, reconnaissances artistiques, salons et mandats existent dans le pilote. | Propriété et cessions d’œuvres physiques, sociétés complètes, enchères, pseudonymes du Livre des Rumeurs, actes métier manquants. | Distinguer l’œuvre possédée, sa publication et l’effet de prestige. Garder les circuits Wiki et canon. [Arts](../lib/professional-arts.ts) · [Salons](../lib/professional-salons.ts) · [Règles de publication](../lib/publication.ts) |
| G · Corsaires PNJ | Consentement et arbitrage des rencontres, transactions de séquestre et notifications privées réutilisables. Le résolveur de guerre traite les prises terrestres. | Compagnies et mandats secrets, incident opt-in, capture, rançon, libération et échéance automatique. | Consentement indépendant du paiement. Un seul règlement. Libération même sans connexion. Secret du commanditaire dans toutes les projections. Plafonds, probabilités et répartition à valider. [Rencontres](../lib/encounter-missions.ts) · [Guerre](../lib/war-resolver.ts) |
| H · Régie et intégration | Versions canoniques, modèles de missions et de recherche, prévision et publication du bilan, transactions sérialisées et sauvegarde. | Éditeurs typés, paramètres d’essai, échéances récupérables, sauvegarde des nouvelles entités et recette transversale. | Garder les versions engagées. En pause, terminer les règlements, restitutions et libérations dus. Ajouter les entités à la sauvegarde et démontrer la restauration. [Régie économique](../lib/economy-cycle.ts) · [Sauvegarde](../lib/backup.ts) |

Le lot A peut être construit derrière des flags de campagne. Les lots B à H demandent leur modèle, leur recette et les paramètres adoptés à leur tour. Le tarif civil, le coût de Nacre, les durées et rendements, les effets de recettes, les plafonds de prestige et la répartition des rançons restent des arbitrages. La limite de 48 heures et les montants d’exemple de 8 C et 3 C sont des propositions du cahier. [Sections 17, 18 et 20 du cahier](economie-individuelle-v11/cahier-des-charges.md)

## Simulation initiale du lot A

La simulation rejoue 16 cycles de 14 jours, soit 224 jours fictifs. La graine `20261203` et ses deux valeurs suivantes produisent les plans des trois cohortes. Dans chaque cohorte, les mêmes personnes, présences et demandes sont rejouées avec 10, 14 et 18 PA. Les profils de production et capacités de dépôt viennent de `economy-rules.ts`. Les coûts PA viennent des paramètres par défaut du lot A. Les résultats s’appuient sur un modèle indépendant, reproductible sans PostgreSQL. [Simulation](../scripts/simuler-economie-individuelle.ts) · [Profils](../lib/economy-rules.ts) · [Coûts PA](../lib/individual-modules.ts)

### Hypothèses d’essai

- Chaque Maison possède un fief de référence et conserve son contrôle pendant la période. Les dotations déjà prévues fournissent 6 C au trésor, 4 V, 2 A et 1 N au fief, et 3 C à la première activation d’un personnage. Un groupe de personnages historiques est repris à 0 C, sans redotation. Les fiefs stériles ne produisent rien. Le modèle garde les capacités courantes et comptabilise les excédents physiques. Aucun revenu supplémentaire ni prélèvement sur les crédits n’est simulé. [Fondation](../lib/founding.ts) · [Dotation personnelle](../lib/characters.ts) · [Production du cycle](../lib/economy-cycle.ts)
- Les Maisons se répartissent à parts égales entre des décisions de verser 0 %, 25 % ou 75 % de leur revenu courant. Le scénario distribue les crédits un par un aux membres inscrits à l’ouverture qui en ont le moins. Ce choix représente une politique d’essai et ne fixe pas de règle aux joueurs.
- Les 18 métiers sont représentés. La présence est tirée dans quatre profils dont les probabilités journalières d’activité sont de 0 %, 16 %, 40 % et 74 %. Une séance très active a une chance sur quatre de produire une seconde demande. Les demandes simulées sont des engagements abstraits et suivent un ensemble pondéré de commandes, études, analyses, œuvres et recherches. Elles sont examinées dans l’ordre déclaré. Une demande refusée ne consomme aucun point et la suivante peut être moins chère.
- Chaque nouveau personnage reçoit tous les PA de sa variante au cycle d’arrivée, avec des jours disponibles réduits en cas d’entrée tardive. Aucun report de PA. Cette option reprend le traitement actuel du pilote et reste un paramètre à évaluer avec une autre règle d’arrivée. [Ouverture et arrivée en cours de cycle](../lib/individual-pa.ts)

| Cohorte | Maisons | Membres par Maison | Personnages | Arrivées en cours de cycle | Reprises à 0 C | Profil toujours absent |
| --- | ---: | --- | ---: | ---: | ---: | ---: |
| Petite | 6 | 5 ou 7 | 36 | 4 | 10 | 1 |
| Moyenne | 18 | 6, 8 ou 10 | 144 | 21 | 24 | 19 |
| Grande | 48 | 8, 10 ou 12 | 480 | 78 | 65 | 42 |

### Crédits et stocks après 16 cycles

La petite cohorte crée `6 × 6 + (36 − 10) × 3 + 5 × 4 × 16 = 434 C`. Sur chacun des 144 relevés, les crédits des Maisons et des personnages égalent les créations cumulées, et aucun solde ni budget de PA ne devient négatif. Les volumes distribués restent les mêmes dans les trois variantes PA, à politique et solde comparables.

| Cohorte | C créés | C distribués | C dans les Maisons | C chez les personnages | Personnages à 0 C | N produite | N en excédent | N en stock |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Petite | 434 | 112 | 244 | 190 | 3 | 64 | 55 | 15 |
| Moyenne | 1 428 | 320 | 748 | 680 | 7 | 256 | 220 | 54 |
| Grande | 4 029 | 832 | 1 952 | 2 077 | 26 | 640 | 550 | 138 |

Avec les dotations initiales, les stocks finaux de Nacre se réconcilient. Dans la cohorte moyenne, `18 + 256 − 220 = 54 N`. La saturation observée est celle d’un scénario sans consommation de Nacre. Elle ne permet pas de choisir le barème destiné aux Passeurs, à la communion, à la recherche ou à l’Alchimie.

### Sensibilité des PA

| Cohorte | PA par cycle | Demandes | Demandes refusées | Part refusée | PA dépensés | Personnages-cycles à budget épuisé |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Petite | 10 | 3 366 | 1 398 | 41,53 % | 4 116 | 235 |
| Petite | 14 | 3 366 | 969 | 28,79 % | 5 284 | 183 |
| Petite | 18 | 3 366 | 662 | 19,67 % | 6 134 | 139 |
| Moyenne | 10 | 12 826 | 5 586 | 43,55 % | 15 188 | 938 |
| Moyenne | 14 | 12 826 | 3 996 | 31,16 % | 19 365 | 705 |
| Moyenne | 18 | 12 826 | 2 825 | 22,03 % | 22 578 | 546 |
| Grande | 10 | 42 549 | 18 076 | 42,48 % | 51 562 | 3 031 |
| Grande | 14 | 42 549 | 13 051 | 30,67 % | 65 077 | 2 257 |
| Grande | 18 | 42 549 | 9 264 | 21,77 % | 75 848 | 1 755 |

```mermaid
xychart-beta
    title "Demandes refusées dans la cohorte moyenne"
    x-axis ["10 PA", "14 PA", "18 PA"]
    y-axis "Pourcentage arrondi" 0 --> 50
    bar [44, 31, 22]
```

À 14 PA, **504 personnages-cycles** avec une demande et un solde de 0 C ont pu engager leur première activité abstraite. Les 175 personnages-cycles qui ont ensuite épuisé leurs PA avec 0 C montrent que les deux contraintes peuvent se cumuler. Cette première action est possible par construction dans le scénario, car les demandes ont un coût d’au plus 7 PA et aucun prix monétaire n’est évalué. Le résultat motive des parcours à tester en jeu avec des prix et droits réels, particulièrement dans les Maisons sans versements.

### Suivi cycle par cycle · cohorte moyenne, 14 PA

| Cycle | C créés | C distribués | C Maisons | C personnages | Arrivées tardives | Personnages à 0 C | PA dépensés | Demandes PA refusées |
| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 1 | 465 | 20 | 148 | 317 | 0 | 11 | 1 035 | 205 |
| 2 | 69 | 20 | 188 | 346 | 3 | 9 | 1 049 | 194 |
| 3 | 75 | 20 | 228 | 381 | 5 | 8 | 1 108 | 216 |
| 4 | 75 | 20 | 268 | 416 | 5 | 7 | 1 187 | 236 |
| 5 | 69 | 20 | 308 | 445 | 3 | 7 | 1 214 | 252 |
| 6 | 75 | 20 | 348 | 480 | 5 | 7 | 1 265 | 239 |
| 7 | 60 | 20 | 388 | 500 | 0 | 7 | 1 236 | 229 |
| 8 | 60 | 20 | 428 | 520 | 0 | 7 | 1 250 | 243 |
| 9 | 60 | 20 | 468 | 540 | 0 | 7 | 1 238 | 275 |
| 10 | 60 | 20 | 508 | 560 | 0 | 7 | 1 263 | 283 |
| 11 | 60 | 20 | 548 | 580 | 0 | 7 | 1 282 | 261 |
| 12 | 60 | 20 | 588 | 600 | 0 | 7 | 1 257 | 262 |
| 13 | 60 | 20 | 628 | 620 | 0 | 7 | 1 226 | 285 |
| 14 | 60 | 20 | 668 | 640 | 0 | 7 | 1 260 | 293 |
| 15 | 60 | 20 | 708 | 660 | 0 | 7 | 1 224 | 257 |
| 16 | 60 | 20 | 748 | 680 | 0 | 7 | 1 271 | 266 |

```sh
node --import tsx scripts/simuler-economie-individuelle.ts
node --import tsx scripts/simuler-economie-individuelle.ts --detail > simulation-economie-v11.json
```

La deuxième commande produit les 144 relevés ainsi que les stocks V/A/N, les excédents et les demandes faites à 0 PA. Deux exécutions détaillées consécutives ont donné un JSON identique pour l’empreinte `2ffda7c1e58c27e82b90221fc8354abf0ffd55bbe334cbeb3e425f3f17ee0029`.

Les coûts stratégiques (guerre, projets et fret), les prix et les revenus des métiers, les voyages, les soins, les consommations de Nacre, le prestige et les corsaires restent hors de cette simulation. Les hypothèses de présence et de demande ne proviennent pas d’une campagne avec des joueurs. Le taux de refus à 14 PA justifie de mesurer la fréquence réelle des demandes et les combinaisons par métier avant de choisir un barème. Des simulations couplées au moteur transactionnel accompagneront les lots qui introduiront ces effets.

## Lot A intégré au pilote

| Parcours | Accès et effet |
| --- | --- |
| Bureau de l’Argentier | Depuis `/jeu/intendance?vue=argentier`, le Lord ou la Lady prépare un versement et peut déléguer un plafond par cycle à un Argentier actif de sa Maison. La confirmation relit la version du brouillon, l’appartenance des bénéficiaires, le mandat et la capacité du trésor après séquestres et charges prioritaires. Un modèle nommé ouvre un nouveau brouillon. Le grand livre et les notifications enregistrent les versements. |
| Points d’activité | Le terminal affiche la dotation du cycle et les PA disponibles, réservés et dépensés. Le pilote teste 14 PA à l’ouverture ou à l’arrivée d’un personnage actif. Le budget se renouvelle sans report. Les réservations des actes professionnels sont réglées ou restituées avec les actes historiques. La continuation d’une recherche en cours garde le coût de son premier engagement. |
| Lettres de crédit | L’Argentier enregistre une opération et désigne les financeurs personnels, le bénéficiaire et le vérificateur. Chaque financeur signe sa part. L’émission place les crédits en séquestre. Le QR authentifié répond au seul vérificateur par un résultat de couverture de l’opération fixée. La révocation et l’échéance libèrent les fonds. Les lettres financées par une Maison et le règlement effectif d’une opération sont à intégrer avant extension du bureau. |
| Catalogue et droits | Le libellé Argentier se lit sur la fiche et dans les livres. L’identifiant `BANQUIER_COURTIER` et la redirection de l’ancienne adresse assurent la continuité avec les profils existants. Le parcours du Novice figure sous Desservant. Les 18 métiers, leurs compétences et les neuf domaines rédacteurs du Wiki ont des contrôles de non-régression. |

### Réglages et exploitation

Les migrations 020 à 023 ajoutent les réglages, les écritures de PA, les distributions et les lettres dans le pilote PostgreSQL. Un nouveau pilote démarre avec les trois modules fermés. Dans `/regie/economie-individuelle`, la régie choisit les modules et les barèmes pour le prochain cycle. La simulation d’ouverture chiffre la dotation. La validation fige les réglages de ce cycle. L’acte ferme quand le cycle cesse d’accepter des opérations.

Le pilote se lance en suivant le [guide du pilote](pilote.md) sur une base d’essai dédiée. Le passage de `main` au pilote complet exige une répétition de migration séparée avec sauvegarde. Les migrations historiques 011 à 017 se trouvent entre celles du tronc commun et les migrations Wiki.

`npm run db:expire` traite les réservations de mondes et les lettres échues lorsqu’un cycle peut encore recevoir les écritures. L’ouverture suivante solde celles dont la restitution était en attente entre deux cycles. La commande peut être raccordée à un ordonnanceur sur un hébergement persistant. L’accès au scan cesse dès l’échéance.

### Recette logicielle

`npm run typecheck` et `npm test` réussissent. La dernière exécution locale compte **156 tests réussis**, incluant les refus de mandat, la concurrence et le rejeu, la compatibilité des profils et du Wiki, ainsi que l’export puis la restauration dans une base différente. Les tests spécialisés sont accessibles avec `npm run test:individuel`.

La recette Chromium a utilisé sept personnages fictifs et deux Maisons. La régie a simulé puis ouvert le cycle et rejoué l’ouverture sans redotation. L’Argentier mandaté a versé 1 C et 4 C aux deux bénéficiaires. Un financeur a signé une lettre, puis 2 C ont été réservés à l’émission. Le QR rendu dans l’interface a été décodé. Le vérificateur désigné a reçu la réponse de couverture, un autre compte a reçu un refus et une relecture a laissé le grand livre identique. Le serveur et PostgreSQL ont redémarré sur la même base. Une sauvegarde a ensuite été restaurée sur une autre base migrée et réconciliée avec les comptes, PA, distributions et lettres de la campagne.

[Terminal sur téléphone](economie-individuelle-v11/terminal-points-activite-mobile.webp) · [Distribution sur téléphone](economie-individuelle-v11/argentier-distribution-mobile.webp) · [Vérification de la couverture](economie-individuelle-v11/lettre-credit-verification-mobile.webp)

Les possessions, les échanges avec objets, les voyages, l’Alchimie, l’artisanat et les corsaires restent des lots distincts avec leurs propres critères de recette. Les règles publiques de production et le déploiement Firebase relèvent d’un passage ultérieur après validation des barèmes et du fonctionnement sur une base persistante.
