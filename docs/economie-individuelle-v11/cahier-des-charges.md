# LES COMPLAINTES D’OUTRECIEL
## Économie individuelle, métiers, exploration et aventures spatiales
**Cahier des charges à destination de ChatGPT Work — V1.1 — 3 décembre 2026 — consolidée après audit du patch métiers et Wiki**  
Conception : Le Ludificateur · Projet : Outreciel

**Statut :** V1.1 remplace intégralement la V1.0. Décisions de conception validées dans les échanges du 3 décembre ; barèmes, catalogue détaillé et choix techniques signalés comme propositions à éprouver. Les droits et parcours du patch métiers et du Wiki intégré sont des contraintes de non-régression, pas des fonctionnalités à redéfinir. Ce document est un mandat de conception et de développement, non une attestation de mise en production.

## 0. Mandat pour Work

Développer une couche de jeu de rôle persistante centrée sur les personnages, en complément des systèmes politiques, féodaux et stratégiques déjà conçus. Donner aux métiers une activité concrète entre les GN et pendant les rencontres RP. Ne pas créer un deuxième jeu indépendant : le terminal du personnage, les Maisons, l'Atlas, les Portes du Ciel, les missives, les registres, les guildes et la régie existants doivent constituer le socle.

**Priorité absolue :** préserver les données, permissions, fondations, titres, héraldique, règles de guerre et fonctionnalités déjà livrées. Réutiliser les services existants ; ne pas créer un registre concurrent pour une donnée déjà officielle. Avant tout codage, auditer le dépôt et l'état de déploiement, vérifier les branches et les migrations, dresser la carte des modules réellement implémentés. Ne pas confondre les règles publiées et le code effectivement fonctionnel.

Dépôt : https://github.com/gkerckhofs-a11y/outremondes  
Application d'aperçu : https://outreciel-lot1--outreciel-4dd0d.europe-west4.hosted.app/  
Références observées le 03/12/2026 : `main` à `4d19864aa7d2ce55c4b940b16827f22c02a6c655`, `apercu-firebase-lot-1` à `45ce878a1f5bef926ad522437cdb83507cde1aee`. Le dernier commit de `main` observé est la fusion #20 « Intégrer le wiki et appliquer les droits du 3 décembre » (14:28:43 UTC). Le patch métiers `8b6117a1e82adc2b9a82280fa19fbdd703eaabb2` porte les décisions de fiches du 3 décembre ; le dernier commit d’aperçu observé date de 14:25:02 UTC. Les fichiers `lib/wiki.ts`, `lib/community.ts` et `tests/wiki.test.ts` ont des SHA de blobs identiques entre les deux têtes observées. Ces constats portent sur GitHub, pas sur l'état réellement déployé ni la base de production. Les branches des lots 2 à 7 existent ; analyser leurs divergences avant intégration. Le manifeste consulté indique Next.js, TypeScript, React, PostgreSQL (`pg`) et des tests Node/Playwright ; Firebase App Hosting ne signifie pas que Firestore est la base de données. Vérifier la configuration effective. Ne pas imposer une nouvelle architecture sans nécessité démontrée.

### 0.1. Démarche attendue

1. Audit et matrice des écarts : règle existante, code existant, modification nécessaire, risques et dépendances. Prendre pour référence les droits du patch métiers et du Wiki détaillés aux §0.2 et §12 ; vérifier leur présence dans la branche réellement intégrée et les migrations 018/019.
2. Spécification des modèles de données, droits, transitions et tests avant les écrans. Préparer migrations et sauvegarde/restauration.
3. Simulations de plusieurs cycles : monnaie, stocks, PA, Nacre noire, voyages, rançons, prestige, accès des débutants. Présenter les hypothèses, distributions et résultats ; ne pas inventer des résultats de tests.
4. Développer par incréments derrière des activation flags. Tester d'abord le moteur commun, puis les métiers et les aventures. Chaque lot comprend une recette fonctionnelle et une non-régression.
5. Actualiser les livres du Monde et des Règles, fiches métiers/compétences et aide contextualisée dans le même travail. Soumettre les paramètres sensibles à validation avant ouverture publique. Publier sur environnement de test ; déploiement de production uniquement selon autorisation et procédures du projet.

### 0.2. Audit de compatibilité — priorité aux acquis du 3 décembre

**Conclusion de l’audit documentaire et de code ciblé :** le socle économique proposé complète les métiers existants. La V1.0 avait laissé plusieurs droits éditoriaux et activités professionnelles à vérifier. La V1.1 les fixe explicitement et lève une ambiguïté sur le Novice. Le catalogue consulté comporte toujours 18 métiers et 25 entrées de compétences/aptitudes (dont les deux aptitudes sacrées). Argentier est un nouveau libellé à appliquer, pas un métier déjà renommé ; Alchimie est annoncée dans les règles comme spécialisation, pas encore comme entrée du catalogue ; le Novice est le parcours religieux initial décrit sous DESSERVANT, pas une 19e entrée du catalogue. Voir §12.

Trois catégories doivent rester distinctes :

- **Acquis du code :** Wiki par compétence, droits d’écriture par métier actif, mandat `illustrer` de scope `arts`, coautorat signé, relecture indépendante, fresques par édition, référence versionnée aux livres. Ces règles sont visibles dans `lib/wiki.ts`, `lib/wiki-editorial.ts`, `lib/community.ts`, `lib/wiki-passages.ts`, les migrations 018/019 et `tests/wiki.test.ts`. Les tests sont présents dans le dépôt ; leur exécution et leur réussite n’ont pas été vérifiées par cet audit.
- **Acquis des règles/fiches métiers :** droits de lettres de crédit, enchères, pseudonyme des Courtisans, identité de couverture des Espions, parcours religieux, lettres de créance, droit d’intendance et autres activités décrites aux §3, 5, 6, 8–12. Leur présence dans les fiches ne prouve pas l’existence de toutes les actions côté serveur. Si une action manque, la réaliser selon la règle en réutilisant le moteur commun, sans supprimer une implémentation existante.
- **Évolutions validées par la conception de ce dossier :** renommage Argentier, distribution, PA, inventaires, alchimie, artisanat, voyages payants, établissements, corsaires PNJ. Elles ne prennent effet qu’après intégration et recette. Les coûts, effets et rendements restent des paramètres de test.

Aucun écrasement des fonctions Wiki et Bibliothèque par le futur éditeur de régie, le marché ou le registre des possessions. Conserver les liens wiki ↔ livres, la recherche existante et les sources éditoriales ; ne pas créer un deuxième circuit officiel de publication. Si une version ultérieure du patch diverge, signaler le conflit et vérifier la décision de conception avant de modifier les droits.

## 1. Vision et principes non négociables

Outreciel est un univers de space opera féodal. Les joueurs peuvent chercher la puissance politique, l'honneur, la fortune, la renommée artistique, le savoir ou l'aventure sans être obligés de devenir seigneurs ou de jouer au wargame. Les nobles sont des clients, mécènes et organisateurs de vie de cour ; les autres personnages sont des partenaires économiques et sociaux, pas de simples fournisseurs obligés.

- **Deux échelles, une monnaie :** ressources stratégiques des Maisons et biens personnels distincts ; le crédit impérial (C) demeure la monnaie commune. Pas de doublon de comptes ni de conversion implicite.
- **Autonomie :** les actes ordinaires doivent se résoudre sans intervention quotidienne de la régie. Les révélations majeures et effets sensibles sont encadrés.
- **Liberté :** un métier n'est pas une classe rigide. Compétences, mandats et connaissances conditionnent les effets mécaniques, pas les conversations libres.
- **Continuité GN / numérique :** les objets existent dans le registre numérique ; un accessoire réel ordinaire les représente grâce à un QR code lors des rencontres RP. Pas de demeure virtuelle à développer dans ce périmètre.
- **Pas de pay-to-win :** ni PA, ni objets, ni honneur, ni avantage en jeu vendus contre de l'argent réel. L'accès gratuit à l'économie personnelle est l'orientation proposée ; vérifier les modalités Conservation/Expansion et les droits en vigueur avant activation. Les règles et limites des actes stratégiques restent en vigueur.
- **Sécurité :** tout état médical, poison, communion, capture, vol ou intimidation relève exclusivement de la fiction. Aucune ingestion, application à autrui, fouille réelle, immobilisation, violence imposée ni paiement réel. Consentement, retrait et alternatives de jeu sont toujours possibles.

## 2. Parcours de référence

### 2.1. La vie d'un personnage

Le joueur ouvre son terminal : compte personnel, PA restants, localisation, état médical, inventaire et commandes. Il consulte ses compétences et les actions disponibles. Un clic sur un objet donne accès à son détail, son état, sa provenance, son image et aux seules actions autorisées. Les panneaux privés ne sont jamais visibles par défaut sur la fiche publique.

### 2.2. Une chaîne économique complète

La Maison reçoit ses crédits au début du cycle. Son Lord/Lady ou son Argentier mandaté en verse une partie à l'Explorateur. Celui-ci rejoint Ilyne par les Portes du Ciel, explore un site et collecte des composants individuels. Il les vend au Médecin par missive. Le Médecin utilise ses recettes, ses PA et les ressources nécessaires pour produire un lot. Un noble lui commande un élixir, l'achète, l'offre à un invité et représente le flacon par QR code pendant un banquet. Une œuvre commandée à un artiste y est également dévoilée. Le Chroniqueur publie le récit ; le prestige du mécène peut être reconnu sur la base de l'événement. Tous les transferts, coûts et consommations sont traçables.

### 2.3. Une aventure clandestine

Une Maison mandate secrètement une compagnie corsaire PNJ. Un voyageur éligible accepte la participation aux risques de capture, subit un incident de voyage, puis négocie une issue. Sa Maison reçoit une demande de rançon ; l'Argentier et le Diplomate interviennent. Un Espion obtient éventuellement un indice fictionnel sur le commanditaire. La libération intervient même si aucun joueur ne se connecte avant l'échéance maximale. La Porte et le résolveur militaire ne sont pas modifiés par l'incident.

## 3. Économie personnelle et Argentier

### 3.1. Comptes et monnaie

Conserver le crédit impérial C. Utiliser les comptes et écritures du système existant, avec propriétaires distincts : personnage, Maison, guilde/compagnie, établissement, Imperium. Une Maison ne possède pas automatiquement les biens de ses membres. Un joueur ne dispose pas automatiquement des avoirs d'une organisation qu'il administre. Les biens personnels et ressources stratégiques ont des registres et règles de disponibilité distincts.

La référence Livre I prévoit 3 C personnels, 3 points de prestige et 3 sceaux rouges au départ ; conserver ces valeurs tant qu'un arbitrage explicite ne les modifie. Ne pas redoter les personnages existants. La logique des revenus périodiques est validée : **à chaque cycle de 14 jours, la Maison reçoit son revenu et choisit librement sa distribution**. Réutiliser la production et les revenus existants du wargame lorsqu'ils s'appliquent ; si une allocation collective additionnelle est nécessaire, en définir le barème et la source après simulation, sans doublonner les recettes. Pas de salaire universel automatique ni de rente personnelle imposée selon le rang. Ne pas déduire d'office le revenu de subsistance de la trésorerie d'une Maison. Les comptes des joueurs actifs doivent néanmoins permettre un parcours de démarrage viable ; tester les cas de Maison pauvre ou refusant de verser une solde et proposer des solutions par contrats, missions et accès aux guildes.

### 3.2. Bureau de l'Argentier

Renommer Banquier-courtier en **Argentier** sur toutes les interfaces, livres, aides et communications. Conserver les identifiants persistants existants (`BANQUIER_COURTIER`) si possible, via mapping/alias pour éviter de perdre les profils, historiques et URLs. Compétences actuelles vérifiées : Comptes, Contrats, Négoce ; complément au choix Renseignements, Gestion ou Mécénat. Ne changer ni les compétences ni les identifiants historiques par le simple renommage.

Fonctions : consultation des comptes autorisés, proposition de distribution, validation selon le mandat, prêts, échéances, créances, garanties, financements, investissements et assurances. Un Argentier indépendant peut exercer pour ses clients ; aucun accès automatique au trésor de la Maison. Distinguer métier, charge de Maison et délégation financière révocable. L'Intendant conserve la gestion opérationnelle, les budgets de fief et la logistique. Tout Intendant, même roturier, peut être désigné second de sa Maison pour les affaires courantes en l’absence du Lord ou de la Lady, dans les limites du mandat. Ne pas lui retirer les droits existants ; le mandat de second n’est pas à lui seul un droit de distribution de crédits. Le seigneur conserve la décision de distribution ; l’Argentier agit sur délégation.

