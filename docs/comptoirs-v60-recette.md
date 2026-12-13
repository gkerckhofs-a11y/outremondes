# Les Comptoirs de l’Imperium — V6.0, tranches 1 et 2

Source : cahier des charges V6.0 du 13 décembre 2026 ; branche publication-pilote-firebase après PR 88 et 90.

## Périmètre implémenté
- Catalogue de 50 objets et 27 fabrications, import Régie sans stock automatique, achats confirmés, inventaire, consommation de baumes et élixirs hors stase, coût d’Aura à la fabrication, deux savoirs d’initiation.
- Enseigne de négociant à 5 C, vitrine des offres personnelles, sans entretien. Compagnie civile avec au moins deux associés, apports consentis en crédits, trésorerie séparée dans le registre existant, votes pondérés par 10 000 parts, majorité strictement supérieure à 50 %, mandats et distributions. Les apports supplémentaires ne modifient pas les parts.
- Contrats personnels sur 1 à 12 cycles : séquestre intégral, règlement à la livraison, lots partiels ou complets, restitution des soldes non livrés à l’échéance ou à la rupture mutuellement consentie. Une tranche manquée clôt les livraisons futures. Les commandes ouvertes et les offres simples du marché historique restent distinctes.
- Dépôt-vente personnel : réserve du lot, commission libre en centièmes de pourcentage, acceptation du négociant, achat atomique et répartition du prix, restitution du lot lors d’une annulation ou expiration.
- Enseignement gratuit ou payant des savoirs fondateurs entre personnages qualifiés, consentement et révision du savoir. Le maître conserve son savoir.
- Gazette commerciale. Concessions nominatives temporaires sur un site public protégé et détenu/contrôlé par le concédant : prix fixe ou gratuit, 1 à 90 jours, sans déroger au quota des sites. Les concessions ne remplacent pas les permis ordinaires.
- Prêts personnels : capital versé à l’acceptation, échéance négociée, remboursements volontaires partiels, défaut enregistré sans prélèvement automatique.
- Testaments versionnés et confidentiels, legs en crédits, lots de possessions et parts, ouverture après décès reconnu, accord du bénéficiaire et exécution motivée par la Régie. Aucune succession automatique, aucun héritier par défaut. Les dettes, réservations et statuts doivent être résolus au préalable. Pas d’héritage d’Aura ni de mandat.
- QR des offres, références et dépôts-ventes, lien depuis Nexus/Patrimoine, observatoire des achats impériaux, fabrications et échanges historiques. Pas de débit par scan.
- Livre des Comptoirs rédigé, ajouts aux chapitres existants sans modifier leurs titres illustrés ; publication de ce nouveau livre distinctement verrouillée tant que les illustrations ne sont pas prêtes.
- Migrations additives 150–154, sauvegarde/restauration.
- Registre exceptionnel des anneaux : vente nominative acceptée et réglée, constat motivé Régie pour succession/découverte, rapprochement des boucliers préexistants, plafond de trois champs au moment de l’émission ; aucun anneau créé automatiquement.
- Préparation de 19 brouillons de sites de récolte naturels sur les mondes publics, à relire et publier individuellement par la Régie.

## Activation de recette, jamais automatique
CAMPAIGN_KIND=test ; OUTRECIEL_COMPTOIRS_V60=1 ; OUTRECIEL_COMPTOIRS_PRODUCTION=1 pour la fabrication ; OUTRECIEL_COMPTOIRS_AFFAIRES=1 pour les tranches civiles. Modules possessions/ateliers et Aura ouverts, puis import explicite de la Régie. Les soins dépendent du Nexus V1. OUTRECIEL_COMPTOIRS_EDITORIAL reste désactivé jusqu'à l'illustration du Livre des Comptoirs. Ne pas couper les modules avec des engagements actifs ; exécuter périodiquement db:expire. Les stocks du JSON sont des propositions, non des dotations.

## Reste à réaliser / arbitrer
- Intégrer les 50 images et les planches GN imprimables ; ce lot est exclu du chantier actuel.
- Patrimoine matériel réellement détenu par les compagnies (actuellement trésorerie propre, apports en crédits et vitrine personnelle), achats et contrats au nom collectif, cession de parts hors succession, dissolution et liquidation, règlement des litiges et des dettes successorales.
- Exclusivité ou quote-part sur les concessions, relecture des brouillons de collecte et kits GN après validation des provenances.
- Personnalisation des objets, inventions et recherche, transmission avancée de savoirs privés et droits d’enseignement.
- Les scénarios détaillés d’intrigue successorale et de découverte ainsi que l’adjudication publique restent à écrire. Le registre d’attribution et la vente nominative sont codés, aucun objet créé ; pas de fabrication ni vente libre.
- Observatoire complet par cycle, dépôts, prêts et contrats, statistiques de prix et suivi des pénuries. Gazette commerciale à intégrer à la Gazette impériale existante.
- Effets de l'élixir de stase et du Poison du Voile, marché noir autonome et assurance restent différés.
- Barèmes non arbitrés : délais, plafonds techniques, prix, stocks, modalités des dettes et successions sans testament. Les choix de mise en œuvre sont soumis à la recette.

## Recette bloquante
Compilation TypeScript, PostgreSQL migrations, sauvegarde/restauration, tests unitaires et transactionnels, contrôles d'accès, absence de double débit, respect du consentement, égalité 50/50, réservations et concurrence, expiration et décès, protection de la vie privée et de l’Atlas. Tests mobiles et parcours de bout en bout. Les écritures ne doivent pas être activées en production sans recette concluante. Les échecs de recette précédents sur les titres non illustrés et la syntaxe JSX ont été ciblés par ce correctif ; confirmation requise par la nouvelle CI.
