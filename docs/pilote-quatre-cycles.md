# Préparer et suivre le pilote de quatre cycles

Après les sept lots de développement, la règle 101 prévoit un pilote de quatre cycles de quatorze jours avec trois à six nouvelles Maisons. Cette livraison permet à la régie de choisir les Maisons, de conserver les relevés de jeu et de consigner un retour humain après chaque clôture. L’essai utilise des comptes fictifs. L’organisation choisira séparément les participants et la date de départ du pilote humain.

## Parcours de la régie

1. Dans **Régie → Suivi du pilote**, sélectionner de trois à six Maisons reconnues. Le premier cycle affiché est la prochaine ouverture. Les six Maisons ducales historiques ne figurent pas dans cette sélection.
2. Ouvrir puis publier les cycles depuis la régie économique. Le suivi enregistre un relevé par Maison à chaque ouverture et à chaque clôture effective. Une simulation à blanc ne remplit aucune case.
3. Choisir un cycle, puis ouvrir le détail d’une Maison. La régie voit les fiefs titrés et contrôlés, la situation du fief ancestral, les crédits fictifs, les ventes, les convois livrés, les unités terrestres et leurs arriérés, les personnages actifs et les activités de métier.
4. Après chaque clôture, saisir les observations de terrain, le nombre de participants réellement observés et le temps de régie si ces valeurs sont connues. Une correction conserve la version précédente. La suite proposée reste une décision inscrite au bilan, sans action automatique sur la campagne.
5. Exporter le CSV pour comparer les quatre cycles. Le fichier contient les deux relevés par Maison et par cycle, leur version et l’empreinte de la publication correspondante. Les commentaires de régie restent dans le bilan privé.

[Aperçu du suivi sur téléphone](recette-pilote/suivi-mobile.webp) · [Clôture du quatrième cycle sur ordinateur](recette-pilote/bilan-quatre-cycles.webp)

## Lire les chiffres

| Indicateur | Définition appliquée |
| --- | --- |
| Sans titre foncier | La Maison ne détient le titre d’aucun fief. |
| Sans contrôle de ses propres fiefs | Aucun de ses fiefs titrés n’est sous son contrôle. Une Maison occupée peut donc avoir un titre et entrer dans cette colonne. Une Maison sans titre y entre également. Les deux colonnes ne s’additionnent pas. |
| Durée sans contrôle | Nombre de clôtures consécutives observées sans contrôle dans ce suivi. La première clôture observée vaut un. Une reprise ramène le compteur à zéro. Les jours et les cycles antérieurs restent inconnus. |
| Fief ancestral | Comparaison du contrôle à l’ouverture et à la clôture. Une Maison sans fief ancestral enregistré est signalée séparément. |
| Mode | Mode déjà publié dans le registre du cycle. Les totaux Conservation et Expansion portent seulement sur les Maisons suivies qui ont un mode enregistré. |
| Activité | Ventes du compte collectif, convois de la Maison livrés pendant le cycle, commandes réglées au prestataire, créneaux effectués, recherches achevées et œuvres retenues. Les activités professionnelles sont rattachées à la Maison du personnage au moment du relevé. |
| Personnages et participants | Les personnages actifs viennent du registre des sièges. Le nombre de joueurs réellement présents est déclaré par la régie. Un champ vide signifie que la mesure manque. Zéro est une mesure explicite. |
| Trésorerie et effectifs | Crédits fictifs en caisse et nombre d’unités terrestres encore en service, dont celles qui ont des arriérés. La synthèse ne livre ni ordre militaire, ni cargaison détaillée, ni dossier de recherche. |

Les relevés sont prospectifs. Une campagne qui installe la migration 017 peut commencer au cycle suivant. L’application ne reconstruit pas l’état de cycles déjà publiés. Le CSV porte la version 1 du suivi. Aucune valeur n’est importée des anciennes simulations annuelles.

## Essayer la démonstration privée

Après `npm ci` et `npm run build`, lancer `npm run essai:pilote`. La commande démarre une base temporaire avec trois Maisons fictives et deux cycles déjà clos. Le terminal indique l’adresse locale et les accès de régie éphémères. Les deux cycles restants permettent d’essayer la publication et le bilan. Ctrl-C ferme la démonstration.

## Réception technique

- Dans une campagne fictive de quatre Maisons, le scénario associe déplacement d’un convoi, livraison d’une commande professionnelle et occupation d’un fief dans le même cycle. La Maison de Jaspe conserve son titre pendant l’occupation. La Maison de Corail, sans titre depuis le début, apparaît dans les deux colonnes. Une reprise de contrôle préparée dans la fixture permet de vérifier la remise à zéro du compteur.
- Une interruption injectée après les écritures de publication annule ensemble les effets de jeu et les relevés. Deux tentatives concurrentes de publier la même clôture produisent un seul résultat. Une restauration sur une autre base restitue le même export et les mêmes bilans.
- Le navigateur vérifie la sélection depuis la régie, quatre clôtures, la saisie sur téléphone, la lecture sur ordinateur et l’export privé. L’accès direct d’un joueur et le téléchargement anonyme sont refusés. Pour reproduire ces vérifications, exécuter `npm test`, `npm run build`, puis `npm run test:pilote`.

Cette recette accélérée permet de préparer le pilote humain. Les observations de recrutement, d’assiduité, d’accessibilité des cibles et de charge de régie sur 56 jours restent à recueillir sur le terrain. Le trafic intersystème et les opérations orbitales demandent leur propre réception pour pouvoir alimenter leurs indicateurs. Les conditions commerciales suivent le circuit distinct du lot 7.

### Sources du projet

Le Ludificateur, [Livre des Règles V0.5, règles 101 et 102](https://docs.google.com/document/d/1v_nLsFoU7dffPXm92QPy143L9ICt5N8pKdMFyZy8eOA/edit) et [Audit transversal des sept lots et conditions de lancement V1.0, sections 2 et 7, 30 novembre 2026](https://docs.google.com/document/d/1nmSSd7uFtQeFHFA-5K12w10Hrr0yyNFUb7l-fVemt4s/edit).
