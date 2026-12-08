# V5.1.01 — Accès au jeu et documents légaux en recette

Le patch du Ludificateur du 8 décembre 2026 fixe le seuil à 18 ans révolus. Le contrôle implémenté recueille une déclaration explicite, sans date de naissance ni pièce d’identité. La petite fenêtre apparaît à l’inscription ou à la reprise d’un compte existant. Une fois la majorité déclarée, elle ne revient pas tant que la même édition reste acceptée. La case des conditions est distincte.

## Périmètre livré

- Le drapeau `OUTRECIEL_V51_LEGAL=1` est pris en compte uniquement avec `CAMPAIGN_KIND=test`. Les éditions 1.2 restent des versions candidates de recette. Toute bascule publique demande les vérifications et l’accord distinct du patch.
- La migration 110 conserve les données précédentes. Les nouveaux dossiers d’acceptation enregistrent la date serveur, la méthode et l’empreinte du texte. L’édition effectivement acceptée est consultable depuis le compte. La colonne historique du pilote n’est pas transformée en nouvelle acceptation.
- Mot de passe, entrée par invitation et connexion Google de Régie rejoignent le même contrôle de session. Une session ancienne ou non admissible peut ouvrir la page de mise à jour et l’aide publique. Les API de jeu utilisant la session commune refusent cette session. Une restriction de majorité ne modifie ni le personnage ni ses avoirs.
- Les agents habilités « comptes » peuvent consigner et lever une restriction motivée. Le contrôle est relu à chaque accès. Les attributions manuelles et les présences validées en Régie vérifient également l’admissibilité. Les dotations et primes automatiques ne créditent pas un compte inéligible dans cette recette.
- Les demandes relatives aux données utilisent le dossier d’aide existant. L’aide demeure accessible sans session, avec suivi privé par e-mail pour les demandes publiques. La fermeture, l’effacement et l’export ne sont pas exécutés à l’envoi.

## Vérification de l’existant le 8 décembre 2026

Les cinq GET anonymes du portail public sur `/`, `/conditions`, `/confidentialite`, `/inscription` et `/contact` ont répondu 200. La page des conditions affichait « Conditions du pilote ». Ces réponses ne contenaient pas d’en-tête `Set-Cookie` ni de script référencé par un attribut `src` absolu vers un domaine externe. Cette observation se limite aux réponses anonymes et à leur HTML source. Les flux authentifiés, le stockage du navigateur et les fournisseurs effectifs restent à inventorier sur la révision active.

Le code dispose de sessions PostgreSQL et d’une connexion Google pour la Régie via le SDK Firebase si configurée. L’envoi utilise le SMTP configuré. Le code de la route d’action fixe `om_session` à 604 800 secondes et `om_invite` à 300 secondes. Le premier est lié à une session serveur. Ces constats de code ne remplacent pas un inventaire de production. La dernière base attestée par l’intégration reste celle citée dans la proposition GitHub n° 47. Le build actuellement en service n’a pas été attesté de nouveau.

## Activation et retour arrière de la recette

Appliquer la migration 110 sur une base d’essai, exécuter les vérifications, puis activer le drapeau sur l’instance de recette. Retirer le drapeau rend à la session son comportement antérieur et conserve les preuves enregistrées. Réutiliser la même migration lors d’un prochain essai. Les exécutants futurs doivent ajouter une nouvelle édition de document au lieu d’en réécrire une déjà acceptée.

Restent à traiter selon le patch : l’inventaire réel des prestataires et des flux authentifiés, la qualification juridique des textes avant publication, le calendrier de conservation et la continuité d’un compte fermé. La procédure d’export, de fermeture et d’anonymisation nécessite son propre lot. L’Oracle ne fait pas partie de cette recette.
