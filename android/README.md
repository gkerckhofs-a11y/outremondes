# Outreciel — préparation Google Play

**Branche de référence :** `publication-pilote-firebase`. Le site et les données de joueurs restent la source de vérité. Aucun serveur ni compte supplémentaire. Cette préparation ne publie ni Firebase ni Google Play.

## Architecture

Trusted Web Activity (TWA) via Android Browser Helper : le Nexus ouvre `https://outreciel.be/jeu` dans le navigateur compatible. Les comptes, formulaires, sessions, permissions et changements du jeu restent sur le site. Navigation standard en Custom Tabs si l'association du domaine n'est pas encore validée. Pas de WebView embarquée, pas de stockage de données de jeu ni de permissions Android spécialisées ajoutés par le projet. La connexion internet reste nécessaire. Les fonctions de notification, de capture, d'import/export et de connexion Google doivent être essayées sur Android réel avant validation; pas de promesse de notifications natives.

- Identifiant **proposé** : `be.outreciel.app` (à confirmer avant le premier envoi à Play ; il devient durable).
- Nom : Outreciel ; icône officielle réutilisée depuis `public/outreciel-512.png`.
- Version Android de correction : 1.0.1, code 2 (la 1.0.0/code 1 a planté au lancement sur Android 14 et 16 ; augmenter à chaque dépôt).
- API cible et de compilation 36 (exigence Google Play au 23 décembre 2026), minimum 26 (Android 8 : choix initial à valider sur appareils).
- Compilation : Android Gradle Plugin 8.13.2, Gradle 8.13, JDK 17 ou compatible, SDK 36.

## Compiler sans toucher au site

Installer Android SDK 36 et Build Tools 36.0.0, JDK et Gradle 8.13 (Android Studio possible). Définir `ANDROID_HOME` sur le SDK.

Depuis la racine :

```sh
node --test android/check-config.test.mjs
cd android
gradle --no-daemon :app:lintRelease :app:assembleDebug :app:bundleRelease
```

Debug APK : `android/app/build/outputs/apk/debug/app-debug.apk` (test local seulement).
Bundle AAB : `android/app/build/outputs/bundle/release/app-release.aab` (non signé tant que les quatre variables ci-dessous sont absentes). Le workflow Android de recette automatise ces commandes et conserve temporairement les sorties; il ne déploie rien.

## Fiche Play Console et ressources

Voir [PLAY-CONSOLE.md](PLAY-CONSOLE.md) : dossier de préparation, visuels reproductibles, inventaire de recette, contrôles et barrières de soumission. Le job Android de recette produit un artefact de captures web mobiles distinct du bundle.

## Signature et association du domaine

