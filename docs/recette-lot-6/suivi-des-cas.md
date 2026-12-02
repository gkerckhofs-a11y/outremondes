# Suivi des 94 cas du cahier du lot 6

État du pilote privé au 2 décembre 2026. **Test** désigne un comportement effectivement exercé dans les essais automatisés. **Partiel** précise ce qu’il reste à exercer ou à compléter. **Terrain** appelle une observation avec des participants sur place. **Fermé** désigne une activité physique que cette version ne permet pas d’ouvrir.

Les numéros renvoient au cahier du Ludificateur. Les preuves exécutables sont les [scénarios PostgreSQL](../../tests/rencontres.test.ts), le [parcours navigateur](../../scripts/recette-rencontres.ts) et, pour les fonctions reprises, les [tests politiques et professionnels des lots précédents](../../tests). [Cahier des charges, Le Ludificateur, 30 novembre 2026](https://docs.google.com/document/d/1wOvcC-hQXYp8ics1YJkfE8fubV-wQyrhBcT3JlosiX8/edit?usp=drivesdk)

## Cartons et rencontres sociales

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G01 | Test | Un hôte crée et publie le bal avant toute mission ou lecture de QR. |
| G02 | Partiel | L’essai refuse une signature de Maison sans mandat. Exercer aussi les signatures personnelles de guilde et de chapitre après révocation. |
| G03 | Test | Le parcours de création du bal utilise le carton et ses horaires. Le scénario, le contrôle d’arrivée et le paiement sont facultatifs. |
| G04 | Test | Le navigateur vérifie la réponse HTML avant acceptation, puis l’adresse visible sur le carton accepté. |
| G05 | Test | Un tiers reste sans accès au dossier privé et au contenu de l’indice même avec le code exact. |
| G06 | Test | Deux acceptations concurrentes pour la dernière place produisent une place acceptée et une attente. |
| G07 | Test | Le désistement propose la place au suivant. Une seconde action confirme sa venue. |
| G08 | Partiel | Le changement d’adresse retire la lecture et les rendez-vous et redemande une confirmation. Répéter en recette les changements de format, de date et de frais. |
| G09 | Partiel | L’annulation et la clôture ferment l’indice. Contrôler sur un même dossier la conservation d’un contrat antérieur. |
| G10 | Test | Le délégué au programme échoue dans l’atelier, puis perd son pouvoir de programmation après révocation. |
| G11 | Test | Une duplication crée un autre brouillon sans inscription héritée. |
| G12 | Terrain | PDF A4 produit au navigateur. Essayer le banquet avec un invité qui ne se connecte jamais. |
| G13 | Partiel | Les scrutins du lot 2 disposent de leur propre électorat. Rejouer un conseil sur place avec des votants absents. |
| G14 | Partiel | Les ventes concurrentes du lot 3 sont testées. Faire suivre un marché sur place d’une vente au Comptoir. |
| G15 | Partiel | Le Jardin des Arts propose un programme. Rejouer la présentation d’une œuvre et son passage éventuel au registre des Arts. |
| G16 | Partiel | L’école dispose d’un programme et le lot 5 contrôle les apprentissages. Comparer les fiches avant et après un cours sur place. |

## Supports et lectures

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G17 | Partiel | La création de l’indice local est exercée. Jouer le dévoilement du dénouement avec les invités. |
| G18 | Partiel | Le résultat de mission exige un greffe et les modèles C exigent son mandat. Étendre les contrôles à chaque effet extraordinaire mentionné dans le cahier. |
| G19 | Partiel | Les notes utilisent le catalogue civil. Ajouter un essai d’envoi d’une valeur étrangère au catalogue dans le formulaire de rencontre. |
| G20 | Test | Un interprète accepte puis rend un rôle secondaire. L’essai compare ses compétences et les nombres de comptes, d’affiliations, d’écritures économiques et de voix. |
| G21 | Partiel | L’essai compare deux personnages aux compétences différentes. Ajouter un lecteur invité sans aucune des compétences de l’indice. |
| G22 | Test | Deux compétences admissibles donnent les deux notes correspondantes. |
| G23 | Test | Un tiers ne reçoit ni titre ni note, y compris par l’ancienne lecture de salon. |
| G24 | Test | Le QR décodé depuis une image et le code court ouvrent la même référence opaque. |
| G25 | Test | La lecture simple et le scan répété restent des consultations. Une analyse ou une transmission utilisent un bouton distinct. |
| G26 | Test | La réponse HTML de la planche commune est contrôlée avant la création du PDF. La note réservée apparaît sur la fiche du lecteur habilité. |
| G27 | Test | Une instance B reprend le titre et le contenu du modèle confié. Une tentative de réécrire ces données est sans effet. |
| G28 | Test | Un hôte échoue à produire un objet d’autorité C. Le greffe rattache le cartel à un objet existant. |
| G29 | Test | Une instance B engage puis libère un créneau d’analyse du lot 5. |
| G30 | Partiel | Une révision conserve le code, remplace l’édition lisible et ferme l’accès à l’ancienne. Compléter le cas d’un résultat déjà reconnu avant la révision. |
| G31 | Test | Une note est transmise par missive à un invité autorisé. Sa compétence reste identique et il ne peut pas retransmettre cette note comme spécialiste. |
| G32 | Terrain | Le scénario comporte une alternative écrite. Vérifier qu’un groupe peut le terminer en l’absence du spécialiste prévu. |

## Missions et consentement

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G33 | Test | Le consentement précède la prévalidation, l’ouverture et le rapport. |
| G34 | Test | La révision après prévalidation remet le dossier en demande et impose un nouveau consentement. |
| G35 | Partiel | Les lectures de modèles confiés peuvent se dérouler chez l’hôte. Les missions officielles de cette version demandent un référent. |
| G36 | Test | Le greffe exige le mandat élevé et un référent indépendant parmi les invités confirmés. Le parcours de proposition cible un participant de la rencontre. |
| G37 | Partiel | L’essai couvre une décision rejouée et l’unicité de l’effet sur le plateau. Rejouer deux dossiers distincts du même modèle pour le même bénéficiaire. |
| G38 | Test | L’ouverture du cartel laisse le registre de garde vide. Les transferts reconnus du chapitre gardent leurs propres confirmations. |
| G39 | Partiel | L’hôte ne peut pas transformer un indice local en objet C. Rejouer la tentative d’achat via le marché des matières. |
| G40 | Test | La carte de scène écrite comporte une durée et une alternative, avec acceptation personnelle et retrait libre. |
| G41 | Partiel | Le catalogue d’effets reconnus du pilote est borné. La procédure dédiée aux interactions de vol fictionnel reste à spécifier en recette. |
| G42 | Test | L’identité masquée paraît sous le seul nom de scène choisi. Un tiers ne peut pas accepter le rôle et l’interprète conserve ses droits de compte. |

## Interruption et états de jeu

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G43 | Fermé | La publication d’une rencontre ne délivre aucune habilitation physique. |
| G44 | Fermé | Une habilitation propre au site, au format et à la version requiert une réception ultérieure. |
| G45 | Fermé | Aucune ouverture de mode physique dans ce pilote. |
| G46 | Partiel | Les actions de phase sur cartes vérifient mandat et état. La réception des activités physiques reste distincte. |
| G47 | Partiel | Le bouton suspend le jeu et les constats. Seule la régie reprend, puis le référent rouvre sa phase. Exercer le signal oral en salle. |
| G48 | Partiel | Le navigateur signale la coupure réseau. Tester sur place une panne pendant une phase et le passage au papier. |
| G49 | Terrain | Jouer les alternatives écrites et vérifier l’expérience d’un participant qui se retire. |
| G50 | Fermé | La simulation d’intégrité d’un format physique reste hors ouverture. |
| G51 | Partiel | Une carte volontaire peut déclarer un personnage hors d’action. La comptabilité d’intégrité des formats physiques reste hors ouverture. |
| G52 | Partiel | L’arbitre peut confirmer le retour d’une carte entre deux phases. Le cas dépendant d’un format physique reste fermé. |
| G53 | Fermé | Les modalités d’une confrontation physique attendent la réception de terrain applicable. |
| G54 | Partiel | Le lot 5 teste la garde et la communion. La vérification d’équipement sur site reste à réceptionner. |
| G55 | Test | Une scène écrite exige une carte active, le choix du joueur et la compétence de jeu. Une confirmation prématurée est refusée. |
| G56 | Partiel | La compétence Médecine dispose d’une durée et d’un contrôle côté serveur. Exécuter un parcours dédié à ce second cas. |
| G57 | Partiel | Le retour appartient au référent entre les phases. Ajouter un essai de tentative de retour pendant une phase ouverte. |
| G58 | Partiel | Les cartes de scène sont temporaires. Les états extraordinaires persistants ne sont pas ouverts dans cette version. |
| G59 | Terrain | Vérifier sur place comment les participants interrompent leur jeu et contactent l’organisation. |
| G60 | Test | Le signalement est visible dans la régie élevée. Son contenu est absent de la réponse HTML de l’hôte. |

## Arbitrage et campagne

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G61 | Partiel | La régie prépare des fenêtres et objectifs datés. Exécuter le gabarit complet à trois objectifs et ses intervalles. |
| G62 | Test | Un constat demande l’arbitre, l’objectif, une phase ouverte et une preuve. La décision repose sur le greffe. |
| G63 | Test | Deux constats contradictoires laissent le score vide et empêchent la reconnaissance avant arbitrage. |
| G64 | Test | Les constats des arbitres et la décision du greffe passent par des comptes et des droits distincts. |
| G65 | Partiel | Le greffe peut consigner « aucune » sur un objectif. Tester une égalité à l’échelle de plusieurs fenêtres. |
| G66 | Test | Une phase suspendue refuse les constats. L’expiration seule n’attribue jamais le résultat. |
| G67 | Partiel | La clôture sociale produit un compte rendu. Rejouer le cas conjoint avec un contrat déjà signé. |
| G68 | Test | Le point est vérifié sur le groupe principal et le lieu désignés. Un second effet sur le même lieu et le même cycle est refusé. |
| G69 | Test | L’arbitrage du plateau exerce la neutralisation sur l’assaut visé et l’absence d’effet en dehors de ce calcul. |
| G70 | Partiel | La reconnaissance ouvre une piste privée du lot 5. La validation ultérieure d’une découverte pour l’Atlas suit le dossier d’exploration. |
| G71 | Partiel | Le registre limite les genres de résultat. Comparer explicitement les fiefs, portes, titres et stocks d’un tiers dans une recette conjointe. |
| G72 | Partiel | Les règles de Conservation et les ordres admissibles sont exercés dans le lot 4. Ajouter un cas associant mandat révoqué et résultat de rencontre. |
| G73 | Test | Une attribution stratégique après le gel est refusée. Le constat papier reste soumis à sa validité et au cycle ouvert. |
| G74 | Test | Deux reconnaissances concurrentes de la même opération produisent un seul fait reconnu. |
| G75 | Partiel | Les marques, distinctions et sceaux ont leurs quotas dans le lot 5. Exercer une demande de marque fondée sur une preuve de rencontre. |
| G76 | Test | Une rectification conserve la preuve antérieure, le motif et la révision. Un retrait stratégique est rapproché avant le gel. Un dossier de connaissance peut être envoyé au réexamen. |

## Papier et vie mondaine

| Cas | État | Observation ou contrôle restant |
| --- | --- | --- |
| G77 | Terrain | Planche et fiche personnelle imprimables. Faire jouer l’enquête entière à partir d’un tirage papier. |
| G78 | Test | Le constat papier est déposé en attente, daté et mandaté. Les essais couvrent un renvoi identique et une version périmée. |
| G79 | Partiel | HTML, planche commune, tiers et notifications sont contrôlés sur les parcours principaux. Étendre l’inspection aux caches des appareils de terrain. |
| G80 | Partiel | Le greffe et les dossiers personnels sont filtrés par fonction. Tester un même référent sur deux missions secrètes simultanées. |
| G81 | Test | Annulation, retrait de confirmation, version remplacée et révocation ferment les accès concernés. La restauration préserve l’historique. |
| G82 | Test | Création, invitation, impression de l’indice et clôture sont exercées par l’hôte dans un navigateur mobile de 390 pixels. |
| G83 | Terrain | L’accueil ne demande aucune présence scannée. Faire participer une personne sans smartphone lors de la séance réelle. |
| G84 | Partiel | L’accès aux fonctions de rencontre est refusé en campagne officielle. Contrôler les publications publiques d’une campagne installée pour la recette humaine. |
| G85 | Partiel | Seize formats possèdent un programme de départ. Le navigateur exerce le bal et la papeterie. Parcourir les autres modèles avec un hôte. |
| G86 | Partiel | La carte de visite lit le titre reconnu et les armes de Maison. Relire les faire-part et la formulation des cérémonies avec l’organisation. |
| G87 | Test | Proposition nominative, accord de l’interlocuteur, conflit d’horaire et retrait sont exercés. |
| G88 | Test | Un hôte étranger à l’entretien ne reçoit pas son objet privé. Le refus de chevauchement reste générique. |
| G89 | Partiel | L’écran de placement présente les qualités reconnues et laisse le choix de la place à l’hôte. Exercer les exceptions de préséance et les aménagements sur place. |
| G90 | Partiel | Le pilote génère un PDF A4 et vérifie le contenu commun. Contrôler la lisibilité des marque-places et réimprimer depuis les appareils réels. |
| G91 | Terrain | Jouer une cérémonie et vérifier sa séparation avec la reconnaissance ultérieure dans le registre familial. |
| G92 | Terrain | Jouer un hommage et vérifier le suivi du personnage dans les registres existants. |
| G93 | Partiel | Les délégations d’accueil, de programme et d’atelier disposent de contrôles distincts. Exercer un contrat de maître de cérémonie et sa révocation. |
| G94 | Terrain | Le bal passe les parcours navigateur. Observer un nouvel hôte organisant réellement la soirée, puis relever ses difficultés de navigation. |
