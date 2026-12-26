# Dossier de mise en boutique — Outreciel

Dossier de préparation, non déclaration approuvée. Date de référence : 23 décembre 2026.
La version de production et le compte Play ne sont pas modifiés par cette branche.

## Fiche

- Titre : **Outreciel**
- Langue principale : français (France) ; distribution Belgique en premier proposée, à élargir selon la décision du propriétaire.
- Type proposé : jeu, jeu de rôle. Gratuit à l'installation ; sans publicité proposée, à vérifier sur la configuration et le contenu effectivement distribués.
- Public : adultes 18 ans et plus. Ne pas sélectionner les enfants. Le questionnaire IARC doit refléter l'univers de fiction, les échanges entre joueurs et les contenus réellement disponibles ; ne pas prédéterminer la classification.
- Description courte : Votre Nexus de jeu de rôle : Maisons, alliances, voyages et aventures.
- Description longue : reprendre la proposition dans [README.md](README.md).
- Assistance : https://outreciel.be/aide ; confidentialité : https://outreciel.be/confidentialite ; suppression : https://outreciel.be/aide?vue=donnees#retour (cette dernière URL est introduite par cette PR ; contrôler après publication web).
- Fournir les coordonnées de l'organisation réellement vérifiée par Google ; ne pas fabriquer de nom légal, adresse, contact ou D-U-N-S.
- Accès à l'application : indiquer que certaines fonctions nécessitent un compte ; fournir des identifiants de revue dédiés avec accès au Nexus et à la Maison, sans droits de régie, sans données réelles ni étape de validation nécessitant une intervention humaine pendant la revue. Créer et contrôler ce compte lors de la recette interne ; ne pas le commiter.

## Accès de revue depuis Android 1.0.1

Le binaire `be.outreciel.app` ouvre `https://outreciel.be/jeu`. Sur une session anonyme, la page de connexion issue de ce trajet doit proposer **Accès de revue Google Play**. Le lien ouvre, dans la même navigation, `https://outreciel-revue--outreciel-revue-play.europe-west4.hosted.app/connexion?suite=%2Fjeu`. Il ne transmet aucun identifiant, contenu de formulaire ni référent. Il ne concerne ni la connexion ordinaire ni la Régie.

Instructions à valider sur une installation Android réellement distribuée avant soumission : ouvrir Outreciel sans session joueur, choisir **Accès de revue Google Play**, vérifier le domaine de revue, saisir uniquement le compte fictif remis dans la rubrique Accès à l’application de Play Console, accepter soi-même les conditions, puis consulter le Nexus, la Maison, le Conseil et les missives. Ne jamais saisir ces identifiants dans le formulaire du site joueur. Si le navigateur affiche une barre d’adresse pour ce domaine distinct (comportement possible d’une TWA hors de son origine de confiance), vérifier que le retour Android et la navigation fonctionnent ; ne pas présenter une recette navigateur comme preuve Android. La démo ne contient pas de données de vrais joueurs et n’envoie pas de courriel réel, ni de requête à Gemini. Les déclarations Play doivent décrire aussi les fonctionnalités effectives de la version des joueurs. Aucun identifiant n’est conservé dans ce dépôt.

## Ressources graphiques

`node android/prepare-store-assets.mjs` produit l'icône 512×512 RGBA et le visuel 1024×500 RGB à partir des ressources officielles du site. Les dimensions, le format et la taille de l'icône sont contrôlés.

Le job GitHub Actions `store-assets` prépare ces deux fichiers, teste le formulaire de suppression et capture les écrans réellement rendus sur profil mobile 390×844, densité 2, à partir d'une campagne fictive locale et isolée. Les images 780×1688 montrent le Nexus, le Conseil et les missives. Ne jamais utiliser un écran d'administration ou des données de vrais joueurs. L'artefact de recette n'est pas une preuve du rendu de l'Android signé : revoir les captures, leur cadrage et la navigation sur l'installation issue de Play avant de les soumettre.

## Sécurité des données : brouillon d'inventaire, non réponses définitives

Le fait que la TWA n'ajoute pas de SDK de collecte natif ne dispense pas de déclarer les traitements du site chargé. Les formulaires Google concernent la configuration publiée, les prestataires et les usages effectifs. Les classifications suivantes sont à confirmer contre le déploiement et les options réelles.

