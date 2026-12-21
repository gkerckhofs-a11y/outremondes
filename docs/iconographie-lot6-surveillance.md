# Lot 6 — Prévenir les doublons iconographiques

## Contrôle automatique

`npm run audit:illustrations` fonctionne sans base de données ni identifiants. Il est lancé avant chaque `npm run build` (y compris la construction Firebase App Hosting configurée dans apphosting.yaml), et au début du workflow GitHub « Recette du pilote ». Le workflow exécute aussi les recettes navigateur de la bibliothèque et des chapeaux. Un échec du pré-contrôle arrête la construction ; rendre le contrôle GitHub obligatoire avant fusion dépend des règles de protection du dépôt, que ce lot ne modifie pas.

Le contrôle partage les candidatures d'illustrations avec le moteur du lecteur :
- détecte les nouvelles associations d'une même ressource à deux rubriques du même livre, même quand le plan masque la seconde ;
- vérifie les couvertures, les deux catalogues et annexes publiques (Armorial, Codex, galerie et douze fiches des Confins) ;
- décode les sources statiques et les paysages canoniques directement depuis les fichiers pack ; une source manquante ou corrompue est une erreur ;
- compare les empreintes SHA-256 puis la composition normalisée en RGB 32 × 32 (écart moyen maximal de 5/255 par canal, écart logarithmique des proportions maximal de 0,04). Les copies renommées, redimensionnées ou réencodées qui restent visuellement quasi identiques sont ainsi signalées ;
- vérifie l'identité des déclinaisons de lecture, miniatures, chapeaux et des 22 blasons avec leur source. Les marges transparentes des écus sont neutralisées avant la comparaison.
- le diagnostic indique la page, les deux rubriques et les chemins de fichiers concernés. Corriger la nouvelle association ou la ressource puis relancer le contrôle.

## Exceptions strictes et périmètre

Les 77 **paires** historiques de réemploi internes sont figées dans `data/iconographie-reemplois-historiques.json`. Il ne s'agit pas de 77 images affichées en trop : une scène peut être partagée par plusieurs titres et la couverture, et le lecteur n'en montre qu'une dans la vue intégrale. Chaque paire est identifiée par la page, la ressource et les deux intitulés/contextes précis ; il n'existe pas d'autorisation générale par image. Une paire supprimée doit être retirée du registre (le contrôle refuse les exceptions devenues inutiles). La réapparition ultérieure de cette paire sera donc signalée. Ne jamais régénérer ce registre pour faire passer une nouvelle PR ; tout nouvel arbitrage doit être justifié et relu.

La même illustration sur deux pages indépendantes reste légitime (p. ex. un écu, un paysage atlas, une scène historique citée par deux livres). Les illustrations de joueurs et les images de mondes personnalisées stockées dans la base ne sont pas analysées par cette recette hors production. Le manuscrit des Comptoirs actuellement masqué, sans catalogue iconographique de référence, n'est pas compté dans les 17 livres de la collection du lot. Le Nexus est explicitement inclus même quand il est masqué. Le contrôle n'est pas une reconnaissance sémantique ou un détecteur universel de copies fortement recadrées, retouchées ou recolorisées : une revue artistique demeure nécessaire.

## Recette du 21 décembre 2026

- Inventaire de référence : 17 livres/guides, 34 pages éditoriales, 512 scènes affichables, 504 fichiers sources et variantes décodés, 165 correspondances de variantes, 77 paires historiques. Aucun nouveau réemploi, aucune copie exacte ou quasi identique, aucune variante non conforme.
- Injection volontaire sur copie locale : substituer le fichier de la fresque d'Astréa à celui de Kareth dans le Livre du Souffle. `npm run prebuild` renvoie le code 1, nomme les deux titres et le fichier. Catalogue restauré à l'identique après le test.
- Tests ciblés : les cas de réemploi, copie renommée/recompressée, image absente/corrompue, mauvaise miniature, marges transparentes et partage entre pages indépendantes sont couverts ; les tests existants du lecteur, des blasons et des Confins restent verts.
- Compilation et TypeScript réussis ; la recette navigateur des 17 livres à 390 et 1366 px retrouve 512 scènes, 9 couvertures redondantes masquées et aucun doublon. Elle vérifie maintenant également les chemins des images et srcset effectivement rendus, en plus de leurs liens. Les 98 contrôles des chapeaux à quatre largeurs sont réussis.

Aucun changement des images, du contenu canonique, des personnages ou de la production dans ce lot.
