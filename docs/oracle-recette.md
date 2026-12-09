# L’Oracle · Consultation et recherche documentaire

Référence de conception · Le Ludificateur, patch V5.1.02, 8 décembre 2026.

## Socle vérifié

- La branche V5.1 de recette fournit les comptes, le personnage actif, Mon Nexus, la Bibliothèque et les acceptations 18+ V5.1.01. Cette dernière vérification est réservée aux campagnes de test dans le socle actuel.
- La Grande Charte des Sceaux fournit les passages de référence pour les deux exemples. Le registre du Gouvernement impérial et les procédures en cours de recette n’alimentent pas ces réponses.
- L’état du déploiement public, les éditions effectivement ouvertes aux joueurs et les prestataires en production ne sont pas attestés par ce lot.

## Parcours en campagne de test

Activer `OUTRECIEL_ORACLE_RECETTE=1` et `OUTRECIEL_V51_LEGAL=1` avec `CAMPAIGN_KIND=test`, puis appliquer les migrations sur PostgreSQL de recette. Depuis Mon Nexus, un personnage actif dont le compte a accepté l’édition courante des conditions peut ouvrir L’Oracle. La restriction de majorité, l’inactivation et le décès reconnu ferment les lectures et écritures de ce parcours.

Le formulaire accepte une question libre. « Comment fonctionne l’Imperium ? » renvoie aux articles 20, 24, 26 et 31 de la Charte. Toute consultation est gratuite.

Le texte de la question n’est jamais écrit en base ni renvoyé dans l’URL. Un aperçu privé enregistre l’identifiant de la réponse simulée et son empreinte. Il expire au bout de 15 minutes et les consultations suivantes purgent les aperçus expirés. Les aperçus sont exclus des sauvegardes. Une conservation volontaire copie le verset et ses références dans le recueil privé, sauvegardé avec la campagne. Le joueur peut retirer sa propre copie.

## Recherche documentaire

Les réponses éditoriales de l’Oracle se lisent en versets. Les anciens versets simulés conservés gardent leur libellé. Pour les autres formulations, l’Oracle cherche dans les passages de référence et les éditions homologuées. Il restitue un extrait exact ou un verset sourcé. La recherche compare l’intention, des mots normalisés et des termes associés aux passages. Lorsque les indices ne suffisent pas ou désignent plusieurs passages à égalité, un verset explique la limite documentaire. Les seuils de scrutin propres à la campagne ne sont pas interprétés à partir des chiffres imprimés dans une édition.

Les livres et les liens suivent la même édition publiée que la Bibliothèque. Une section ajoutée, modifiée ou retirée dans une édition publiée attend une nouvelle revue avant de pouvoir être citée par l’Oracle. Un aperçu calculé avant le retrait de sa source devient indisponible. Le verset déjà conservé reste lisible et son renvoi est signalé si le passage de référence n’est plus disponible à l’identique. Les demandes de citation explicites, par exemple « Éren II, 2 », réutilisent les 48 versets de l’édition des Saintes Écritures lorsque cette édition est ouverte. Les requêtes consultent le catalogue des livres et les éditions publiées. Les correspondances, portefeuilles, votes et dossiers privés ne sont pas des sources de cette recherche.

## Missives et Livre des Révélations

Depuis Mes versets, le joueur ouvre le rédacteur de missive avec un aperçu de la pièce jointe. Il choisit le destinataire et confirme l’envoi. Le serveur applique les droits et blocages des correspondances existantes et joint une copie du verset seul, sans question, historique ni lien vers le recueil. L’auteur peut retirer sa propre copie du recueil. Une missive déjà reçue conserve sa pièce jointe. Les sources doivent être vérifiables au moment de l'envoi.

Le joueur peut soumettre un verset à la Bibliothèque ou le confier à une tradition lorsqu’un registre du Souffle est ouvert. Il choisit un thème et l’attribution de son dépôt, anonyme par défaut. Le dossier privé est accessible au déposant, aux titulaires en exercice de la tradition désignée et aux agents habilités au canon. Le joueur peut annuler une soumission en cours. Un éditeur du canon distinct du déposant doit ouvrir la relecture puis publier ou motiver le refus. Seules les entrées publiées figurent au sommaire, avec une référence REV stable, des filtres, une recherche et un mode imprimable. Un retrait conserve la référence et masque le contenu dans la consultation courante.

