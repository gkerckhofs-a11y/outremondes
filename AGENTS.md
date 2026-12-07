# Publier Outreciel

La branche de référence du pilote est `publication-pilote-firebase`. Le projet Firebase est `outreciel-4dd0d`, le backend App Hosting `outreciel-lot1`, en `europe-west4`.

## Avant publication

1. Relever le build qui reçoit le trafic et sa source dans App Hosting. Si elle provient d’un import dont le contenu diffère du dépôt, comparer l’archive avec GitHub et intégrer les évolutions de production par PR. Garder les réglages privés dans leur service d’origine.
2. Construire depuis le SHA complet de la branche validée. Exécuter la recette du pilote sur PostgreSQL de test. Vérifier la réouverture d’une fiche personnage et la persistance du fief après redémarrage de l’application. La base de production ne sert jamais aux tests, aux réinitialisations ou aux restaurations de recette.
3. Sur la version candidate, lancer `node --import tsx scripts/recette-publication.ts URL_DE_RECETTE`. Le contrôle public couvre les paysages de Ronce et d’Aulnève, leurs ressources, les deux sens de navigation entre carte et Atlas et la fresque du Premier pain. La suite du Livre vérifie aussi l’association des rubriques aux illustrations.
4. Revérifier le build actif immédiatement avant la mise en service. Si une autre publication est intervenue, la comparer d’abord. Publier le commit testé depuis GitHub ou une exportation vérifiée de ce même commit.

## Archive de chaque version mise en service

Après confirmation du trafic, consigner le nom du build, la date et le SHA complet de sa source dans une release ou une attestation GitHub. Vérifier à nouveau les parcours publics. Une fusion GitHub seule ne prouve pas la mise en service.

Sur le commit attesté, pousser le tag `firebase/<nom-du-build>` sans déplacer un tag existant. Le workflow `Archive des sources publiées` exporte le commit, contrôle le ZIP avec Gitleaks et produit l’artefact `sources-<sha>`. Récupérer le ZIP interne et son fichier SHA-256 pour Drive. La conservation de l’artefact GitHub est temporaire.

Créer un ZIP depuis les fichiers suivis du commit publié, avec le code, les migrations de schéma, les ressources graphiques et le fichier de verrouillage des dépendances. Exclure les données de joueurs, sauvegardes, fichiers d’environnement, journaux, clés privées, jetons et identifiants de connexion. Examiner les fichiers de configuration et passer le contenu destiné au ZIP dans un détecteur de secrets avec sorties masquées. Conserver les références nécessaires à Secret Manager, sans leurs valeurs. Si un véritable secret se trouve dans une source requise, traiter ce problème avant de diffuser l’archive.

Déposer le ZIP dans [Outreciel / Développement](https://drive.google.com/drive/folders/1mxvuC9M85gGQXKEe2dWw7gufd6jUe9gu). Utiliser `Outreciel_<build>_<sha-complet>.zip`. Associer son SHA-256 et son lien Drive à l’attestation de publication. Vérifier le fichier distant par empreinte. En cas de reprise, contrôler l’archive existante avant tout nouvel envoi. Chaque version conserve son fichier.