| Catégorie | Élément observable dans les sources | Vérification à terminer |
|---|---|---|
| Informations personnelles / identifiants | Compte, adresse électronique, alias, identifiant interne, sessions ; connexion Google lorsqu'elle est activée | Nécessité, origine, destinataires, consentements, suppression, authentification fédérée |
| Messages et autres contenus générés | Missives, discussions, candidatures, assistance, fiches, publications et contributions | Visibilité, modération, sauvegardes, suppression ou anonymisation réelle |
| Photos et fichiers | Table de médias, portraits et autres pièces lorsqu'un joueur les importe | Formats réellement acceptés, accès, purge des fichiers/miniatures et copies |
| Activité dans l'application | Notifications, historiques de jeu, événements techniques, actions et votes | Distinguer données de jeu, journaux de sécurité, télémétrie éventuelle, durée |
| Informations financières / achats | Modules d'offres, d'abonnement et de commerce présents dans le dépôt | Vérifier les modules actifs et l'absence de paiement numérique non autorisé dans la version Play ; ne pas assimiler monnaie RP à argent réel |
| Oracle | Question et réponse lorsque l'assistance IA est activée ; consentement et usage | Vérifier le traitement effectif, le prestataire, la région et les conditions de conservation |
| Données de localisation | Planètes et voyages fictionnels, sans correspondance nécessaire avec la localisation terrestre | Ne pas les déclarer comme géolocalisation réelle sans preuve ; contrôler les activités/rencontres et les permissions éventuellement utilisées |
| Appareil, diagnostics, publicité/mesure | Pas de SDK publicitaire ou analytique ajouté par le projet Android | Auditer navigateur, site, Firebase, logs et prestataires ; ne pas affirmer « aucune collecte » uniquement sur cette base |

Les informations nécessaires à la sécurité des données doivent être rapprochées de la politique de confidentialité existante et des conditions effectives : titulaire, contact, traitements, finalités, destinataires, durée et droits. Les réponses aux cases « collecte », « partage », « optionnel », « chiffré en transit » et « suppression » ne sont pas approuvées par ce document.

## Effacement et modération

Voir [PROCEDURE-EFFACEMENT.md](PROCEDURE-EFFACEMENT.md). La Régie dispose d'un suivi vérifié, d'une fermeture des accès, d'un inventaire direct et d'un effacement physique transactionnel des comptes sans dépendances sensibles. Les cas complexes liés aux actes et obligations collectifs restent ouverts jusqu'à une remédiation ciblée : aucune fausse clôture, aucune cascade aveugle. Le lien privé de suivi reste accessible après suppression.

Les protections personnelles couvrent les discussions, missives, profils, publications, rumeurs, auberges, registres de Maison, annonces commerciales et Révélations selon les droits existants. Un signalement contextualisé réutilise la file privée, le retrait nécessite les mandats appropriés. Vérifier aussi les surfaces spécialisées et le fonctionnement effectif de la modération avant soumission.

## Barrière de publication

- [ ] Approbation du propriétaire, compte Organisation vérifié, coordonnées exactes, package durable confirmé.
- [ ] Build signé avec clé d'envoi privée, certificat de signature Play réel, DAL publié et contrôlé.
- [ ] Recette de la version web finale, appareil Android réel, test de connexion et retour natif.
- [ ] Dossier de confidentialité, sécurité des données, effacement effectif et modération validés.
- [ ] Captures examinées, questionnaire de contenu, public et accès de revue complétés.
- [ ] Piste interne réussie puis autorisation expresse avant lancement public.

## Sources Google officielles (consultées le 23/12/2026)

- [Exigences graphiques et captures](https://support.google.com/googleplay/android-developer/answer/9866151?hl=fr)
- [Section Sécurité des données](https://support.google.com/googleplay/android-developer/answer/10787469?hl=fr)
- [Suppression des comptes](https://support.google.com/googleplay/android-developer/answer/13327111?hl=fr)
- [Contenu généré par les utilisateurs](https://support.google.com/googleplay/android-developer/answer/9876937?hl=fr)
- [Exigences d'API cible](https://support.google.com/googleplay/android-developer/answer/11926878?hl=fr)