Écran « Bureau de l'Argentier » : solde disponible, fonds réservés, prévision des engagements prioritaires, revenus du cycle, liste des membres éligibles, montant personnalisé, motif, total, réserve restante, brouillon, confirmation. Le seigneur peut distribuer ; l'Argentier ne valide que dans les limites du mandat. Historique visible aux acteurs habilités. Prévoir des modèles récurrents modifiables ; un modèle ne doit jamais provoquer de débit non financé. Recontrôler au moment de chaque exécution les mandats, membres, plafonds, obligations et soldes. Aucun crédit négatif. Le bénéficiaire reçoit une notification de paiement. La redistribution n'engendre aucune création de monnaie.

**Lettres de crédit (droit du patch à conserver).** Seul l’Argentier (`BANQUIER_COURTIER`) peut émettre une lettre de crédit, avec l’accord des financeurs et les garanties convenues. Réutiliser les actes de financement existants si présents ; sinon prévoir bénéficiaire, financeurs, plafond confidentiel, couverture/conditions, validité, réservations, révocation et audit. Le QR de vérification répond uniquement à la question « cette lettre couvre-t-elle l’opération proposée ? » pour la personne habilitée, sans exposer le plafond, les soldes ou le détail des garanties. Le contrôle doit être serveur, borné à l’opération réelle et protégé contre des demandes répétées permettant d’inférer le plafond. Un QR ou une simple vérification ne vaut jamais débit, paiement ou transfert de propriété.

### 3.3. Prêts, sociétés, risques

Les prêts sont des contrats volontaires en C : prêteur, emprunteur, montant, durée, échéances, taux et clauses de remboursement explicites. Aucun prélèvement hors contrat, aucune saisie automatique d'un bien non engagé, pas de dette réelle. Les investissements prévoient parts ou modalités de partage et signatures ; aucune part ne crée d'autorité sur une Maison. Les paramètres financiers avancés (intérêts, garanties, défaut, assurance) restent à éprouver. L'accès au marché ordinaire ne requiert pas le métier d'Argentier ni de Négociant.

## 4. Points d'activité professionnelle (PA)

**Décision validée :** remplacer l'unique action personnelle significative de cycle par un budget de PA individuels. Les actes stratégiques des fiefs, armées et flottilles restent distincts et ne peuvent être multipliés par les PA.

Base de test : **14 PA par personnage et par cycle de 14 jours**, librement dépensés dans le cycle. Pas d'achat en monnaie réelle, pas d'accumulation illimitée. Proposition initiale : remise à la dotation au début du nouveau cycle, pas de report ; arbitrer le traitement des inscriptions en cours de cycle. Les actions commencées avant une clôture ne sont pas redébitées au renouvellement. Toute annulation d'une activité suit une règle de restitution explicitée avant engagement.

| Action | PA de test | Temporalité indicative |
|---|---:|---|
| Lot de préparations communes | 1 | Quelques heures |
| Fabrication d'un bijou/objet courant | 1 | Quelques heures |
| Exploration d'un site | 2 | Session interactive de 5 à 15 min |
| Analyse approfondie d'un artefact | 2 | Résolution définie par la fiche |
| Œuvre majeure reconnue | 3 | Plusieurs jours possibles |
| Développement d'une recette | 4 | Selon modèle de recherche |
| Recherche exceptionnelle | 7 | Un ou plusieurs cycles |
| Missive, commerce, signature, consultation, RP libre | 0 | Temps réel |

Ces chiffres sont des hypothèses de simulation, non des barèmes définitivement arrêtés. Fixer la quantité produite par lot, les temps de production, le nombre de travaux simultanés et les coûts des rapports/renseignements, soins, missions et projets existants. Remplacer systématiquement les anciennes références à l'action personnelle unique (règles I, III, IV et modules concernés) sans double coût ni annulation rétroactive d'un engagement. La fabrication en lot ne signifie pas production illimitée. Un traitement indispensable ou une libération ne doit pas dépendre exclusivement de la disponibilité de PA d'un tiers.

Technique : journal de dotation et de dépenses par personnage/cycle ; réservations, dépenses et restitutions atomiques ; horloge serveur ; opérations idempotentes ; avertissement du coût et état visible avant confirmation. Permettre le jeu asynchrone sans récompenser la présence continue.

## 5. Registre des possessions et inventaires

### 5.1. Modèle fonctionnel

Catégories : composants biologiques et minéraux, préparations alchimiques, équipements, objets de prestige, œuvres d'art, reliques, documents, cartes, manuscrits, objets inconnus. Les savoirs maîtrisés (recette, plan, compétence) appartiennent à un registre de connaissances distinct : posséder un manuscrit n'équivaut pas à maîtriser son contenu.

Deux formes : biens fongibles empilables (quantité entière et lots si provenance/effets différents) ; objets individuels uniques (identifiant, historique, créateur, état, propriétaire). Les marchandises réservées, consommées, détruites ou transférées ne restent pas disponibles. Un modèle de produit n'est pas un exemplaire possédé. La valeur estimée, le dernier prix de vente et la valeur narrative sont distincts ; ne pas créer une cotation fictive présentée comme une transaction réelle. Afficher l'origine de l'estimation et la date.

Fiche : illustration, nom, catégorie, description RP, rareté, provenance, créateur s'il existe, état, quantité, statut juridique, propriétaire visible selon autorisation, prix/estimation, effets connus, informations révélées par compétence, historique autorisé et identifiant QR. Prévoir une vue publique choisie par le propriétaire et une vue privée. Pour les objets inconnus, masquer aussi image, nom réel, prix et métadonnées révélatrices si nécessaire ; révéler seulement les indices effectivement découverts. Les joueurs peuvent exposer leurs possessions dans leur profil sur option ; pas de galerie virtuelle obligatoire ni de demeure virtuelle.

### 5.2. Interface « Mes possessions »

Mobile en priorité : grille illustrée, catégories, filtre, recherche, quantités, état, rares/uniques, disponibles/réservés. Détail et actions selon type/droits : consulter, offrir, vendre, échanger, envoyer, faire analyser, utiliser, exposer, imprimer le QR. Sélecteur de quantité. Aucune action montrée comme possible si elle échouera faute de mandat ou de stock ; le serveur contrôle de nouveau à l'exécution. Historique et notifications.

### 5.3. QR codes pendant les rencontres RP

Le propriétaire génère une étiquette à imprimer pour représenter l'objet. Exemple validé : un seigneur fixe le QR d'un chef-d'œuvre à un vieux tableau de brocante ; l'invité découvre la véritable toile, son histoire, son prestige et sa valeur dans l'univers en la scannant. Une bague fantaisie représente un joyau ; un flacon vide une potion ; un livre usagé un manuscrit ; un caillou un artefact. Le même accessoire physique peut être réutilisé avec un autre QR lors d'une autre rencontre.

- QR opaque et stable pointant vers un registre, sans données privées dans le QR. Un scan est une consultation, jamais un transfert de propriété ou une consommation.
- Page mobile de lecture, illustration grande et texte RP, informations accessibles. Si nécessaire, authentification pour les secrets ou actions ; une vue publique ne divulgue pas les champs privés via API, métadonnées, image ou cache. Accès par numéro/URL en alternative au QR.
- L'impression du QR est autorisée au détenteur ou à son mandataire. Une copie physique n'est pas un second exemplaire. Un transfert actualise les informations autorisées ; un QR révoqué ou associé à un bien consommé indique le statut sans permettre une nouvelle utilisation. Révoquer/réimprimer si nécessaire ; définir le cycle de vie des étiquettes et audit.
- Les analyses, vols fictionnels ou utilisations nécessitent une action distincte, autorisée et journalisée ; le scan seul ne suffit pas. Respect des règles de vol et de capture du Livre VII.
- Prévoir format A4 imprimable avec nom de représentation, identifiant lisible, marge et contraste du QR. Les objets précieux, œuvres et établissements peuvent disposer de cartels élégants. Tester sur smartphones, éclairage réduit et réseau lent ; ne pas annoncer un mode hors ligne non implémenté.

**Interopérabilité avec les QR professionnels du patch.** Préserver les fiches de mission/patient, balises d’expédition, lettres de crédit, copies de registre et carnets d’atelier déjà décrits dans `data/jeu-metiers.json`. Un QR de consultation d’objet, une demande de transmission de carnet, un contrôle de lettre de crédit, une fiche de soin partagée et une balise d’expédition n’ont pas la même finalité. Résoudre chaque type avec son contrôle d’accès ; ne pas transformer un scan en consentement ni en acte financier. Un transfert de carnet par QR exige une action distincte et confirmée ; une stabilisation ou un soin exige confirmation séparée. Les accès par compétence ne révèlent que les annotations préparées et autorisées par la fiche ou le scénario.

## 6. Missives, commandes et marché

### 6.1. Missives avec pièces jointes de jeu

Tout personnage peut joindre des composants, préparations, objets, crédits, documents, cartes, ou manuscrits/recettes transmissibles, sous réserve de droits. Livraison individuelle **gratuite et immédiate** entre planètes pour ces envois ordinaires ; cela ne permet jamais d'expédier une légion, une escadre ou un stock stratégique déguisé en inventaire personnel. La Nacre stratégique doit être affectée et débitée selon §9 avant d'entrer dans le circuit personnel. Les objets exceptionnels intransmissibles ou droits restreints restent soumis à leur règle.

Trois modalités : cadeau (aucune contrepartie), vente (C), troc (biens identifiés, quantité). Le destinataire voit les éléments autorisés et la contrepartie avant d'accepter. La vente/troc réserve les biens offerts ; une acceptation vérifie les deux parties et exécute transferts et paiement de façon indivisible. Refus, retrait autorisé ou expiration libèrent la réserve. Pour un cadeau, proposition : acceptation/réception explicite immédiate sans coût, afin d'éviter les envois abusifs ; fixer le délai de retour. Aucun transfert négatif, aucun doublon au double clic. Les écritures et pièces jointes reçues restent traçables. Un message déjà envoyé ne peut être modifié pour changer son prix après coup ; une modification crée une nouvelle offre. Envois privés, pas de lecture par un Espion hors mécanisme d'indice autorisé.

### 6.2. Commandes

Demandeur, destinataire (personnage ou établissement), service ou produit attendu, quantités, délai, prix, acompte si convenu, matériaux fournis, droits de diffusion/licence, conditions d'annulation et réception. États : proposition, acceptée, en cours, livrée, terminée, refusée, annulée/expirée, litige. Les acomptes et garanties ont une source/destination ; pas de création d'objet au simple dépôt d'une commande. À la livraison, recevoir les biens et libérer les fonds conformément au contrat. Permettre demandes de soins, création artistique, analyse, collecte et fabrication. Les engagements antérieurs doivent survivre à la clôture du cycle et au départ d'un associé selon leurs clauses.

### 6.3. Marché et comptoirs

Marché individuel distinct du marché stratégique. Tout joueur peut vendre directement par missive. Proposer offres et demandes publiques de biens licites, filtres, prix en C, disponibilité, durée. Négociants : boutique/comptoir, catalogue, commandes, approvisionnement, regroupement des offres, historique. Les prix sont libres ; aucun prix imposé par une maquette. Les transactions clandestines se font dans des échanges privés autorisés et journalisés ; le marché officiel n'affiche pas les produits interdits. La régie peut arbitrer sur justificatif, avec accès contrôlé et journalisé. Éviter la création de revenus en boucle par achat/revente à soi-même ; contrôler les récompenses attachées aux transactions.

**Ventes aux enchères (patch métiers).** Le Négociant peut organiser une vente aux enchères pour un vendeur : mandat, prix minimum et commission négociés avant publication, règles et échéance de vente, offres fermes et séquestres. Ne pas imposer une commission à tout échange ordinaire. Ne pas attribuer automatiquement le droit de vente aux enchères à un établissement ou une compétence Négoce détenue seule : conserver le rôle professionnel prévu, et distinguer l’organisateur du vendeur et des acheteurs. Le transfert final et le règlement de la commission sont atomiques. Le QR d’une œuvre peut donner accès à son offre de vente, sans achat automatique.

