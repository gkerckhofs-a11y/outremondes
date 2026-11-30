# Recette du correctif du lot 1

Le Ludificateur, 30 novembre 2026. Le correctif applique les règles V0.5 au pilote de la première Maison. [Ticket nº 8](https://github.com/gkerckhofs-a11y/outremondes/issues/8) · [Livre des Règles V0.5](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit) · [Chapitre 1 bis du Jeu des Maisons](https://docs.google.com/document/d/1vaHOlXpYujBMI2xSo6bcMcaUAQY8DrA4Nj9BfVPnfGo/edit) · [Cérémonial des six Maisons](https://docs.google.com/document/d/1gvKnW87oIJPZE0dPO3FJE1NfchSEamP8l1AkhQ6Lpqc/edit)

## Essayer la reconnaissance

À l’étape **Histoire et famille**, choisir la suite, le lignage d’accueil ou un lignage extérieur. La demande peut également être actualisée depuis la fiche personnelle. La provenance reste accessible au joueur et aux personnes habilitées. Une personne peut choisir que le motif de lignage soit publié sur sa fiche RP. Le public voit le droit de port résultant d’une reconnaissance active, y compris lorsque le motif reste confidentiel.

À la fondation, sélectionner séparément les personnages qui entrent dans la Maison et les demandes consenties à reconnaître dans le lignage initial. La régie examine la liste versionnée et signe l’acte dans `/regie`. Pour une admission ultérieure, le héraut du lignage concerné ou la régie statue dans `/regie/noblesse`. Ce registre permet aussi d’examiner les anciennes prétentions, de soumettre une archive historique à une seconde autorité et de révoquer un motif précis.

La noblesse de mérite possède un type d’acte personnel dans le registre. Son attribution par adoubement ou par acte impérial relève des lots suivants. La reconnaissance du lot 1 porte sur le droit fictionnel à la lame et au bouclier ordinaires.

## Sauvegarde et migration sur une campagne d’essai

Identifier la base de test via `DATABASE_URL` et `CAMPAIGN_KIND=test`. La commande de sauvegarde fonctionne avant et après le correctif. Choisir un chemin neuf, accessible à la seule régie. Pour essayer l’opération sur une copie d’une campagne existante, exporter son instantané puis utiliser une deuxième base.

```sh
npm run db:backup -- export .local/avant-noblesse.json
```

Sur la base de test choisie pour la mise à niveau, appliquer les migrations en place.

```sh
npm run db:migrate
npm run db:backup -- export .local/apres-noblesse.json
```

Pour vérifier la récupération, utiliser une **autre base vide**, migrée au même niveau et destinée au même type de campagne. La commande accepte un instantané V0.4 du pilote ou un instantané V0.5.

```sh
npm run db:migrate
npm run db:backup -- restore .local/avant-noblesse.json
```

Les anciennes fiches gardent leur version d’activation et leurs versions soumises. La migration reprend les titres reliés à un acte de reconnaissance. Les anciennes prétentions attendent une relecture. Une Maison déjà reconnue peut faire attester son lignage à partir de ses archives. Son ancien acte de fondation demeure consultable. Un dossier de fondation soumis en V0.4 doit être renvoyé en correction pour que le fondateur présente sa liste de lignage.

## Contrôles automatisés

| Cas de recette | Résultat attendu et vérifié |
| --- | --- |
| Six membres, avec puis sans fief immédiat | Quatre nobles explicitement admis, dont le Lord, deux membres de suite, un titre et une dotation de Maison. Une deuxième demande concurrente produit le même état. |
| Filiation, adoption, union et lignage extérieur | Une filiation ou une adoption reconnue peut soutenir une demande consentie. Une union seule et une demande en attente laissent le droit de port fermé. Le héraut intervient dans son propre lignage. |
| Modification, révocation et mérite | Un changement de consentement invalide le dossier soumis. Après la révocation d’un motif, le droit persiste si un autre motif est actif. Un acte de mérite de test reste personnel. |
| Sources historiques et confidentialité | Une source historique demande un passage publié et une seconde autorité. Les projections publiques, les notifications et les pages des personnages préservent les provenances confidentielles. |
| Catalogue | Les 54 combinaisons autorisées des 18 métiers sont testées à l’activation. Les 23 compétences civiles et les 2 aptitudes sacrées gardent leurs identifiants. Le Gardien des Cérémonials entre en jeu avec quatre compétences civiles. |
| Sauvegarde et restauration | Les données anciennes sont comparées avant et après migration. La migration est rejouée. Deux bases distinctes restaurent respectivement les instantanés V0.4 et V0.5. |
| Chromium | Portail, sept guides actualisés, neuvième livre, inscription, demande de noblesse extérieure et fondation jusqu’aux terminaux. Affichage vérifié sur ordinateur et écran mobile simulé. |

La recette du 30 novembre 2026 comprend **18 tests PostgreSQL** et **6 scénarios Chromium**.

Les commandes de reproduction figurent dans le [guide du pilote](pilote.md). La recette utilise des comptes synthétiques et un courrier local. La revue de la régie, la réception du courrier réel et les essais sur appareils physiques précèdent l’ouverture publique.
