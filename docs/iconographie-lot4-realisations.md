# Lot 4 — Créations originales pour le Livre du Monde

Le lot 3 avait identifié 72 rubriques dont la scène était déjà montrée ailleurs sur le même volume. Ce lot privilégie les chapitres à forte valeur narrative ou pédagogique, dont l'identité visuelle manquait : personnages et institutions dans l'action, lieux saints, rites, exploration et pratiques de jeu.

Le catalogue `data/iconographie-originale-lot4.json` associe chaque création à son intitulé canonique, sa légende et un texte alternatif décrivant le visuel. Le même sujet des Lames errantes est illustré dans ses deux chapitres homonymes, dans deux volumes différents ; aucune nouvelle image n'est réutilisée sur une même page. Les scènes constituent des interprétations artistiques et non des portraits historiques identifiés.

Chaque création a trois déclinaisons WebP (1280, 800 et 360 px), en conservant le cadrage d'origine. Le lecteur utilise les variantes responsives existantes, un chargement différé et un lien vers la version en grand. Les PNG originaux ne sont pas inclus dans le dépôt applicatif.

## Choix iconographiques

- Le Livre du Souffle : Astréa, les écoles de Kareth, le seuil et la quatrième lampe. La quatrième niche reste vide, comme dans le récit.
- Les Lames : chevalier indépendant, dernière veille et tradition des salles d'armes. Aucun affrontement n'est nécessaire pour représenter le Ballet des Lames.
- Les Maisons : les alliances sont représentées par leurs archives, sans inventer les visages des couples historiques.
- L'Atlas : exploration des arches inconnues et deux routes de Neris, sous forme de scènes d'ambiance et non de nouvelles données cartographiques.
- La Charte : serment impérial devant la loi et examen des preuves.
- Les Guildes : présentation d'œuvres et maîtrise d'un métier.
- Les Ordres secrets : l'Érébium, aussi nommé Nacre noire dans le texte canonique, est représenté comme un échantillon contrôlé ; aucune initiation clandestine représentée.
- Le Cérémonial : représentation artistique du Ballet des Lames.

Les rubriques restantes ne sont pas nécessairement des illustrations manquantes : plusieurs sont des titres de parties, des formules, des sous-sections proches ou des textes dont la scène reste disponible en lecture isolée. Elles sont conservées dans l'inventaire de revue du lot 3 ; aucune image supplémentaire n'est imposée au détriment de la cohérence ou du confort de lecture.

## Inventaire après intégration

| Volume | Scènes distinctes | Rubriques sans scène distincte |
|---|---:|---:|
| Histoire de l’Imperium | 48 | 1 |
| Le Livre des Maisons | 69 | 0 |
| Le Livre du Souffle | 50 | 12 |
| Le Livre des Lames | 57 | 8 |
| L’Atlas d’Outreciel | 60 | 2 |
| La Grande Charte des Sceaux | 88 | 22 |
| Le Livre des Guildes | 64 | 6 |
| Le Livre des Ordres secrets · Édition publique | 13 | 1 |
| Le Cérémonial des six Maisons | 32 | 3 |
| Le Livre du Nexus | 11 | 0 |

Total : 492 scènes distinctes (475 avant le lot 4) ; 55 rubriques restent sans scène distincte en lecture intégrale. 512 scènes avec les guides.

### Résolution des réemplois existants (contrôle transversal)

Les 6 portraits ducaux disposent de versions originales de 1448 à 1536 px : le lien en grand utilise désormais le fichier HD et l'affichage en lecture conserve la version 768 px. Les 19 illustrations institutionnelles réemployées (615 px) et 2 images d'archives/cartographie (880 px) n'ont pas d'original HD identifié dans le dépôt. Elles sont conservées sans agrandissement artificiel, avec leurs dimensions réelles, et explicitement distinguées des créations HD dans le test de recette.
