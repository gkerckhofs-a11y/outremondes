# Bourse impériale des missions — lot 1

Accès depuis le bureau de métier ou l’Annuaire, dans la campagne où les Comptoirs professionnels sont ouverts. Le filtre « Selon mes compétences » utilise les compétences acquises, y compris celles conservées après un changement de métier.

## Le parcours

1. Un personnage actif, y compris Sans Maison, décrit un travail public, la preuve attendue, une compétence et un prix fixe de 1 à 1 000 000 de crédits. Une annonce correspond à un prestataire et à un cycle. Le même commanditaire ne peut pas reprendre le même titre dans le cycle.
2. Les candidats intéressés transmettent une proposition privée. Ils peuvent la retirer avant attribution. La candidature ne crée aucune annonce de service dans l’annuaire.
3. Le commanditaire choisit une candidature parmi celles toujours recevables. Une seule commande est créée, même si deux validations arrivent en même temps. Le prestataire peut encore refuser par annulation.
4. Dans « Mes commandes », la signature réserve les crédits. La remise privée est payée lorsque le commanditaire en confirme la réception. L’annulation avant règlement ou la clôture sans confirmation restitue la réserve. Pour refaire appel aux candidats après une annulation, publier une nouvelle offre.

Le solde est vérifié au dépôt et au choix du candidat. Une offre publiée ne garantit donc pas à elle seule le paiement. Attendre la signature avant d’agir. Le mandat de gestion permet d’engager la trésorerie de la Maison. L’administrateur d’une institution peut l’indiquer comme commanditaire en finançant personnellement la mission.

## Fonctions existantes réutilisées

| Besoin | Registre |
|---|---|
| Proposer ses services ou choisir un professionnel connu | [Annuaire](../ui/professional-market.tsx) |
| Publier une demande ouverte et choisir une candidature | [Bourse](../lib/mission-board.ts) |
| Signer, réserver, livrer, régler, rembourser et reconnaître un service | [Commandes existantes](../lib/professional-contracts.ts) |
| Affecter une tâche interne sans prix | [Registre de Maison](../lib/house-board.ts) |
| Organiser des livraisons de produits | [Contrats de fourniture](../lib/comptoirs-contracts.ts) |
| Valider des épreuves en rencontre ou en expédition | [Rencontres](../lib/encounter-missions.ts) et [expéditions](../lib/collective-missions.ts) |

La migration 187 conserve les commandes antérieures et exige une origine unique, annonce de service ou mission. Les règles de métier, la progression, les mandats et les effets militaires restent inchangés.

## Recette isolée

Exécuter `node --import tsx --test tests/mission-board.test.ts` puis, après compilation, `node --import tsx scripts/recette-bourse.ts`. Cette seconde recette utilise trois sessions et vérifie aussi que le HTML envoyé au tiers ne contient pas la candidature.