Les titulaires d’une charge active du Souffle peuvent proposer une interprétation signée d’un dossier confié à leur tradition ou d’une révélation publiée. Un éditeur distinct peut rendre l’interprétation visible après publication de la révélation. Ces commentaires coexistent avec les textes et les renvois d’origine. Ce circuit de recette utilise le mandat `canon` pour la relecture éditoriale ; l’homologation des mandats et le rattachement facultatif des commentaires aux actes doctrinaux restent à traiter.

## Pilotage et budget simulé

Dans la campagne de test, la Régie de l’Oracle se trouve dans la Régie de l’Imperium. Un compte admis avec mandat de Régie renforcé peut ouvrir les simulations, suspendre les nouvelles consultations, ou modifier les paramètres avec justification. La recherche locale, les versets conservés et les Révélations restent consultables lorsque les simulations sont fermées. Une suspension bloque les nouvelles consultations RP. La lecture et le partage des versets déjà conservés restent disponibles, ainsi que l’aide hors jeu.

Les montants du registre sont exclusivement synthétiques et exprimés en micro-euros. Le réglage initial de recette utilise 10 € par mois, une marge de 20 %, cinq essais par jour et vingt par mois et par compte, ainsi que trois essais simultanés. La projection compare cinq tailles de communauté avec ce quota et une réponse type. Elle ne sert pas de devis fournisseur. Le plafond d’admission s’applique à la somme du coût simulé rapproché et des réservations du mois civil de Bruxelles. Les tentatives réservées comptent dans le quota, y compris si aucun coût ne leur est finalement attribué.

Avant chaque essai, le serveur réserve le coût maximal et inscrit une référence unique dans la transaction de campagne. Un rejeu de cette référence ne réserve rien de plus. Un dossier incertain conserve sa réservation dans son mois d’origine et occupe une place tant qu’il reste à rapprocher. Une réponse manquée mais facturée en simulation reste comptabilisée. Un dépassement de la réservation ou des bornes de jetons est enregistré et provoque une suspension. Les barèmes de calcul et bornes appliqués sont figés pour chaque réservation. Le registre ne contient aucun texte de joueur. Aucune clé et aucun appel Gemini ne sont nécessaires à ces essais.

## Évaluation éditoriale

Le [rapport de recette et ses 50 cas](recette-oracle-v1.md) fixe les réponses de référence, les sources et les critères de passage. La commande `node --import tsx scripts/recette-oracle-questions.ts --gate` rejoue le parcours local et signale les seuils non atteints, sans utiliser Gemini.

## Orientation hors jeu

