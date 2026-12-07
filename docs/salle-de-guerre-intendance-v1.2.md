# Salle de guerre, Intendance et Domaines

La V1.2 du cahier des charges du 7 décembre 2026 ajoute un septième onglet à Ma Maison. La Table de guerre réutilise la carte générale. La route privée ajoute les panneaux des forces et ordres en fonction des habilitations. La vue publique est calculée côté serveur avec les effectifs terrestres masqués. Les anciennes routes militaires gardent le bandeau de Ma Maison.

- Les formes de recrutement emploient les contrôles de projets et barèmes du moteur. L’état du projet précède l’entrée en service à l’ouverture suivante.
- L’État-major utilise les mandats de commandement du cycle, les galeries d’illustrations et une notice de formation de 600 caractères. Une nomination ou une modification de la notice passe par le journal d’audit.
- Un brouillon de légion ou de flottille est lisible par son auteur habilité. Le sceller passe par les contrôles du moteur. Les résultats et les positions restent régis par le gel et la résolution du cycle.
- Le budget courant est calculé à partir du registre collectif. Les réservations sont affichées séparément. La projection partielle repose sur le contrôle actuel, les prélèvements connus et une hypothèse d’effectif constant. Les lignes indisponibles et les hypothèses figurent dans l’interface.
- Les cartes des Domaines emploient le paysage de l’Atlas et demandent des versions de 250 et 500 pixels, sans suréchantillonnage serveur. Cette taille tient compte des sources courantes de 508 px.

## Recette

`npm run build` et `npm test`. La recette navigateur couvre le palais, la carte sans opérations actives, les images des Domaines et les parcours du casting. Le test de commandement vérifie le stockage personnel du brouillon, son scellement, l’absence de débit ou de déplacement et le refus après gel.

Lors de la comparaison du 7 décembre 2026, la base du pilote contenait zéro cycle et aucun site militaire activé. La campagne et son catalogue peuvent être consultés avant activation. La création de cycles, d’implantations ou de dotations relève de l’organisation du jeu.
