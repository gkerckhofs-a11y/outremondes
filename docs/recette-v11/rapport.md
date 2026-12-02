# Recette de la tranche 1 · Monde fondateur, Atlas et blasons

Le Ludificateur · Correctif V1.1 du 1ᵉʳ décembre 2026. Vérifications techniques réalisées par Codex sur la branche de test `lot-1-portail-et-maisons`, à partir de `23cbdc1439fbe8b4e177b0712ecc11b4ddfa3d89`. Le lot est présenté à la régie dans la [PR brouillon nº 7](https://github.com/gkerckhofs-a11y/outremondes/pull/7).

## Parcours vérifié

Le compte fondateur a choisi Valdrenn puis Aulnève avant de donner un nom à sa Maison. Il a composé et exporté ses armes. Après l’accord de cinq compagnons, l’approbation de six fiches et l’acceptation de l’hommage, la régie a investi le groupe sur Aulnève. Les six terminaux ont affiché le même fief ancestral. Sur mobile, le nom du personnage, l’écu de sa Maison et son état actif précèdent la commande principale. La proposition de capitale et de palais est devenue visible dans l’Atlas après sa publication par la régie de test.

L’option « Même taille que la principale » est le réglage initial des nouvelles compositions à deux figures. L’ajustement commun tient compte du contour réellement dessiné et de la place dans chaque champ. Un essai raster compare notamment une épée et un monde annelé. Les compositions antérieures gardent leur disposition à la réouverture et peuvent activer la liaison.

## Catalogue et réception éditoriale

Les 120 notices sont réparties entre six bannières, avec quatre profils par bannière. Chacune comporte un profil de production, une raison de viabilité, une géographie, une histoire, une coutume, une tenue, des couleurs et deux figures présentes dans l’armorial. La campagne de démonstration permet de parcourir les 25 mondes historiques et les 96 notices initiales. Les 24 réserves restent privées jusqu’à une décision d’ouverture.

L’inventaire contient 9 compositions stellaires et 145 planches planétaires optimisées en WebP. Chaque entrée donne son origine, sa taille, son empreinte et sa route de consultation. Le décor céleste commun a été généré pour ce projet. Les surfaces, palettes, nuages, reliefs et éclairages sont composés hors ligne pour chaque sujet. Les globes illustrent le monde vu en orbite. Les cartes et les orbites locales sont schématiques. La régie peut approuver et suspendre les planches dans la campagne concernée. Les 120 textes et les illustrations restent proposés à la réception humaine.

[Export des 120 notices](notices-auteurs.csv) · [Inventaire et crédits des 154 illustrations](inventaire-illustrations.csv) · [Données de référence](../../data/mondes-accueil.json) · [Épreuve des livrées](livrees.webp)

## Exécution

La migration, les transactions concurrentes et les restaurations ont été exécutées sur des bases PostgreSQL temporaires. Le navigateur a utilisé le serveur Next.js compilé, les comptes de démonstration, un courrier local et Chromium. Les captures ordinateur font 1 440 × 900. Les captures mobiles font 390 × 844. Les gestes tactiles ont aussi été exécutés dans un contexte Chromium émulant un appareil mobile.

```sh
npm run typecheck
npm test
npm run build
OUTRECIEL_CAPTURES=/tmp/outreciel-v11 npm run test:e2e
node scripts/simuler-fondation.mjs
node scripts/export-atlas.mjs
```

Les 42 tests Node et les 15 contrôles de parcours Chromium ont réussi. Les parcours couvrent le joueur individuel, le groupe fondateur, les accès anonymes et la régie. Les preuves sont consultables dans les [tests PostgreSQL](../../tests/fondation-v11.test.ts), les [tests du pilote](../../tests/pilote.test.ts), les [tests de géométrie des blasons](../../tests/armorial-layout.test.ts) et la [recette Chromium](../../scripts/recette.ts).

| Cas V1.1 | Contrôle exécuté et résultat |
|---|---|
| CF01 | 120 notices, 48 cellules bannière × profil × état, 96 ouvertes et 24 en réserve. Les 25 identifiants historiques sont présents. Un doublon interrompt l’import. |
| CF02 | Après relecture, suspension, réservation et révision exceptionnelle du nom, la réinstallation conserve l’état et le journal. |
| CF03 | Autre bannière, réserve, historique, titre, contrôle, fief ancestral, neutre, qualification et liaison sont vérifiés par le serveur. |
| CF04 | Projet technique privé, choix d’Aulnève, contexte culturel, saisie et réouverture des armes puis export SVG dans Chromium. |
| CF05 | Deux demandes simultanées pour le même monde donnent une seule réservation. Le second projet choisit un autre monde. |
| CF06 | Le rejeu restitue le même identifiant et la même échéance. Le registre de dotation reste vide. |
| CF07 | Une substitution impossible conserve le premier monde. Une substitution réussie libère la première réservation dans la transaction. |
| CF08 | Rechargement, progression, renouvellement unique, maintien pendant examen, expiration, nettoyage répété et abandon vérifiés. |
| CF09 | Un changement de bannière libère le monde, conserve le brouillon et augmente la version à approuver. |
| CF10 | Six personnages, un titre, un hommage, un trésor, une investiture et sa dotation. Le monde de l’acte correspond au choix du groupe. |
| CF11 | Deux décisions simultanées pour le même dossier sont rejouables. Un dossier concurrent proposant le mauvais fief conserve son état et reprend avec son choix. |
| CF12 | Saturation, liste d’attente, consentement volontaire, relecture puis ouverture de quatre réserves. Une Maison protégée investie ultérieurement garde un trésor unique. |
| CF13 | La migration reprend une réservation ancienne admissible sur la même ligne après confirmation. Une réservation ancienne échue est archivée. Les données de propriété et les restitutions historiques sont vérifiées. |
| CF14 | Autre fondateur, compagnon, compte non vérifié et régisseur sans qualité de fondateur ne peuvent choisir à la place du groupe. |
| CF15 | La projection publique rend la réservation anonyme. Elle exclut les réserves fermées. Recherche accentuée ou non et navigation PC/tactile vérifiées. |
| CF16 | Capitale, palais et récit publiés après examen. Une proposition de changement de nom officiel est refusée au joueur. Les colonnes de propriété demeurent identiques. |
| CF17 | Cinq scénarios aux horizons de 4 et 26 cycles, ration locale, tarification et conservation du stock des Passeurs. [Résultats et hypothèses](equilibrage.md) |
| CF18 | Recrutement individuel, noblesse, consentements, genre RP, métiers, sauvegarde V0.4 et restauration V1.1, bibliothèque, accès et armorial de 66 figures. |
| AT01 | Entrée au clavier puis au toucher dans Meros. Clic sur Aulnève depuis la carte locale. |
| AT02 | Navigation d’Aulnève à Ronce, puis vers le système voisin. Douze liens réciproques confirmés. |
| AT03 | 154 empreintes WebP distinctes. Les médias publiés répondent au bon format. Les associations ducales et la suzeraineté du titulaire ont des champs et libellés distincts. |
| AT04 | Zoom, recentrage, mouvement réduit, navigation clavier et tactile, recherche et retour à la liste filtrée. |
| AT05 | 121 mondes dans l’Atlas anonyme de démonstration, 145 préparés. Le système local charge progressivement ses vignettes. L’éligibilité authentifiée filtre la bannière. |
| AT06 | Pages, fiches et images de réserve inaccessibles anonymement. Les vues de consultation conservent les nombres d’actes, de dotations et de réservations. |
| DA01 | Les cinq couleurs et deux familles de caractères ont été lues dans Chromium. Les quatre couples de texte contrôlés dépassent le rapport de contraste 4,5:1. |
| DA02 | Portail et trois échelles capturés sur deux formats. Planches spécifiques et navigation vers les sujets vérifiées. L’appréciation artistique revient à la régie. |
| DA03 | Les six liens de Maison, armes et devises ont été ouverts. Douze livrées couleur et monochromes sont livrées et téléchargeables. Les gravures et leur export sont testés. |
| DA04 | Six étapes, terminal, trois échelles, portail et atelier capturés. Navigation au clavier et émulation tactile exécutées. L’essai en lumière du jour sur un appareil physique reste à réaliser. |

## Captures des écrans

[Aperçu de quatre écrans](apercu-recette.webp)

| Écran | Ordinateur | Mobile |
|---|---|---|
| Portail | [Voir](captures/01-portail-ordinateur.webp) | [Voir](captures/01-portail-mobile.webp) |
| Carte impériale | [Voir](captures/02-atlas-ordinateur.webp) | [Voir](captures/02-atlas-mobile.webp) |
| Système de Meros | [Voir](captures/03-systeme-ordinateur.webp) | [Voir](captures/03-systeme-mobile.webp) |
| Carte locale | [Voir](captures/12-carte-locale-ordinateur.webp) | [Voir](captures/12-carte-locale-mobile.webp) |
| Aulnève | [Voir](captures/04-monde-ordinateur.webp) | [Voir](captures/04-monde-mobile.webp) |
| 1 · Allégeance | [Voir](captures/05-allegeance-ordinateur.webp) | [Voir](captures/05-allegeance-mobile.webp) |
| 2 · Monde fondateur | [Voir](captures/06-choix-ordinateur.webp) | [Voir](captures/06-choix-mobile.webp) |
| 3 · Identité héraldique | [Voir](captures/07-heraldique-ordinateur.webp) | [Voir](captures/07-heraldique-mobile.webp) |
| Atelier, détails de l’écu | [Voir](captures/13-atelier-ordinateur.webp) | [Voir](captures/13-atelier-mobile.webp) |
| 4 · Lignage | [Voir](captures/08-lignage-ordinateur.webp) | [Voir](captures/08-lignage-mobile.webp) |
| 5 · Compagnons | [Voir](captures/09-compagnons-ordinateur.webp) | [Voir](captures/09-compagnons-mobile.webp) |
| 6 · Hommage et investiture | [Voir](captures/10-hommage-ordinateur.webp) | [Voir](captures/10-hommage-mobile.webp) |
| Terminal | [Voir](captures/11-terminal-ordinateur.webp) | [Voir](captures/11-terminal-mobile.webp) |

## Conditions de réception

La régie doit encore relire et accepter le canon proposé, les planches et les signes de livrée, puis essayer le terminal sur un smartphone physique en extérieur. Les contrôles de diffusion employés dans le seed sont des décisions simulées limitées à la campagne de test. L’envoi SMTP réel reste distinct de la recette locale. Le calcul du bilan économique est reproductible. Les prix de marché et les préférences réelles des joueurs sont inconnus.

La procédure de sauvegarde, de reprise des tirages antérieurs, de nettoyage et de retour arrière figure dans le [guide du pilote](../pilote.md). Le lot 3 prendra en charge production, entretien, voyages, tarification effective et éventuelle aide aux Maisons en accueil protégé. Les tests de ce lot manipulent uniquement le registre préparatoire.

Références de conception, Le Ludificateur, 1ᵉʳ décembre 2026. [Correctif V1.1 fourni](cahier-des-charges.md) · [Charte graphique V0.3](https://drive.google.com/file/d/1AHH-h2syKGOkflwIDzInm98s_ZkI7H7I/view) · [Atlas](https://docs.google.com/document/d/1lDutuyTgXiIKvMlvmTqkeqE_hMbClbth3sPi0M973mE/edit) · [Livre des Règles V0.5](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit)