## 7. Établissements professionnels et sociétés

**Validé :** création d'établissements par personnages, associés, Maisons ou guildes ; pas d'obligation de posséder un établissement pour exercer les activités élémentaires. Les débutants peuvent utiliser un établissement de guilde ou de maître avec autorisation. Exemples : laboratoire alchimique, manufacture, institut scientifique, comptoir, maison bancaire, atelier/galerie, compagnie d'exploration, sanctuaire, maison d'édition.

Chaque établissement : identifiant, nom, type, planète (ID de l'Atlas), blason/emblème, propriétaire(s), mandataires, parts ou contrat de société, membres employés/apprentis, compte propre, inventaire, capacités/équipements, catalogue, commandes, travaux en cours, paramètres de visibilité, statut actif/suspendu/fermé. Annuaire public sur choix et règles du type ; QR de visite permettant consultation et demande de commande lors d'un GN. Distinction entre établissement individuel et infrastructure stratégique d'un fief : ni bonus de production stratégique ni changement de souveraineté automatique. Implantation et équipements avancés peuvent nécessiter des autorisations selon règles.

Gestion : création, invitation/acceptation d'associés, rôles et mandats, financement, achat/vente, transfert d'établissement, transmission successorale et résolution des litiges. Aucun départ, transfert de parts ou dissolution ne doit faire disparaître les biens/commandes ou donner un droit indû à un associé. Modèle minimal de droits avant comptabilité de parts avancée. Définir les coûts, capacités et conditions par type après tests ; ne pas verrouiller les métiers au lancement faute d'argent.

## 8. Exploration planétaire et composants

### 8.1. Expérience de jeu

L'Explorateur parcourt l'Atlas existant et sélectionne une planète. Chaque monde peut comporter des sites révélés, des pistes connues seulement de certains personnages et des zones inconnues. Ne pas exposer les coordonnées confidentielles dans le HTML/API/carte publique. Localisation précise des activités (site, monde) distincte de la carte militaire. Développer un petit jeu d'aventure interactif, pas un bouton de collecte passive.

Parcours : choisir objectif, vérifier localisation et autorisations, recruter des compagnons si permis, préparer matériel et PA, choisir un itinéraire local, résoudre étapes/événements et éventuellement une énigme, collecter, revenir avec résultats. Les équipements ouvrent des choix ou réduisent certains risques. Permettre de reprendre une session interrompue ; une relance ne doit pas rerouler les résultats. Les événements peuvent produire composants, indices, objets inconnus, cartes, manuscrits, incidents et découvertes. Les découvertes majeures (mondes inédits, nouvelles Portes, secrets fondateurs) exigent validation de la régie. Les petits sites et collectes ordinaires peuvent être automatiques. Proposer un carnet d'exploration privé, cartes partageables, commandes de collecte, vente d'information de localisation et droits de diffusion.

Ne pas donner de droits d'exploration spéciaux aux Courtisans. La compétence Cartographie permet le relevé et le partage ; Navigation et Analyse complètent le métier. Compléments vérifiés : Recherche, Premiers soins ou Renseignements. Les Explorateurs montent des expéditions vers les mondes inconnus ; ils signent leurs notices de l’Atlas et les soumettent à la relecture des Sciences ; un autre Explorateur peut proposer une contestation signée. Une collecte automatique ne vaut ni publication d’une notice, ni ouverture officielle d’un monde. Réutiliser l’Atlas et la rubrique CARTOGRAPHIE du Wiki, pas un Atlas concurrent. Des compagnons peuvent contribuer selon leurs compétences ; les gains et coûts de groupe sont annoncés. Les autorisations de prospection sur des sites protégés relèvent des contrôleurs/mandats applicables ; ne pas fermer arbitrairement tout transit civil ou créer des monopoles incompatibles avec la Charte.

### 8.2. Composants individuels — catalogue de départ proposé

La liste est une proposition de contenu fictionnel, non une modification définitive de la géologie ou de la production stratégique. Les planètes ci-dessous figurent dans le catalogue consulté. Fixer rendement, rareté, renouvellement, éventuelle conservation et règles d'accès après simulation. Ne pas créer un nouveau monde automatiquement pour un composant.

| Composant | Origine proposée | Propriété fictionnelle / usage |
|---|---|---|
| Racine de vie | Ilyne | Régénération |
| Sel de Sélas | Sélas | Purification |
| Orchidée du silence | Sépale | Préparations de sommeil |
| Cristal de Veyr | Veyr | Stabilisation, ingénierie |
| Rosée de Caldris | Caldris | Fortification |
| Fleur des vents | Asterne | Vitalité |
| Poussière de Tessyr | Tessyr | Mémoire et recherches |
| Lichen des ombres | Vespéra | Perceptions fictionnelles |
| Perle de Vélune | Vélune | Purification |
| Acier de Veyr | Veyr | Armurerie et instruments |
| Adamantine | Dravenn | Mécanismes |
| Or solaire | Solance | Orfèvrerie (source à valider) |
| Argent astral | Astréa | Objets sacrés |
| Opale céleste | Vélune | Joaillerie |
| Obsidienne stellaire | Vespéra | Instruments scientifiques |
| Fibre d'Asterne | Asterne | Équipements d'exploration |
| Fragment des Anciens | Sites archéologiques | Restauration et étude |
| Nacre noire / Érébium | Nacrel notamment | Ressource commune aux deux économies, règles spécifiques |

Une découverte peut rester secrète, être transmise, vendue, partagée avec une guilde ou publiée. Séparer la quantité collectée, le fait de connaître le site et le droit d'y accéder. Éviter le farm infini, la concentration de toutes les ressources critiques sur un seul site et les situations sans débouchés commerciaux.

## 9. Médecine, santé persistante et Alchimie

### 9.1. Médecin et spécialisation

Premiers soins, Médecine, Analyse restent les compétences initiales du Médecin. **Alchimie est une spécialisation optionnelle réservée aux Médecins**, pas une compétence générique accessible par sélection libre à tous. Le patch métiers et le Livre III confirment cette spécialisation et laissent le catalogue à définir ; `data/catalogue.json` conserve les compléments Recherche, Archives ou Protocole, sans entrée générique ALCHIMIE. Raccorder le mécanisme de spécialisation au parcours de formation existant ; Work proposera les modalités d'acquisition sans évincer les autres compléments déjà prévus. La connaissance d'une recette ne suffit pas si le personnage n'a pas le droit de fabriquer. Un ancien médecin ayant changé de métier ne conserve pas automatiquement le droit de produire les préparations réservées ; définir le contrôle cohérent avec les règles de changement de profession.

Terminal « Santé » : états fictionnels persistants, symptômes observables, durée, gravité/limitations, traitement en cours, échéance. Distinguer intégrité de combat selon règles existantes, blessures, maladies, intoxications et imprégnation. Ne pas introduire silencieusement des points de vie persistants : la règle des 2 points d'intégrité des duels et la résolution de combat demeurent inchangées. Les effets ne doivent pas empêcher durablement de jouer ; pas de mort automatique. Un joueur doit pouvoir obtenir une adaptation ou un traitement de secours. Les informations de santé du personnage ne sont pas des données médicales réelles ; ne pas collecter de diagnostics ou de symptômes réels.

Médecin : examen avec autorisation du personnage, fiche de symptômes, analyse, diagnostic, traitement, rapport confidentiel et historique autorisé. Le QR de la fiche de mission ne révèle que l’état fictif volontairement partagé par le patient ; la consultation et le soin sont confirmés séparément. La transmission de notes signées à un Chercheur ou Chroniqueur exige l’accord de divulgation approprié. Le partage de notes ne vaut pas accès au dossier médical. Le patient ne connaît pas nécessairement la cause de l'état. Les symptômes, la cause réelle et les connaissances du médecin sont séparés. Les soins ordinaires prévus peuvent être automatiques ; les effets extraordinaires ou états scénaristiques relèvent de la régie. Toute administration à un tiers est simulée et suit consentement/paramétrage des scènes ; aucun produit réel dans les boissons ou aliments. Ne jamais présenter les recettes de jeu comme des préparations réelles.

### 9.2. Fabrication

Grimoire privé : recettes maîtrisées, origine, statut légal, ingrédients fictifs, coût en PA, lot, durée, équipement requis, effet et restrictions connus. Acquisition : formation, enseignement, étude, manuscrit, découverte ou résultat de recherche. Séparer posséder/vendre un document, le lire, apprendre la recette et disposer d'un droit d'usage. Les recettes publiques figurent dans le Grand Traité d'Alchimie ; les autres sont réservées aux personnes autorisées. Une recette ne peut pas être obtenue par recherche dans un index public.

Fabrication : vérifier spécialisation, recette, droits d'atelier, stock, PA et capacité ; réserver puis consommer les composants et attribuer le lot à l'achèvement, selon un protocole atomique et idempotent. Aucun objet créé avant paiement effectif des coûts. Annulation/échec : politique de restitution claire, non exploitable. Préparations identifiables (unité/lot), transférables, QR consultable, consommation unique, expiration si prévue. Ne pas exiger d'avoir une fiole réelle pour jouer. Images homogènes par type, présentation de prestige pour les élixirs rares.

### 9.3. Catalogue proposé à tester

| Préparation | Famille | Effet de jeu à définir précisément | Composants fictionnels proposés |
|---|---|---|---|
| Baume de régénération | Commune | Accélère convalescence après traitement | Racine de vie, Rosée de Caldris |
| Élixir de vitalité | Commune | Soulage temporairement un état de fatigue fictionnelle | Fleur des vents, Racine de vie |
| Sérum purificateur | Commune | Ralentit une intoxication prévue | Sel de Sélas, Perle de Vélune |
| Antidote spécifique | Commune | Neutralise l'intoxication correspondante après identification | À définir par recette |
| Fortifiant | Commune | Protection limitée contre un état défini | Rosée de Caldris ; autres à tester |
| Venin de faiblesse | Intrigue | État fictionnel temporaire ; aucun effet réel | À définir (composants imaginaires) |
| Poison insidieux | Intrigue | Symptômes différés, diagnostic | À définir |
| Somnifère | Intrigue | Courte indisponibilité fictionnelle choisie, alternative RP | Orchidée du silence |
| Sérum de simulation | Intrigue | Apparence d'une affection sans effet médical réel | À définir |
| Élixir inerte | Intrigue | Aucun effet ; peut être présenté en jeu comme autre chose | À définir |
| Grâce des Étoiles | Mondaine | Objet de luxe, usage social et cadeau | À définir |
| Éternelle Jeunesse | Mondaine | Réputation de longévité, aucun effet imposé sur l'âge | À définir |
| Nectar des Songes | Mondaine | Rêve/effet narratif autorisé | À définir |
| Esprit de Cristal | Mondaine/étude | Indice supplémentaire uniquement sur fiche compatible | À définir |
| Calice de l'Abîme | Sacrée | Communion chevaleresque réglementée | 1 N de référence + Cristal de Veyr proposé |
| Souffle du Phénix | Interdite | Secours exceptionnel, pas de résurrection | Nacre noire, Racine de vie, Rosée de Caldris |
| Œil des Anciens | Interdite | Indice/vision préparé par la régie | Nacre noire, Poussière de Tessyr |
| Sang de Titan | Interdite | Soulagement temporaire d'une séquelle fictionnelle | Nacre noire + à définir |
| Mémoire des Étoiles | Interdite | Souvenir scénaristique, pas d'accès à l'esprit d'autrui | Nacre noire, Lichen des ombres, Poussière de Tessyr |
| Malédiction du Néant | Interdite | Perturbation narrative de communion sur mission validée | Nacre noire + à définir |
| Ambroisie des Anciens | Interdite | Mystère de longévité, effets scénaristiques | Nacre noire + à définir |
| Dernier Baiser | Intrigue rare | Effet grave différé sur intrigue consentie, jamais mort automatique | À définir ; pas nécessairement Nacre |

Légalité : licite, réglementée/sacrée, interdite (statuts configurables selon la loi impériale). Ne pas assimiler toute potion d'intrigue à un délit réel. Les mécanismes de clandestinité restent RP. Les effets mécaniques extraordinaires ne sont pas des avantages reproductibles à volonté ; la règle 113 prévaut tant qu'elle n'a pas été modifiée. Les recettes et effets ci-dessus ne sont pas tous validés individuellement : catalogue initial à arbitrer/équilibrer, avec descriptions et durées exactes dans la fiche avant publication.

### 9.4. Nacre noire et communion

Nacre noire, Érébium et Larmes des Anciens désignent la même substance fictive, pas trois stocks. Préserver les usages des Passeurs, de la recherche et de la chevalerie. Affectation stratégique vers usage personnel : mandat, débit/réservation du stock source, crédit de quantité identifiable dans le registre alchimique, journal de provenance. Ne jamais créer une seconde unité lors d'une collecte, d'une vente ou d'une conversion. Décider si le retour du stock personnel au stock stratégique est autorisé, à quelles conditions ; initialement le bloquer sans processus validé. Les découvertes personnelles de Nacre doivent respecter le budget global de cette ressource rare ; pas de création infinie par exploration. Équilibrer la concurrence entre communion, recherche, alchimie et traversées.

La communion reste réservée aux chevaliers régulièrement investis, autorisée par le chapitre, avec lame, armure et droits de garde reconnus. Le Calice de l'Abîme est la préparation proposée pour matérialiser le rite. Le barème actuel est 1 N par chevalier et par cycle d'usage actif, fourni par chapitre/mécène. Intégrer le Calice à cette règle : réserver ou débiter la Nacre une seule fois à la fabrication/activation selon le flux retenu, pas de double coût lors de la consommation ou du GN. L'activation expire à la prochaine ouverture selon règle 113 ; le Calice ne confère pas titre ni droit de garde. Baiser de l'Abîme : marque noire des lèvres simulée, option cosmétique volontaire ou signe numérique, jamais ingestion. Pas de perte de titre faute de potion. Prévoir une continuité de la communion selon le mécanisme existant tant que le nouveau catalogue n'est pas ouvert et accessible ; éviter un blocage des chapitres par pénurie d'un composant nouveau. Les champs ne s'additionnent pas. Le +1 stratégique du champion et ses plafonds demeurent inchangés.

L'usage corporel non autorisé de Nacre demeure interdit dans la fiction. Imprégnation excessive, visions, dépendance ou corruption sont des états narratifs éventuels encadrés par la régie, non des obligations réelles ni un système automatique de consommation répétable. L'organisation n'attribue pas automatiquement un pouvoir de contrôle, lecture de pensées, invulnérabilité ou accès aux secrets.

## 10. Ingénierie, artisanat et sciences

### 10.1. Atelier et plans

Le moteur de fabrication est commun à l'Alchimie et à l'Artisanat, avec règles d'accès propres, pas de duplication des services. L'Ingénieur-artisan dispose de l'Atelier et de son registre de plans. Préserver son carnet d’atelier illustré et signé, consultable ou transmissible par QR selon autorisations ; un carnet peut être une source, sans constituer une publication officielle. Une fresque destinée à la Grande Bibliothèque reste déposée et signée par un illustrateur de la Guilde des Arts mandaté. Quatre familles de production : orfèvrerie, ingénierie, armurerie, restauration des technologies des Anciens. Plans élémentaires appris, avancés transmis par un maître, rares issus d'une recherche, anciens découverts lors d'une expédition, innovants issus d'un travail scientifique/technique. Les conditions de production d'un objet protégé ne peuvent pas être contournées par un changement de métier, une copie de plan ou un transfert.

Catalogue initial proposé :

| Famille | Exemples | Utilité |
|---|---|---|
| Prestige | Chevalière héraldique, broche ducale, collier d'opales, diadème astral, coupe d'apparat, coffret de mariage, sceptre cérémoniel, médaillon de lignage | Cadeaux, collections, réceptions, transmission |
| Exploration | Boussole sidérale, scanner géologique, analyseur biologique, drone de reconnaissance, cartographe holographique, capsule de conservation, trousse de survie, détecteur d'Érébium | Ouvrir des choix et indices définis dans les expéditions, protéger des composants |
| Sciences et médecine | Alambic astral, analyseur moléculaire, microscope spectral, résonateur énergétique, déchiffreur des Anciens, chambre de confinement | Conditions et possibilités des modèles de recherche/fabrication |
| Armurerie et chevalerie | Lame et bouclier nobiliaires, cellule énergétique, résonateur de communion, restauration de reliques | Équipement fictionnel compatible avec le statut, l'usage et les droits de garde |

Exemples de plans de test (quantités non validées) : chevalière = 2 Or solaire + 1 Opale céleste ; boussole = 1 Acier de Veyr + 2 Cristaux de Veyr ; résonateur = 2 Adamantines + 3 Cristaux de Veyr + 1 Fragment des Anciens. Les objets standards se reproduisent selon un plan. Les pièces de maître ont un nom personnalisé, une illustration, un créateur, une provenance et un identifiant unique. Ne pas exiger d'acheter un accessoire réel ; le QR permet de représenter les créations.

Les équipements fonctionnels peuvent être endommagés par un incident d'expédition ou un usage spécifiquement prévu. Aucun vieillissement forcé des collections ni dégradation automatique du fait de l'inactivité réelle. Réparer selon un plan, les compétences, ressources et PA. Pas de bonus militaires ou de points d'intégrité supplémentaires par achat d'équipement ordinaire. Ne pas imposer un achat supplémentaire pour un privilège nobiliaire déjà acquis. Lames sacrées et armures chevaleresques restent liées au registre, à la dignité et aux droits de garde ; fabrication/restauration exceptionnelle seulement après autorisation. Ne pas introduire de deuxième système de combat ou de conception d'armes réelles.

### 10.2. Recherche et connaissance

Le Chercheur-archiviste reçoit des objets inconnus, documents ou indices, les étudie, identifie leur origine, déchiffre un manuscrit ou contribue à un projet. Moteur générique de recherche : modèle, responsable, participants, établissement, étapes, ressources, PA, délais, conditions, financement, droits et résultat. Les projets stratégiques existants (règle 59 : coûts et effets de production des fiefs) restent distincts des recherches personnelles ; adapter leur mobilisation de PA sans modifier leurs effets ni introduire un accès Expansion gratuit. Les résultats ordinaires sont définis par les modèles ; les découvertes fondatrices sont contrôlées par la régie. Préserver les appels à témoins ouverts à tous, les réponses par missive, les rendez-vous, les pièces autorisées, les hypothèses et le recoupement des sources. Le Chercheur-archiviste signe les notices de sources/manuscrits et articles savants de son domaine ; les textes destinés au Wiki suivent les droits et la relecture indépendante (§12.2).

Connaissances non rivales et objets physiques ne se gèrent pas de la même façon : transmettre un savoir peut créer un droit de lecture ou un apprentissage sans faire disparaître le savoir du maître. Transférer un manuscrit déplace l'objet, pas les compétences acquises. Prévoir licences de fabrication et brevets reconnus par la Guilde des Sciences (proposition), durée/portée à valider, droits négociés, publication libre possible. Ne pas faire d'une licence un droit administratif automatique sur les joueurs qui possèdent déjà légitimement le savoir.

## 11. Arts, noblesse, prestige et vie de cour

**Validé :** le prestige distingue le rayonnement social de la fortune, de l'honneur et du rang. Un achat seul ne donne pas systématiquement du prestige. Un mécénat, une œuvre reconnue, une réception RP, une exposition, une commande effectivement réalisée ou un événement culturel peuvent ouvrir une reconnaissance de prestige selon les conditions de jeu. Réutiliser le registre de prestige et ses plafonds existants ; ne pas créer un score concurrent. Proposer règles de preuve, témoins, limites par cycle, droits de diffusion, contrôle anti-entente et séparation entre prestige de la Maison et prestige personnel.

### 11.1. L'œuvre d'art comme objet

L'Artiste soumet une création : titre, illustration ou média autorisé, description, auteur RP, date, commanditaire éventuel, unicité/édition, prix proposé, droits de publication. Elle peut être créée par le joueur dans le médium de son choix ; aucune compétence artistique réelle ni achat d'image n'est requis pour pouvoir jouer. Prévoir licences et modération des images importées, respect du consentement pour portraits et contenus réels. Distinguer une œuvre enregistrée de sa reconnaissance culturelle. Éditions limitées : identifiants et nombre d'exemplaires contrôlés. L'original et les copies sont identifiés, sans duplicata d'un original. Le créateur reste inscrit après transfert ou décès de son personnage. Possibilité de transmettre, offrir, vendre, exposer au moyen d'un QR, ou confier une vente aux enchères à un Négociant mandaté (§6.3 ; règles détaillées après test).

**Deux circuits distincts.** La création et la vente d’un tableau, bijou, complainte ou illustration comme bien personnel ne confèrent pas un droit de publication officielle. Une fresque publiée dans la Grande Bibliothèque exige le mandat `illustrer` de scope `arts`, un compte vérifié non suspendu avec personnage actif, et l’invitation au brouillon si l’illustrateur n’en est pas l’auteur. Chaque fresque publiée conserve son titre/légende, crédit et signature ; plusieurs illustrateurs peuvent contribuer à une chronique. La reconnaissance de prestige n’est pas un moyen de contourner la validation des œuvres ou les droits Wiki. Réutiliser les éditions, signatures et galerie d’illustrations existantes.

Lors d'une réception physique, les propriétaires choisissent les objets exposés. Le Gardien prépare le cérémonial ; le Courtisan facilite les invitations ; les invités scannent les cartels ; l'Artiste présente son œuvre ; le Chroniqueur peut publier un récit ; les effets éventuels sur le prestige sont reconnus selon les règles. Aucun scan répété, achat circulaire, auto-validation de témoin ou simple liste de participants ne génère du prestige à l'infini. Un personnage peut vivre pleinement sa vie de cour sans fortune ni équipement coûteux dans la réalité.

### 11.2. Étiquette, rumeurs et information

Tout personnage peut proposer une coutume ; seul le Gardien des Cérémonials peut modifier les règles d’étiquette, selon les procédures de relecture et publication. Préserver le Cérémonial, les droits des organisateurs, et la distinction entre Protocole (rubrique éditoriale du Gardien) et Cérémonial (rubrique éditoriale du Desservant). **Le Livre des Rumeurs est lisible par tous les personnages, mais seuls les Courtisans rédigent ses feuillets sous un pseudonyme récurrent distinct de leur identité, qui reste secrète.** Il ne s’agit ni de la Gazette du Chroniqueur ni de la rubrique Wiki RENSEIGNEMENTS, actuellement fermée à la rédaction ordinaire. Préserver la confidentialité de l’auteur dans les signatures publiques, les notifications, les médias et les exports ; le système de cosignature nominative des chroniques ne doit pas s’appliquer aux rumeurs. Ne pas publier des données personnelles réelles ou révéler les identités secrètes par les URLs, notifications, recherche ou export. La régie dispose d'un mécanisme de modération/audit restreint. Séparer Gazette, actes authentifiés, rumeurs et affirmations RP. Aucun pouvoir de contrôle des émotions, des unions ou de la volonté d'autrui.

## 12. Carte des métiers et modules communs

Les intitulés ci-dessous reprennent les 18 métiers du catalogue observé, les parcours/dignités associés, et le renommage Argentier décidé après le patch. Le Novice est le parcours initial du profil DESSERVANT, distinct de l’Écuyer (voie chevaleresque) ; ne pas créer un métier NOVICE indépendant ni un second jeu de compétences. Le Chevalier est une dignité acquise, pas un simple métier de départ. Conserver les identifiants historiques et les compétences déjà acquises. Ne pas créer de doublons sous un nouveau libellé. Voir le référentiel exact des compétences au §12.1.

| Métier / dignité | Espace principal et contribution |
|---|---|
| Intendant | Budgets, stocks et projets de la Maison ; coordination avec Argentier ; second désigné, même roturier, dans les limites de son mandat |
| Diplomate | Lettre de créance publique, mandant connu, objectifs confidentiels ; traités, médiations, contrats et négociation des rançons |
| Héraut | Gardien des lignages ; notices publiques de filiation et d’armoiries signées ; rectifications selon consentements et mandats |
| Courtisan | Réseau mondain, invitations, présentations, recommandations, mécénat ; rédaction exclusive du Livre des Rumeurs sous pseudonyme récurrent secret |
| Gardien des Cérémonials | Étiquette, réceptions, cérémonies, programme ; seul métier habilité à modifier les règles d’étiquette après relecture/publication |
| Officier | État-major, mandats, missions à des volontaires, protection et libération ; commandement uniquement sur mandat |
| Négociant | Comptoir, stocks, offres et approvisionnements ; enchères pour un vendeur, avec prix minimum et commission convenus |
| Argentier | Distribution sur mandat, comptes, contrats financiers, prêts, investissements, assurances ; émission exclusive de lettres de crédit avec accord des financeurs |
| Chercheur-archiviste | Cabinet de recherche, analyses, archives, déchiffrement, plans et recettes ; appels à témoins ouverts et notices savantes signées |
| Ingénieur-artisan | Atelier, plans, équipements, réparations, pièces de maître ; carnet d’atelier illustré et signé, partageable par QR |
| Médecin | Diagnostics, soins, laboratoire et grimoire si spécialisation Alchimie |
| Navigateur-passeur | Routes et traversées, avis de départ public ou sur invitation, missions de transport, mandats de la Guilde |
| Explorateur | Carnet d’exploration, cartes, sites, collecte, découvertes ; Atlas signé et relu par les Sciences, contestation signée par un autre Explorateur |
| Ménestrel-artiste | Atelier d’artiste, œuvres, commandes, éditions, présentations ; fresques officielles uniquement avec mandat arts/illustrer et conditions du Wiki |
| Chroniqueur | Gazette, témoignages, histoire ; chroniques signées, coauteurs signataires de la version, relecture indépendante et commanditaire identifié pour récit de cour |
| Espion / Contre-espion | Identité de couverture, renseignements fictionnels, dossiers, enquêtes sur corsaires ; primes négociées pour une question précise, sources rémunérées et confidentielles |
| Desservant | Sanctuaire, rites, foi, étude des reliques ; reçoit les vœux et consacre l’union ; accès éditorial Théologie/Cérémonial selon droits |
| Novice (parcours DESSERVANT, pas de nouveau métier) | Apprentissage spirituel, reconnaissance par la communauté ; peut mener seul une veillée funèbre dès le premier GN, prépare les vœux et appelle les témoins, sans consacrer l’union |
| Écuyer | Épreuves, services et apprentissage auprès d’un Chevalier ; pas de lame sacrée ni d’armure énergétique avant reconnaissance |
| Chevalier (dignité) | Chapitre, communion, protection, missions selon Ordre et droits de garde |

Conserver la progression Apprenti → Compagnon → Maître et le système d'acquisition des compétences (marques d'accomplissement et formation). Revoir les décomptes pour les actions PA sans permettre une acquisition automatique par répétition. Les actions génériques (missives, achats, cadeaux, conversations) restent ouvertes à tous. Les modules professionnels sont accessibles selon compétences, spécialisation, droits et mandats réellement détenus ; les professions qui se recouvrent utilisent les mêmes services.

