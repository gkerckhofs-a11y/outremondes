# Revue Google Play — déploiement isolé
Cette branche de recette **ne doit jamais être fusionnée** dans `publication-pilote-firebase`. Elle dérive du build publié `1464760e3038bd35fb9a6235822ee040245a0084`. Pas d'accès à la base de production, pas de courriel réel, pas d'appel Gemini du projet de production.

## Préparation
- Projet Firebase `outreciel-revue-play` (Blaze déjà activé, budget et limite Cloud Run configurés).
- Backend à créer `outreciel-revue`, région `europe-west4` (zéro instance minimale, une maximale). Confirmer l'URL HTTPS réellement attribuée avant déploiement.
- Neon `Outreciel - revue Google Play`, projet `plain-surf-03381218`, branche `revue`, base `outreciel_review`. Utiliser le lien direct de cette base avec TLS, jamais la chaîne de connexion de production.
- Créer les secrets **uniquement dans Secret Manager du projet de revue** : `OUTRECIEL_REVUE_DATABASE_URL` (chaîne de connexion), `OUTRECIEL_REVUE_CREDENTIALS` (JSON avec email alias dédié et password aléatoire de 20 caractères minimum). Ne jamais les stocker dans Git, le ZIP, les journaux ou la conversation.
- Les valeurs des secrets ne sont pas incluses dans cette branche. L'utilisateur doit approuver les accès nécessaires à son projet, puis l'opérateur configure les secrets avec la CLI officielle ou Secret Manager.

## Déploiement source local (sans liaison GitHub)
Documentation officielle : https://firebase.google.com/docs/app-hosting/configure et https://firebase.google.com/docs/cli .
Utiliser une copie de cette branche et vérifier le projet cible explicitement à chaque commande.
1. `firebase login`
2. `firebase apphosting:backends:create --project outreciel-revue-play --backend outreciel-revue --primary-region europe-west4` (choisir source locale si demandé ; ne pas créer un doublon si le backend existe).
3. `firebase apphosting:secrets:set OUTRECIEL_REVUE_DATABASE_URL --project outreciel-revue-play` puis `firebase apphosting:secrets:set OUTRECIEL_REVUE_CREDENTIALS --project outreciel-revue-play`.
4. Accorder l'accès aux deux secrets au seul backend de revue via `firebase apphosting:secrets:grantaccess NOM_DU_SECRET --backend outreciel-revue --project outreciel-revue-play`.
5. `firebase deploy --only apphosting --project outreciel-revue-play`.
Ne pas lancer si la recette GitHub n'est pas verte. Vérifier la révision, le démarrage, la connexion réelle et le retour après logout, les droits et la consultation des espaces fictifs.

## Publication Play
Le binaire 1.0.1 ouvre outreciel.be ; un URL de revue différent ne prouve pas l'accès depuis le binaire. Fournir un chemin explicite de démonstration depuis l'application, testé sur le binaire réellement distribué. Les conditions doivent être acceptées par le vérificateur lui-même. Il n'a pas de rôle de régie, ni de validation manuelle, ni d'OTP. Ne pas demander une revue avant d'avoir vérifié que toutes les fonctions pertinentes sont accessibles et signalé les limitations (pas de vrais joueurs, pas d'envoi d'e-mail ni d'appel Gemini en revue). Documentation Google : https://support.google.com/googleplay/android-developer/answer/15748846 .

## Simulation complète (branche de recette uniquement)
- Le garde-fou exige l'origine HTTPS et le nom de base de revue exacts, une campagne de test, MAIL_MODE=file, l'absence de SMTP_URL et OUTRECIEL_ORACLE_GEMINI=0. L'exception locale est exclusivement pour le PostgreSQL jetable de la recette.
- Depuis Mon compte → Démonstration Google Play, la liste des 22 métiers et deux états sans mandat/sans Maison est accessible. Les comptes ont des adresses fictives en example.test et utilisent le mot de passe de démonstration déjà configuré dans Secret Manager. Ils suivent les conditions normales, ne sont pas des administrateurs et ne peuvent pas accéder aux autres Maisons par leur mandat. Ne communiquer ni le mot de passe personnel du propriétaire ni les secrets de production.
- Oracle : l'assistance IA utilise le modèle fictif simulation-revue, les règles de consentement, le contrôle des sources, les réservations et le recueil existants. L'usage réel est zéro ; les réponses déterministes sont identifiées comme simulation et ne constituent pas une génération Gemini.
- Courrier : le transport file existant alimente la boîte de chaque compte seulement, avec liens confidentiels masqués. Une adresse fictive réservée, dérivée du secret de revue et affichée uniquement au compte principal, permet de tester réellement la confirmation et la récupération sans modifier les identifiants partagés ; seuls les liens locaux de ce compte jetable sont accessibles. Les fichiers sont temporaires et peuvent disparaître lors d'un redémarrage ; il n'y a pas de SMTP.
- Les personnages de revue n'ont aucun droit de Régie. Les actions nécessitant un dossier, la ratification ou une autorisation d'un autre personnage conservent leurs prérequis. Les fonctionnalités non ouvertes en production ne sont pas rendues accessibles artificiellement.
- Ne pas fusionner dans une branche de production. Vérifier la recette sur le SHA exact avant tout déploiement manuel du seul backend de revue, puis tester le parcours réel sur Android, sans modifier les données de joueurs.

Les quinze modules individuels du catalogue sont paramétrés par le greffe fictif suspendu avant l’ouverture du premier cycle de démonstration, à l’aide du mécanisme existant de configuration ; les accès spécialisés et les mandats restent contrôlés. Les joueurs ne disposent pas de droits Régie.
