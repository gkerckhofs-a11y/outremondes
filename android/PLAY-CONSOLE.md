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

## Demandes d'effacement : préparation opérationnelle

Les deux chemins de demande (compte authentifié / accès public sans compte) réutilisent l'assistance privée. Leur réception côté régie est testée, mais **une demande reçue n'est pas un effacement accompli** : ne pas cocher « suppression disponible » définitivement avant d'avoir mis en place et éprouvé la procédure de bout en bout.

1. Identifier le demandeur de façon proportionnée et confidentielle, tracer la réception ; ne jamais demander son mot de passe.
2. Examiner les données liées au compte. Pour mesurer la complexité, `node --import tsx scripts/inventaire-suppression-compte.ts` crée sa propre base fictive, recense les clés étrangères directes simples vers comptes/personnages et compte les dossiers d'assistance publique liés à l'adresse. Il ne consulte pas de base existante. Il ne recense pas toutes les relations transitives, JSON, textes libres, fichiers, prestataires ni sauvegardes.
3. Définir pour chacun de ces ensembles une décision documentée : effacer, dissocier et anonymiser réellement, ou conserver uniquement en cas de justification précise. Distinguer les actes collectifs fictionnels des données personnelles du joueur ; aucun maintien systématique de données de profil ou de contenu identifiant sous prétexte d'archive.
4. Mettre fin aux accès, invalider sessions et jetons, vérifier l'identité fédérée et les données de prestataires. Contrôler publications, médias, données d'assistance, notifications, messages et traces indirectes. Une suspension de compte seule ne suffit pas.
5. Mettre au point et tester un traitement transactionnel sur une copie préalablement sauvegardée ; vérifier les invariants de Maison, les actes collectifs, les contenus des autres joueurs et l'impossibilité de réactivation accidentelle. Prévoir le traitement des copies de sauvegarde et des restaurations.
6. Valider les durées, exceptions et responsable de traitement, puis traiter et confirmer les demandes réelles selon la procédure autorisée. Garder une preuve minimale du traitement sans dupliquer les données effacées.

## Modération : garde-fou sans nouveau rôle

Les formulaires de signalement et la file de la régie sont réutilisés. La PR étend le blocage aux discussions Conseil, HRP, Agora, Sans Maison et débats accessibles. Les membres admis à la fiche incomplète peuvent se protéger sans obtenir un mandat ni un droit spécialisé. Une personne bloquée n'apparaît plus dans les discussions pour celui qui l'a bloquée ; les actes officiels et votes restent intacts. Le blocage existant des correspondants masqués demeure distinct pour ne pas révéler leur identité. Les profils publics rattachés à des comptes non NPC peuvent être bloqués via le profil ; l'assistance reçoit aussi les signalements généraux, de profils et de feuillets de rumeurs. Les contacts peuvent être débloqués dans Mon compte.

Avant soumission, vérifier en plus toutes les surfaces UGC (gazette, bibliothèque, rumeurs et pseudonymes, portraits, descriptions, rencontres, images et échanges spécialisés), le blocage des utilisateurs avec préservation des pseudonymes et la possibilité de signaler la personne/le contenu, la prise en charge régulière par la régie, la définition et l'acceptation des contenus interdits et les sanctions proportionnées. Les nouvelles protections ne valent pas attestation de conformité intégrale. Ne pas donner de mandat supplémentaire.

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
