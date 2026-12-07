# Palais de Maison et registre féodal

La navigation privée de la V1.1 regroupe les rencontres sous Vie impériale. Le palais présente Intendance, Conseil, Lignage, Compagnons, Domaines et Vassalité. Les liens personnels, collectifs et publics gardent leur propre contrôle d’accès.

## Sources des vues

- Intendance lit les comptes, réserves et mouvements de la Maison. Les disponibilités individuelles se consultent depuis le patrimoine du personnage. Le budget des fiefs utilise le même calcul de production que l’ouverture de cycle. Les postes exclus du sous-total sont indiqués.
- Domaines sépare titre, contrôle, réservation et dépendance féodale. Les notices et paysages proviennent de l’Atlas. Le chef habilité conserve l’éditeur de sa planète ancestrale et les rendements restent administrés par le moteur.
- Les membres actifs, mandats, titres, portraits publiés et actes de lignage proviennent des registres existants. La salle de guerre réutilise les droits de commandement du moteur V3.
- Les six Maisons historiques prêtent serment à l’Imperium. L’autorité institutionnelle apparaît au-dessus des ducs sans créer une septième Maison dans les données.

## Procédure des serments

Le Livre des règles II fournit les procédures de vote du Conseil et de mandat à un signataire. Le serveur fixe un électorat et conserve le texte, la version, les votes et les signatures. Une nouvelle version exige de nouveaux accords. La Maison destinataire reçoit la proposition après la première signature. Les membres des Conseils concernés peuvent consulter les dossiers auxquels leur Maison a accès. Un refus ou un retrait clôt la version.

Un hommage entre une Maison ordinaire libre et une Maison ducale peut entrer en vigueur après les deux décisions et les deux signatures. Le serveur enregistre alors la nouvelle allégeance et son acte dans la même transaction. Une ancienne allégeance, une rupture ou un changement de rang demande une reconnaissance supplémentaire. La rupture du lien impérial attend une procédure validée. Un simple dépôt de dossier ne déplace aucun fief ni aucune unité.

## Reprise

La migration 048 étend le registre politique et ses contraintes. La sauvegarde inclut les nouvelles colonnes et les actes. Conserver les données de campagne lors d’un retour applicatif. Après création de dossiers féodaux, une version de repli doit conserver le filtrage spécifique des textes de type `serment` dans les lecteurs et actions de `lib/politics.ts`, les notifications et les pages de Conseil. Ne pas redéployer une ancienne version qui interpréterait un nouveau type comme un texte législatif. Contrôler les sauvegardes et tester la version de repli sur une copie de recette avant de lui affecter du trafic.

Les scénarios de `tests/serments-palais.test.ts` exercent le changement effectif, le périmètre des Conseils, les versions, les refus et les cycles. La recette navigateur couvre le palais sur smartphone, tablette et ordinateur.
