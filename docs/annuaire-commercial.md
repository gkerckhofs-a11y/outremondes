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

## Plan d’implantation proposé

Le tableau ci-dessous s’appuie sur les notices de l’Atlas et les provenances du catalogue. Les systèmes sont ceux du registre fondateur. La Régie reprend le système réel de chaque planète dans la campagne et recalcule les routes à partir des Portes ouvertes. Une lecture du registre ne crée ni établissement, ni adresse, ni lot.

| Comptoir impérial | Monde | Système fondateur | Motif |
|---|---|---|---|
| La Lame et le Laurier | Veyr | Veyr | Écoles de service et tradition des officiers |
| L’Atelier des Mondes | Kareth | Kareth | Instruments et écoles scientifiques |
| Le Grand Grimoire | Sépale | Astréa | Herboristes, médecins et pétale de nuit |
| L’Écrin de la Concorde | Halys | Halys | Commandes de prestige et mécénat |
| L’Herbier des Mondes | Vélune | Orvane | Perle des marais et ravitaillement des expéditions |
| Pierres et Étoiles | Ronce | Meros | Cuivre astral, silice et obsidienne |

| Échoppe des Secrets | Monde | Motif |
|---|---|---|
| Cabinet des Mondes perdus | Vespéra | Vestiges et inscriptions indéchiffrées |
| Échoppe des Mille Soleils | Névane | Entrepôts et réexpédition des lots |
| Archives oubliées | Clairval | Actes anciens des domaines de fondation |
| Bazar des Confins | Neris | Haltes des compagnies aux frontières |
| Rose des Étoiles | Orvane | Capitaines et Passeurs |
| Reliquaire du Souffle | Astréa | Sanctuaires des trois traditions |
| Héritage des Cours | Solance | Audiences et faste impérial |
| Vestiges du Voyageur | Teras | Relais de transit et anciens serments |
| Comptoir des Naufragés | Sélas | Archipel et stations de communication |
| Atelier des Énigmes | Tessyr | Enquêtes sur les liaisons oubliées |

Les dix échoppes sont celles du registre iconographique. Seules celles qui ont réellement été importées apparaissent en Régie. Une correspondance exacte du nom commercial permet de suggérer une adresse. En cas d’homonymie, la sélection reste manuelle. L’adresse d’origine est conservée pour comparaison. Le choix reste individuel et doit être confirmé par la Régie. Aucune proposition ne déplace une enseigne indépendante.

Sources internes · [Notices des mondes](../data/portraits-mondes.json), [provenances des composants](../data/comptoirs-v60.json), [boutiques impériales](../data/comptoirs-boutiques.json), [échoppes illustrées](secrets-illustrations.md) et [réseau de transport](../lib/marches.ts).