1. Finaliser la vérification du compte Organisation dans Play Console; créer l'application Outreciel, valider package et catégorie, choisir la piste interne. Ne jamais saisir des identifiants de joueurs réels comme identifiants de revue.
2. Choisir Play App Signing. Le propriétaire crée et conserve hors dépôt une clé d'envoi distincte. Ne pas commiter de keystore ni le mot de passe. Prévoir une sauvegarde chiffrée, accessible uniquement au propriétaire.
3. En local, définir dans un environnement privé (sans écrire les valeurs dans l'historique shell ni les journaux): `OUTRECIEL_KEYSTORE` (chemin absolu), `OUTRECIEL_KEYSTORE_PASSWORD`, `OUTRECIEL_KEY_ALIAS`, `OUTRECIEL_KEY_PASSWORD`. Refaire `gradle --no-daemon :app:bundleRelease`. Vérifier sa signature avec `jarsigner -verify app/build/outputs/bundle/release/app-release.aab` et l'identifiant/cible via bundletool. Ne pas envoyer un bundle de debug.
4. Dans Intégrité de l'application de Play Console, récupérer l'empreinte SHA-256 du **certificat de signature Play**, non celle de la clé d'envoi. Depuis la racine, exécuter `node android/assetlinks.mjs 'EMPREINTE_SHA256_REELLE'`. Le programme refuse une empreinte vide/invalide et n'écrase pas une association existante; contrôler le fichier généré `public/.well-known/assetlinks.json`, puis l'intégrer à une PR.
5. Pour cette PR web, appliquer AGENTS.md : recette isolée, vérification du build hébergé et publication séparée. Exiger une réponse HTTP 200 directe, en HTTPS, JSON et sans redirection à `https://outreciel.be/.well-known/assetlinks.json`. Le JSON doit correspondre au certificat effectivement installé depuis Google Play. Ne jamais déployer un certificat factice ou debug sur la production.
6. Sur un Android de test, installer depuis la piste interne (signature Play), contrôler la vérification des liens et l'ouverture TWA sans barre d'adresse. Vérifier les liens externes dans le navigateur et le retour Android.

## Recette avant soumission

- La recette `Android · démarrage réel` installe l’APK sur des émulateurs Android 14 et 16, clique sur le lanceur via Monkey, exige l’ouverture du navigateur compatible et recherche les plantages de l’application. Elle couvre le composant `ManageDataLauncherActivity` manquant en 1.0.0. Ce test de lancement avec certificat debug ne remplace pas l’essai sur appareil physique installé via Play et la vérification d’association du domaine.

- Sur une copie : comptes (inscription, connexion classique/Google et déconnexion), récupération via courriel, Sans Maison, candidature/acceptation, membres avec et sans fiche active, permissions, Conseil, missives, Précepteur, voyages, atlas 3D, formulaires, imports/QR si activés, rotation et retour Android, liens externes, faible débit, hors connexion et reprise. Aucun changement de données joueurs en production pour ces essais.
- Tester sur au moins deux tailles de téléphone et sur Android 8 (ou relever minSdk), Android récent cible 16, avec un navigateur compatible et sans navigateur compatible. Vérifier le repli sûr. Vérifier que les notifications du site fonctionnent le cas échéant (pas de promesse de push natif).
- Préparer un compte de test de revue sans privilège de régie, avec un personnage, une Maison et données fictives, identifiants transmis à Google via Play Console uniquement. Vérifier en test les rôles et les accès de revue.
- Le formulaire existant d'aide est accessible pour demander explicitement la suppression du compte et des données, y compris sans se connecter. URL à fournir : `https://outreciel.be/aide?vue=donnees#retour` (après publication web de cette PR). Ce formulaire ouvre un dossier privé ; il ne supprime pas automatiquement. La régie doit valider et tester le traitement réel, l'effacement des données associées (y compris les prestataires et sessions), l'anonymisation éventuelle des traces de jeu et les exceptions de conservation documentées. Ne pas déclarer la conformité avant cette vérification.
- Modération : les missives et discussions collectives visées disposent de signalement et de blocage. Les profils publics disposent également d'un blocage et d'un signalement ; un accès général au signalement réutilise l'aide privée. Auditer et compléter les fonctions de signalement et blocage dans **tous** les espaces UGC, y compris Sans Maison, HRP, Conseil, contributions, profils, images et échanges privés. Vérifier la réaction de la régie et la protection contre les abus ; pas de conformité globale présumée.
- Finaliser les conditions et la politique de confidentialité au-delà de l'édition de test, en identifiant le titulaire légal réel, les prestataires réellement actifs, catégories de données, durées, demandes de suppression, contact. La déclaration Sécurité des données doit refléter Firebase, PostgreSQL/Neon, messagerie, connexion Google et Oracle/IA selon la configuration réellement déployée; ne cocher aucune case sans inventaire.
- Outreciel est destiné aux adultes (18+). Déclarer honnêtement les thèmes de violence fictionnelle, échanges entre utilisateurs et autres contenus au questionnaire IARC ; laisser Google attribuer la classification.
- Gratuité initiale : ne pas activer un achat ou abonnement numérique externe dans l'application distribuée par Play sans vérifier préalablement les exigences de paiement et les exceptions applicables.
- Captures réelles sans données de vrais joueurs, icône de fiche 512×512 conforme (vérifier le PNG), visuel promotionnel 1024×500. Préparer au minimum deux captures smartphone pertinentes : Nexus et Atlas/Conseil.
- Piste interne, puis revue et lancement public uniquement après accord du propriétaire et réussite des tests.

## Proposition de fiche française (à valider)

**Nom :** Outreciel

**Description courte :** Votre Nexus de jeu de rôle : Maisons, alliances, voyages et aventures.

**Description longue :** Entrez dans l’Imperium des Complaintes d’Outreciel, un univers de jeu de rôle persistant mêlant noblesse, intrigues et exploration des étoiles. Créez votre personnage, rejoignez une Maison ou fondez la vôtre, choisissez un métier, échangez des missives et découvrez les mondes grâce à l’Atlas. Le Nexus vous permet de suivre votre aventure entre les rencontres grandeur nature et de retrouver les informations dont votre personnage a besoin. Découvrez progressivement le monde à l’aide du Précepteur, sans devoir tout connaître dès votre première visite. Une création du Ludificateur, destinée à un public adulte. Connexion internet nécessaire ; rencontres physiques facultatives.

**Assistance et confidentialité :** reprendre les URL publiques existantes `https://outreciel.be/aide` et `https://outreciel.be/confidentialite`, vérifier les coordonnées officielles avant envoi.

## Sources officielles consultées (23/12/2026)

- [Google Play — exigences API cible](https://support.google.com/googleplay/android-developer/answer/11926878?hl=fr)
- [Google Play — suppression du compte](https://support.google.com/googleplay/android-developer/answer/13327111?hl=fr)
- [Google Play — contenus générés par les utilisateurs](https://support.google.com/googleplay/android-developer/answer/9876937?hl=fr)
- [Google Play — ressources graphiques](https://support.google.com/googleplay/android-developer/answer/9866151?hl=fr)
- [Google — Android Browser Helper](https://github.com/GoogleChrome/android-browser-helper)
- [Android — plugin Gradle](https://developer.android.com/build/releases/about-agp)
- [Android — Digital Asset Links](https://developer.android.com/training/app-links/configure-assetlinks)
