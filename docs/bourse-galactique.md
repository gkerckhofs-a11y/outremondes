# Bourse galactique · premier lot

Le joueur ouvre **Bourse des matières** depuis l’Intendance ou les Comptoirs. La route reste `/jeu/comptoirs`. La Bourse des missions, le marché des possessions et les boutiques conservent leurs objets propres.

## Lire la cote

Chaque cours de matière correspond au total des crédits payés divisé par le nombre d’unités vendues pendant le cycle. Par exemple, trois unités vendues pour six crédits et une pour quatre donnent un cours de 2,50 crédits. Le prix d’une annonce est le prix du lot entier. Le prix unitaire indiqué à côté aide à comparer les lots.

L’historique retient les huit derniers cycles avec ventes par matière, parmi les dépôts actuellement publics. Un changement de visibilité dans l’Atlas peut donc modifier l’historique affiché. La variation compare les deux derniers cours disponibles, sur les valeurs avant arrondi. Le cours courant peut encore évoluer. Les ventes et reventes comptent séparément. Un seul échange peut suffire à déplacer la cote quand le volume est faible.

La source est le registre des offres vendues. Les achats de secours, les dons, les prêts et les offres sans acheteur restent exclus. L’Observatoire des Comptoirs suit les biens des boutiques et possessions pour la régie. Il conserve son périmètre et ses habilitations.

## Achat et transport

- Les ventes directes et les actes de Maison signés utilisent tous deux `marketOrder`. Le lot est remis au dépôt. Une revente peut porter sur une partie du stock disponible.
- Un achat personnel reste sur place. Les convois locaux sont réservés aux stocks de Maison.
- Pour la Maison, l’indication tient compte des dépôts admissibles dans le même système et des quarantaines totales. Elle ne réserve ni itinéraire ni crédit. L’affrètement reste soumis aux contrôles de la page Convois, dont le financement, la capacité et les aléas. Le dépôt d’arrivée doit avoir assez de place pour décharger.
- L’assistance entre Maisons gère les dons et prêts avec son propre accord. Un passage entre systèmes y fait intervenir les Passeurs. Il ne constitue pas un service automatique de livraison des achats.

Les prochains lots devront distinguer un ordre d’achat de matière d’une commande de biens existante. Pour les livraisons, il reste à définir qui paie, quand la propriété change et qui assume une perte en transit.

## Recette

Sur une base temporaire, exécuter `node --import tsx --test tests/galactic-market.test.ts`, puis après compilation `node --import tsx scripts/recette-galactique.ts`. Le second parcours utilise trois comptes, vérifie les vues à 360, 390 et 1300 pixels, les deux tris de prix, l’insuffisance de fonds, la vente collective, l’achat personnel et la remise en vente.

## Lot 2 · Ordres d’achat de Maison

Depuis **Bourse des matières → Ordres d’achat**, le chef de Maison ou son mandataire d’intendance choisit une matière, un dépôt public, une quantité et le prix du lot. L’écran signale un lot déjà proposé à cet endroit pour cette quantité, ainsi qu’un éventuel ordre identique de la Maison. Aucun rapprochement automatique ne déclenche une dépense.

La publication réserve les crédits dans le trésor. Le solde disponible baisse, le paiement attend la remise des matières. Un autre responsable habilité de la même Maison peut retirer l’ordre. À l’échéance ou au gel du cycle, les crédits encore réservés redeviennent disponibles.

Les vendeurs trient les besoins par prix unitaire décroissant et peuvent choisir **Que je peux fournir**. Il faut disposer du lot complet au bon dépôt. Les matières déjà réservées pour une autre offre ne sont pas disponibles. Le fournisseur choisit son stock personnel ou celui de sa Maison, ce dernier exigeant l’intendance et Négoce. Les gestionnaires du trésor acheteur ne peuvent pas servir leur propre Maison. Si le signataire de l’ordre perd ses droits, la vente est refusée et un responsable peut retirer l’ordre.

Le premier règlement valide transfère le prix et la propriété au dépôt, sans livraison. Le signataire reçoit une notification. Le registre de la Maison affiche ses ordres retirés et exécutés pour le cycle consulté. Les ventes alimentent la même cote que les offres classiques.

### Périmètre et vérification

Les demandes du marché des possessions concernent des modèles d’objets. Les commandes des Comptoirs et les contrats de services gardent leurs propres règles. La migration 189 ajoute uniquement le carnet des matières et étend les réservations existantes. Chaque ordre exécuté référence une vente unique dans le registre existant.

La recette automatisée se trouve dans `tests/ordres-achat.test.ts` et dans le parcours navigateur `scripts/recette-galactique.ts`.
