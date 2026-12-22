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

Les lots suivants détaillent les ordres d’achat de matières et les modalités de livraison.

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

## Lot 3 · Contrats privés entre Maisons

Le carnet **Bourse des matières → Contrats privés** s’adresse aux détenteurs de Négoce et aux responsables de l’intendance des deux Maisons. Il reste distinct des dons, prêts, commandes de boutique et ordres publics.

1. Un négociant ou un responsable propose à une autre Maison d’acheter ou de vendre un lot entier. Il choisit le dépôt public, la matière, la quantité et le prix total. Le message facultatif permet de préciser les intentions de jeu. Aucun avoir ne change à ce stade.
2. La Maison destinataire peut refuser ou proposer une nouvelle version. Chaque contre-proposition conserve les deux parties et le sens de l’échange. Elle remet les signatures à zéro et libère la réserve. Le carnet conserve les versions précédentes.
3. Chaque signataire doit disposer des droits d’intendance. Le vendeur doit aussi posséder Négoce. Les deux Maisons peuvent signer dans l’ordre de leur choix. La première réserve sa part, en crédits ou en matières. Le signataire de la seconde déclenche le règlement immédiat de la version commune. Les droits et les disponibilités sont contrôlés de nouveau.
4. Si un mandat est révoqué avant le règlement, un responsable peut clore le dossier et libérer la réserve. Les accords en cours expirent à la fin du cycle.

Le règlement utilise la vente au dépôt existante. Les conditions privées et le prix n’apparaissent ni dans les offres publiques ni dans le calcul des cours. Les registres comptables conservent les mouvements. Les notifications invitent les participants habilités à consulter leur carnet sans reprendre le contenu de la négociation.

La remise simple au dépôt ne déclenche aucun convoi. Le lot 4 ajoute une option de livraison aux contrats privés. Les engagements récurrents relèvent du lot 5.

La migration 190 et les tests `tests/contrats-maisons.test.ts` couvrent les dossiers, les versions et les réservations. Le parcours `scripts/recette-galactique.ts` vérifie aussi la confidentialité sur un troisième compte, la contre-proposition sur mobile et la stabilité de la cote après le règlement.

## Lot 4 · Livraison commerciale

Dans **Bourse des matières → Contrats privés**, choisir le dépôt de départ puis la destination. Laisser « Remise au dépôt » pour une vente sur place. Les annonces et les ordres publics restent au dépôt.

### Conditions à négocier

- Le vendeur doit détenir et contrôler le dépôt de départ. L’acheteur doit détenir et contrôler la destination. Les deux dépôts doivent être publics et ouverts au fret.
- Un lot livré contient de 1 à 8 unités d’une seule matière. Le trajet local coûte 1 crédit avant protection. Une Porte directe coûte 3 crédits avant protection et requiert le module d’assistance. Le visa immobilise une unité de Nacre de la guilde au départ.
- La Maison organisatrice confirme le départ dans le contrat. Ses patrouilles et les commissions corsaires qui la ciblent interviennent dans le calcul du risque. Les choix de protection utilisent le barème du fret existant lorsque le risque est ouvert.
- Le payeur finance le fret et la protection éventuelle. La responsabilité des pertes se négocie séparément. Si elle revient à l’acheteur, le vendeur reçoit tout le prix après la traversée. Si elle revient au vendeur, sa part correspond au prix multiplié par les unités reçues, divisé par les unités prévues et arrondi au crédit inférieur. L’acheteur récupère le reste. Pour 3 unités à 11 crédits dont 2 reçues, le vendeur touche 7 crédits et l’acheteur en récupère 4.

### Signature, départ et règlement

La première signature réserve la part du signataire, fret compris. Une contre-proposition réinitialise cet engagement. À la seconde signature, un seul convoi est affrété et le prix, les marchandises et le fret sont mis en réserve. La Maison organisatrice donne ensuite l’ordre de départ. Un Passeur habilité réserve le passage intersystème dans le registre existant.

La clôture traite le convoi après les combats. En cas de blocus, de quarantaine, de dépôt saturé, de route indisponible ou de visa manquant, les avoirs restent en attente. Un visa inutilisé rend la Nacre à la guilde. Il faut le renouveler au cycle suivant. L’organisateur peut rappeler le convoi avant son départ. Dès le cycle suivant, un responsable de chacune des deux Maisons peut le faire. Un rappel restitue chaque avoir à son propriétaire.

