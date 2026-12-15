# V6.4 — Lettres de créance et bureau des Passeurs

Complément du référentiel des métiers (`data/jeu-metiers.json`, PR 115) et du cabinet des traités (PR 118). Migration additive 165, sans modification de données existantes.

## Diplomatie

Conseil → Diplomatie → Lettres de créance et missions, accessible aussi depuis Carrière.
- Le titulaire ou conseiller d'une Maison reconnue et publique délivre une lettre à un membre de sa Maison, actif, possédant Contrats ou Protocole. La Maison partenaire est reconnue et publique.
- Le représentant, la Maison mandante, le partenaire, l'objet officiel, le signataire et les dates figurent dans le registre des personnages actifs. La publication en jeu est confirmée explicitement. Les objectifs et instructions séparés sont lus seulement par le représentant (personne ET compte d'origine, toujours dans la Maison) et les titulaires/conseillers actuels de la Maison mandante.
- Durée choisie de 1 à 365 jours, comme les durées historiques des mandats de signature. Défaut du formulaire : 30 jours. Le mandat de représentation est documentaire : aucune ligne dans mandates/pro_mandates/political_polls, aucun vote, droit de signature, rémunération, dépense ou bonus d'Aura. Les traités conservent leurs votes et signatures. Les lettres ne sont pas un préalable imposé aux propositions existantes.
- La lettre peut être révoquée par l'autorité actuelle de la Maison. Elle est affichée révoquée, expirée ou suspendue lorsque les conditions actuelles de représentation/publicité ne sont plus remplies. Une suspension liée à l'éligibilité peut prendre fin si celle-ci revient avant l'échéance ; une révocation est définitive.

## Passeurs

Voyages civils → Bureau des Passeurs, également depuis Carrière. L'accès aux avis suit les personnages actifs de la campagne d'essai.
- Un Navigateur-passeur possédant Navigation peut planifier sur tous les mondes actuellement desservis, sans accéder à la position, aux comptes ni aux voyages des autres personnages. Les itinéraires et prix estimés proviennent du même moteur que le devis civil et du module de cycle ouvert.
- Il diffuse un avis public en jeu ou une invitation à un seul personnage actif (les blocages de correspondance sont respectés). Retrait possible par l'auteur, y compris si sa compétence a été retirée. Les avis ne sont diffusés que pendant le cycle, tant que la liaison et l'auteur restent admissibles.
- Les destinataires à l'origine peuvent ouvrir le parcours de réservation civil normal. Aucun billet n'est créé par l'avis, aucune place ou monnaie réservée, aucun déplacement automatique ou voyage groupé. Les rendez-vous du message sont RP, pas des horaires garantis.
- Le mandat existant de réservations de passage ou la Régie seuls peuvent homologuer les liaisons des Marches et utiliser l'outil existant d'autorisations des flottilles. Aucun droit conféré par Navigation ou l'affiliation à la Guilde. Aucune modification du tarif, du paiement des voyages, du Nacre, des ordres et de leurs règles.

## Recette
Tests sur données d'essai: lecture publique versus instructions privées, révocation/expiration/suspension, absence d'autorité nouvelle et signature refusée, parcours accessible, avis privé, retrait, mandat technique, blocage et absence de mouvements économiques. Sauvegarde des deux registres incluse. Recette authentifiée intégrée à scripts/recette-professions.ts ; exécution CI et restauration complète à contrôler avant publication. Aucune mise en production.
