# Les actes de Maison — budgets, commerce et diplomatie

Extension de la PR 117 et de la migration 163, après la migration 162 des Marches. Migration additive 164 : nouveaux types de dossier, cycle facultatif exclusivement pour les alliances. Aucune modification des anciennes données ni droits.

| Acte | Préparation | Examen | Approbation et effet |
|---|---|---|---|
| Budget prévisionnel | Gestion ou Comptes | Titulaire ou intendance | Document de référence signé, sans dépense ni écriture de journal |
| Offre collective de matières | Négoce | Titulaire ou intendance | Signature par autorité d'intendance possédant Négoce ; moteur marketOrder, réservations et publication habituelles |
| Projet de traité (alliance) | Contrats ou Protocole | Titulaire ou conseiller | Autorisation de transmission : moteur politicalAction, création du texte en délibération. Les Conseils votent et désignent leurs signataires selon les règles existantes |

## Séparation des droits
Les deux registres sont séparés : Ma Maison > Intendance > Actes à signer, et Conseil > Diplomatie > Projets de traités. Les raccourcis de Carrière ne confèrent aucun droit. Les brouillons restent personnels ; les dossiers transmis sont accessibles uniquement à l'auteur et aux autorités du domaine dans sa Maison. Le lecteur du budget existant peut consulter les prévisions signées sans accéder aux brouillons ou aux motifs internes. Les textes diplomatiques ne sont transmis à la Maison partenaire qu'après l'approbation ; le motif interne reste confidentiel. Le mécanisme est indépendant du cycle économique pour les traités.

## Décisions de conception
- Budget : crédits, sept postes d'estimation non négatifs, cycle courant ou suivant. Les prévisions approuvées sont présentées séparément des flux calculés. Elles ne s'additionnent ni entre elles ni au budget et ne remplacent pas le journal. Plusieurs documents de référence peuvent coexister ; aucune autorisation de dépense.
- Offre : prix du lot entier, dépôt publié, matière et quantité ; le stock est vérifié par le moteur à la publication. Le signataire doit également posséder Négoce conformément à la règle existante. Pas de nouvelle vente automatique.
- Alliance : le sceau du registre signifie l'approbation de transmettre le texte, et non la ratification du traité. Les signatures finales et votes ne sont pas contournés. La voie de proposition politique existante reste accessible ; le nouveau cabinet constitue une voie préparatoire privée, pas une interdiction supplémentaire des propositions directes. Les serments et autres actes féodaux ne sont pas encore inclus.
- Les actes signés et leurs versions conservent leur trace dans les tables de la PR 117 ; les références d'exécution désignent l'acte créé (pour le budget, le document signé lui-même). Les mécanismes de sauvegarde connaissent la migration 164.

## Recette
Tests sur les compétences, le secret, les mandats distincts et révoqués, les montants, la substitution de paramètres lors de signature, la double signature, la séparation entre budget prévisionnel et écritures, l'offre réelle et la délibération non signée. Recette navigateur héritée pour les constructions/convois. Rendu authentifié de ces trois nouveaux formulaires et sauvegarde/restauration complète à valider avant publication. Aucun déploiement.