### 12.1. Référentiel des 18 métiers et des compétences à préserver

Source : `data/catalogue.json` à la révision auditée. Les libellés historiques sont conservés comme alias ; seul le changement Banquier-courtier → Argentier est demandé ici. Les 3 compétences initiales et le choix d’un complément restent inchangés. La spécialisation Alchimie se gère séparément et ne donne aucun droit Wiki automatique.

| ID persistant / libellé cible | 3 compétences initiales | 1 complément au choix |
|---|---|---|
| INTENDANT — Intendant | Gestion, Comptes, Contrats | Négoce, Logistique, Héraldique |
| DIPLOMATE — Diplomate | Contrats, Protocole, Renseignements | Héraldique, Chronique, Négoce |
| HERAUT — Héraut | Héraldique, Archives, Protocole | Chronique, Contrats, Renseignements |
| COURTISAN — Courtisan | Protocole, Renseignements, Mécénat | Contrats, Héraldique, Arts |
| OFFICIER — Officier | Commandement, Logistique, Renseignements | Navigation, Gestion, Premiers soins |
| NEGOCIANT — Négociant | Négoce, Comptes, Logistique | Contrats, Navigation, Renseignements |
| BANQUIER_COURTIER — Argentier | Comptes, Contrats, Négoce | Renseignements, Gestion, Mécénat |
| CHERCHEUR_ARCHIVISTE — Chercheur-archiviste | Recherche, Analyse, Archives | Cartographie, Médecine, Ingénierie |
| INGENIEUR_ARTISAN — Ingénieur-artisan | Ingénierie, Atelier, Analyse | Recherche, Logistique, Navigation |
| MEDECIN — Médecin | Premiers soins, Médecine, Analyse | Recherche, Archives, Protocole |
| NAVIGATEUR_PASSEUR — Navigateur-passeur | Navigation, Cartographie, Logistique | Ingénierie, Négoce, Renseignements |
| EXPLORATEUR — Explorateur | Cartographie, Analyse, Navigation | Recherche, Premiers soins, Renseignements |
| MENESTREL_ARTISTE — Ménestrel-artiste | Arts, Chronique, Mécénat | Héraldique, Protocole, Renseignements |
| CHRONIQUEUR — Chroniqueur | Chronique, Archives, Renseignements | Arts, Héraldique, Contrats |
| ECLAIREUR_COURTIER — Espion / Contre-espion | Renseignements, Cartographie, Archives | Navigation, Contrats, Chronique |
| DESSERVANT — Desservant (parcours Novice) | Théologie, Cérémonial, Protocole | Médecine, Archives, Chronique |
| ECUYER — Écuyer | Cérémonial, Logistique, Premiers soins | Commandement, Théologie, Navigation |
| GARDIEN_CEREMONIALS — Gardien des Cérémonials | Protocole, Cérémonial, Héraldique | Arts, Contrats, Chronique |

