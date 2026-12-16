# Annuaire commercial de l’Imperium

## Parcours joueur

Dans Mon personnage, ouvrir Boutiques de l’Imperium. L’annuaire permet de chercher une enseigne ou un propriétaire et de croiser planète, système et spécialité. Sur une fiche de l’Atlas, « Commerces de ce monde » ouvre le même annuaire filtré. La présence est celle du personnage dans le registre des voyages civils. Une sélection sur la carte ou un devis ne la modifient pas.

Sur place, « Entrer dans la boutique » donne accès à la vitrine. À distance, « Préparer un voyage » ouvre la carte sur le monde choisi, sans réserver de passage. Un voyage en cours suspend l’accès aux boutiques localisées jusqu’à l’arrivée enregistrée. Revenir au Nexus ou aux voyages pour actualiser une arrivée échue.

Un Négociant rejoint un monde publié puis ouvre « Mon enseigne ». Il choisit le nom, la spécialité, la devise et la présentation. Le tarif reste de 5 crédits à la création. Une enseigne par personnage. L'adresse est fixée au premier enregistrement. La vitrine reprend les offres personnelles publiées que le marchand y rattache. Son propriétaire peut partir sans fermer boutique. La visibilité publique reste conditionnée à la publication du personnage et aux blocages entre comptes.

## Préparation en Régie

1. Vérifier la migration 169 et la présence des modules de voyages et de possessions pour les personnages concernés. Les droits du cycle continuent de s’appliquer.
2. Ouvrir Régie des Comptoirs puis Adresses des Comptoirs. Choisir une planète publiée pour chaque boutique impériale et échoppe importée. Aucun monde n’est attribué automatiquement. La première affectation restreint immédiatement les ventes. Un changement ultérieur par la Régie déplace l’adresse et conserve le stock.
3. Vérifier le résultat sur un compte de test local puis sur un compte situé ailleurs. Une offre du panier devenue inaccessible ne doit entraîner ni achat partiel ni débit. Les reçus des achats passés restent consultables.
4. Les commerces historiques sans adresse restent disponibles pendant la transition. Les anciennes enseignes déjà rattachées à un monde deviennent locales. Une enseigne indépendante sans adresse doit être située par son propriétaire lors de sa prochaine modification.

Le paramètre OUTRECIEL_ENSEIGNES ouvre seulement les vitrines et leur gestion quand les Comptoirs et l’économie sont disponibles. Les compagnies, contrats, prêts et autres affaires conservent leur activation séparée. Les ventes publiques sans enseigne et les échanges privés conservent leurs règles. Les stocks ne sont ni divisés ni réinitialisés.

## Vérification hors production

Après compilation, exécuter `node --import tsx scripts/recette-annuaire.ts` avec Chromium. Le script utilise sa propre base éphémère. Les noms et les attributions utilisés dans ce scénario n’établissent aucune adresse dans la campagne.
