# L’Oracle · Première recette

Référence de conception · Le Ludificateur, patch V5.1.02, 8 décembre 2026.

## Socle vérifié

- La branche V5.1 de recette fournit les comptes, le personnage actif, Mon Nexus, la Bibliothèque et les acceptations 18+ V5.1.01. Cette dernière vérification est réservée aux campagnes de test dans le socle actuel.
- La Grande Charte des Sceaux fournit les passages de référence pour les deux exemples. Le registre du Gouvernement impérial et les procédures en cours de recette n’alimentent pas ces réponses.
- L’état du déploiement public, les éditions effectivement ouvertes aux joueurs et les prestataires en production ne sont pas attestés par ce lot.

## Parcours en campagne de test

Activer `OUTRECIEL_ORACLE_RECETTE=1` et `OUTRECIEL_V51_LEGAL=1` avec `CAMPAIGN_KIND=test`, puis appliquer les migrations sur PostgreSQL de recette. Depuis Mon Nexus, un personnage actif dont le compte a accepté l’édition courante des conditions peut ouvrir L’Oracle. La restriction de majorité, l’inactivation et le décès reconnu ferment les lectures et écritures de ce parcours.

Le formulaire accepte une question libre. La simulation reconnaît quelques formulations d’exemple et explique ses limites pour les autres. « Comment fonctionne l’Imperium ? » renvoie aux articles 20, 24, 26 et 31 de la Charte. L’adaptateur simulé repose sur des versets édités et des renvois déterminés côté serveur. Les renvois pointent vers des passages de l’édition présente en recette. Toute consultation est gratuite.

Le texte de la question n’est jamais écrit en base ni renvoyé dans l’URL. Un aperçu privé enregistre l’identifiant de la réponse simulée et son empreinte. Il expire au bout de 15 minutes et les consultations suivantes purgent les aperçus expirés. Les aperçus sont exclus des sauvegardes. Une conservation volontaire copie le verset et ses références dans le recueil privé, sauvegardé avec la campagne. Le joueur peut retirer sa propre copie.

## Restant avant ouverture

Le catalogue des éditions homologuées, la recherche documentaire, le partage et le Livre des Révélations relèvent des lots suivants. La configuration du fournisseur, la confidentialité et la maîtrise des coûts devront être vérifiées sur l’environnement retenu avant les appels payants. Cette recette choisit des réponses fixes et fonctionne sans fournisseur externe.
