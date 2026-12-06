# Recette du pilote · archives de campagne et prévision féodale

Le Ludificateur · Outreciel · 6 décembre 2026

Référence de conception · Cahier des charges maître V3.0, B7, C4 à C6, D4 et E3.

## Essayer la campagne

Depuis **Découvrir**, ouvrir **Suivre la campagne fictive de Ronce**. Choisir la Légion des Verrières, puis passer de **Départ** à **Engagement** et **Bilan**. Les trois cycles se déroulent dans le système de Meros. Les positions et les unités survivantes passent d’un cycle au suivant. Le résolveur terrestre produit les trois verdicts.

| Cycle | Action des Verrières | Bilan |
| --- | --- | --- |
| 1 | Partir d’Ilyne et attaquer Ronce | Victoire. Valdrenn occupe le fief de la Maison Ordan. |
| 2 | Attaquer la garnison de Sélas | Statu quo. Les Verrières restent à Ronce. |
| 3 | Tenir Ronce face à la contre-attaque de Sélas | Défaite. La légion se replie sur Ilyne. Ordan reprend le contrôle de Ronce. |

Sur un cycle joué, ouvrir **Table de guerre → Archives de campagne**, puis choisir le cycle publié. Le titre légal, le contrôle, les fortifications et les formations sont ceux consignés au gel et à la clôture. Les archives antérieures à la migration présentent les déplacements attestés par les rapports. La levée de publication d’un monde ou d’une Maison s’applique aussi à la consultation des archives.

## Vérifier la prévision féodale

Dans le **Conseil féodal** ou le **Bureau de l’Argentier**, le cadre **Prévision du cycle** détaille les hommages directs reconnus. Le suzerain peut comparer le forfait nul au plafond du pacte. La Maison vassale voit le revenu brut, les charges administratives, la contribution impériale, le forfait féodal et le montant qu’elle conserve par fief imposable. La consultation laisse le registre des paiements intact. Les montants dépendent des titres, du contrôle, des exonérations et des paramètres qui s’appliqueront à la prochaine ouverture.

Dans la base de recette, deux fiefs donnent des assiettes de 3 et 4 crédits. Avec un forfait de 1 crédit, la prévision donne 2 crédits. Quand un fief est occupé, le total descend à 1 crédit. Ce crédit correspond à l’écriture effectivement créée à l’ouverture. Une exonération couvrant le cycle suivant ramène la prévision à zéro.

## Reproduire les contrôles

Dans un checkout du pilote avec ses dépendances installées, exécuter les commandes suivantes. Les tests de données démarrent un PostgreSQL temporaire. La recette navigateur utilise Chromium.

```sh
npm run typecheck
npm test
npm run build
npm run test:cahier-v3
```

- Les tests des archives vérifient la confidentialité avant publication, la publication concurrente, l’absence d’effectifs terrestres dans les données publiques, le retrait d’une publication et la lecture d’un cycle ancien.
- Le test de restauration crée une sauvegarde après publication, migre une seconde base vide, la restaure et compare les deux relevés complets ainsi que les mouvements.
- La recette de l’interface utilise une fenêtre de 1 440 px pour le commandement et une fenêtre de 390 px pour la projection. Elle passe par le menu Découvrir sans connexion et vérifie aussi le repli du troisième cycle.
- Le scénario d’exercice tourne en mémoire. La perception sur une partie d’essai reste soumise au module « fiscalité » et aux actes habilités.