Le libellé Espion / Contre-espion est déjà en place, l’ID historique `ECLAIREUR_COURTIER` est toujours utilisé, et `lib/profession-guide.ts` génère le slug `/regles/metiers/espion-contre-espion`. Ne pas créer un deuxième profil ESPION. Préserver le lien historique et le nouveau lien lors des migrations ; pour Argentier, conserver l’ID et prévoir l’alias de l’ancienne URL `/regles/metiers/banquier-courtier` si un nouveau slug est introduit. Ne pas convertir arbitrairement un porteur de Médecine en Médecin, un porteur d’Arts en Ménestrel, ni un Novice en Écuyer.

### 12.2. Wiki et Grande Bibliothèque : droits stricts de non-régression

Le moteur existant `lib/wiki.ts` distingue compétences apprises et droits éditoriaux par métier actif. Les 25 rubriques du Wiki correspondent aux 25 entrées du catalogue. La rédaction n’est ouverte qu’aux neuf rubriques suivantes dans le code audité :

| Rubrique Wiki (ID) | Métier rédacteur autorisé (ID) | Domaine |
|---|---|---|
| HERALDIQUE | HERAUT | Blasons et lignages commentés |
| ARCHIVES | CHERCHEUR_ARCHIVISTE | Sources et manuscrits |
| ARTS | MENESTREL_ARTISTE | Œuvres et expositions |
| CHRONIQUE | CHRONIQUEUR | Chroniques et témoignages |
| RECHERCHE | CHERCHEUR_ARCHIVISTE | Travaux savants |
| CARTOGRAPHIE | EXPLORATEUR | Cartes et relevés |
| PROTOCOLE | GARDIEN_CEREMONIALS | Usages de cour et préséances |
| THEOLOGIE | DESSERVANT | Commentaires du Souffle |
| CEREMONIAL | DESSERVANT | Rites et hommages |

Les seize autres rubriques n’ont pas de rédacteur ordinaire dans `writersBySection`. Les rubriques LAME_ENERGETIQUE et CHAMP_CHEVALERESQUE sont en outre marquées réservées. Ne pas ouvrir les rubriques fermées au motif qu’un joueur possède la compétence, un établissement, un nouvel objet ou une spécialisation. Les contributions peuvent être transmises à un métier habilité. Une future extension des droits du Wiki exige une décision explicite et des tests de permissions. La proposition de rites via Théologie doit respecter la procédure de reconnaissance ; l’accès éditorial DESSERVANT ne confère pas automatiquement les pouvoirs de consécration au Novice.

**Workflow éditorial déjà codé :** acteur vérifié et non suspendu, personnage actif et métier requis ; contrôle du métier lors de la création, soumission et publication ; brouillons et versions, coauteurs invités et habilités qui signent la version exacte, modifications invalidant les accords concernés, relecture par une personne mandatée distincte des auteurs, coauteurs et illustrateurs de la version. Les illustrations nécessitent `mandates.role = illustrer`, `mandates.scope = arts`, plus invitation si l’illustrateur n’est pas l’auteur ; conserver les crédits, titres/légendes et noms signés publiés. Les notes et modifications de passages doivent vérifier que la source de référence est toujours active (`lib/wiki-passages.ts`), y compris les éditions canoniques en base, et refuser une référence devenue obsolète. Vérifier la révision optimiste du brouillon et les migrations `018-illustrations-bibliotheque.sql` et `019-wiki-signatures.sql` ; intégrer leurs données aux sauvegardes/restaurations.

**Conséquence pour les nouveaux modules :** les recettes, plans, rapports, œuvres d’art, relevés, dossiers et carnets peuvent être des objets privés ou pièces contractuelles, avec leurs propres droits de lecture et transfert. Cela ne transforme pas ces objets en articles officiels de la Bibliothèque. Un Médecin peut rédiger son grimoire et produire une note de soin sans obtenir un droit d’écriture dans la rubrique Wiki MEDECINE (fermée à la rédaction ordinaire à la révision auditée). Un Ingénieur peut tenir son carnet sans obtenir automatiquement le droit de publier dans ATELIER/INGENIERIE. Les nouvelles entrées publiques du Grand Traité d’Alchimie sont des contenus canoniques gérés par la régie selon la procédure existante ; une éventuelle ouverture d’un droit Wiki médical sera une décision ultérieure, pas un effet implicite de la spécialisation. Les droits de propriété, de publication, d’illustration, de reconnaissance culturelle et de lecture des secrets doivent rester séparés.

## 13. Voyages individuels et Portes du Ciel

**Validé :** chaque personnage possède une localisation et peut voyager via les routes connues ; les traversées individuelles sont payantes en C, à coût accessible, au profit du service des Passeurs selon les règles. Le personnage peut être financé par une Maison, guilde ou commanditaire habilité. Les pièces jointes ordinaires de missives restent gratuites et immédiates. Les déplacements militaires et convois stratégiques conservent leurs règles propres.

Parcours : sélectionner origine/destination dans l'Atlas (IDs existants), visualiser route admissible et escales, tarif complet, durée et risques éventuels, éligibilité et financeur, accepter et réserver le voyage. À la résolution : débit du prix du service exécuté, arrivée ou incident ; remboursement/libération des frais non engagés en cas d'annulation selon règle annoncée. Empêcher deux voyages simultanés du même personnage, déplacements incohérents et activités nécessitant une présence physique sur deux mondes à la fois. Permettre missives, transactions et autres actions compatibles pendant le trajet. Ne pas imposer que les rencontres RP physiques dépendent d'une navigation risquée non consentie.

Le Livre IV décrit une consommation de Nacre abstraite pour les voyageurs individuels et un service stratégique distinct par liaison. Ne pas débiter arbitrairement 1 N à chaque passager individuel : modéliser le transport civil individuel et son coût collectif éventuel, simuler la demande et soumettre le barème à validation. Le service de traversée n'est pas une nouvelle arme politique des Passeurs : neutralité, critères publics, embargo légal et indisponibilité technique seulement selon les règles applicables. Ne pas créer de route qui contourne les Portes ni de mouvement militaire caché. Accès aux sites et prospection peuvent être conditionnés par leur contrôleur dans le respect de la Charte.

Préserver les modalités professionnelles du Navigateur-passeur : avis de départ public ou départ sur invitation. Toute préparation de traversée vérifie les droits auprès des Passeurs habilités ; le Navigateur n’est pas autorisé à fermer une Porte, contourner la neutralité ou révéler les listes de passagers d’un départ privé. Les vols et incidents fictionnels n’accordent pas de droits nouveaux sur la correspondance, les itinéraires privés ou les données réelles.

## 14. Corsaires, pirates et rançons

### 14.1. Phasage validé dans son principe

