# Les Comptoirs professionnels de l’Impérium

Les Complaintes d’Outreciel · campagne d’essai du 2 décembre 2026.

Dans le système des Verrières, Éléonore du Levant peut commander une complainte à Ariane, l’écouter à distance, confirmer la remise et retrouver le règlement dans les comptes. Ariane peut aussi chercher un maître en Archives, suivre la formation à distance et la conserver jusqu’à l’acquisition de sa troisième marque. Chaque protagoniste agit depuis son propre terminal.

Le Ludificateur a défini le lot dans son cahier des charges du 30 novembre 2026, actualisé le 1er décembre. Le paragraphe 1.5 prévoit une ouverture progressive. Le présent essai se joue sur la branche du lot 4, avec les registres économiques du lot 3. [Cahier des charges](https://docs.google.com/document/d/1dLTlQTG2pyOs5rcnRntOInyoXWBtNw-MpsBV2fDJUtg/edit) · [Référentiel des compétences](https://docs.google.com/document/d/1gxhPMNF4dVfR6tcseDYrzWu5ZIVR9gglGuvJNIA8T7M/edit) · [Livre des Métiers du jeu](../data/books/regles-iii.json)

## Visiter la campagne

Depuis un poste équipé de Node 24, dans le dépôt du jeu, lancer les commandes suivantes.

```sh
npm ci
npm run build
npm run essai:professions
```

Le terminal affiche l’adresse locale et les accès temporaires de l’artiste, de la cartographe, du maître, du témoin, des deux titulaires de Maison et de la régie. Un téléphone peut être représenté par une fenêtre de 390 pixels. Entrée renouvelle le code de régie. Ctrl+C clôt la visite et efface cette partie éphémère. Le lanceur crée sa propre base PostgreSQL. La migration du site ne crée aucun des personnages, stocks ou mandats de l’essai.

1. Avec **la cartographe**, ouvrir *Mon terminal → Mes activités professionnelles*. Filtrer l’annuaire sur *Arts*. Choisir Ariane, écrire le livrable, le prix et les droits de diffusion.
2. Avec **l’artiste**, ouvrir *Mes commandes*, relire les conditions, signer puis remettre le manuscrit. Éléonore en accuse réception. Un service ordinaire est payé à la réception. Une commande qui engage l’action du cycle est payée à la publication du bilan.
3. Toujours avec **l’artiste**, chercher une formation en *Archives*. Avec **le maître**, accepter la demande et attester le travail réalisé. Ariane confirme sa participation. Trois marques de cycles distincts sont nécessaires pour inscrire la compétence sur sa fiche.
4. Avec **la cartographe** et **le maître**, ouvrir *Expéditions* et étudier *L’Index des sept verrières*. Le commanditaire choisit le dépôt, le partenaire accepte. Le premier résultat devient lisible après la publication du cycle.
5. Avec **la régie**, ouvrir *Greffe des professions → Cycles et bilans à blanc*. Geler le cycle, simuler, puis publier son bilan. Revenir aux terminaux respectifs pour lire les résultats privés ou constater le règlement.

Pour recevoir des invités, *Salons et lectures* permet d’écrire un support avec des notes conditionnelles. Un invité peut en imprimer sa lecture personnalisée pour une rencontre. Les supports confiés par le greffe peuvent comporter une question préparée en Analyse ou Renseignements.

[Annuaire sur téléphone](recette-lot-5/annuaire-mobile.webp) · [Formation sur téléphone](recette-lot-5/apprentissage-mobile.webp) · [Bilan de régie sur ordinateur](recette-lot-5/bilan-regie.webp)

## Ce que la campagne fait jouer

| Espace | Actes et effets vérifiés |
| --- | --- |
| Annuaire et commandes | Offres volontaires, disponibilités, missives signées, deux signatures, budget personnel ou de Maison, séquestre, preuve, paiement ou remboursement. |
| Apprentissage | 18 métiers, 23 compétences civiles, attestations et recours, une marque par personne et cycle, trois marques consommées ensemble. Apprenti, compagnon et maître ont des conditions et des avis distincts. |
| Guildes et établissements | Cinq guildes, une affiliation principale, collaborations, mandats avec portée et échéance. L’établissement coûte 3 crédits et 2 alliages et ouvre au cycle suivant. La Guilde des Sciences peut payer son laboratoire dans un fief en Conservation avec l’accord de l’autorité locale. |
| Arts | L’œuvre et sa version, le fait célébré, les avis indépendants et la procédure éditoriale sont consultables séparément. Deux effets au plus par sujet et cycle. Le prestige reste compris entre 0 et 6. À partir de 4, un sujet représenté peut demander une inscription à l’ordre du jour par cycle. Les cinq distinctions dorées passent par la vérification d’un fait et une proclamation. |
| Sciences et exploration | Un laboratoire et un chercheur consacrent deux actions sur deux cycles à une recherche documentaire, pour un seul coût de 3 crédits, 2 alliages et 1 Nacre. Une étude locale réunit deux personnages, coûte 2 crédits et 1 alliage, et peut produire un degré. Trois degrés permettent de demander la reconnaissance. La cession du relevé précise titulaire, prix, droit de transmission et durée d’exclusivité. |
| Chapitres de chevalerie | Noviciat, services attestés, constat d’honneur à la demande, deux avis et adoubement. La dignité de mérite s’inscrit dans le registre existant. Lame et armure ont chacune un dépositaire. La communion engage une Nacre du mécène ou du chapitre. La désignation d’un champion terrestre exige consentement et autorité de commandement. |
| Salons et plis personnels | L’hôte invite des lecteurs. Chacun reçoit ses notes selon ses compétences. Une mission réservée exige une adhésion volontaire et un destinataire identifié. Après retrait, le terminal cesse de présenter le dossier. |

Un financement de guilde ou de chapitre utilise des biens effectivement déposés. L’action personnelle est commune aux commandes importantes, œuvres à effet, études, recherches et lectures approfondies. Le savoir acquis, le mandat pour agir et la propriété d’un fief sont enregistrés séparément.

## Contrôles et reprise

```sh
npm run typecheck
npm test
npm run charge:professions
npm run build
npx playwright install chromium
npm run test:e2e
npm run test:guerres
npm run test:professions
```

Les contrôles locaux du 2 décembre ont réussi sur **102 tests automatisés**, dont 22 ciblés sur le lot 5, et **42 parcours navigateur** dont neuf consacrés aux Comptoirs professionnels. Les parcours existants couvrent notamment la bibliothèque, le terminal et le conseil de guerre.

Le scénario de charge fait jouer **100 Maisons sur 26 cycles publiés**. Il répartit les commandes entre 98 Maisons professionnelles. Ambre et Opale portent les études, le laboratoire, le mécénat et les actes culturels. Trois représentants ducaux servent de témoins. Le scénario utilise quatre fiefs locaux. Dix Maisons changent de mode à mi-parcours.

| Observation | Résultat dans ce scénario |
| --- | ---: |
| Commandes proposées et signées | 312 |
| Commandes réglées | 286 |
| Commandes sans réception à la clôture, remboursées | 26 |
| Marques inscrites | 166 |
| Études achevées sur la piste locale | 3 |
| Formation acquise, grade reconnu, œuvre retenue | 1 de chaque |
| Recherche achevée, cession de dossier, communion | 1 de chaque |
| Solde final des séquestres professionnels | 0 crédit, 0 alliage, 0 Nacre |

Les invariants du grand livre sont vérifiés après chaque cycle. Les tests de domaine vérifient également la restauration des tables professionnelles peuplées dans une seconde base migrée, l’import d’une investiture ancienne et la confidentialité des données restituées aux participants. Le fichier produit par la sauvegarde administrative contient les données privées de campagne. La lecture par un joueur passe par son terminal et ses droits. [Scénario de charge](../scripts/charge-professions.ts) · [Recette de domaine](../tests/professions.test.ts) · [Parcours navigateur](../scripts/recette-professions.ts)

## Suivi des 86 scénarios du cahier

Les identifiants ci-dessous renvoient à la section 15 du cahier. Chaque ligne cite les parcours exercés dans cette branche et les questions qui restent pour la réception. Le nombre de tests automatisés du dépôt comprend également ceux des lots antérieurs.

| Scénarios | Parcours exercés | À compléter pour la réception |
| --- | --- | --- |
| P01 à P07 | Catalogue initial, changement de métier, retrait de mandat, concurrence d’une étude et d’une commande, maintien du service ordinaire. | Parcours combinant changement de Maison, apprentissage et toutes les catégories d’action. |
| P08 à P18 | Réalisations distinctes, témoin et recours, une marque par cycle, trois marques dépensées ensemble, ouvrage de maîtrise et deux pairs. | Validation des modèles d’accomplissement par métier et des cas de succession entre maîtres. |
| P19 à P28 | Affiliation principale choisie, collaborations, absence de nouveau siège, laboratoire de guilde en Conservation, compte mandaté, version éditoriale distincte d’une commande. | Cas d’une charte nouvelle et parcours complet d’un établissement professionnel en territoire occupé. |
| P29 à P40 | Avis de Maisons et de guilde, contrôle des bannières au gel, prestige à la clôture, distinction proclamée et demande d’ordre du jour. | Parrainage des candidatures, directions communes plus complexes, départages culturels et cas aux deux bornes du prestige. |
| P41 à P49 | Modèle documentaire signé, financement du lancement, arrêt entre les deux cycles, reprise et lecture approfondie sur un support reconnu. | Remplacement du responsable et application d’une amélioration productive avec son coût et son fief. |
| P50 à P60 | Deux participants, deux créneaux réservés ensemble, trois degrés locaux, reconnaissance par la régie, achat pour une Maison en Conservation, exclusivité sur deux cycles. | Passage entre systèmes, conséquences d’un passage manqué, exposition publique d’un monde nouvellement découvert et alertes de frontière. |
| P61 à P70 | Délai du noviciat, services, sceaux constatés, second avis, investiture ancienne ou nouvelle, garde, restitution, communion et bonus du groupe principal terrestre. | Calendrier de communion avant la clôture en GN, déchéance suivie d’une nouvelle investiture et autres rites sur fiche. |
| P71 à P81 | Adhésion et retrait, mission nominative, notification discrète, refus d’accès à un tiers, notes cumulées sur invitation et fiche papier personnelle. | Saisie officielle différée après incident réseau et intégration des dispositifs de terrain du lot 6. |
| P82 à P86 | Simulations à blanc, concurrence, conservation, restauration, apprentissage sur mobile et salon organisé par des joueurs. | Recette collective avec des participants sur leurs propres appareils et le calendrier réel de campagne. |

## Conditions pour une campagne officielle

La campagne actuelle est locale et documentaire. Les passages intersystèmes payants dépendent encore de la réception des transports du lot 3. L’application d’une amélioration productive à un fief, le remplacement d’un chercheur en cours de projet, les mandats culturels des organismes sans siège historique, le parrainage des candidatures prestigieuses et la communion utilisable avant clôture en GN demandent des modèles ou une réception complémentaires. Les supports papier personnalisés sont disponibles pour les salons. Les scans physiques et états de personnage de terrain relèvent du lot 6.

Le pilote départage les œuvres d’abord par nombre d’avis valides, puis par date du deuxième avis, puis par identifiant stable. Une étude locale peut faire reconnaître une étape distincte à la fois. Une exclusivité de cession engage le vendeur pour le cycle de la vente ou pour ce cycle et le suivant. L’ouverture officielle est conditionnée à la réception de ces choix, des lots dont ils dépendent et des cas applicables du cahier. La réception intégrale des 86 scénarios du cahier et l’essai avec des joueurs en situation de GN restent à mener.
