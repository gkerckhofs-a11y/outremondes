# OUTRECIEL — V5.3 · Harmonisation iconographique

Base V5.2 : 182875fac1437bf207669d1a8f72741fd55c3a12. Réintégration de la note d'intention (PR 65, 06008d3678d92d0d966fac4d92ca48754a6b76d5) sans altération de ses textes, liens ou signature. Patch de présentation seulement, sans migration, sans modification de droits, de navigation, des règles de jeu ou des données de campagne. Aucune création d'image à ce stade. Ne pas fusionner ni publier avant recette et validation.

## Charte
- Couverture éditoriale : source horizontale 16:9 si possible ; bandeau de hauteur bornée (270 px sur grand écran, 180 px sur petit écran), texte H1 indépendant de l'image. Une couverture par page d'entrée de collection ou ouvrage, non par formulaire.
- Carte de navigation et vignette de catalogue : 3:2 ; carte entière cliquable, titres et descriptions hors de l'image. Portrait de métier : conserver la présentation verticale et les originaux. Blason : toujours entier. Fresque de lecture : conserver format, légende et agrandissement.
- La carte stratégique, les formulaires, la Régie, les votes, les missives, le sommaire de lecture et les résultats de recherche restent compacts. Le portail public conserve ses liens et sa structure.
- La configuration data/iconographie-interface.json centralise les affectations. Le remplacement ultérieur d'une illustration ne demande pas de refaire le composant. Les fichiers d'origine restent intacts.

## Couverture de la première phase
5 collections de bibliothèque (selon droits), 6 cartes de vie impériale, 10 livres du monde (le 10e selon flag), 7 guides, annuaire des 18 métiers et 25 compétences/aptitudes existantes, encyclopédie, lignages, armorial, articles et complaintes dans leurs catalogues. Les illustrations d'articles publiés sont prioritaires ; sinon illustration générique de la collection. Les catalogues planétaires affichent les paysages déjà publiés ou un emplacement neutre. Les six cartes ducales reprennent les portraits de famille ; pour une nouvelle Maison, le vrai blason occupe la même zone. Le portail réutilise la fresque du Crépuscule, illustre les trois scènes de Découvrir et la rubrique d'accompagnement du Contact. Aucune image de planète cachée ni de contenu privé n'est rendue publique.

## Lot visuel suivant — à créer avec Guillaume
Les trois couvertures dédiées des Règles, de l'Encyclopédie et de l'Oracle sont provisoirement des œuvres existantes. Les six illustrations de navigation Vie impériale et les sept guides sont à arbitrer selon les réemplois retenus. Les 8 compétences dédiées utilisent leur image existante à taille de vignette (pas de requête -petit inexistante) ; à optimiser ensuite par dérivés WebP. Les 17 compétences sans illustration dédiée reçoivent une scène temporaire :
- GESTION : /art/chroniques/assiette-du-tribut.webp
- CONTRATS : /art/chroniques/serena-des-contrats.webp
- PROTOCOLE : /art/fresques/reception-diplomatique-lecture.webp
- HERALDIQUE : /art/fresques/hommage-sous-les-bannieres-lecture.webp
- ARTS : /art/fresques/tapisserie-de-cour-lecture.webp
- CHRONIQUE : /art/chroniques/la-complainte.webp
- MECENAT : /art/chroniques/financement-du-convoi.webp
- INGENIERIE : /art/chroniques/atelier-de-l-isolement.webp
- ATELIER : /art/chroniques/atelier-du-compagnon.webp
- RENSEIGNEMENTS : /art/fresques/conversations-a-couvert-lecture.webp
- COMMANDEMENT : /art/fresques/conseil-de-guerre.webp
- PREMIERS_SOINS : /art/chroniques/medecin-en-visite.webp
- MEDECINE : /art/chroniques/medecin-en-visite.webp
- THEOLOGIE : /art/chroniques/discussion-des-ecoles.webp
- CEREMONIAL : /art/fresques/premier-hommage-lecture.webp
- LAME_ENERGETIQUE : /art/fresques/duel-devant-temoins.webp
- CHAMP_CHEVALERESQUE : /art/fresques/chevaliere-au-heaume.webp
Prévoir ensuite les deux nouveaux métiers (Légionnaire, Garde), les deux compétences (Combat conventionnel, Protection), les scènes des forces des confins lorsque leur patch distinct sera intégré. Portraits distincts des insignes impériaux pour pirates et renégats, humains uniquement. Ne pas ajouter de profils métier par ce patch graphique.
Compléter les illustrations de la page d'accueil (Maisons, appel à l'aventure, galerie des destinées) avec les fresques originales approuvées lorsqu'elles auront été importées et optimisées. Pas de génération arbitraire de visuels de Maisons ou de mondes futurs.

## Recette
1. npm run typecheck ; npm test ; npm run build (workflow pilote).
2. Sur compte de recette : /bibliotheque, /bibliotheque/mondes, /regles, /regles/metiers, /regles/competences, /bibliotheque/wiki, /bibliotheque/lignages, /bibliotheque/armorial, /bibliotheque/articles, /bibliotheque/complaintes, /jeu/vie-imperiale. Oracle et Monde X : vérifier flags ouverts et fermés. Vérifier 5/6 cartes selon droits et 7 guides, absence d'images cassées, contraste, focus, aucun changement de destination.
3. Vérifier public /, /decouvrir, /maisons, /contact, /atlas, deux systèmes et deux mondes, fiche ducale et nouvelle Maison. Test mobile 320/390 px, tablette 768, bureau 1440 ; pas de débordement horizontal. Une planète sans illustration n'emprunte pas celle d'un autre monde.
4. Captures comparatives et contrôle visuel par l'organisation. Mesurer poids et LCP ; ajouter les dérivés adaptés avant publication si le budget visuel augmente trop. Ne pas fusionner tant que les régressions et anomalies ne sont pas corrigées.
