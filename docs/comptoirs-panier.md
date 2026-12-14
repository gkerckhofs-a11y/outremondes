# Comptoirs impériaux — achat direct et panier

- Fiche objet : quantité, total et solde après achat calculés immédiatement ; bouton « Acheter avec mes crédits » ou « Ajouter au panier ».
- Depuis le catalogue : ajout d'une unité sans quitter la boutique.
- Le panier couvre les six boutiques impériales (même stock et même bénéficiaire). Il est local au navigateur et isolé par identifiant de personnage ; aucun article n'est réservé. Les quantités peuvent être corrigées ou retirées avant paiement.
- Les prix sont ceux des offres présentées au chargement ; le serveur contrôle prix, révision, version, stock, personnage, droits, état vital et crédits. Toute offre devenue invalide entraîne le refus de l'ensemble, sans débit partiel.
- Un seul mouvement de crédits vers imperium:comptoirs, un reçu par référence achetée, possessions créées selon les règles de cumul existantes. L'Observatoire continue à compter les lignes de reçus, et non les commandes groupées.
- Plafond conservé de 1 000 000 C, étendu au total du panier ; 1 000 unités au total et 50 références distinctes maximum. Les références différées et exceptionnelles restent interdites en vente ordinaire.
- En cas d'incertitude réseau, la référence et les lignes exactes sont gardées dans le navigateur ; une reprise vérifie l'entrée immuable du journal, sans nouveau débit. Le panier est conservé après refus et vidé après succès (hors achat direct). Le stockage local est requis.
- Aucun changement des tarifs, des stocks, des crédits ou des droits de production ; aucune migration de schéma.

## Recette
Tests unitaires et PostgreSQL dans tests/comptoirs-cart.test.ts. Contrôler aussi dans un navigateur connecté : achat direct, ajout depuis le catalogue, navigation entre deux boutiques, quantité, retrait, solde insuffisant, changement de stock par Régie, succès et retour Mes achats, retry après coupure réseau, séparation des paniers entre personnages, présentation mobile. Les tests navigateur sont à réaliser avant publication.
