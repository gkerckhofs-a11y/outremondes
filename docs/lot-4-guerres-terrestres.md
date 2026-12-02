# Les Guerres de l’Imperium

Première tranche du lot 4, campagne terrestre isolée du 2 décembre 2026. Deux Maisons se disputent quatre fiefs du système fictif des Verrières. Le scénario utilise le terminal, les personnages, les titres et les comptes ordinaires du jeu. Il illustre notamment la différence entre le titulaire d’un fief, la Maison qui le contrôle et le propriétaire des vivres qui y sont déposés.

Référence éditoriale du Ludificateur, 30 novembre 2026. Le paragraphe 1.5 prévoit la réception du noyau en campagne isolée avant l’ouverture d’un pilote. [Cahier des charges du lot 4](https://docs.google.com/document/d/1CkkEJid2CNHYsgKhhmxK9czJLu8MR4eK8sxqrD6MVJc/edit) · [Livre V du jeu](../data/books/regles-v.json) · [Compétence Commandement](../data/books/regles-iii.json)

## Jouer la campagne des Verrières

Avec Node 24 et les dépendances du projet installées, exécuter les commandes suivantes depuis la racine du dépôt.

```sh
npm run build
npm run essai:guerres
```

Le terminal affiche l’adresse locale et les accès temporaires de quatre personnages fictifs. L’essai utilise sa propre base PostgreSQL. Ouvrir des profils de navigateur distincts pour jouer plusieurs rôles. Ctrl+C ferme la campagne et efface cette partie.

1. Entrer comme capitaine d’Ambre et ouvrir **Ma Maison → Conseil de guerre**. La garnison de Calcédoine compte une légion. Choisir **Attaquer → Cendre**, conserver Calcédoine comme dépôt et sceller l’ordre. Le prochain envoi remplace cette version jusqu’au gel.
2. Entrer comme Lord d’Opale pour préparer la réponse de sa Maison ou conserver **Tenir**. Le capitaine d’Ambre peut communiquer sa référence de groupe à un allié qui choisit de lui apporter son soutien.
3. Depuis **Régie des guerres → Cycles, simulation et publication**, geler le cycle, simuler la clôture, puis publier le bilan. L’aperçu conserve les comptes et les positions en l’état jusqu’à la publication.
4. Retourner aux **Rapports** d’Ambre. Dans le scénario initial, une attaque solitaire de Cendre restée vide donne une victoire de 1 à 0. Ambre dépense un crédit d’entretien, un de mobilisation et un d’occupation. Opale conserve son titre et les stocks déjà déposés. L’ouverture du cycle suivant inscrit les revenus d’occupation au compte d’Ambre si elle conserve le contrôle.

[Ordre sur téléphone](recette-lot-4/ordre-mobile.webp) · [Rapport après la prise de Cendre](recette-lot-4/rapport-maison.webp)

## Fonctions livrées en essai

| Domaine | Comportement observable |
| --- | --- |
| Conseil de guerre | Le greffe enregistre la référence d’une décision déjà adoptée et son enveloppe pour le cycle. Le titulaire peut agir ou nommer un officier et un suppléant de sa Maison dotés de Commandement. La révocation avant le gel est prise en compte. |
| Ordres | Tenir, Défendre, Marcher, Attaquer et Soutenir. L’officier choisit le dépôt, la priorité budgétaire, jusqu’à deux replis et le classement des soutiens. Le serveur refuse le remplacement d’une version devenue obsolète. |
| Carte | Uniquement les fiefs titrés et ouverts sélectionnés pour le scénario. Les participants connaissent le nom des fiefs et leur état territorial. Chaque Maison consulte ses garnisons. Les opérations portent sur un seul système à la fois. |
| Intendance | La dotation fondatrice fournit une seule légion. L’entretien coûte 1 crédit et 1 vivre par unité et cycle. Une ration locale peut couvrir le vivre de la première légion stationnée sur son fief industriel ou minier. Deux impayés consécutifs dissolvent l’unité. |
| Projets | L’intendance recrute une légion pour 2 crédits et 2 alliages, construit une fortification pour 4 crédits et 3 alliages, ou répare selon le barème du lot 3. Ces projets partagent son créneau par fief et prennent effet à l’ouverture suivante. |
| Batailles | Les attaques sont sélectionnées par vagues. Les attaques réciproques ou circulaires forment des rencontres. Au plus deux groupes soutiennent un camp. Une égalité entre attaquants ne confère aucun contrôle. |
| Après la bataille | Les pertes portent sur les unités entretenues. Les deux choix de repli sont traités simultanément en deux passages. Une marche ne gagne aucun territoire. L’occupation demande une présence entretenue et un crédit par cycle. |
| Confidentialité et reprise | Le gel enregistre les habilitations et le terrain. Les ordres adverses ne figurent pas dans la page du joueur. Les rapports sont publiés par Maison. Le bilan à blanc, l’empreinte de validation, la publication idempotente et la restauration reprennent les mécanismes du lot 3. |

## Recette reproductible

| Vérification | Couverture |
| --- | --- |
| `npm test` | Tests du dépôt. Les cas terrestres comprennent les 3 125 graphes possibles sur cinq positions. À chaque position on peut tenir ou viser l’une des quatre autres. Chaque graphe est résolu deux fois en inversant les entrées. Aucun principal ne participe à deux combats. |
| Scénario PostgreSQL de six cycles | Entretiens réglés ou impayés, reprise d’une dotation, recrutement différé, plafond de Conservation, fortification différée, occupation et restitution, propriété des stocks, ordre périmé, mandat retiré, gel, rejouabilité et restauration. |
| `npm run test:guerres` après compilation | Huit contrôles dans Chromium. Un officier passe son ordre à 390 px, son adversaire et un membre sans mandat consultent le terminal, la régie simule à 1 440 px et publie, puis chaque camp consulte son rapport. Une Maison étrangère au scénario n’accède pas à sa carte. |
| `npm run test:e2e` | Parcours existants du portail, de la bibliothèque, du terminal et des autres lots. |

Les tests utilisent PostgreSQL embarqué. Pour les contrôles d’interface, installer Chromium avec `npx playwright install chromium` ou définir `PLAYWRIGHT_CHROMIUM_EXECUTABLE` sur un exécutable disponible. [Tests du plateau](../tests/guerres-resolveur.test.ts) · [Tests du cycle](../tests/guerres-cycle.test.ts) · [Parcours en navigateur](../scripts/recette-guerres.ts)

## Arbitrages employés dans cette recette

Chaque entretien est payé en entier ou laissé impayé. Les unités les plus anciennes sont traitées en premier, puis départagées par identifiant stable. Une perte touche la première unité entretenue par identifiant. Lors d’un mouvement volontaire, les unités inactives restent à l’origine et constituent une garnison résiduelle. Les soutiens non classés sont départagés par contribution puis par identifiant. Un emplacement visé par un assaut effectif est considéré comme contesté pour les replis. Ces conventions reprennent les hypothèses du paragraphe 16.2 pour cet essai.

## Suite du lot

Le pilote suivant devra couvrir les sièges et réorganisations, la déclaration et l’application des traités de paix, les cessions et l’exil. Les mondes neutres demandent une charte et une connaissance attestées. La phase orbitale et les passages intersystèmes demandent les autorisations territoriales et la réserve de Nacre commune aux convois et aux forces militaires. Les champions et les effets de missions dépendent des lots suivants. L’équilibrage annuel en campagne complète et les 94 scénarios de réception restent distincts de cette première recette terrestre.
