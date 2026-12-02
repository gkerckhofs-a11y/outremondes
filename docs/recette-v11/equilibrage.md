# Étude du démarrage économique

Simulation hors ligne du 1ᵉʳ décembre 2026 pour Le Ludificateur. Les paramètres et chaque résultat sont fournis dans [simulation.json](simulation.json). Depuis la racine du dépôt, exécuter `npm run simuler:fondation`. Un jeu de paramètres JSON peut être transmis au script, par exemple `node scripts/simuler-fondation.mjs '{"tribute":1,"guildStock":12}'`.

## Hypothèses et calcul

Chaque bannière reçoit seize demandes. Quatre mondes de chaque profil sont ouverts. Dans la ruée minière, les joueurs simulés acceptent individuellement un autre profil une fois les quatre mines choisies. Dans la ruée agricole, ils gardent leur préférence et attendent une ouverture décidée par la régie. La simulation garde les vingt-quatre réserves fermées. Dans le scénario décalé, les fondations commencent par cohortes sur les quatre premiers cycles.

Chaque Maison investie commence avec 6 C, 4 V, 2 A, 1 N et une légion stationnée sur place. L’entretien retire 1 C et 1 V. Sur un monde industriel ou minier rare, la ration locale couvre ce V pour la première légion stationnée. Elle n’entre jamais dans le stock échangeable. Le revenu brut est de 4 C, accompagné de 6 V, 4 A, 4 N ou 2 V et 1 A selon le profil. Le tribut par défaut est nul. Le scénario décalé transfère 1 C par Maison au suzerain à chaque cycle actif. Le solde des suzerains est compté séparément.

Un vendeur sur quatre par cycle propose jusqu’à deux unités de sa spécialité à un prix fictif de 1 C par unité. Les acheteurs tournent parmi les Maisons de profil différent de leur système ou d’une autre bannière. Le fret local coûte 1 C. Un passage coûte 3 C au client et 1 N aux Passeurs pour un maximum de huit unités. Les crédits et les marchandises sont immobilisés dès le contrat financé. Le convoi avance d’une liaison canonique par cycle, suivant un chemin de longueur minimale. Le vendeur reçoit le prix à l’arrivée. La file d’essai contient uniquement du fret civil.

Le registre simulé des Passeurs commence avec 24 N et 48 C, ou 2 N et 6 C dans le test de pression. Le coût d’origine du stock initial est hors de la période mesurée. La demande de référence est le plafond du maximum entre la moyenne des quatre dernières demandes agrégées par cycle et la file admissible du cycle courant prise comme prévision. Sous deux cycles de couverture, la Guilde vise trois cycles. Elle achète à 2 C l’unité auprès des mineurs qui peuvent livrer à leur seuil, dans la limite de leurs stocks et de sa trésorerie. La livraison locale coûte 1 C par lot d’au plus huit unités au fournisseur. Les calculs enregistrent les refus de financement et chaque cycle d’attente pour manque de Nacre. Le modèle à trafic élevé sollicite un vendeur sur deux.

## Résultats observés

| Scénario | Cycles | Maisons investies | En attente de monde | Franchissements | Unités livrées | Reports pour manque de Nacre | Contrats non financés | Durée moyenne des livraisons (cycles) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Uniforme | 4 | 96 | 0 | 65 | 126 | 0 | 22 | 1.35 |
| Uniforme | 26 | 96 | 0 | 496 | 962 | 0 | 131 | 1.47 |
| Ruée minière, réorientation volontaire | 4 | 96 | 0 | 76 | 144 | 0 | 15 | 1.39 |
| Ruée minière, réorientation volontaire | 26 | 96 | 0 | 521 | 994 | 0 | 113 | 1.48 |
| Ruée agricole, préférence stricte | 4 | 24 | 72 | 0 | 0 | 0 | 0 | 0 |
| Ruée agricole, préférence stricte | 26 | 24 | 72 | 0 | 0 | 0 | 0 | 0 |
| Ouvertures décalées, tribut de 1 C | 4 | 96 | 0 | 30 | 60 | 0 | 18 | 1.27 |
| Ouvertures décalées, tribut de 1 C | 26 | 96 | 0 | 361 | 770 | 0 | 193 | 1.43 |
| Trafic élevé, réserve initiale de 2 N | 4 | 96 | 0 | 39 | 174 | 146 | 46 | 1.55 |
| Trafic élevé, réserve initiale de 2 N | 26 | 96 | 0 | 1080 | 2014 | 295 | 219 | 1.79 |

Les dix exécutions couvrent l’entretien de la légion stationnée. Avec des préférences agricoles strictes, 24 Maisons trouvent un monde et 72 attendent. Comme aucun acheteur n’a de profil complémentaire dans cette hypothèse, le modèle ne forme aucun contrat. Dans la ruée minière avec choix de repli, 72 des 96 groupes changent volontairement de profil.

Dans l’essai de trafic élevé à 26 cycles, 295 demandes-cycles attendent de la Nacre. Un même convoi peut attendre plusieurs fois. Le profil le mieux doté concentre 45,1 % des crédits disponibles des Maisons, contre 32,2 % en répartition uniforme avec trafic ordinaire. Les volumes, la solvabilité commerciale et la concentration dépendent du prix choisi, des demandes de fret, de la réserve initiale et des accords. Ces hypothèses ne prédisent ni les prix pratiqués par les joueurs ni la fréquentation.

Source de conception : Le Ludificateur, correctif V1.1 du 1ᵉʳ décembre 2026, §3, et règles de l’économie, du fret et des Passeurs. [Livre des Règles V0.5](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit) · [Calcul reproductible](../../scripts/simuler-fondation.mjs)