- **Phase initiale :** compagnies corsaires PNJ sous mandat secret de Maisons rivales. Étendre l'orientation déjà présente dans le Livre IV (corsaires/pirates PNJ contre les convois) aux voyageurs individuels. Pas de profession pirate jouable au départ, pas de pilotage temps réel obligatoire. Les compagnies ont une identité RP, un profil, une zone d'activité, une capacité et des règles d'intervention définies par la régie.
- **Extension ultérieure :** pirates indépendants, repaires, assurances et missions de libération plus riches. Prévoir dès l'origine les interfaces nécessaires aux prestations d'escorte, aux négociations et aux indices, sans exiger tous les systèmes avancés pour la première version.
- **Évolution distincte :** capitaines corsaires/pirates PJ, équipages, vaisseaux propres, réputation et missions. Hors périmètre initial ; faire un cahier spécifique après validation. Ne pas créer un moteur de combat spatial pour le simple incident de voyage.

### 14.2. Mandat et lettre de course

Le seigneur, ou un mandataire dûment habilité, peut financer une opération corsaire contre une Maison rivale. Espace confidentiel accessible uniquement aux titulaires des droits et à la régie autorisée. Choix d'une compagnie PNJ reconnue, Maison cible, zone/liaisons admissibles, nature de la mission (interception commerciale, retard, capture de voyageurs, saisie limitée de marchandises stratégiques si le complément convois est activé), budget, durée, plafonds, statut du contrat, résultat, indices scénaristiques possibles. Le financement est débité/réservé depuis le trésor autorisé ; le coût doit être soutenable. Lettre de course ne signifie pas impunité : statut juridique et sanctions doivent être cohérents avec la Grande Charte et les lois de l'Imperium. La régie fixe les modèles autorisés, pas de saisie par texte libre.

Interdictions initiales : ciblage d'un joueur réel par son identité personnelle ; ciblage hors fiction ; choix forcé d'une victime unique pour la harceler ; capture répétée d'un même personnage dans le cycle ; ciblage d'une personne non participante ; attaque des infrastructures neutres des Passeurs ; interception des missives/échanges personnels ordinaires ; pillage intégral ; gain garanti au commanditaire ; achat de protection par argent réel. Les opérations ne modifient pas directement le résolveur militaire ni la disponibilité technique des Portes. Modèles de convoyage existants à auditer et conserver sous flag distinct. L'éligibilité des Maisons et liens avec mode Expansion/Conservation sont à arbitrer : ne pas donner une capacité militaire d'expansion clandestine incompatible avec le Pass, ni priver les non-abonnés de toute intrigue personnelle.

### 14.3. Incident de voyage (simulation fictionnelle)

Avant réservation, afficher les règles de risque du voyage et permettre de choisir de participer aux intrigues de capture ou de voyager sans capture **sans surcoût**. Prévoir un paramètre personnel réversible pour les voyages futurs, non visible publiquement. Aucun contournement de ce choix par un commanditaire. Les événements interviennent dans des espaces orbitaux/liaisons narratives, sans fermeture de Porte neutre. Probabilités, plafonds de compagnie et couverture des routes sont paramétrables et à simuler ; pas de garantie d'interception d'un voyage précis. Déterminer le résultat côté serveur, reproductible à partir d'un tirage journalisé ; une actualisation, un changement d'onglet ou une connexion tardive ne change pas le tirage.

Pour le voyageur éligible : notification RP et écran incident avec options de résolution : négocier un passage (montant de jeu annoncé), mobiliser une escorte précontractée, tenter une évasion abstraite selon compétences/équipements, se rendre ou demander une alternative RP. Pas d'exécution détaillée d'une attaque réelle ; le moteur traite uniquement un événement narratif et ses coûts/états. Délai de réponse avec résolution de repli sûre en cas d'absence. Toutes les pénalités sont affichées et limitées ; pas de perte de biens hors conditions expressément annoncées et acceptées. Une capture est un état de personnage, pas un verrou du compte joueur.

### 14.4. Captivité, demande de rançon et libération

Le système crée une capture unique et une demande de rançon adressée par missive RP au personnage et aux membres habilités de la Maison. L'identité du commanditaire est secrète ; seuls indices scénaristiques accessibles par Renseignements/Analyse/enquête peuvent la faire découvrir. Pas de lecture des vraies correspondances ou d'accès aux informations privées. Une rançon indique victime RP, compagnie, montant en crédits de jeu, date limite, conditions, destinataire de paiement, options et historique de négociation. La Maison peut payer, proposer une contre-offre, demander médiation, mandater un Diplomate, solliciter des contributions ou préparer une mission de libération. Un Argentier mandaté paie depuis le compte collectif ; un personnage peut contribuer depuis son compte. Les fonds promis sont réservés et libérés/restitués si la négociation échoue ou la capture prend fin.

Proposition de limite initiale à confirmer : **48 heures réelles maximum** pour une capture ordinaire, avec résolution automatique au terme même si personne ne paie. Un même personnage ne peut pas être recapturé au cours du cycle. Définir délai de réponse à l'incident, issue à l'expiration (libération/retour vers un lieu de jeu cohérent), coûts et possibilités selon consentement ; le retrait d'une scène de capture est toujours possible sans sanction hors jeu. Le personnage conserve ses missives et ses interactions compatibles, et ne perd pas automatiquement son fief, ses titres, ses votes ou ses possessions. Les cas sensibles ou missions GN sont arbitrés selon la règle 86 ; aucune rétention physique, fouille, coercition ou demande d'argent réel.

Machine d'états proposée : incident ouvert → résolution sans capture OU capture active → négociation (facultative) → libération par paiement, accord, mission ou expiration/alternative. Tous les chemins se terminent en un état cohérent ; un paiement tardif ne peut pas être encaissé après la libération ; si deux payeurs acceptent simultanément, un seul règlement est effectif. La libération met fin au contrat de rançon, pas nécessairement à l'ensemble du mandat corsaire.

