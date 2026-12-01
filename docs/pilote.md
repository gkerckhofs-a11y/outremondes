# Essayer le lot 1

Le pilote permet à la régie de suivre un joueur depuis le portail jusqu’à son terminal et de reconnaître une première Maison. La campagne de test contient des comptes synthétiques et un fief disponible à Ronce. Les opérations s’enregistrent dans PostgreSQL.

## Lancer le portail sur son ordinateur

Installer Node.js 24 et Git, puis ouvrir un terminal dans le dépôt.

```sh
npm ci
cp .env.example .env.local
npm run db:local
```

Sous PowerShell, la copie s’écrit `Copy-Item .env.example .env.local`. Laisser ce premier terminal ouvert. Le serveur PostgreSQL local conserve son état entre deux démarrages. Dans un second terminal, depuis le même dossier, exécuter les commandes suivantes.

```sh
npm run db:migrate
npm run db:seed
npm run dev
```

Ouvrir [le portail local](http://localhost:3000). Il faut utiliser la même adresse que `APP_URL` pour l’envoi des formulaires. Les relances de `db:seed` préservent les comptes déjà créés. La commande `db:reference` permet d’importer séparément les personnages et filiations attestés dans le Livre des Maisons.

Les accès se trouvent dans le fichier local `.local/comptes-test-*.json` produit par `db:seed`. Ouvrir la connexion dans plusieurs profils de navigateur pour jouer plusieurs rôles en parallèle. Pour la régie, ajouter la clé `otp` de son compte de test à une application d’authentification et saisir le code temporaire.

| Compte de test | Rôle |
| --- | --- |
| `solo@outremondes.test` | Rejoindre une Maison qui recrute |
| `fondateur@outremondes.test` | Créer une Maison et proposer son hommage |
| `compagnon1@outremondes.test` à `compagnon5@outremondes.test` | Confirmer cinq invitations et préparer cinq fiches |
| `recruteur@outremondes.test` | Traiter les candidatures et les hommages de Valdrenn |
| `regie@outremondes.test` | Examiner les fiches, reconnaître la Maison et vérifier le registre |

Pour essayer l’inscription depuis zéro, créer un nouveau compte depuis une fiche de Maison. Avec `MAIL_MODE=file`, ouvrir le lien du dernier message correspondant sous `.local/courrier/`. La confirmation peut s’effectuer dans un autre profil de navigateur. Le compte retrouve sa destination de recrutement après connexion.

## Recette de la régie

1. **Recrutement individuel.** Depuis la page de Valdrenn, un joueur dépose une candidature. Dans `/recrutement`, le recruteur lui propose une place. Le joueur confirme, remplit les quatre étapes de sa fiche et la soumet. La régie l’approuve dans `/regie`. Le joueur voit alors ses compétences et sa dotation dans `/jeu`.
2. **Fondation.** Dans `/fondation`, le fondateur compose son blason, choisit le suzerain, prépare le lignage et distribue cinq invitations individuelles. Un blason importé attend la revue de la régie. Chaque compagnon se connecte avec son propre compte et accepte son invitation. Le fondateur propose l’hommage. Le mandataire du suzerain l’accepte dans `/recrutement`. La régie examine les six fiches. Le fondateur choisit les six personnages à inclure, puis soumet le dossier.
3. **Reconnaissance.** Dans `/regie`, reconnaître la Maison. Confirmer le monde réservé par le tirage du serveur. Dans une campagne de test neuve, Ronce est le seul profil ouvert. La régie peut différer l’investiture et confirmer ensuite la même réservation. Vérifier le Lord, les six activations, les 6 crédits de la Maison et l’acte enregistré. Chaque personnage reçoit 3 crédits, 3 sceaux rouges et 3 points de prestige. Le premier fief apporte 4 vivres, 2 alliages, 1 Nacre et 1 légion.
4. **Lignage et bibliothèque.** Ouvrir le lignage de Valdrenn et suivre Yselle I jusqu’à sa fiche historique. Pour un personnage joué, proposer une parenté, recueillir dans le registre les consentements personnels et l’accord de chaque Maison concernée, puis faire reconnaître le lien par le héraut ou la régie. Vérifier la visibilité publique après accord de publication. Pour une complainte, soumettre un texte puis faire publier la version par une autre personne mandatée par la Guilde des Arts.
5. **Contrôles.** Consulter les actes et leurs dotations sous `/regie`. Le journal conserve les décisions. Tester une correction, un refus et un retrait de compagnon. Une procédure de restauration automatisée compare les données d’une seconde base à l’instantané original.

## Recette des compléments du 1ᵉʳ décembre

1. Dans la fondation, choisir une forme d’écu, une partition, une pièce, une figure et des couleurs. Télécharger le SVG, enregistrer et rouvrir l’éditeur. Pour un import, vérifier que le fichier attend la revue des droits et de l’originalité avant de remplacer les armes publiques.
2. Dans la régie, classer les fiefs d’accueil et valider les profils comparables. Un passage vers un système voisin exige la confirmation de son fonctionnement et du droit de passage pour le suzerain. La priorité va au système d’origine. Un nouveau tirage sur une Maison qui a une réservation restitue le même monde. Une invalidation demande un motif conservé au journal.
3. Depuis « Ma Maison », proposer une capitale, un palais, un récit ou une illustration pour le premier fief. La régie examine la version et les droits. Le texte approuvé apparaît dans l’Atlas. Le nom des mondes canoniques est protégé.
4. Dans « Registre généalogique impérial », proposer un ancêtre ou raccorder deux lignages. Un lien confidentiel peut être reconnu en privé. Une révélation ouvre une version soumise à de nouveaux accords. Vérifier également l’absence de cousinage public dérivé d’un lien caché.

Les seuils économiques de viabilité restent à arbitrer par la régie. Le pilote enregistre sa qualification motivée de chaque profil. Les systèmes voisins doivent être reliés dans l’Atlas canonique. Les réserves supplémentaires sont inscrites par la régie sur référence d’un acte.

## Relancer les tests

Les tests utilisent des bases PostgreSQL temporaires sur des ports libres. La recette navigateur installe également ses propres comptes de test et lance le serveur compilé sur un port libre.

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

Les captures d’écran du portail sur ordinateur et smartphone, du terminal et le résultat des parcours sont écrits dans `.local/recette/`. Pour utiliser un Chromium déjà installé, définir `PLAYWRIGHT_CHROMIUM_EXECUTABLE` avec le chemin de l’exécutable. Le scénario navigateur utilise Chromium et une fenêtre mobile simulée.

## Sauvegarder et restaurer

Choisir un nom de fichier neuf. La sauvegarde du pilote contient des données de compte, des clés de second facteur, des contenus privés et le registre de jeu. La conserver dans un emplacement à accès restreint.

```sh
npm run db:backup -- export .local/pilote-sauvegarde.json
```

Pour restaurer, créer **une seconde base vide**. Dans un autre terminal ou un autre déploiement, faire pointer `DATABASE_URL` vers cette seconde base et garder la même valeur de `CAMPAIGN_KIND`. Appliquer les migrations du même commit. Lancer ensuite la restauration avant d’importer les références ou les comptes de démonstration.

```sh
npm run db:migrate
npm run db:backup -- restore .local/pilote-sauvegarde.json
```

Le pilote refuse d’écraser une partie existante. Les joueurs se reconnectent après restauration. Les liens de vérification de compte et de récupération de mot de passe doivent être redemandés.

## Paramètres d’une instance hébergée

- `DATABASE_URL` désigne la base PostgreSQL dédiée. `CAMPAIGN_KIND=test` identifie la campagne d’essai. La base de la future campagne réelle doit être distincte.
- `APP_URL` désigne l’adresse canonique du portail. Une instance accessible sur Internet utilise une adresse HTTPS.
- Pour une remise réelle des courriels, définir `MAIL_MODE=smtp`, `SMTP_URL` et `MAIL_FROM` puis faire un essai de réception. Le pilote local utilise les fichiers de courrier.
- `npm run db:staff -- adresse` habilite un compte existant et vérifié pour la régie. Son URI de configuration du second facteur est déposée sous `.local/activation-regie-*.txt`. Les tests d’accès se font avec les rôles distincts de la régie, du recruteur et du joueur.
- Le passage en campagne réelle relève d’une décision de l’organisation après sa recette. Les conditions et les textes d’information actuellement affichés concernent la campagne de test.

## Sources de conception

Le Ludificateur, 29 et 30 novembre 2026. Les contenus publics du portail proviennent des Livres du Monde, des sept Guides joueurs et de la charte graphique V0.3. Les personnages historiques et les liens attribués reprennent le registre des unions et la liste des règnes du Livre des Maisons. [Dossier du projet](https://drive.google.com/drive/folders/1Fexu8oOfEKdE54HVrgvVgIHEka9y1Ufe) · [Cahier des charges du lot 1 V0.2](https://docs.google.com/document/d/1_qDeXvvghSY_RmQoxm3a7w-UKPCCsR1TT6_roaehMPc/edit) · [Livre des Règles V0.5](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit)