Le moteur des convois traite la cargaison et les pertes une seule fois. Le contrat indique le nombre d’unités reçues, le règlement et le remboursement. Les conditions commerciales restent hors de la cote publique et du registre technique des Passeurs.

### Vérifications

La migration 191 conserve les conditions de transport avec le contrat et le lien vers le convoi. Le scénario `tests/livraison-commerciale.test.ts` couvre les réserves, les deux responsabilités en cas de piraterie, le visa, le rappel, la quarantaine, le changement de cycle et la restauration. Le parcours `scripts/recette-galactique.ts` couvre la négociation, le départ et le rappel sur mobile.

## Lot 5 · Approvisionnements entre Maisons

Dans les contrats privés, laissez « Un seul lot » pour une vente ponctuelle ou proposez de 2 à 12 cycles. Les Maisons négocient un lot identique par cycle, à prix fixe. Une modification de durée exige deux nouvelles signatures. La Bourse affiche le total théorique, fret séparé.

La première signature réserve la part du signataire pour un lot. La seconde déclenche la première échéance. Aux ouvertures suivantes, après la production, la Bourse vérifie les mandats, le stock, les crédits et, en cas de livraison, le trajet et la protection convenus. L’intendance voit les échéances encore à engager dans ses prévisions conditionnelles du cycle et du suivant.

- Au dépôt, remise et paiement sont automatiques.
- Avec livraison, la Bourse réserve un convoi commercial. La Maison organisatrice ordonne chaque départ et les Passeurs gardent la main sur les visas. Les règles habituelles de piraterie et de règlement des pertes s’appliquent.
- Un convoi antérieur encore réservé bloque le lot suivant. En cas de blocage, les intendances reçoivent un avis. Après correction, l’une des deux peut relancer avant le gel.
- Au gel, une échéance encore en attente est suspendue si un convoi précédent reste en cours. Sinon elle est manquée. Il n’y a ni cumul, ni prolongation, ni amende automatique.
- Une demande de résiliation peut être retirée. Seul l’accord des deux Maisons annule les échéances à venir ou en attente. Un convoi déjà réservé garde sa procédure de rappel.

La migration 192 conserve le calendrier et relie chaque échéance engagée à une vente privée unique. Les références sont fixées à la signature pour que les simulations et la publication utilisent les mêmes comptes de réservation. Les tests de cinq cycles figurent dans `tests/approvisionnements.test.ts` et le parcours mobile dans `scripts/recette-galactique.ts`.

## Lot 6 · Cabinet de l’Argentier

Dans le Bureau de l’Argentier, le Cabinet réunit les cours publics, les comptes autorisés et les engagements à surveiller. Les liens de chaque contrat ouvrent la fiche correspondante dans la Bourse, où les signatures, les ordres et les relances restent soumis aux contrôles habituels.

- Le métier d’Argentier donne accès aux cours publics et au guide. Les droits sur les lettres de crédit, distributions et dossiers fiscaux restent propres à chaque outil.
- Le Conseil et les gestionnaires de l’intendance peuvent consulter le budget et les stocks. Les contrats privés restent réservés aux personnes autorisées par la Bourse. Les offres et ordres de la Maison sont regroupés pour les gestionnaires.
- Le disponible tient compte des réservations. Les soldes de clôture reprennent la prévision de l’intendance pour le cycle courant et le suivant, hors flux conditionnels. Un avertissement signale un déficit ou des charges possibles dépassant le solde prévu.
- Le suivi signale notamment les échéances bloquées, les signatures attendues, les départs à ordonner, les visas et les demandes de résiliation.
- Pour chaque matière et chaque dépôt, les gestionnaires voient le manque éventuel entre les ventes contractuelles prévues au cycle suivant et le stock libre actuel. La prochaine production et les achats à recevoir peuvent encore modifier cet écart. Cet indicateur ne réserve aucun lot.

Le Cabinet lit les comptes et les contrats existants, sans nouvelle table ni traitement de cycle. Les contrôles figurent dans `tests/argentier.test.ts` et `scripts/recette-galactique.ts`.