Comptabilité : rançon débitée une seule fois du payeur, versée à la compagnie PNJ et répartie uniquement selon contrat reconnu ; aucune somme générée par la capture. Arbitrer si une part revient au commanditaire et à quel plafond, ou si les compagnies conservent les rançons au lancement. Tester les boucles de collusion (Maison A finance capture d'un allié, B paie, même groupe récupère les fonds), la concentration des attaques, les refus et les absences. Le montant illustratif de 8 C et le budget illustratif de 3 C discutés ne sont PAS des tarifs validés, d'autant que le capital personnel initial est de 3 C. Définir la politique de rançons à partir de la capacité réelle de paiement et de la valeur du jeu, pas du rang seul.

### 14.5. Métiers et économie du risque

Officiers et Chevaliers peuvent proposer des protections selon mandat/Ordre, Navigateurs des services de route, Diplomates négocier, Argentiers financer et (extension) assurer, Espions/Contre-espions enquêter, Chroniqueurs relater les événements selon droits, Ingénieurs concevoir des équipements de protection, Explorateurs découvrir des repaires. L'Ordre du Seuil conserve sa neutralité et les limitations de son mandat. Une assurance est un contrat de jeu financé : prime, couverture, plafond, événement admissible, réserve suffisante, paiement unique ; pas de création automatique de crédits par sinistre. Les escortes, assurances et missions ne doivent pas être obligatoires pour voyager sans capture.

Extension repaires : stations abandonnées, bases et lunes isolées proposées par la régie ; indices de localisation fictionnels, missions de découverte, accords secrets, neutralisation d'une compagnie. Ne pas transformer une attaque de repaire en conquête de fief automatique. La création d'un nouveau monde ou d'une nouvelle Porte reste un événement majeur validé. L'incident de voyage doit déjà être amusant sans ces extensions.

## 15. Régie et éditeur de contenu

La régie dispose d'un éditeur intégré, pas d'une obligation de modifier du code pour chaque événement. Brouillon, aperçu (y compris ce que chaque profil verra), validation, publication programmée, retrait, version et journal. Paramètres contrôlés par schéma ; ne pas permettre d'injecter du code ou des scripts via une recette, une mission ou un contenu joueur. Les fiches qui modifient les règles ou la légalité sont versionnées avec date d'effet. Les actions déjà engagées utilisent une version connue ou une migration explicite ; pas de changement silencieux de conditions au milieu d'un contrat.

| Éditeur | Champs / capacités minimales |
|---|---|
| Composants | Identité, illustration, rareté, sites, disponibilité, renouvellement, statut légal |
| Objets | Modèle, catégorie, unicité, apparence publique, informations cachées, état, usages, QR |
| Recettes et plans | Droits, savoirs, coûts, composants fictifs, lot, durée, résultat, conditions, équipement |
| Santé et effets | États, symptômes RP, gravité, durée, effets compatibles, remèdes, restrictions, niveau de validation |
| Exploration | Planète/site, visibilité, prérequis, branches, énigmes, événements, tables de résultats, limites |
| Recherche | Modèles, étapes, conditions, contributions, droits, sorties et découvertes |
| Missions | Objectifs, participants, déclencheurs, durée, issue de repli, récompenses financées, consentement |
| Corsaires | Compagnies PNJ, missions, zones, risques, budgets, plafonds, indices, délais et règles de libération |
| Prestige | Types d'accomplissement, preuves, validations, plafonds et corrections |
| Économie | Barèmes de test, PA, capacités, services, alertes, sources et puits de monnaie |

Séparer automatisation ordinaire (production, achats, PA, échéances, voyages, soins connus, collecte) et validations scénaristiques (découvertes majeures, nouveaux mondes, reliques fondatrices, effet extraordinaire de Nacre, mort narrative, résolution exceptionnelle de litige). Les événements ordinaires sont définis et contrôlés en amont : la régie n'a pas à valider chaque fiole. Tableau de bord : alertes de pénurie, inflation, soldes et stocks incohérents, mandats, incidents en attente, captures à échéance, actions longues, modération et erreurs de jobs. Corriger par écritures compensatoires, jamais suppression silencieuse de l'historique ; prévoir mode pause/kill switch par module, notamment incidents et effets de santé.

## 16. Architecture, intégration et données (proposition technique)

Réutiliser le modèle de compte, de personnage, de Maison, de guilde, de mandats, de contrats, de cycle, d'Atlas, de missives et de régie existant. Les noms ci-dessous désignent des entités logiques ; Work doit les adapter à la base réellement présente, pas créer à l'aveugle de nouvelles tables si elles existent déjà.

| Entité logique | Informations et invariants clés |
|---|---|
| Compte / écriture de registre | Propriétaire typé ; montant C entier ; débit/crédit, motif, source, cible, référence, horodatage, idempotency key ; source/puits explicite |
| Distribution | Maison, cycle, mandataire, bénéficiaires, montants, état, échéance, écritures ; pas de duplication |
| Budget PA | Personnage, cycle, dotation, réservé/dépensé, écritures, ajustements de régie |
| Modèle d'objet/composant | ID stable, catégorie, image, règle, version, rareté, empilable ou unique, statut, visibilité |
| Stock / instance | Propriétaire typé, quantité/identifiant, version, état, provenance, réservation, localisation si requise ; propriétaire unique |
| Historique / QR | Événements de création/transfert/état, jeton public opaque, révocation, accès ; pas de secrets embarqués |
| Offre / commande / séquestre | Acteurs, droits, biens, prix/contrepartie, délais, statut, verrouillage des biens, paiement, litiges |
| Établissement / mandat | Type, planète, associés, rôles, droits d'inventaire et financiers, capacités, contrat |
| Savoir / recette / plan | Prérequis, version, entrée/sortie, statut légal, coûts, droits de lecture/usage, provenance |
| Fabrication / recherche | Responsable, établissement, étapes, réservations, coûts, échéances, résultat, idempotence |
| Site / expédition / découverte | Planète, visibilité par joueur, modèle de route, prérequis, ressources, actions, résultat journalisé |
| État médical RP | Personnage, symptômes visibles, cause protégée, durée, effet, traitement, consentement/alternative, audit |
| Voyage | Personnage, trajet/liaisons, financeur, montant, réservation, statut, horaires, préférence de participation, résultat |
| Compagnie / mandat corsaire | Compagnie PNJ, commanditaire protégé, cible Maison, coûts, règles, capacités, validité, statut |
| Incident / capture / rançon | Voyage, victime RP, compagnie, état, délai, options, paiement, fin de capture, plafond par cycle, consentement |
| Œuvre / reconnaissance culturelle | Auteur, édition, propriétaire, commande, droits, preuve, statut et prestige accordé via registre existant |
| Événement d'audit | Acteur, mandat, action, ressource, statut, horodatage, raison, version, référence de corrélation ; accès restreint |

Entités existantes à réutiliser après audit : `people.profession`, `accounts`, `mandates`, `works`, `editions`, `edition_coauthors`, `edition_illustrators`, `edition_images`, `library_images`, `canon_editions` et services de sauvegarde. Ces noms sont observés dans les sources du Wiki ; ne pas dupliquer ces registres. Les objets de type œuvre ou manuscrit peuvent référencer une édition publiée si le propriétaire détient le droit correspondant, sans transférer ni modifier les droits éditoriaux, les signatures ou l’édition de référence. Ajouter les relations minimales et les validations serveur nécessaires ; préserver les exports et historiques existants.

### 16.1. Invariants et résolution

- Toute mutation sensible est autoritaire côté serveur, avec authentification, contrôle de rôle/mandat, validation des paramètres et vérification de l'état courant. Ne pas se fier au client, à une URL ou à un QR comme preuve de droit.
- Chaque transaction multi-comptes ou stock est atomique (verrouillage/transactions de la base réelle), sans solde négatif ni double vente. Les réservations sont comptées dans la disponibilité. Idempotence pour double clic, retry, webhook, tâche planifiée, réouverture de cycle, échéance et consommation.
- Les fonds ne sont créés que par un mécanisme monétaire explicitement défini (ex. revenu de fief déjà prévu). Recettes/collectes autorisées créent leurs sorties une seule fois et consomment les coûts. Traçabilité des puits et sources. Un transfert ne crée pas de monnaie ni de Nacre.
- Les tâches temporelles utilisent l'heure serveur, des échéances persistantes et un mécanisme de reprise après panne. Vérifier quel ordonnanceur est réellement disponible sur l'hébergement ; ne pas se reposer sur un onglet ouvert. Rejouer sans effet double. Les changements de cycle existants gardent leur ordre et leurs obligations prioritaires.
- Les seuils de confidentialité s'appliquent aux requêtes, exports, caches, journal public, notifications, recherche et médias. Un utilisateur ne peut pas déduire le commanditaire d'une course via les dépenses publiques, ni un secret via un champ JSON absent de l'écran. Prévoir des écritures publiques agrégées compatibles avec l'audit privé. Un Espion ne reçoit jamais l'accès technique à une autre boîte de missives. Conserver l’identité de couverture prévue par le patch ; distinguer identité authentifiée et identité RP exposée. Un rapport distingue faits établis et éléments à confirmer ; les contacts choisis peuvent négocier une prime sur une question précise, et la source peut rester confidentielle auprès du client. Ne pas révéler la correspondance ou l’identité technique de la source dans les justificatifs publics ou paiements visibles.
- Migrations additives/réversibles quand possible, sauvegarde vérifiée avant migration, test sur copie de données, restauration démontrée. Préserver profils, blasons, titres, archives, messages, revenus, contrats et ordres en cours. Les flags par module et par campagne doivent permettre de désactiver les nouveaux effets sans supprimer les inventaires.

### 16.2. Permissions et ergonomie

Profils : joueur (son personnage), propriétaire/mandataire d'établissement, officier de Maison, Lord/Lady, Argentier mandaté, membre de guilde habilité, médecin autorisé, chapitre chevaleresque, régie (droits fins), lecture publique. Les métiers ne sont pas des rôles d'administration. Prévoir matrice des permissions par action et ressource, refus serveur par défaut, tests de changement de mandat et de révocation. Appliquer le référentiel §12.1, les droits Wiki §12.2 et les exclusivités métiers des fiches ; l’accès générique à un outil ne vaut pas droit d’émettre un acte, d’écrire un feuillet de rumeurs, de modifier l’étiquette ou de publier une fresque. Lorsqu’un profil possède une compétence mais pas le métier requis, refuser les actes réservés, sans retirer la compétence ni empêcher ses usages ordinaires autorisés. Consentement fictionnel indépendant du rang ; aucune autorité féodale n'outrepasse les préférences hors jeu.

Interface cohérente avec l'Outreciel actuel : gravures et illustrations originales homogènes, esthétique impériale élégante (encre, parchemin, azur, or), composants et flacons distincts visuellement, polices existantes, navigation mobile prioritaire. L'image n'est pas seule porteuse d'une information : labels, contraste, alternative textuelle et états accessibles. Réutiliser les portraits métiers et les visuels de l'Atlas ; éviter images incohérentes, stocks génériques ou menus surchargés. Les pages de règles renvoient à leur module et réciproquement. Prévoir un retour clair sur coût, délai, résultat, erreur, droit manquant et reprise d'une action interrompue. Le terminal doit faire apparaître en priorité les actions pertinentes, pas tout le catalogue à tous.

## 17. Lots de réalisation et dépendances

| Lot proposé | Contenu et démonstration de recette |
|---|---|
| A — Socle | Audit, comptes, Argentier, lettres de crédit, distribution, PA, migrations, droits, registre et tests d'invariants ; non-régression des 18 métiers et du Wiki. Démontrer une dotation de cycle sans doublon et une redistribution personnalisée. |
| B — Possessions et échanges | Modèles, instances, inventaire, missives avec cadeaux/ventes/trocs, commandes et QR de consultation. Démontrer transfert et scan sur mobile. |
| C — Voyage et exploration | Localisation, routes de l'Atlas, tarifs, sites interactifs, collecte, découverte, carnet. Démontrer une expédition et revente de composant. |
| D — Santé et Alchimie | Spécialisation, recettes, laboratoire, fabrication, traitement, confidentialité, communion et Nacre. Démontrer chaîne complète de fabrication et consommation. |
| E — Artisanat et Sciences | Plans, ateliers, objets uniques, équipements, recherche, déchiffrement et entretien. Démontrer découverte → étude → fabrication → vente. |
| F — Vie de cour et établissements | Sociétés, boutiques, galeries, œuvres, QR en réception, prestige, enchères, autres métiers, licences et commandes ; articulation avec le Wiki existant, Livre des Rumeurs et Cérémonials. Introduire les fonctions minimales d'établissement en amont si D/E en dépendent. |
| G — Corsaires PNJ | Mandats, incidents opt-in, rançons, libération, enquêtes et intégration aux convois sous flag. Démontrer une capture qui se termine avec et sans paiement. |
| H — Régie et intégration | Éditeurs de contenu progressivement livrés avec chaque lot ; simulations transversales, recettes, documentation, sauvegardes, sécurité et rapport final. |

Cet ordre est une proposition de découpage, pas un changement automatique des numéros des lots historiques du dépôt. Les éditeurs et droits de chaque module sont livrés en même temps que son moteur. Ne pas laisser un module dépendre d'un futur écran inexistant pour le rendre utilisable. Les extensions pirates indépendants, assurances complètes, repaires complexes et corsaires PJ ne bloquent pas la recette de G. Arbitrer le minimum viable de l'assurance et des enchères avant leur ouverture.

## 18. Plan de simulation et critères d'acceptation

### 18.1. Simulation économique avant fixation des barèmes

Construire un simulateur déterministe à scénarios multiples (seed reproductible, hypothèses documentées). Tester au moins des cohortes de lancement petites, moyennes et grandes, avec plusieurs tailles de Maison, participation inégale, diversité des métiers, Maisons généreuses/avares, pénuries, débutants, joueurs absents et économie très active. Les tailles, nombres de cycles et distributions sont à définir par Work à partir du projet et de ses données ; viser notamment une simulation prolongée et des variantes de sensibilité, pas une unique partie idéale. Ne pas inventer des mesures. Produire tableau cycle par cycle et graphiques : C créés/retirés/transférés, soldes par type de propriétaire, prix/volumes échangés, réserves, PA consommés, ressources produites/consommées, demandes de passage, Nacre disponible/consommée par usage, délais d'attente, taux d'échec, revenus des métiers, capacité de démarrage, accès à la communion et aux soins, prestige et incidents corsaires.

Scénarios particuliers :
- revenu collectif et distribution discrétionnaire ; Maison qui ne distribue rien ; joueur sans crédit et sans établissement ; mécanismes volontaires de soutien ; pas de crédit négatif ; vérifier que le gameplay ne dépend pas d'une dotation monétaire non prévue ;
- offre/demande de composants et potions ; achats de luxe ; équilibre entre objets durables et consommables ; abondance/pénurie ; concentration des sites ; marché des commandes et utilité de chaque métier ;
- PA 14/cycle et variantes ; forte activité, activité occasionnelle, arrivée tardive ; coût de lot, rendement et temps ; pas de contournement par double métier, alt account ou clôture ;
- Nacre : charge des Passeurs, communion, recherche, alchimie supérieure ; simuler la règle actuelle et les hypothèses nouvelles sans augmenter de fait la production stratégique ;
- voyages : coût total et trajet multi-liaisons, financement collectif, risque opt-in et accès gratuit aux missives ;
- corsaires : variations du nombre de mandats, probabilités, budgets et rançons ; tentatives de collusion, harcèlement répété, captures sans paiement, absentéisme, concentration sur les Maisons pauvres, incidents de plusieurs payeurs ; calibrer pour créer de l'aventure sans décourager les déplacements.

Critères : invariants comptables toujours vrais ; pas de création de biens non prévue ; joueur ordinaire capable d'accéder à une première activité et au commerce sans argent réel ; accès aux soins et au jeu RP même sans crédit/PA ; pas de domination mécanique par seule fortune ; aucun blocage durable dû à une capture ou à une tâche bloquée. Les seuils quantitatifs d'équilibre sont à proposer et valider sur résultats, non présumés atteints.

### 18.2. Tests fonctionnels et non-régression obligatoires

| ID | Test | Résultat attendu |
|---|---|---|
| T01 | Rejouer l'ouverture d'un cycle | Revenus et PA attribués une seule fois ; ordres stratégiques inchangés |
| T02 | Distribution autorisée, fonds réservés, mandat révoqué | Solde exact ; refus du dépassement ou du mandat absent |
| T03 | Deux ventes simultanées du même objet | Une seule acceptation ; aucun crédit ni stock dupliqué |
| T04 | Cadeau, vente et troc interplanétaires | Envoi ordinaire sans frais de fret ; transfert atomique ; réserves libérées au refus/expiration |
| T05 | Scanner un QR copié, transféré, révoqué, consommé | Consultation selon droits ; aucun transfert, double consommation ni fuite |
| T06 | Utilisateur non habilité accède par URL/API à une recette, un compte, une capture ou un secret | Refus serveur sans fuite ; tests d'accès horizontal et vertical |
| T07 | Fabrication avec/sans spécialisation, plan, PA, stock, atelier | Production seulement avec conditions ; réservation et résultat uniques ; reprise après panne |
| T08 | Voyageur ou Explorateur relance une session | Événement/tirage et collecte stables ; localisation cohérente |
| T09 | Convertir Nacre, fabriquer Calice, activer communion | Débit de 1 N selon règle de référence une seule fois ; droits chapitre/chevalier ; pas de cumul de champs ni titre automatique |
| T10 | Poison fictionnel et soin | Patient voit symptômes autorisés ; Médecin voit informations habilitées ; aucune ingestion/contrainte ; résolution ordinaire ou scénario selon fiche |
| T11 | Œuvre originale, édition et réception | Unicité, historique, QR public choisi ; prestige reconnu une seule fois après preuve, pas pour chaque scan |
| T12 | Départ d'un associé / révocation d'un mandat | Biens, engagements et historiques conservés ; ancien accès bloqué |
| T13 | Voyage payant, annulation et remboursement | Débit du service effectif ; droits/routes valides ; pas de frais non engagés |
| T14 | Lettre de course confidentielle | Seuls mandataires habilités et régie autorisée la voient ; indices RP séparés |
| T15 | Voyage sans opt-in capture | Aucune capture et aucun surcoût ; aucun commanditaire ne peut contourner le choix |
| T16 | Capture, négociation et règlement concurrent | Un règlement, état libéré ; fonds non utilisés libérés ; pas de second paiement |
| T17 | Capture sans connexion ni paiement | Libération automatique avant limite ; missives et interactions compatibles accessibles |
| T18 | Tentative de nouvelle capture même cycle | Refus ; plafonds de compagnie et ciblage appliqués |
| T19 | Convoi civil et mouvement militaire existants | Règles, coûts, stocks et résolveur historiques préservés ; incidents sous flags |
| T20 | Éditeur brouillon/publication/modification | Secrets visibles uniquement aux droits prévus ; version de recette engagée conservée ; effets contrôlés |
| T21 | Sauvegarde/restauration et panne de tâche | Registres réconciliés ; tâches reprises sans perte ni doublon |
| T22 | Parcours intégral sur téléphone | Scan, inventaire, missives, commande, voyage, exploration, soins, édition et réception utilisables selon rôle |
| T23 | Catalogue et profils avant/après migration | Les 18 IDs métiers et les compétences acquises sont préservés ; seul le libellé Argentier change ; le Novice reste dans DESSERVANT et l’Écuyer dans ECUYER |
| T24 | Lettre de crédit QR et tentative d’émission par autre métier | Seul Argentier habilité avec accord des financeurs ; contrôle de couverture sans divulgation du plafond ni débit ; rejet des requêtes abusives |
| T25 | Intendant roturier mandaté second et Argentier mandaté | Continuité des affaires courantes dans les limites du mandat ; pas d’accès financier nouveau sans autorisation ; aucun droit de noblesse accordé |
| T26 | Livre des Rumeurs, pseudonyme et Gazette | Lecture ouverte aux personnages ; rédaction exclusivement Courtisan ; aucune fuite de l’identité secrète ; publication de chronique séparée et signée |
| T27 | Étiquette / rituel / compétence partagée | Tout personnage peut proposer une coutume ; seul le Gardien peut modifier l’étiquette ; droits Wiki PROTOCOLE et CEREMONIAL séparés ; Novice peut tenir une veillée mais pas consacrer un mariage |
| T28 | Matrice Wiki de 25 rubriques / 9 ouvertes à rédaction | Exactitude des 9 droits métiers ; refus des autres rubriques et des usagers avec compétence seule ; révocation, compte suspendu, accès direct et cache testés |
| T29 | Brouillon Wiki, signatures, relecture et fresques | Coauteurs habilités signent la version exacte ; modification invalide les signatures concernées ; relecteur indépendant ; mandat arts/illustrer et invitation exigés ; restauration des anciennes signatures et médias |
| T30 | Objet artistique vendu vs fresque officielle | Vente et transfert de propriété ne donnent pas droit d’éditer une œuvre canonique ; mandat d’illustration non transmis avec un bien ; prix de réserve et commission d’enchère respectés |
| T31 | Découverte, Atlas et appel à témoins | Relevé privé partageable ; notice signée et relue par les Sciences ; contestation signée ; pas d’ouverture de monde ni droit de propriété automatique |
| T32 | Carnet atelier, consultation QR, partage de note médicale | Respect des permissions distinctes ; consultation et transfert séparés ; soin confirmé séparément ; aucune fuite d’information de santé fictionnelle |
| T33 | Identité de couverture, lettre de créance, prime et témoignage | Identité publique autorisée et source RP confidentielle ; objectifs privés ; preuve factuelle distinguée de l’hypothèse ; aucun accès aux boîtes de missives |
| T34 | Passages sources Wiki et version canonique | Une référence obsolète est détectée et rejetée ; recherche et liens livres/Wiki conservés après mise à jour des règles |

Tests complémentaires : régression fondation/investiture, blasons ducaux et générateur, lignages, titres, profils, votes, Conseils, guildes, Atlas et sécurité des registres ; tests unitaires, intégration transactionnelle, accès, tests e2e et capture d'écran des parcours principaux. Faire un pilote avec plusieurs personnages/maisons/guildes simulés. Joindre commandes exécutées, logs, nombre de tests, anomalies restantes et preuves de recette. Ne pas annoncer une validation de production sur la seule base d'une maquette.

## 19. Livres, aides et documentation à synchroniser

- Livre I : terminal, inventaire, monnaie, PA, voyages, continuité et choix de participation.
- Livre II : mandats de Maison, redistribution et pouvoirs, sans réécriture arbitraire de la Charte.
- Livre III : Argentier, spécialisation Alchimie, actions PA, métiers/compétences, Novice au sein du parcours Desservant, distinct de l’Écuyer, établissements, formation et connaissances ; conserver les droits et compétences du §12.
- Livre IV : deux échelles économiques, transactions ordinaires, commandes, coûts individuels, Nacre, commerces, compagnies corsaires et cadre des rançons.
- Livre V : articulation sans modification non validée du résolveur militaire, limites du Pass, escortes et indépendance des événements individuels.
- Livre VI : santé fictionnelle, recettes sacrées, communion, usages interdits et effets extraordinaires ; harmoniser règles 90, 92, 93, 113.
- Livre VII : objets représentés par QR, rencontres RP, consentement, capture et rançon fictive, vol, sécurité et arbitrage (règle 86).
- Monde et Atlas : sites, composants et institutions ; Grand Traité d'Alchimie public, archives réservées pour recettes secrètes ; ouvrages d'artisanat et d'exploration ; compagnies corsaires et statut juridique. Ne publier que les découvertes révélées.
- Guides métiers/compétences, `data/jeu-metiers.json`, aides, lexique, libellés, liens bidirectionnels et index ; conserver URLs historiques via alias et les droits de consultation. Maintenir les 25 rubriques et leurs neuf ouvertures à rédaction, les éditions canoniques, `data/wiki-passages.json` et les références aux passages ; modifier le Grand Traité uniquement via le circuit de publication habilité. Harmoniser titres et métiers non genrés, distinction fonction/métier/dignité ; vocabulaire Outreciel, Imperium d'Outreciel, Portes du Ciel, Nacre noire, Argentier.

## 20. Décisions acquises et arbitrages restant à faire

| Décision | Statut |
|---|---|
| Économie personnelle distincte, crédit commun, inventaire | Validé |
| Revenus collectifs par cycle distribués librement par seigneur / Argentier mandaté ; pas de salaire individuel imposé | Validé |
| Renommer Banquier-courtier en Argentier | Validé ; ID BANQUIER_COURTIER et droit exclusif aux lettres de crédit conservés |
| PA individuels remplaçant l'action unique | Validé ; base 14 PA à tester |
| Composants planétaires, exploration interactive, vente des découvertes | Validé dans le principe |
| Médecins seuls alchimistes ; Nacre pour potions extraordinaires, notamment chevaleresques | Validé dans le principe ; recettes et effets à calibrer |
| Santé persistante entre GN | Validé ; durées et restrictions à tester |
| Artisanat, objets uniques, plans et interactions avec recherche | Validé dans le principe |
| Missives gratuites, cadeaux, ventes, trocs, commandes | Validé dans le principe |
| Établissements individuels ou associés, sans obligation pour débuter | Validé |
| Prestige lié aux contributions et à l'usage social de la fortune | Validé |
| QR pour révéler un objet numérique à partir d'un accessoire réel | Validé ; pas de demeure virtuelle |
| Déplacements individuels payants via Portes, fret individuel ordinaire gratuit | Validé ; tarif et consommation abstraite à tester |
| Éditeur de régie et autonomie des activités ordinaires | Validé |
| Corsaires PNJ mandatés par Maisons, captures et rançons | Validé dans le principe ; consentement, plafonds et règles d'activation à formaliser |
| Pirates indépendants puis corsaires PJ | Extensions ultérieures, pas de livraison exigée au démarrage |

**Arbitrages à instruire, sans bloquer la conception du socle :**

- Revenus exacts et éventuel besoin de dotation collective supplémentaire ; ne pas inventer une allocation personnelle. Barèmes de PA, report/arrivée en cours de cycle, lots, rendement, durée, coûts de fabrication et capacités d'établissement.
- Catalogue des recettes/effets (dont légalité, diagnostics et durées), coûts en Nacre, source du Calice et règles d'imprégnation. Équilibre des différents débouchés de Nacre ; conversion éventuelle retour au stratégique ; secours en cas de pénurie.
- Tarifs et durée des voyages civils, coût abstrait de Nacre, conditions de prospection, progression de groupe ; compatibilité avec droits des Passeurs et Pass stratégique.
- Prestige : critères, preuve, effet sur personnage ou Maison, plafonds et prévention du farming ; statut des licences et éditions, enchères, créances, assurances, parts d'établissement.
- Corsaires : lettres de course et légalité, qui peut financer selon le mode de jeu, budget et répartition de rançon, probabilité/limites, fenêtre de réponse, durée maximale proposée 48 h et issue automatique, conditions de libération, exposition des indices et confidentialité. Aucune capture sans participation acceptée.
- Les droits métiers et Wiki des §0.2 et 12 ont été vérifiés dans les sources du patch ; aucune nouvelle ouverture éditoriale n’est autorisée sans décision. Vérifier l’implémentation réelle des actions décrites dans les fiches, les branches des lots historiques, l’état de déploiement, et les migrations appliquées. Définir précisément quels lots sont prêts pour un pilote.

Work est invité à documenter ses propositions et à simuler les valeurs modifiables avant de les figer. Les décisions structurelles sont actées ; les montants des exemples précédents ne sont pas des spécifications économiques définitives. Les fonctionnalités non prêtes restent désactivées. Toute divergence substantielle par rapport au présent mandat est signalée avant déploiement.

## 21. Sources internes vérifiées et limites

Sources du projet consultées le 3 décembre 2026 (révision `main` observée : `4d19864aa7d2ce55c4b940b16827f22c02a6c655`) :

- [README — état et parcours du projet](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/README.md).
- [Manifeste package.json — stack et commandes de tests](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/package.json).
- [Catalogue des métiers, compétences et mondes](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/catalogue.json).
- [Livre I — dotation initiale et cycle de 14 jours](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/books/regles-i.json).
- [Livre III — métiers, Alchimie annoncée et action personnelle de cycle](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/books/regles-iii.json).
- [Livre IV — économie, convois, neutralité et orientation corsaires PNJ](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/books/regles-iv.json).
- [Livre VI — communion, Nacre et effets extraordinaires](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/books/regles-vi.json).
- [Livre VII — rencontres, vol et capture fictionnels](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/books/regles-vii.json).
- Échanges de conception du projet Outreciel, 3 décembre 2026 : source des décisions nouvelles et exemples de catalogue, distingués des règles existantes.

Sources supplémentaires de l’audit de compatibilité V1.1 :

- [Patch des fiches métiers du 3 décembre, commit 8b6117a](https://github.com/gkerckhofs-a11y/outremondes/commit/8b6117a1e82adc2b9a82280fa19fbdd703eaabb2).
- [Fusion #20 — wiki et droits métiers](https://github.com/gkerckhofs-a11y/outremondes/commit/4d19864aa7d2ce55c4b940b16827f22c02a6c655) et [tête d’aperçu observée](https://github.com/gkerckhofs-a11y/outremondes/commit/45ce878a1f5bef926ad522437cdb83507cde1aee).
- [Fiches d’activités métiers](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/jeu-metiers.json) ; [guides et slugs](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/lib/profession-guide.ts).
- [Référentiel Wiki](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/wiki-competences.json) ; [permissions métiers et mandat illustrations](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/lib/wiki.ts) ; [édition, coauteurs et illustrations](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/lib/wiki-editorial.ts).
- [Contrôles de publication](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/lib/community.ts) ; [références aux passages actifs](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/lib/wiki-passages.ts) et [passages répertoriés](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/data/wiki-passages.json).
- [Suite de tests Wiki présente dans le dépôt](https://github.com/gkerckhofs-a11y/outremondes/blob/4d19864aa7d2ce55c4b940b16827f22c02a6c655/tests/wiki.test.ts) ; migrations 018 et 019 identifiées dans la fusion #20.

La V1.1 est une consolidation du document, non une nouvelle livraison applicative. Les ajouts §§0.2, 12.1, 12.2 et T23–T34 formalisent la non-régression ; ils ne changent pas les décisions économiques, narratives ou tarifaires déjà validées.

**Limites du dossier :** audit des sources ciblées, non du code intégral ni de la base de production ; aucun changement de GitHub, de données, de règles publiques ou de déploiement réalisé par la rédaction de ce document. Aucune simulation économique ni recette logicielle exécutée à ce stade. Les paramètres et choix techniques sont des propositions pour Work ; les résultats devront être démontrés. Le catalogue et les modèles de données détaillés servent de point de départ, à confronter à la dernière version de chaque lot.

---
**Livrable final attendu de Work :** code et migrations dans le dépôt, environnement de test, documentation synchronisée, jeux de données fictifs, rapport d'équilibrage, résultats de tests et de recette, captures des parcours mobiles, état des flags, procédure de sauvegarde/restauration, liste des décisions restant à valider et des anomalies connues. Ne déclarer un module publié qu'après vérification du déploiement correspondant.