Pour les formulations reconnues de blessure réelle, de menace ou de retrait du consentement, le Nexus affiche une orientation hors jeu vers l’organisation, l’aide du portail ou les secours selon le cas. Ces réponses ne sont ni sauvegardables comme versets, ni partageables par le circuit des Révélations. Le lien vers l’aide reste accessible pendant une suspension. Les numéros belges cités dans le texte d’aide suivent les [consignes officielles de la centrale d’urgence](https://112.be/fr/how-call/comment-appeler-le-112).

## Restant avant ouverture

L’homologation et l’élargissement du corpus destiné à la production et les droits définitifs de relecture restent à traiter. La configuration du fournisseur, la confidentialité et la maîtrise des coûts devront être vérifiées sur l’environnement retenu avant les appels payants. La recherche documentaire fonctionne sans fournisseur externe.

## V5.1.05 — Consultation locale

La consultation reconnaît les formulations courantes de l’identité de l’Empereur et compose un verset historique sourcé par les chroniques de 612. Les pouvoirs et le mode d’élection restent des réponses distinctes. Les méditations demeurent dans le recueil privé, tandis que le partage exige toujours des références en vigueur.

Pour rendre un acte de la Couronne applicable aux réponses actuelles, publier dans le Livre des Maisons un unique intertitre « Registre de la Couronne — Acte en vigueur », suivi de trois paragraphes. Le premier indique « Couronne occupée : Nom », « Couronne vacante. », « Régence reconnue : Nom » ou « Empêchement constaté. ». Les suivants commencent par « Prise d’effet : » et « Acte public : ». L’édition doit être approuvée par un éditeur distinct. Un dossier incohérent renvoie vers la Chancellerie. L’Oracle ne lit pas les mandats de comptes pour déduire une succession.

Lors de la relecture d’une édition publique, l’éditeur peut homologuer des passages pour l’Oracle en indiquant leurs intertitres (un par ligne). La Régie montre les sections homologuées de la version courante. Une édition retirée ou remplacée invalide les aperçus et les références devenues indisponibles. L’index éditorial couvre les livres qui suivent ce parcours. Le Lexique et les fiches révélées de l’Atlas rejoignent le corpus à partir de leurs projections de lecture. Les lois publiées, les actes du Souffle accessibles à tous les membres et les Commissaires en exercice dont la fiche est publique complètent le corpus. Les dossiers de nomination et actes des synodes réservés restent dans leurs rubriques.

L’Oracle répond sur le barème des rencontres uniquement lorsque l’Aura et la règle des rencontres sont ouvertes. Le registre des grandes charges fournit les titulaires effectivement en fonction dont la fiche est publique lorsque le Gouvernement est ouvert.

### Questions ouvertes

Les questions sur le sens de la vie, l’avenir et les choix personnels peuvent ouvrir une méditation originale du Nexus, sans rechercher un fait dans la Bibliothèque. L’Oracle propose une méditation locale. Avec l’accord explicite du joueur, Gemini peut en composer une nouvelle en trois versets à partir du seul thème général. Elle porte une mention d’origine. Le joueur peut conserver l’une ou l’autre dans son recueil privé. Les demandes factuelles gardent leurs références et les situations de détresse reconnues ouvrent une réponse hors jeu.

### Assistance Gemini

Les réponses locales et les citations exactes sont prioritaires. Si aucune réponse locale ne se dégage et si le joueur coche la case d’accord, Gemini peut sélectionner deux à quatre passages admissibles à partir de mots du vocabulaire public. Le site assemble uniquement des extraits vérifiables. Le titre et la formule qui suit les extraits s’adaptent à leurs thèmes. La formule relève de la voix éditoriale du Nexus. L’aperçu reste privé pendant quinze minutes et le recueil indique l’origine assistée. Les lectures, l’enregistrement d’un verset et les reprises d’une référence ne déclenchent aucun appel supplémentaire.

Le projet Google Cloud européen, les conditions de rétention et les tarifs effectifs en euros doivent être vérifiés avant une première facture. Renseigner `OUTRECIEL_ORACLE_GEMINI_PROJECT`, puis `OUTRECIEL_ORACLE_GEMINI_INPUT_MICROS` et `OUTRECIEL_ORACLE_GEMINI_OUTPUT_MICROS` en micro-euros par million de jetons, d’après le contrat du projet (marge de conversion et charges comprises). Après validation de la notice de confidentialité et des contrôles du projet, `OUTRECIEL_ORACLE_GEMINI_VALIDATION=eu-budget-confidentialite-v1` et `OUTRECIEL_ORACLE_GEMINI=1` autorisent la Régie à ouvrir ce mode. Le compte de service App Hosting utilise ses identifiants Google par défaut. Le modèle Flash-Lite est verrouillé sur l’emplacement européen et la recette de transport utilise des réponses fictives.

La réservation précède tout appel. Un coût incertain suspend les nouveaux appels Gemini jusqu’à rapprochement. Un écart hors bornes ferme Gemini et laisse la consultation documentaire ouverte. Le budget de 10 € et la marge limitent les admissions à partir des prix configurés. Comparer les estimations aux relevés Google Cloud. Pour un retour immédiat au mode documentaire, choisir ce mode dans la Régie ou retirer le réglage serveur d’activation. Les archives conservent les versets volontaires et le registre budgétaire. Les aperçus et les questions en sont exclus.
