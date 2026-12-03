# Outreciel · possessions et échanges du pilote

Le lot B du cahier V1.1 prolonge le socle économique fusionné dans la branche `pilote-transversal-quatre-cycles`. Il propose un inventaire de personnage distinct des ressources localisées sur les fiefs, et des offres personnelles rattachées aux correspondances du jeu. [Cahier des charges, §§5–6](economie-individuelle-v11/cahier-des-charges.md) · [Socle du pilote](https://github.com/gkerckhofs-a11y/outremondes/commit/a0312773312b3d4a7082a8c081d5cd4290469888)

## Code réutilisé et périmètre du pilote

| Parcours | Service existant | Mise en œuvre du lot B |
| --- | --- | --- |
| Inventaire | Personnages et mandats du pilote, compte personnel du grand livre, œuvres et images publiées | Modèle versionné et propriété par personnage. Une quantité peut être réservée, transférée ou retirée. Les biens uniques ont leur identifiant propre. La propriété d’un objet qui cite une publication conserve un lien avec le Wiki sans accorder de droit éditorial. |
| Missives et commerce | Correspondances privées et blocage social, écritures en crédits impériaux | Cadeaux, ventes et trocs sur accord du destinataire. Le comptoir accueille les ventes et les demandes d’achat publiques de biens licites. Une offre fixe la contrepartie et réserve le bien ou les crédits engagés. Durée d’essai de sept jours. Les échanges personnels sont immédiats à l’acceptation et gratuits en fret. |
| QR de représentation | Impression de QR des rencontres et lecture des lettres de crédit | Étiquette opaque à imprimer, consentement renouvelable à la consultation, page de lecture distincte des actes de transfert, statut de l’objet et de sa représentation. La page révèle les données autorisées. Elle affiche « Objet non identifié » tant que l’autorisation de consultation porte sur un objet non identifié. |
| Commandes | Contrats professionnels, signature, séquestre, preuve, réception et clôture de cycle | Possession facultative lors de la remise dans une commande financée personnellement. La réception ou clôture remplit le contrat avec les écritures prévues. Les besoins de commandes multi-cycles sont documentés pour l’évolution du moteur historique. |

La régie ouvre les possessions et les échanges pour le prochain cycle d’essai depuis `/regie/economie-individuelle`. La campagne de test démarre avec ce module fermé. Les nouvelles tables sont ajoutées à l’export et à la restauration. Le registre d’essai peut être alimenté par des modèles et attributions de régie. L’acquisition exploratoire, les ateliers, la connaissance des recettes et les actifs d’établissements dépendent des lots suivants.

## Utilisation et exploitation

- La régie prépare puis publie les versions de modèle depuis `/regie/possessions`. Un exemplaire conserve sa version publiée et sa provenance. La régie effectue l’identification sur justification dans ce pilote.
- Le joueur dispose de `/jeu/possessions` pour filtrer, consulter, échanger et imprimer. Le comptoir est accessible aux personnages actifs. La publication sur le comptoir demande une fiche publiée. Pour une demande d’achat, les crédits sont réservés à l’ouverture et le fournisseur désigne l’exemplaire ou le lot remis.
- Le propriétaire fixe le public de l’étiquette ou la révoque. L’exposition sur le profil exige un QR public d’un objet identifié et un choix séparé. Lors d’un transfert complet, l’accord du propriétaire précédent arrive à son terme. Lors d’une division, le QR d’origine désigne le lot d’origine.
- La commande `npm run db:expire` traite les offres échues et libère les biens ou crédits réservés. L’ouverture du cycle suivant reprend le traitement des échéances. L’exploitation continue de cette commande dépend de l’ordonnanceur de l’hébergement de test.

La remise de possessions reprend le calendrier des commandes professionnelles historiques. Une commande ordinaire se règle à la réception. Une commande importante reste liée à la clôture du cycle. Les commandes de Maison conservent leur chemin existant et la remise d’un lot concerne les commandes financées personnellement. Les enchères figurent au lot F, et les matières confiées ou les commandes multi-cycles demandent leur propre extension.

## Recette du lot B

Sur la source finale, `npm test` réussit avec **177 tests**, dont les **21 tests** du lot B disponibles par `npm run test:possessions`. La recette Chromium intégrée vérifie aussi la lecture d’un QR non identifié, la pièce jointe réelle dans les Correspondances, le refus d’un autre compte, la vente mobile et le rejeu de l’acceptation.

La campagne d’essai isolée couvre des personnages de deux Maisons. La régie a créé et publié les modèles, attribué les biens puis identifié l’un d’eux. Le QR de la fiche inconnue a conservé sa projection générique jusqu’au nouvel accord. Une étiquette A4 a été décodée et un QR ancien a perdu son accès après la cession. Les échanges privés ont réglé une vente de 2 C, un cadeau et un troc. Le comptoir a apparié une demande d’achat à un bien licite et réglé son prix de 1 C. Le retrait, le refus et l’échéance simulée ont libéré la réserve.

Un scénario a interrompu la réponse HTTP après l’enregistrement de la vente. Après redémarrage de l’application et de PostgreSQL, le rejeu a conservé la même vente et les mêmes écritures. L’export a restitué dans une seconde base migrée les biens, réserves, QR, offres, correspondances et écritures. Le test de sauvegarde accepte aussi une copie issue du pilote A et initialise le registre B vide.

[Inventaire sur téléphone](economie-individuelle-v11/possessions-mobile.webp) · [Offre reçue par missive](economie-individuelle-v11/offre-missive-mobile.webp) · [Cartel consulté par QR](economie-individuelle-v11/cartel-qr-mobile.webp)

L’essai utilise un PostgreSQL persistant dans l’espace de travail. Un accès web pour les joueurs demande un environnement d’essai durable.
